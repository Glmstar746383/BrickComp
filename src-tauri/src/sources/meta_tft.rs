use chrono::Utc;
use regex::Regex;
use serde_json::Value;
use std::collections::{HashMap, HashSet};
use std::sync::OnceLock;
use std::time::Duration;

use crate::models::{
    BoardItem, BoardUnit, CarryBuild, CompAugment, ItemIconRef, UnifiedAugment, UnifiedComp,
    UnifiedItem, UnitTopBuild,
};
use crate::sources::{RawSourceResult, SourceRefs};
use crate::vi_translator::{
    clean_tft_description, normalize_lookup_key, translate_difficulty, translate_role,
    AugmentLookupRef,
};

const HC_BASE: &str = "https://api-hc.metatft.com";
const API_BASE: &str = "https://api.metatft.com";
const METATFT_LOOKUP_VI: &str = "https://data.metatft.com/lookups/TFTSet19_latest_vi_vn.json";
const METATFT_LOOKUP_EN: &str = "https://data.metatft.com/lookups/TFTSet19_latest_en_us.json";

fn parse_raw_meta_trait(raw: &str) -> String {
    static RE_TRAIT_FULL: OnceLock<Regex> = OnceLock::new();
    static RE_VER: OnceLock<Regex> = OnceLock::new();
    let re_trait = RE_TRAIT_FULL.get_or_init(|| Regex::new(r"^(?:DA_)?(.+?)_(\d+)$").unwrap());
    let re_ver = RE_VER.get_or_init(|| Regex::new(r"(?:19|18|17)(?:_|$)").unwrap());
    let s = raw.trim();
    if let Some(caps) = re_trait.captures(s) {
        let base = re_ver.replace_all(&caps[1], "");
        let base_trimmed = base.trim_end_matches('_');
        return format!("{} {}", clean_meta_name(base_trimmed), &caps[2]);
    }
    clean_meta_name(s)
}

fn clean_meta_name(raw: &str) -> String {
    static RE_DA: OnceLock<Regex> = OnceLock::new();
    static RE_TFT: OnceLock<Regex> = OnceLock::new();
    static RE_NUM: OnceLock<Regex> = OnceLock::new();
    static RE_INDIE: OnceLock<Regex> = OnceLock::new();
    static RE_CAMEL: OnceLock<Regex> = OnceLock::new();
    static RE_WS: OnceLock<Regex> = OnceLock::new();

    let re_da = RE_DA.get_or_init(|| Regex::new(r"(?i)^DA_(?:\d+_)?").unwrap());
    let re_tft = RE_TFT.get_or_init(|| Regex::new(r"(?i)^TFT\d*_").unwrap());
    let re_num = RE_NUM.get_or_init(|| Regex::new(r"(?:19|18|17)(?:\s|$|_)").unwrap());
    let re_indie = RE_INDIE.get_or_init(|| Regex::new(r"(?i)\bIndie\b").unwrap());
    let re_camel = RE_CAMEL.get_or_init(|| Regex::new(r"([a-z])([A-Z])").unwrap());
    let re_ws = RE_WS.get_or_init(|| Regex::new(r"\s+").unwrap());

    let s = re_da.replace_all(raw, "");
    let s = re_tft.replace_all(&s, "");
    let s = re_num.replace_all(&s, " ");
    let s = re_indie.replace_all(&s, "");
    let s = s.replace('_', " ");
    let s = re_camel.replace_all(&s, "$1 $2");
    re_ws.replace_all(&s, " ").trim().to_string()
}

fn tier_from_avg_place(avg: f64) -> String {
    if avg <= 0.0 {
        return "B".to_string();
    }
    if avg < 4.25 {
        "S".to_string()
    } else if avg < 4.50 {
        "A".to_string()
    } else if avg < 4.75 {
        "B".to_string()
    } else if avg < 5.00 {
        "C".to_string()
    } else {
        "D".to_string()
    }
}

fn normalize_levelling(lev: &str) -> String {
    let s = lev.to_lowercase();
    if s.contains('5') {
        return "Reroll (Cấp 5)".to_string();
    }
    if s.contains('6') {
        return "Reroll (Cấp 6)".to_string();
    }
    if s.contains('7') {
        return "Reroll (Cấp 7)".to_string();
    }
    if s.contains('8') {
        return "Fast 8".to_string();
    }
    if s.contains('9') {
        return "Fast 9".to_string();
    }
    if lev.is_empty() { "Chuẩn".to_string() } else { lev.to_string() }
}

async fn fetch_json(client: &reqwest::Client, url: &str) -> Result<Value, String> {
    let resp = client
        .get(url)
        .header("User-Agent", "BrickComp/1.0")
        .timeout(Duration::from_secs(15))
        .send()
        .await
        .map_err(|e| format!("MetaTFT {}: {}", url, e))?;
    if !resp.status().is_success() {
        return Err(format!("MetaTFT {} HTTP {}", url, resp.status()));
    }
    resp.json::<Value>()
        .await
        .map_err(|e| format!("MetaTFT {} JSON: {}", url, e))
}

pub async fn fetch_meta_tft(client: &reqwest::Client) -> Result<RawSourceResult, String> {
    let url_cfg = format!("{}/tft-stat-api/tft_set_config", HC_BASE);
    let url_comps = format!("{}/tft-comps-api/comps_data", HC_BASE);
    let url_stats = format!("{}/tft-comps-api/comps_stats", HC_BASE);
    let url_builds = format!("{}/tft-comps-api/comp_builds", HC_BASE);
    let url_items = format!("{}/tft-stat-api/items", HC_BASE);
    let url_augs = format!("{}/tft-stat-api/augments_tiers", HC_BASE);

    let (cfg_res, comps_res, stats_res, builds_res, items_res, augs_res, lookup_vi_res, lookup_en_res) = tokio::join!(
        fetch_json(client, &url_cfg),
        fetch_json(client, &url_comps),
        fetch_json(client, &url_stats),
        fetch_json(client, &url_builds),
        fetch_json(client, &url_items),
        fetch_json(client, &url_augs),
        fetch_json(client, METATFT_LOOKUP_VI),
        fetch_json(client, METATFT_LOOKUP_EN),
    );

    let comps_data = comps_res?;
    let set_config = cfg_res.unwrap_or(Value::Null);
    let comps_stats_data = stats_res.unwrap_or(Value::Null);
    let comp_builds_data = builds_res.unwrap_or(Value::Null);
    let items_data = items_res.unwrap_or(Value::Null);
    let augs_data = augs_res.ok();

    let live_set = set_config
        .pointer("/live/name")
        .or_else(|| comps_data.pointer("/results/data/tft_set"))
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .to_string();

    let meta_cluster_group = comps_data
        .pointer("/results/data/cluster_id")
        .or_else(|| comps_stats_data.get("cluster_id"))
        .and_then(|v| {
            v.as_str()
                .map(|s| s.to_string())
                .or_else(|| v.as_i64().map(|n| n.to_string()))
        })
        .unwrap_or_default();

    let comp_aug_tiers = if !meta_cluster_group.is_empty() {
        let ca_url = format!(
            "{}/tft-comps-api/comp_augment_tiers?cluster_id={}",
            HC_BASE, meta_cluster_group
        );
        fetch_json(client, &ca_url)
            .await
            .ok()
            .and_then(|v| v.get("results").cloned())
            .unwrap_or(Value::Null)
    } else {
        Value::Null
    };

    let cluster_details = comps_data
        .pointer("/results/data/cluster_details")
        .and_then(|v| v.as_object())
        .cloned()
        .unwrap_or_default();

    #[derive(Clone)]
    struct StatRow {
        count: i64,
        avg: f64,
        win_rate: f64,
        top4_rate: f64,
        placement_dist: Vec<f64>,
    }
    let mut stats_by_cluster: HashMap<String, StatRow> = HashMap::new();
    let mut global_games: i64 = 0;
    let mut fallback_sum: i64 = 0;
    if let Some(arr) = comps_stats_data.get("results").and_then(|v| v.as_array()) {
        for r in arr {
            let cid = r.get("cluster").and_then(|v| v.as_str()).unwrap_or("");
            let Some(places) = r.get("places").and_then(|v| v.as_array()) else {
                continue;
            };
            if cid.is_empty() {
                global_games = places.first().and_then(|v| v.as_i64()).unwrap_or(0);
                continue;
            }
            if cid == "-1" {
                continue;
            }
            let mut cnt: i64 = 0;
            let mut place_sum: i64 = 0;
            let mut p_vals: [i64; 8] = [0; 8];
            for (i, slot) in p_vals.iter_mut().enumerate() {
                let n = places.get(i).and_then(|v| v.as_i64()).unwrap_or(0);
                *slot = n;
                cnt += n;
                place_sum += n * ((i as i64) + 1);
            }
            if cnt <= 0 {
                continue;
            }
            fallback_sum += cnt;
            let avg = (place_sum as f64) / (cnt as f64);
            let win_rate = (p_vals[0] as f64) * 100.0 / (cnt as f64);
            let top4_rate = ((p_vals[0] + p_vals[1] + p_vals[2] + p_vals[3]) as f64) * 100.0 / (cnt as f64);
            let placement_dist: Vec<f64> = p_vals
                .iter()
                .map(|&n| (((n as f64) / (cnt as f64)) * 1000.0).round() / 10.0)
                .collect();
            stats_by_cluster.insert(
                cid.to_string(),
                StatRow {
                    count: cnt,
                    avg,
                    win_rate,
                    top4_rate,
                    placement_dist,
                },
            );
        }
    }
    if global_games <= 0 {
        global_games = if fallback_sum > 0 {
            fallback_sum
        } else {
            cluster_details
                .values()
                .map(|c| c.pointer("/overall/count").and_then(|v| v.as_i64()).unwrap_or(0))
                .sum()
        };
    }

    static RE_TANK_ITEM: OnceLock<Regex> = OnceLock::new();
    let re_tank = RE_TANK_ITEM.get_or_init(|| {
        Regex::new(r"(?i)Gargoyle|Warmog|Sunfire|Bramble|Dragon|Ionic|Redemption|Protector|Spirit|Steadfast|Evenshroud").unwrap()
    });

    let mut comps = Vec::with_capacity(cluster_details.len());
    for (_, c) in &cluster_details {
        let raw_units: Vec<String> = c
            .get("units_string")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .split(',')
            .map(|u| u.trim().to_string())
            .filter(|u| !u.is_empty())
            .collect();
        let units: Vec<String> = raw_units.iter().map(|u| clean_meta_name(u)).collect();

        let three_star_set: HashSet<String> = c
            .get("stars")
            .and_then(|v| v.as_array())
            .map(|arr| {
                arr.iter()
                    .filter_map(|s| s.as_str().map(|x| clean_meta_name(x).to_lowercase()))
                    .collect()
            })
            .unwrap_or_default();

        let raw_traits: Vec<String> = c
            .get("traits_string")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .split(',')
            .map(|t| t.trim())
            .filter(|t| !t.is_empty())
            .map(parse_raw_meta_trait)
            .collect();

        let mut build_by_unit: HashMap<String, Vec<String>> = HashMap::new();
        let mut carries = Vec::new();
        if let Some(builds) = c.get("builds").and_then(|v| v.as_array()) {
            for b in builds {
                let Some(unit) = b.get("unit").and_then(|v| v.as_str()) else {
                    continue;
                };
                let u_name = clean_meta_name(unit);
                if !carries.contains(&u_name) {
                    carries.push(u_name.clone());
                }
                build_by_unit.entry(u_name).or_insert_with(|| {
                    b.get("buildName")
                        .and_then(|v| v.as_array())
                        .map(|arr| {
                            arr.iter()
                                .filter_map(|x| x.as_str().map(clean_meta_name))
                                .collect()
                        })
                        .unwrap_or_default()
                });
            }
        }

        let top_items: Vec<String> = c
            .get("top_itemNames")
            .and_then(|v| v.as_array())
            .map(|arr| {
                arr.iter()
                    .take(8)
                    .filter_map(|it| it.get("itemNames").and_then(|v| v.as_str()).map(clean_meta_name))
                    .collect()
            })
            .unwrap_or_default();

        let board: Vec<BoardUnit> = units
            .iter()
            .take(10)
            .enumerate()
            .map(|(idx, u_name)| {
                let unit_items: Vec<BoardItem> = build_by_unit
                    .get(u_name)
                    .map(|list| {
                        list.iter()
                            .map(|it| BoardItem {
                                id: it.clone(),
                                name: it.clone(),
                                image_url: None,
                            })
                            .collect()
                    })
                    .unwrap_or_default();
                let joined_items: String = unit_items.iter().map(|i| i.name.as_str()).collect::<Vec<_>>().join(",");
                let is_tank = unit_items.is_empty() || re_tank.is_match(&joined_items);
                let row = if is_tank { if idx % 2 == 0 { 0 } else { 1 } } else { 3 };
                let col = (idx % 7).min(6) as i32;
                BoardUnit {
                    champion_id: raw_units.get(idx).cloned().unwrap_or_else(|| u_name.clone()),
                    name: u_name.clone(),
                    star_level: if three_star_set.contains(&u_name.to_lowercase()) { 3 } else { 2 },
                    cost: 0,
                    row,
                    col,
                    image_url: None,
                    items: unit_items,
                }
            })
            .collect();

        let cluster_id = c
            .get("Cluster")
            .and_then(|v| v.as_str())
            .map(|s| s.to_string())
            .or_else(|| c.get("Cluster").and_then(|v| v.as_i64()).map(|n| n.to_string()))
            .unwrap_or_default();

        let st_row = stats_by_cluster.get(&cluster_id);
        let avg_place = st_row
            .map(|s| s.avg)
            .unwrap_or_else(|| c.pointer("/overall/avg").and_then(|v| v.as_f64()).unwrap_or(0.0));
        let count = st_row
            .map(|s| s.count)
            .unwrap_or_else(|| c.pointer("/overall/count").and_then(|v| v.as_i64()).unwrap_or(0));
        let win_rate = st_row.map(|s| (s.win_rate * 10.0).round() / 10.0);
        let top4_rate = st_row.map(|s| (s.top4_rate * 10.0).round() / 10.0);
        let placement_dist = st_row.map(|s| s.placement_dist.clone());
        let pick_rate = if global_games > 0 {
            Some((((count as f64) / (global_games as f64)) * 800.0).round() / 100.0)
        } else {
            None
        };

        let cluster_augs: Vec<CompAugment> = comp_aug_tiers
            .get(&cluster_id)
            .and_then(|v| v.get("augments"))
            .and_then(|v| v.as_array())
            .map(|arr| {
                arr.iter()
                    .take(6)
                    .filter_map(|a| {
                        let id = a.get("id").and_then(|v| v.as_str())?;
                        let rank = a.get("tier").and_then(|v| v.as_str()).unwrap_or("A").to_uppercase();
                        Some(CompAugment {
                            id: id.to_string(),
                            name: clean_meta_name(id),
                            tier: Some("gold".to_string()),
                            rank: Some(rank),
                            ..Default::default()
                        })
                    })
                    .collect()
            })
            .unwrap_or_default();

        let carry_builds: Vec<CarryBuild> = board
            .iter()
            .filter(|u| !u.items.is_empty())
            .take(4)
            .map(|u| {
                let item_names: Vec<String> = u.items.iter().map(|it| it.name.clone()).collect();
                let role = translate_role("", &item_names);
                CarryBuild {
                    champion: u.name.clone(),
                    role,
                    items: item_names,
                    ..Default::default()
                }
            })
            .collect();

        let comp_name = {
            let ns = c
                .get("name_string")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .split(',')
                .map(clean_meta_name)
                .filter(|s| !s.is_empty())
                .collect::<Vec<_>>()
                .join(" ");
            if !ns.is_empty() {
                ns
            } else {
                units.iter().take(2).cloned().collect::<Vec<_>>().join(" + ")
            }
        };

        let levelling = c.get("levelling").and_then(|v| v.as_str()).unwrap_or("");
        let diff_label = match c.get("difficulty") {
            Some(Value::Number(n)) => {
                let d = n.as_f64().unwrap_or(0.0);
                if d > 0.07 || levelling == "Fast 9" {
                    "Khó".to_string()
                } else if d < -0.05 {
                    "Dễ".to_string()
                } else {
                    "Trung bình".to_string()
                }
            }
            Some(Value::String(s)) => translate_difficulty(s),
            _ => String::new(),
        };

        comps.push(UnifiedComp {
            id: format!("meta-{}", cluster_id),
            source: "MetaTFT".to_string(),
            cluster_id: Some(cluster_id),
            meta_cluster_group: if meta_cluster_group.is_empty() {
                None
            } else {
                Some(meta_cluster_group.clone())
            },
            name: comp_name,
            patch: live_set.clone(),
            tier: tier_from_avg_place(avg_place),
            playstyle: normalize_levelling(levelling),
            level_plan: if levelling.is_empty() {
                String::new()
            } else {
                levelling.trim_start_matches("lvl ").trim_start_matches("lvl").to_string()
            },
            difficulty: diff_label,
            avg_place: if avg_place > 0.0 {
                Some((avg_place * 100.0).round() / 100.0)
            } else {
                None
            },
            top4_rate,
            win_rate,
            pick_rate,
            placement_dist,
            style: format!("{} tướng • {} • {} trận thống kê", units.len(), normalize_levelling(levelling), count),
            guide: format!(
                "Tướng chính: {}. Trang bị ưu tiên: {}.",
                units.join(", "),
                top_items.iter().take(4).cloned().collect::<Vec<_>>().join(", ")
            ),
            champions: units,
            carries: carries.into_iter().take(3).collect(),
            traits: raw_traits,
            item_priorities: top_items.iter().take(5).cloned().collect(),
            items: top_items,
            carry_builds,
            board,
            augments: cluster_augs,
            ..Default::default()
        });
    }

    comps.sort_by(|a, b| {
        a.avg_place
            .unwrap_or(9.0)
            .partial_cmp(&b.avg_place.unwrap_or(9.0))
            .unwrap_or(std::cmp::Ordering::Equal)
    });

    let mut items = Vec::new();
    if let Some(arr) = items_data.get("results").and_then(|v| v.as_array()) {
        for r in arr {
            let places: Vec<i64> = r
                .get("places")
                .and_then(|v| v.as_array())
                .map(|a| a.iter().filter_map(|x| x.as_i64()).collect())
                .unwrap_or_default();
            let total: i64 = places.iter().sum();
            if total < 100 {
                continue;
            }
            let weighted: i64 = places
                .iter()
                .enumerate()
                .map(|(i, &n)| n * ((i + 1) as i64))
                .sum();
            let avg = (weighted as f64) / (total as f64);
            let item_name = r.get("itemName").and_then(|v| v.as_str()).unwrap_or("");
            if item_name.is_empty() {
                continue;
            }
            items.push(UnifiedItem {
                id: item_name.to_string(),
                name: clean_meta_name(item_name),
                source: "MetaTFT".to_string(),
                rank: tier_from_avg_place(avg),
                avg_place: Some((avg * 100.0).round() / 100.0),
                games: Some(total),
                ..Default::default()
            });
        }
    }
    items.sort_by(|a, b| {
        a.avg_place
            .unwrap_or(9.0)
            .partial_cmp(&b.avg_place.unwrap_or(9.0))
            .unwrap_or(std::cmp::Ordering::Equal)
    });
    items.truncate(120);

    let mut augments = Vec::new();
    let rank_labels = ["S", "A", "B", "C", "D"];
    if let Some(tier_lists) = augs_data
        .as_ref()
        .and_then(|v| v.pointer("/content/content/tierList"))
        .and_then(|v| v.as_array())
    {
        for (idx, group) in tier_lists.iter().enumerate() {
            let rank = rank_labels.get(idx).copied().unwrap_or("C").to_string();
            if let Some(content) = group.get("content").and_then(|v| v.as_array()) {
                for entry in content {
                    let Some(id) = entry.get("id").and_then(|v| v.as_str()) else {
                        continue;
                    };
                    if id.is_empty() {
                        continue;
                    }
                    augments.push(UnifiedAugment {
                        id: id.to_string(),
                        name: clean_meta_name(id),
                        source: "MetaTFT".to_string(),
                        rank: rank.clone(),
                        augment_tier: "all".to_string(),
                        ..Default::default()
                    });
                }
            }
        }
    }

    // Aggregate top 3-item builds per champion across all clusters
    #[derive(Clone)]
    struct ComboAcc {
        items: Vec<String>,
        avg: f64,
        count: i64,
    }
    let mut unit_build_map: HashMap<String, HashMap<String, ComboAcc>> = HashMap::new();
    if let Some(cb_results) = comp_builds_data.get("results").and_then(|v| v.as_object()) {
        for cluster_obj in cb_results.values() {
            let Some(list) = cluster_obj.get("builds").and_then(|v| v.as_array()) else {
                continue;
            };
            for b in list {
                let Some(unit_raw) = b.get("unit").and_then(|v| v.as_str()) else {
                    continue;
                };
                let Some(build_names) = b.get("buildName").and_then(|v| v.as_array()) else {
                    continue;
                };
                if build_names.len() != 3 {
                    continue;
                }
                let unit_name = clean_meta_name(unit_raw);
                let count = b.get("count").and_then(|v| v.as_i64()).unwrap_or(0);
                let avg = b.get("avg").and_then(|v| v.as_f64()).unwrap_or(0.0);
                if unit_name.is_empty() || count <= 0 || avg <= 0.0 {
                    continue;
                }
                let clean_items: Vec<String> = build_names
                    .iter()
                    .filter_map(|x| x.as_str().map(clean_meta_name))
                    .collect();
                let mut sorted_key = clean_items.clone();
                sorted_key.sort();
                let combo_key = sorted_key.join("|");

                let combos = unit_build_map.entry(unit_name).or_default();
                if let Some(prev) = combos.get_mut(&combo_key) {
                    let total = prev.count + count;
                    prev.avg = (prev.avg * (prev.count as f64) + avg * (count as f64)) / (total as f64);
                    prev.count = total;
                } else {
                    combos.insert(combo_key, ComboAcc { items: clean_items, avg, count });
                }
            }
        }
    }

    let mut unit_top_builds = HashMap::new();
    for (unit_name, combos) in unit_build_map {
        let mut arr: Vec<ComboAcc> = combos.into_values().collect();
        arr.sort_by(|a, b| {
            let a_ok = if a.count >= 25 { 0 } else { 1 };
            let b_ok = if b.count >= 25 { 0 } else { 1 };
            a_ok.cmp(&b_ok)
                .then_with(|| a.avg.partial_cmp(&b.avg).unwrap_or(std::cmp::Ordering::Equal))
        });
        let top3: Vec<UnitTopBuild> = arr
            .into_iter()
            .take(3)
            .map(|x| UnitTopBuild {
                champion: unit_name.clone(),
                avg: (x.avg * 100.0).round() / 100.0,
                count: x.count,
                items: x
                    .items
                    .into_iter()
                    .map(|it| ItemIconRef { name: it, image_url: None })
                    .collect(),
            })
            .collect();
        if !top3.is_empty() {
            unit_top_builds.insert(unit_name, top3);
        }
    }

    let mut augment_refs: HashMap<String, AugmentLookupRef> = HashMap::new();
    let mut mt_en_by_api: HashMap<String, String> = HashMap::new();
    let lookup_en = lookup_en_res.ok();
    let lookup_vi = lookup_vi_res.ok();
    if let Some(arr) = lookup_en
        .as_ref()
        .and_then(|v| v.get("augments"))
        .and_then(|v| v.as_array())
    {
        for ea in arr {
            if let (Some(api), Some(name)) = (
                ea.get("apiName").and_then(|v| v.as_str()),
                ea.get("name").and_then(|v| v.as_str()),
            ) {
                mt_en_by_api.insert(api.to_string(), name.to_string());
            }
        }
    }
    if let Some(arr) = lookup_vi
        .as_ref()
        .and_then(|v| v.get("augments"))
        .and_then(|v| v.as_array())
    {
        for va in arr {
            let Some(api) = va.get("apiName").and_then(|v| v.as_str()) else { continue };
            let Some(name) = va.get("name").and_then(|v| v.as_str()) else { continue };
            if api.is_empty() || name.is_empty() {
                continue;
            }
            let en_name = mt_en_by_api
                .get(api)
                .cloned()
                .unwrap_or_else(|| name.to_string());
            let icon_name = va.get("icon").and_then(|v| v.as_str()).unwrap_or("").trim();
            let image_url = if !icon_name.is_empty() {
                format!(
                    "https://cdn.metatft.com/file/metatft/augments/{}.png",
                    icon_name.to_ascii_lowercase()
                )
            } else {
                String::new()
            };
            let raw_desc = va.get("desc").and_then(|v| v.as_str()).unwrap_or("");
            let desc = if raw_desc.to_ascii_lowercase().contains("<tftcurvetable") {
                String::new()
            } else {
                clean_tft_description(raw_desc)
            };
            let entry = AugmentLookupRef {
                api_name: api.to_string(),
                name: name.to_string(),
                en_name: en_name.clone(),
                image_url,
                desc,
                tier: String::new(),
            };
            augment_refs.insert(api.to_string(), entry.clone());
            augment_refs.insert(normalize_lookup_key(api), entry.clone());
            augment_refs.insert(normalize_lookup_key(name), entry.clone());
            augment_refs.insert(normalize_lookup_key(&en_name), entry);
        }
    }

    static RE_SUMMON: OnceLock<Regex> = OnceLock::new();
    let re_summon = RE_SUMMON.get_or_init(|| {
        Regex::new(r"(?i)(_Accordian|_Banjo|_Drum|_RiftHerald|_Trumpet|_Bongos|_Maracas|_Panflute|_Rainstick|_Steeldrum|_Ukelele|_Ghoul|_Maiden|_Fan|_Idol|TrainingDummy|DA_Golem)").unwrap()
    });
    let mut planner_codes: HashMap<String, String> = HashMap::new();
    let unit_arr = lookup_vi
        .as_ref()
        .and_then(|v| v.get("units"))
        .and_then(|v| v.as_array())
        .filter(|a| !a.is_empty())
        .or_else(|| {
            lookup_en
                .as_ref()
                .and_then(|v| v.get("units"))
                .and_then(|v| v.as_array())
        });
    if let Some(arr) = unit_arr {
        for u in arr {
            let api = u.get("apiName").and_then(|v| v.as_str()).unwrap_or("").trim();
            let raw_code = u.get("code").and_then(|v| v.as_str()).unwrap_or("").trim().to_ascii_lowercase();
            if api.is_empty() || raw_code.len() != 3 || !raw_code.chars().all(|c| c.is_ascii_hexdigit()) {
                continue;
            }
            if re_summon.is_match(api) {
                continue;
            }
            let lower_api = api.to_ascii_lowercase();
            let is_akali_td = lower_api.contains("akali") && lower_api.contains("truedamage");
            planner_codes.insert(api.to_string(), raw_code.clone());
            planner_codes.insert(normalize_lookup_key(api), raw_code.clone());
            let clean_k = normalize_lookup_key(&clean_meta_name(api));
            if !clean_k.is_empty() {
                planner_codes.insert(clean_k, raw_code.clone());
            }
            if let Some(n) = u.get("name").and_then(|v| v.as_str()) {
                let nk = normalize_lookup_key(n);
                if !nk.is_empty() && (!is_akali_td || !planner_codes.contains_key(&nk)) {
                    planner_codes.insert(nk, raw_code.clone());
                }
            }
            if let Some(en) = u.get("en_name").and_then(|v| v.as_str()) {
                let ek = normalize_lookup_key(en);
                if !ek.is_empty() && (!is_akali_td || !planner_codes.contains_key(&ek)) {
                    planner_codes.insert(ek, raw_code.clone());
                }
            }
        }
    }
    if let Some(kda) = planner_codes.get("akalikda").cloned() {
        planner_codes.insert("akali".to_string(), kda);
    }

    Ok(RawSourceResult {
        source: "MetaTFT".to_string(),
        ok: true,
        fetched_at: Utc::now().to_rfc3339(),
        patch: live_set,
        comps,
        augments,
        items,
        unit_top_builds,
        refs: Some(SourceRefs {
            augments: augment_refs,
            planner_codes,
            ..Default::default()
        }),
        catalog: None,
    })
}

pub async fn fetch_meta_tft_comp_details(
    client: &reqwest::Client,
    cluster: &str,
    cluster_group: Option<&str>,
) -> Result<Value, String> {
    let safe_cluster = cluster.trim();
    if safe_cluster.is_empty() {
        return Err("Missing cluster id".to_string());
    }
    let mut url = format!("{}/tft-comps-api/comp_details?comp={}", HC_BASE, safe_cluster);
    if let Some(grp) = cluster_group.map(|s| s.trim()).filter(|s| !s.is_empty()) {
        url.push_str(&format!("&cluster_id={}", grp));
    }
    let data = fetch_json(client, &url).await?;
    let r = data.get("results").cloned().unwrap_or(Value::Null);

    let parse_unit = |raw_id: &str| {
        serde_json::json!({
            "id": raw_id,
            "name": clean_meta_name(raw_id),
        })
    };

    let mut early_options = Vec::new();
    if let Some(raw_early) = r.get("early_options").and_then(|v| v.as_object()) {
        for lvl_key in ["4", "5", "6", "7"] {
            if let Some(arr) = raw_early.get(lvl_key).and_then(|v| v.as_array()) {
                let mut sorted: Vec<&Value> = arr.iter().collect();
                sorted.sort_by(|a, b| {
                    let wa = a.get("win").and_then(|v| v.as_f64()).unwrap_or(0.0);
                    let wb = b.get("win").and_then(|v| v.as_f64()).unwrap_or(0.0);
                    wb.partial_cmp(&wa).unwrap_or(std::cmp::Ordering::Equal).then_with(|| {
                        let ca = a.get("count").and_then(|v| v.as_i64()).unwrap_or(0);
                        let cb = b.get("count").and_then(|v| v.as_i64()).unwrap_or(0);
                        cb.cmp(&ca)
                    })
                });
                if let Some(row) = sorted.first() {
                    let units: Vec<Value> = row
                        .get("unit_list")
                        .and_then(|v| v.as_str())
                        .unwrap_or("")
                        .split('&')
                        .map(|s| s.trim())
                        .filter(|s| !s.is_empty())
                        .map(&parse_unit)
                        .collect();
                    let lvl = row
                        .get("level")
                        .and_then(|v| v.as_i64())
                        .unwrap_or_else(|| lvl_key.parse::<i64>().unwrap_or(4));
                    let count = row.get("count").and_then(|v| v.as_i64()).unwrap_or(0);
                    let avg = row.get("avg").and_then(|v| v.as_f64()).unwrap_or(0.0);
                    let win = row.get("win").and_then(|v| v.as_f64()).unwrap_or(0.0) * 100.0;
                    early_options.push(serde_json::json!({
                        "level": lvl,
                        "units": units,
                        "count": count,
                        "avg": (avg * 100.0).round() / 100.0,
                        "winRate": (win * 10.0).round() / 10.0,
                    }));
                }
            }
        }
    }

    let overall_count = r
        .pointer("/overall/count")
        .or_else(|| r.pointer("/placements/count"))
        .and_then(|v| v.as_i64())
        .unwrap_or(0);
    let overall_avg = r
        .pointer("/overall/avg")
        .or_else(|| r.pointer("/placements/avg"))
        .and_then(|v| v.as_f64())
        .unwrap_or(0.0);
    let overall_avg_r = (overall_avg * 100.0).round() / 100.0;

    let mut level_options = serde_json::Map::new();
    let mut level_shares = serde_json::Map::new();
    let mut final_share_by_lvl: HashMap<String, f64> = HashMap::new();
    if let Some(fl_arr) = r.get("final_levels").and_then(|v| v.as_array()) {
        let total_final: i64 = fl_arr
            .iter()
            .map(|lv| lv.get("count").and_then(|v| v.as_i64()).unwrap_or(0))
            .sum();
        if total_final > 0 {
            for lv in fl_arr {
                let lvl_k = lv
                    .get("level")
                    .and_then(|v| v.as_str().map(|s| s.to_string()).or_else(|| v.as_i64().map(|n| n.to_string())))
                    .unwrap_or_default();
                let cnt = lv.get("count").and_then(|v| v.as_i64()).unwrap_or(0);
                if !lvl_k.is_empty() {
                    final_share_by_lvl.insert(
                        lvl_k,
                        (((cnt as f64) / (total_final as f64)) * 1000.0).round() / 10.0,
                    );
                }
            }
        }
    }

    if let Some(raw_opts) = r.get("options").and_then(|v| v.as_object()) {
        let mut counts_by_lvl: HashMap<&str, i64> = HashMap::new();
        let mut total_opt_games: i64 = 0;
        for lvl_key in ["7", "8", "9", "10"] {
            let sum: i64 = raw_opts
                .get(lvl_key)
                .and_then(|v| v.as_array())
                .map(|arr| {
                    arr.iter()
                        .map(|o| o.get("count").and_then(|v| v.as_i64()).unwrap_or(0))
                        .sum()
                })
                .unwrap_or(0);
            counts_by_lvl.insert(lvl_key, sum);
            total_opt_games += sum;
        }
        for lvl_key in ["7", "8", "9", "10"] {
            let lvl_sum = *counts_by_lvl.get(lvl_key).unwrap_or(&0);
            let share = final_share_by_lvl.get(lvl_key).copied().unwrap_or_else(|| {
                if total_opt_games > 0 {
                    (((lvl_sum as f64) / (total_opt_games as f64)) * 1000.0).round() / 10.0
                } else {
                    0.0
                }
            });
            level_shares.insert(lvl_key.to_string(), serde_json::json!(share));
            let rows: Vec<Value> = raw_opts
                .get(lvl_key)
                .and_then(|v| v.as_array())
                .map(|arr| {
                    arr.iter()
                        .take(20)
                        .map(|o| {
                            let units: Vec<Value> = o
                                .get("units_list")
                                .and_then(|v| v.as_str())
                                .unwrap_or("")
                                .split('&')
                                .map(|s| s.trim())
                                .filter(|s| !s.is_empty())
                                .map(&parse_unit)
                                .collect();
                            let traits: Vec<String> = o
                                .get("traits_list")
                                .and_then(|v| v.as_str())
                                .unwrap_or("")
                                .split('&')
                                .map(|s| s.trim())
                                .filter(|s| !s.is_empty())
                                .map(parse_raw_meta_trait)
                                .collect();
                            let count = o.get("count").and_then(|v| v.as_i64()).unwrap_or(0);
                            let avg = o.get("avg").and_then(|v| v.as_f64()).unwrap_or(0.0);
                            let play_rate = if lvl_sum > 0 {
                                (((count as f64) / (lvl_sum as f64)) * 1000.0).round() / 10.0
                            } else {
                                0.0
                            };
                            serde_json::json!({
                                "units": units,
                                "traits": traits,
                                "count": count,
                                "avg": (avg * 100.0).round() / 100.0,
                                "playRate": play_rate,
                            })
                        })
                        .collect()
                })
                .unwrap_or_default();
            level_options.insert(lvl_key.to_string(), Value::Array(rows));
        }
    }

    let levels: Vec<Value> = r
        .get("levels")
        .and_then(|v| v.as_array())
        .map(|arr| {
            arr.iter()
                .filter_map(|lv| {
                    let level = lv.get("level").and_then(|v| v.as_i64()).unwrap_or(0);
                    if !(4..=10).contains(&level) {
                        return None;
                    }
                    Some(serde_json::json!({
                        "level": level,
                        "stage": lv.get("stage").and_then(|v| v.as_str()).unwrap_or(""),
                        "round": lv.get("round").and_then(|v| v.as_str()).unwrap_or(""),
                        "count": lv.get("count").and_then(|v| v.as_i64()).unwrap_or(0),
                    }))
                })
                .collect()
        })
        .unwrap_or_default();

    let mut rerolls = serde_json::Map::new();
    if let Some(rr_obj) = r.get("rerolls").and_then(|v| v.as_object()) {
        for (k, v) in rr_obj {
            let m = v.get("matches").and_then(|x| x.as_i64()).unwrap_or(0);
            let rr = v.get("rerolls").and_then(|x| x.as_f64()).unwrap_or(0.0);
            if m > 0 && rr >= 0.0 {
                rerolls.insert(k.clone(), serde_json::json!(((rr / (m as f64)) * 10.0).round() / 10.0));
            }
        }
    }

    let mut positioning = Vec::new();
    if let Some(pos_units) = r.pointer("/positioning/units").and_then(|v| v.as_object()) {
        let mut entries: Vec<(&String, &Value)> = pos_units.iter().collect();
        entries.sort_by(|a, b| {
            let ca = a.1.pointer("/positions/0/count").and_then(|v| v.as_i64()).unwrap_or(0);
            let cb = b.1.pointer("/positions/0/count").and_then(|v| v.as_i64()).unwrap_or(0);
            cb.cmp(&ca)
        });
        let mut occupied: HashSet<(i32, i32)> = HashSet::new();
        for (unit_id, info) in entries {
            let Some(positions) = info.get("positions").and_then(|v| v.as_array()) else {
                continue;
            };
            for p in positions {
                let cell_str = p.get("cell").and_then(|v| v.as_str()).unwrap_or("");
                let Ok(num) = cell_str.trim_start_matches("cell_").parse::<i32>() else {
                    continue;
                };
                if !(1..=28).contains(&num) {
                    continue;
                }
                let row = 3 - ((num - 1) / 7);
                let col = (num - 1) % 7;
                if occupied.insert((row, col)) {
                    positioning.push(serde_json::json!({
                        "unit": clean_meta_name(unit_id),
                        "row": row,
                        "col": col,
                        "count": p.get("count").and_then(|v| v.as_i64()).unwrap_or(0),
                    }));
                    break;
                }
            }
        }
    }

    let first_carousel: Vec<Value> = r
        .get("first_carousel")
        .and_then(|v| v.as_array())
        .map(|arr| {
            arr.iter()
                .take(8)
                .map(|c| {
                    let raw = c
                        .get("item")
                        .or_else(|| c.get("name"))
                        .and_then(|v| v.as_str())
                        .or_else(|| c.as_str())
                        .unwrap_or("");
                    serde_json::json!({
                        "name": clean_meta_name(raw),
                        "imageUrl": "",
                    })
                })
                .collect()
        })
        .unwrap_or_default();

    let mut raw_unit_stats = r
        .get("unit_stats")
        .and_then(|v| v.as_array())
        .cloned()
        .unwrap_or_default();
    raw_unit_stats.sort_by(|a, b| {
        let pa = a.get("pcnt").and_then(|v| v.as_f64()).unwrap_or(0.0);
        let pb = b.get("pcnt").and_then(|v| v.as_f64()).unwrap_or(0.0);
        pb.partial_cmp(&pa).unwrap_or(std::cmp::Ordering::Equal)
    });
    let unit_stats: Vec<Value> = raw_unit_stats
        .into_iter()
        .take(18)
        .map(|u| {
            let uid = u.get("unit").and_then(|v| v.as_str()).unwrap_or("");
            let mut tiers: Vec<Value> = u
                .get("tiers")
                .and_then(|v| v.as_array())
                .cloned()
                .unwrap_or_default();
            tiers.sort_by(|a, b| {
                b.get("tier")
                    .and_then(|v| v.as_i64())
                    .unwrap_or(1)
                    .cmp(&a.get("tier").and_then(|v| v.as_i64()).unwrap_or(1))
            });
            let tiers_out: Vec<Value> = tiers
                .into_iter()
                .map(|t| {
                    serde_json::json!({
                        "tier": t.get("tier").and_then(|v| v.as_i64()).unwrap_or(1),
                        "avg": (t.get("avg").and_then(|v| v.as_f64()).unwrap_or(0.0) * 100.0).round() / 100.0,
                        "count": t.get("count").and_then(|v| v.as_i64()).unwrap_or(0),
                        "pcnt": (t.get("pcnt").and_then(|v| v.as_f64()).unwrap_or(0.0) * 1000.0).round() / 10.0,
                    })
                })
                .collect();
            let mut nis: Vec<Value> = u
                .get("num_items")
                .and_then(|v| v.as_array())
                .cloned()
                .unwrap_or_default();
            nis.sort_by(|a, b| {
                b.get("num_items")
                    .and_then(|v| v.as_i64())
                    .unwrap_or(0)
                    .cmp(&a.get("num_items").and_then(|v| v.as_i64()).unwrap_or(0))
            });
            let nis_out: Vec<Value> = nis
                .into_iter()
                .map(|ni| {
                    serde_json::json!({
                        "numItems": ni.get("num_items").and_then(|v| v.as_i64()).unwrap_or(0),
                        "avg": (ni.get("avg").and_then(|v| v.as_f64()).unwrap_or(0.0) * 100.0).round() / 100.0,
                        "count": ni.get("count").and_then(|v| v.as_i64()).unwrap_or(0),
                        "pcnt": (ni.get("pcnt").and_then(|v| v.as_f64()).unwrap_or(0.0) * 1000.0).round() / 10.0,
                    })
                })
                .collect();
            serde_json::json!({
                "id": uid,
                "name": clean_meta_name(uid),
                "count": u.get("count").and_then(|v| v.as_i64()).unwrap_or(0),
                "avg": (u.get("avg").and_then(|v| v.as_f64()).unwrap_or(0.0) * 100.0).round() / 100.0,
                "pcnt": (u.get("pcnt").and_then(|v| v.as_f64()).unwrap_or(0.0) * 1000.0).round() / 10.0,
                "tiers": tiers_out,
                "numItems": nis_out,
            })
        })
        .collect();

    let mut raw_item_stats = r
        .get("itemNames")
        .and_then(|v| v.as_array())
        .cloned()
        .unwrap_or_default();
    raw_item_stats.sort_by(|a, b| {
        let pa = a.get("pcnt").and_then(|v| v.as_f64()).unwrap_or(0.0);
        let pb = b.get("pcnt").and_then(|v| v.as_f64()).unwrap_or(0.0);
        pb.partial_cmp(&pa).unwrap_or(std::cmp::Ordering::Equal)
    });
    let item_stats: Vec<Value> = raw_item_stats
        .into_iter()
        .take(30)
        .map(|it| {
            let iid = it.get("itemNames").and_then(|v| v.as_str()).unwrap_or("");
            let holders: Vec<Value> = it
                .get("units")
                .and_then(|v| v.as_array())
                .map(|arr| {
                    arr.iter()
                        .take(8)
                        .map(|u| {
                            let uid = u.get("units").and_then(|v| v.as_str()).unwrap_or("");
                            serde_json::json!({
                                "id": uid,
                                "name": clean_meta_name(uid),
                                "count": u.get("count").and_then(|v| v.as_i64()).unwrap_or(0),
                                "avg": (u.get("avg").and_then(|v| v.as_f64()).unwrap_or(0.0) * 100.0).round() / 100.0,
                                "placeChange": (u.get("place_change").and_then(|v| v.as_f64()).unwrap_or(0.0) * 100.0).round() / 100.0,
                                "unitPick": (u.get("unit_pick").and_then(|v| v.as_f64()).unwrap_or(0.0) * 1000.0).round() / 10.0,
                                "itemPick": (u.get("item_pick").and_then(|v| v.as_f64()).unwrap_or(0.0) * 1000.0).round() / 10.0,
                            })
                        })
                        .collect()
                })
                .unwrap_or_default();
            serde_json::json!({
                "id": iid,
                "name": clean_meta_name(iid),
                "count": it.get("count").and_then(|v| v.as_i64()).unwrap_or(0),
                "avg": (it.get("avg").and_then(|v| v.as_f64()).unwrap_or(0.0) * 100.0).round() / 100.0,
                "pcnt": (it.get("pcnt").and_then(|v| v.as_f64()).unwrap_or(0.0) * 1000.0).round() / 10.0,
                "units": holders,
            })
        })
        .collect();

    let mut raw_builds = r
        .get("builds")
        .and_then(|v| v.as_array())
        .cloned()
        .unwrap_or_default();
    raw_builds.sort_by(|a, b| {
        b.get("count")
            .and_then(|v| v.as_i64())
            .unwrap_or(0)
            .cmp(&a.get("count").and_then(|v| v.as_i64()).unwrap_or(0))
    });
    let builds: Vec<Value> = raw_builds
        .into_iter()
        .take(25)
        .map(|b| {
            let uid = b.get("unit").and_then(|v| v.as_str()).unwrap_or("");
            let b_cnt = b.get("count").and_then(|v| v.as_i64()).unwrap_or(0);
            let b_items: Vec<Value> = b
                .get("buildName")
                .and_then(|v| v.as_array())
                .map(|arr| {
                    arr.iter()
                        .filter_map(|x| x.as_str())
                        .map(|s| serde_json::json!({ "id": s, "name": clean_meta_name(s), "imageUrl": "" }))
                        .collect()
                })
                .unwrap_or_default();
            let play_rate = if overall_count > 0 {
                (((b_cnt as f64) / (overall_count as f64)) * 1000.0).round() / 10.0
            } else {
                0.0
            };
            serde_json::json!({
                "unitId": uid,
                "unitName": clean_meta_name(uid),
                "items": b_items,
                "count": b_cnt,
                "avg": (b.get("avg").and_then(|v| v.as_f64()).unwrap_or(0.0) * 100.0).round() / 100.0,
                "placeChange": (b.get("place_change").and_then(|v| v.as_f64()).unwrap_or(0.0) * 100.0).round() / 100.0,
                "playRate": play_rate,
            })
        })
        .collect();

    let mut raw_trait_stats = r
        .get("traits")
        .and_then(|v| v.as_array())
        .cloned()
        .unwrap_or_default();
    raw_trait_stats.sort_by(|a, b| {
        b.get("count")
            .and_then(|v| v.as_i64())
            .unwrap_or(0)
            .cmp(&a.get("count").and_then(|v| v.as_i64()).unwrap_or(0))
    });
    let trait_stats: Vec<Value> = raw_trait_stats
        .into_iter()
        .take(18)
        .map(|t| {
            let tid = t.get("trait").and_then(|v| v.as_str()).unwrap_or("");
            let cnt = t.get("count").and_then(|v| v.as_i64()).unwrap_or(0);
            let psum = t.get("place_sum").and_then(|v| v.as_f64()).unwrap_or(0.0);
            let avg = if cnt > 0 { ((psum / (cnt as f64)) * 100.0).round() / 100.0 } else { 0.0 };
            let pcnt = if overall_count > 0 {
                (((cnt as f64) / (overall_count as f64)) * 1000.0).round() / 10.0
            } else {
                0.0
            };
            let mut lvs: Vec<Value> = t
                .get("levels")
                .and_then(|v| v.as_array())
                .cloned()
                .unwrap_or_default();
            lvs.sort_by(|a, b| {
                a.get("level")
                    .and_then(|v| v.as_i64())
                    .unwrap_or(1)
                    .cmp(&b.get("level").and_then(|v| v.as_i64()).unwrap_or(1))
            });
            let lvs_out: Vec<Value> = lvs
                .into_iter()
                .map(|lv| {
                    let lcnt = lv.get("count").and_then(|v| v.as_i64()).unwrap_or(0);
                    let lpcnt = if overall_count > 0 {
                        (((lcnt as f64) / (overall_count as f64)) * 1000.0).round() / 10.0
                    } else {
                        0.0
                    };
                    serde_json::json!({
                        "level": lv.get("level").and_then(|v| v.as_i64()).unwrap_or(1),
                        "count": lcnt,
                        "avg": (lv.get("avg").and_then(|v| v.as_f64()).unwrap_or(0.0) * 100.0).round() / 100.0,
                        "pcnt": lpcnt,
                    })
                })
                .collect();
            serde_json::json!({
                "id": tid,
                "name": clean_meta_name(tid),
                "count": cnt,
                "avg": avg,
                "pcnt": pcnt,
                "levels": lvs_out,
            })
        })
        .collect();

    let mut player_counts_vec: Vec<(i64, i64)> = r
        .get("players")
        .and_then(|v| v.as_object())
        .map(|obj| {
            obj.iter()
                .filter_map(|(k, v)| {
                    let p = k.parse::<f64>().ok()?.round() as i64;
                    if (0..=4).contains(&p) {
                        Some((p, v.as_i64().unwrap_or(0)))
                    } else {
                        None
                    }
                })
                .collect()
        })
        .unwrap_or_default();
    player_counts_vec.sort_by_key(|x| x.0);
    let total_p_obs: i64 = player_counts_vec.iter().map(|x| x.1).sum();
    let player_counts: Vec<Value> = player_counts_vec
        .into_iter()
        .map(|(p, c)| {
            let pcnt = if total_p_obs > 0 {
                (((c as f64) / (total_p_obs as f64)) * 1000.0).round() / 10.0
            } else {
                0.0
            };
            serde_json::json!({ "players": p, "count": c, "pcnt": pcnt })
        })
        .collect();

    let trends: Vec<Value> = r
        .get("trends")
        .and_then(|v| v.as_array())
        .map(|arr| {
            arr.iter()
                .map(|tr| {
                    let day: String = tr.get("day").and_then(|v| v.as_str()).unwrap_or("").chars().take(10).collect();
                    serde_json::json!({
                        "day": day,
                        "count": tr.get("count").and_then(|v| v.as_i64()).unwrap_or(0),
                        "avg": (tr.get("avg").and_then(|v| v.as_f64()).unwrap_or(0.0) * 100.0).round() / 100.0,
                        "pick": (tr.get("pick").and_then(|v| v.as_f64()).unwrap_or(0.0) * 800.0).round() / 100.0,
                    })
                })
                .collect()
        })
        .unwrap_or_default();

    let mut raw_ranks: Vec<Value> = r
        .get("ranks")
        .and_then(|v| v.as_array())
        .map(|arr| {
            arr.iter()
                .filter(|rk| {
                    rk.get("rank").and_then(|v| v.as_str()) != Some("RANKUNKNOWN")
                        && rk.get("rank_sort").and_then(|v| v.as_i64()).unwrap_or(-1) >= 0
                })
                .cloned()
                .collect()
        })
        .unwrap_or_default();
    raw_ranks.sort_by_key(|rk| rk.get("rank_sort").and_then(|v| v.as_i64()).unwrap_or(0));
    let ranks: Vec<Value> = raw_ranks
        .into_iter()
        .map(|rk| {
            serde_json::json!({
                "rank": rk.get("rank").and_then(|v| v.as_str()).unwrap_or(""),
                "count": rk.get("count").and_then(|v| v.as_i64()).unwrap_or(0),
                "avg": (rk.get("avg").and_then(|v| v.as_f64()).unwrap_or(0.0) * 100.0).round() / 100.0,
                "pick": (rk.get("pick").and_then(|v| v.as_f64()).unwrap_or(0.0) * 800.0).round() / 100.0,
            })
        })
        .collect();

    let pro_guide = r.pointer("/proComps/content").and_then(|pc_root| {
        if !pc_root.is_object() {
            return None;
        }
        let title = pc_root.pointer("/metadata/title").and_then(|v| v.as_str()).unwrap_or("");
        let author = pc_root.pointer("/author/riotid").and_then(|v| v.as_str()).unwrap_or("");
        let notes: Vec<String> = pc_root
            .pointer("/content/notes")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .lines()
            .map(|l| l.trim().trim_start_matches('-').trim().to_string())
            .filter(|s| !s.is_empty())
            .collect();
        let aug_tiers: Vec<Value> = pc_root
            .pointer("/content/variations")
            .and_then(|v| v.as_array())
            .and_then(|vars| {
                vars.iter()
                    .find(|v| v.get("type").and_then(|x| x.as_str()) == Some("tierlist") && v.get("tiers").is_some())
            })
            .and_then(|v| v.get("tiers"))
            .and_then(|v| v.as_array())
            .map(|tiers| {
                tiers
                    .iter()
                    .map(|t| {
                        let tier = t.get("label").and_then(|v| v.as_str()).unwrap_or("S").to_uppercase();
                        let augs: Vec<Value> = t
                            .get("content")
                            .and_then(|v| v.as_array())
                            .map(|arr| {
                                arr.iter()
                                    .filter_map(|a| {
                                        let id = a.get("apiName").and_then(|v| v.as_str())?;
                                        if id.is_empty() { return None; }
                                        Some(serde_json::json!({ "id": id, "name": clean_meta_name(id) }))
                                    })
                                    .collect()
                            })
                            .unwrap_or_default();
                        serde_json::json!({ "tier": tier, "augments": augs })
                    })
                    .collect()
            })
            .unwrap_or_default();
        Some(serde_json::json!({
            "title": title,
            "author": author,
            "notes": notes,
            "augmentTiers": aug_tiers,
        }))
    });

    let raw_counters = r.get("counters").and_then(|v| v.as_array()).cloned().unwrap_or_default();
    let mut fav: Vec<&Value> = raw_counters
        .iter()
        .filter(|x| x.get("place_change").and_then(|v| v.as_f64()).unwrap_or(0.0) < 0.0)
        .collect();
    fav.sort_by(|a, b| {
        a.get("place_change")
            .and_then(|v| v.as_f64())
            .unwrap_or(0.0)
            .partial_cmp(&b.get("place_change").and_then(|v| v.as_f64()).unwrap_or(0.0))
            .unwrap_or(std::cmp::Ordering::Equal)
    });
    let mut unfav: Vec<&Value> = raw_counters
        .iter()
        .filter(|x| x.get("place_change").and_then(|v| v.as_f64()).unwrap_or(0.0) > 0.0)
        .collect();
    unfav.sort_by(|a, b| {
        b.get("place_change")
            .and_then(|v| v.as_f64())
            .unwrap_or(0.0)
            .partial_cmp(&a.get("place_change").and_then(|v| v.as_f64()).unwrap_or(0.0))
            .unwrap_or(std::cmp::Ordering::Equal)
    });
    let to_counter = |x: &Value| {
        let ag = x
            .get("against")
            .and_then(|v| v.as_str().map(|s| s.to_string()).or_else(|| v.as_i64().map(|n| n.to_string())))
            .unwrap_or_default();
        serde_json::json!({
            "clusterId": ag,
            "compName": "",
            "units": [],
            "similarity": (x.get("similarity").and_then(|v| v.as_f64()).unwrap_or(0.0) * 100.0).round() as i64,
            "placeChange": (x.get("place_change").and_then(|v| v.as_f64()).unwrap_or(0.0) * 100.0).round() / 100.0,
        })
    };
    let counters = serde_json::json!({
        "favorable": fav.into_iter().take(10).map(to_counter).collect::<Vec<_>>(),
        "unfavorable": unfav.into_iter().take(10).map(to_counter).collect::<Vec<_>>(),
    });

    Ok(serde_json::json!({
        "cluster": safe_cluster,
        "overallCount": overall_count,
        "overallAvg": overall_avg_r,
        "earlyOptions": early_options,
        "levelOptions": level_options,
        "levelShares": level_shares,
        "levels": levels,
        "rerolls": rerolls,
        "positioning": positioning,
        "augments": [],
        "firstCarousel": first_carousel,
        "unitStats": unit_stats,
        "itemStats": item_stats,
        "builds": builds,
        "traitStats": trait_stats,
        "playerCounts": player_counts,
        "trends": trends,
        "ranks": ranks,
        "proGuide": pro_guide,
        "counters": counters,
    }))
}

fn percent_encode_uri(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    for b in s.as_bytes() {
        if b.is_ascii_alphanumeric() || matches!(*b, b'-' | b'_' | b'.' | b'~') {
            out.push(*b as char);
        } else {
            out.push_str(&format!("%{:02X}", b));
        }
    }
    out
}

pub async fn lookup_profile_by_riot_id(
    client: &reqwest::Client,
    region: &str,
    game_name: &str,
    tag_line: &str,
) -> Result<Value, String> {
    let reg = if region.trim().is_empty() { "VN2" } else { region.trim() }.to_uppercase();
    let name = game_name.trim();
    let tag = tag_line.trim();
    if name.is_empty() || tag.is_empty() {
        return Err("Missing gameName or tagLine".to_string());
    }
    let url = format!(
        "{}/public/profile/lookup_by_riotid/{}/{}/{}",
        API_BASE,
        percent_encode_uri(&reg),
        percent_encode_uri(name),
        percent_encode_uri(tag)
    );
    let resp = client
        .get(&url)
        .header("User-Agent", "BrickComp/1.0")
        .timeout(Duration::from_secs(12))
        .send()
        .await
        .map_err(|e| e.to_string())?;
    let status = resp.status();
    let text = resp.text().await.map_err(|e| e.to_string())?;
    if !status.is_success() {
        let preview: String = text.chars().take(140).collect();
        return Err(format!("MetaTFT profile HTTP {}: {}", status, preview));
    }
    let mut profile = serde_json::from_str::<Value>(&text).map_err(|e| e.to_string())?;
    let puuid = profile
        .pointer("/summoner/puuid")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .to_string();

    if let Some(matches) = profile.get_mut("matches").and_then(|v| v.as_array_mut()) {
        let mut urls: Vec<(usize, String, i64, i64)> = Vec::new();
        for (idx, m) in matches.iter().enumerate().take(15) {
            if let Some(murl) = m.get("match_data_url").and_then(|v| v.as_str()) {
                if !murl.is_empty() {
                    let placement = m.get("placement").and_then(|v| v.as_i64()).unwrap_or(0);
                    let lvl = m.pointer("/summary/level").and_then(|v| v.as_i64()).unwrap_or(0);
                    urls.push((idx, murl.to_string(), placement, lvl));
                }
            }
        }

        for chunk in urls.chunks(5) {
            let mut set = tokio::task::JoinSet::new();
            for &(idx, ref murl, placement, lvl) in chunk {
                let c = client.clone();
                let u = murl.clone();
                let p_target = puuid.clone();
                set.spawn(async move {
                    let Ok(r) = c
                        .get(&u)
                        .header("User-Agent", "BrickComp/1.0")
                        .timeout(Duration::from_secs(4))
                        .send()
                        .await
                    else {
                        return None;
                    };
                    if !r.status().is_success() {
                        return None;
                    }
                    let Ok(md) = r.json::<Value>().await else {
                        return None;
                    };
                    let parts = md
                        .pointer("/info/participants")
                        .or_else(|| md.get("participants"))
                        .and_then(|v| v.as_array())?;
                    let me = if !p_target.is_empty() {
                        parts.iter().find(|p| p.get("puuid").and_then(|v| v.as_str()) == Some(p_target.as_str()))
                    } else {
                        None
                    }
                    .or_else(|| {
                        parts.iter().find(|p| {
                            p.get("placement").and_then(|v| v.as_i64()).unwrap_or(0) == placement
                                && p.get("level").and_then(|v| v.as_i64()).unwrap_or(0) == lvl
                        })
                    })?;
                    Some((
                        idx,
                        me.get("gold_left").and_then(|v| v.as_i64()),
                        me.get("players_eliminated").and_then(|v| v.as_i64()),
                        me.get("total_damage_to_players").and_then(|v| v.as_i64()),
                        me.get("augments").and_then(|v| v.as_array()).cloned(),
                    ))
                });
            }
            while let Some(res) = set.join_next().await {
                if let Ok(Some((idx, gold, elim, dmg, augs))) = res {
                    if let Some(summary) = matches.get_mut(idx).and_then(|m| m.get_mut("summary")).and_then(|s| s.as_object_mut()) {
                        if let Some(g) = gold {
                            summary.insert("gold_left".to_string(), Value::from(g));
                        }
                        if let Some(e) = elim {
                            summary.insert("players_eliminated".to_string(), Value::from(e));
                        }
                        if let Some(d) = dmg {
                            summary.insert("total_damage_to_players".to_string(), Value::from(d));
                        }
                        if let Some(a) = augs {
                            let cur_empty = summary
                                .get("augments")
                                .and_then(|v| v.as_array())
                                .map(|arr| arr.is_empty())
                                .unwrap_or(true);
                            if cur_empty && !a.is_empty() {
                                summary.insert("augments".to_string(), Value::Array(a));
                            }
                        }
                    }
                }
            }
        }
    }

    Ok(profile)
}
