use chrono::Utc;
use regex::Regex;
use serde_json::Value;
use std::collections::{HashMap, HashSet};
use std::sync::OnceLock;
use std::time::Duration;

use crate::models::{BoardItem, BoardUnit, CarryBuild, CompAugment, UnifiedAugment, UnifiedComp, UnifiedItem};
use crate::sources::{RawSourceResult, SourceRefs};
use crate::vi_translator::{normalize_lookup_key, ChampLookupRef};

const BASE: &str = "https://api.coachingtft.vn";

pub fn to_str(v: &Value) -> String {
    match v {
        Value::Null => String::new(),
        Value::String(s) => s.clone(),
        Value::Number(n) => n.to_string(),
        Value::Bool(b) => b.to_string(),
        Value::Array(arr) => arr
            .iter()
            .map(to_str)
            .filter(|s| !s.is_empty())
            .collect::<Vec<_>>()
            .join(", "),
        Value::Object(map) => {
            for key in ["name", "label", "title", "text", "id"] {
                if let Some(val) = map.get(key) {
                    let s = to_str(val);
                    if !s.is_empty() {
                        return s;
                    }
                }
            }
            String::new()
        }
    }
}

fn abs_image_url(v: &Value) -> String {
    let s = to_str(v);
    if s.is_empty() || s.starts_with("http://") || s.starts_with("https://") {
        return s;
    }
    if s.starts_with('/') {
        return format!("https://coachingtft.vn{}", s);
    }
    s
}

fn strip_tft_prefix(s: &str) -> String {
    static RE: OnceLock<Regex> = OnceLock::new();
    let re = RE.get_or_init(|| Regex::new(r"(?i)^TFT\d*_").unwrap());
    re.replace(s, "").to_string()
}

fn normalize_board(raw_board: &Value, champ_refs: &HashMap<String, ChampLookupRef>) -> Vec<BoardUnit> {
    let mut units = Vec::new();
    let Some(rows) = raw_board.as_array() else {
        return units;
    };
    for (row_idx, row_val) in rows.iter().enumerate() {
        let Some(cols) = row_val.as_array() else {
            continue;
        };
        for (col_idx, cell) in cols.iter().enumerate() {
            if !cell.is_object() {
                continue;
            }
            let cid = to_str(cell.get("championId").or_else(|| cell.get("name")).unwrap_or(&Value::Null));
            let cname = to_str(cell.get("name").or_else(|| cell.get("championId")).unwrap_or(&Value::Null));
            let r_ref = champ_refs
                .get(&cid)
                .or_else(|| champ_refs.get(&normalize_lookup_key(&cid)))
                .or_else(|| champ_refs.get(&normalize_lookup_key(&cname)));

            let img = {
                let direct = abs_image_url(cell.get("imageUrl").unwrap_or(&Value::Null));
                if !direct.is_empty() {
                    Some(direct)
                } else {
                    r_ref.map(|r| r.image_url.clone()).filter(|s| !s.is_empty())
                }
            };
            let cost = cell
                .get("cost")
                .and_then(|v| v.as_i64())
                .map(|v| v as i32)
                .filter(|&v| v > 0)
                .or_else(|| r_ref.map(|r| r.cost))
                .unwrap_or(0);
            let star_level = cell
                .get("starLevel")
                .and_then(|v| v.as_i64())
                .unwrap_or(2) as i32;

            let items = cell
                .get("items")
                .and_then(|v| v.as_array())
                .map(|arr| {
                    arr.iter()
                        .map(|it| {
                            let id = to_str(
                                it.get("itemId")
                                    .or_else(|| it.get("name"))
                                    .unwrap_or(it),
                            );
                            let name = to_str(
                                it.get("name")
                                    .or_else(|| it.get("itemId"))
                                    .unwrap_or(it),
                            );
                            let image_url = {
                                let u = abs_image_url(it.get("imageUrl").unwrap_or(&Value::Null));
                                if u.is_empty() { None } else { Some(u) }
                            };
                            BoardItem { id, name, image_url }
                        })
                        .collect()
                })
                .unwrap_or_default();

            units.push(BoardUnit {
                champion_id: cid,
                name: cname,
                star_level,
                cost,
                row: row_idx as i32,
                col: col_idx as i32,
                image_url: img,
                items,
            });
        }
    }
    units
}

fn normalize_carry_builds(raw_priorities: &Value) -> (Vec<CarryBuild>, Vec<String>) {
    let mut carry_builds = Vec::new();
    let mut flat_items = Vec::new();
    let mut seen = HashSet::new();

    let Some(arr) = raw_priorities.as_array() else {
        return (carry_builds, flat_items);
    };

    for entry in arr {
        if let Some(s) = entry.as_str() {
            if !s.is_empty() && seen.insert(s.to_string()) {
                flat_items.push(s.to_string());
            }
            continue;
        }
        if entry.is_object() {
            let champ = strip_tft_prefix(&to_str(
                entry
                    .get("champion")
                    .or_else(|| entry.get("name"))
                    .unwrap_or(&Value::Null),
            ));
            let role = to_str(entry.get("role").unwrap_or(&Value::Null));
            let items: Vec<String> = entry
                .get("items")
                .and_then(|v| v.as_array())
                .map(|xs| {
                    xs.iter()
                        .flat_map(|x| {
                            to_str(x)
                                .split('|')
                                .map(|s| s.trim().to_string())
                                .filter(|s| !s.is_empty())
                                .collect::<Vec<_>>()
                        })
                        .collect()
                })
                .unwrap_or_default();
            if !champ.is_empty() || !items.is_empty() {
                carry_builds.push(CarryBuild {
                    champion: if champ.is_empty() { "Carry".to_string() } else { champ },
                    role,
                    items: items.clone(),
                    ..Default::default()
                });
            }
            for it in items {
                if seen.insert(it.clone()) {
                    flat_items.push(it);
                }
            }
        }
    }
    (carry_builds, flat_items)
}

fn normalize_playstyle(comp: &Value) -> String {
    let cat = to_str(comp.get("mainCategory").unwrap_or(&Value::Null)).to_lowercase();
    let lp = to_str(comp.get("levelPlan").unwrap_or(&Value::Null)).trim().to_string();
    if cat.contains("reroll") {
        return if lp.is_empty() { "Reroll".to_string() } else { format!("Reroll ({})", lp) };
    }
    if cat.contains("fast") {
        return if lp.is_empty() { "Fast 8/9".to_string() } else { format!("Fast ({})", lp) };
    }
    if !lp.is_empty() {
        return lp;
    }
    let cat_orig = to_str(comp.get("mainCategory").unwrap_or(&Value::Null));
    if !cat_orig.is_empty() { cat_orig } else { "Chuẩn".to_string() }
}

async fn fetch_json(client: &reqwest::Client, path_url: &str) -> Result<Value, String> {
    let url = format!("{}{}", BASE, path_url);
    let resp = client
        .get(&url)
        .header("User-Agent", "BrickComp/1.0")
        .timeout(Duration::from_secs(15))
        .send()
        .await
        .map_err(|e| format!("CoachingTFT {}: {}", path_url, e))?;
    if !resp.status().is_success() {
        return Err(format!("CoachingTFT {} HTTP {}", path_url, resp.status()));
    }
    resp.json::<Value>()
        .await
        .map_err(|e| format!("CoachingTFT {} JSON: {}", path_url, e))
}

pub async fn fetch_coaching_tft(client: &reqwest::Client) -> Result<RawSourceResult, String> {
    let (comps_res, augs_res, items_res, champs_res) = tokio::join!(
        fetch_json(client, "/api/public/tft/comps?set=19"),
        fetch_json(client, "/api/public/tft/augment-tier-list?set=19"),
        fetch_json(client, "/api/public/tft/item-tier-list?set=19"),
        fetch_json(client, "/api/public/tft/champions?set=19"),
    );

    let comps_raw = comps_res?;
    let augs_raw = augs_res.ok();
    let items_raw = items_res.ok();
    let champs_raw = champs_res.ok();

    let mut champ_refs = HashMap::new();
    if let Some(arr) = champs_raw.as_ref().and_then(|v| v.as_array()) {
        for ch in arr {
            let img = abs_image_url(ch.get("imageUrl").unwrap_or(&Value::Null));
            if img.is_empty() {
                continue;
            }
            let raw_name = to_str(ch.get("name").unwrap_or(&Value::Null));
            let clean = strip_tft_prefix(&raw_name);
            let cost = ch.get("cost").and_then(|v| v.as_i64()).unwrap_or(0) as i32;
            let entry = ChampLookupRef {
                name: clean,
                image_url: img,
                cost,
            };
            if !raw_name.is_empty() {
                champ_refs.insert(raw_name.clone(), entry.clone());
                champ_refs.insert(normalize_lookup_key(&raw_name), entry);
            }
        }
    }

    let comps_list = comps_raw.as_array().cloned().unwrap_or_default();
    let mut comps = Vec::with_capacity(comps_list.len());

    for c in &comps_list {
        let board = normalize_board(c.get("board").unwrap_or(&Value::Null), &champ_refs);
        let (carry_builds, flat_items) =
            normalize_carry_builds(c.get("itemPriorities").unwrap_or(&Value::Null));
        let carries: Vec<String> = if !carry_builds.is_empty() {
            carry_builds.iter().map(|b| b.champion.clone()).take(3).collect()
        } else {
            board
                .iter()
                .filter(|u| !u.items.is_empty())
                .take(3)
                .map(|u| u.name.clone())
                .collect()
        };

        let items: Vec<String> = c
            .get("items")
            .and_then(|v| v.as_array())
            .map(|a| a.iter().map(to_str).filter(|s| !s.is_empty()).collect())
            .unwrap_or_default();
        let item_priorities = if !flat_items.is_empty() {
            flat_items
        } else {
            items.iter().take(6).cloned().collect()
        };

        let augments: Vec<CompAugment> = c
            .get("augments")
            .and_then(|v| v.as_array())
            .map(|a| {
                a.iter()
                    .map(|aug| CompAugment {
                        id: to_str(aug.get("id").or_else(|| aug.get("name")).unwrap_or(&Value::Null)),
                        name: to_str(aug.get("name").or_else(|| aug.get("id")).unwrap_or(&Value::Null)),
                        tier: Some({
                            let t = to_str(aug.get("tier").unwrap_or(&Value::Null));
                            if t.is_empty() { "gold".to_string() } else { t }
                        }),
                        rank: Some({
                            let r = to_str(aug.get("rank").unwrap_or(&Value::Null));
                            if r.is_empty() { "A".to_string() } else { r.to_uppercase() }
                        }),
                        round: {
                            let rd = to_str(aug.get("round").unwrap_or(&Value::Null));
                            if rd.is_empty() { None } else { Some(rd) }
                        },
                        image_url: {
                            let img = abs_image_url(aug.get("imageUrl").unwrap_or(&Value::Null));
                            if img.is_empty() { None } else { Some(img) }
                        },
                        stats_hidden_for_compliance: None,
                    })
                    .collect()
            })
            .unwrap_or_default();

        let num_opt = |k: &str| -> Option<f64> {
            c.get(k).and_then(|v| v.as_f64()).filter(|&n| n != 0.0)
        };

        comps.push(UnifiedComp {
            id: format!("ct-{}", to_str(c.get("id").unwrap_or(&Value::Null))),
            source: "CoachingTFT".to_string(),
            name: {
                let n = to_str(c.get("name").unwrap_or(&Value::Null));
                if n.is_empty() { "Unnamed Comp".to_string() } else { n }
            },
            patch: to_str(c.get("patch").unwrap_or(&Value::Null)),
            tier: {
                let t = to_str(c.get("tier").unwrap_or(&Value::Null));
                if t.is_empty() { "B".to_string() } else { t.to_uppercase() }
            },
            playstyle: normalize_playstyle(c),
            level_plan: to_str(c.get("levelPlan").unwrap_or(&Value::Null)),
            difficulty: to_str(c.get("difficulty").unwrap_or(&Value::Null)),
            damage_type: to_str(c.get("damageType").unwrap_or(&Value::Null)),
            avg_place: num_opt("rankAvg"),
            top4_rate: num_opt("top4Rate"),
            win_rate: num_opt("winRate"),
            pick_rate: num_opt("pickRate"),
            style: to_str(c.get("style").unwrap_or(&Value::Null)),
            guide: to_str(c.get("guide").unwrap_or(&Value::Null)),
            conditions: to_str(c.get("conditions").unwrap_or(&Value::Null)),
            champions: c
                .get("champions")
                .and_then(|v| v.as_array())
                .map(|a| a.iter().map(to_str).filter(|s| !s.is_empty()).collect())
                .unwrap_or_default(),
            carries,
            traits: c
                .get("traits")
                .and_then(|v| v.as_array())
                .map(|a| a.iter().map(to_str).filter(|s| !s.is_empty()).collect())
                .unwrap_or_default(),
            items,
            item_priorities,
            carry_builds,
            board,
            augments,
            ..Default::default()
        });
    }

    let mut augments = Vec::new();
    if let Some(ref augs_val) = augs_raw {
        let mut seen = HashSet::new();
        let s19 = augs_val.get("set19");
        let root_all = Some(augs_val);
        let s19_has_data = s19.is_some_and(|v| {
            ["silverTiers", "goldTiers", "prismaticTiers"].iter().any(|f| {
                v.get(*f).and_then(|a| a.as_array()).is_some_and(|a| !a.is_empty())
            })
        });
        let buckets: Vec<(&Option<&Value>, &str, &str)> = if s19_has_data {
            vec![
                (&s19, "silverTiers", "silver"),
                (&s19, "goldTiers", "gold"),
                (&s19, "prismaticTiers", "prismatic"),
            ]
        } else {
            vec![
                (&root_all, "silverTiers", "silver"),
                (&root_all, "goldTiers", "gold"),
                (&root_all, "prismaticTiers", "prismatic"),
                (&root_all, "tiers", "all"),
            ]
        };
        for (root_opt, field, aug_tier) in buckets {
            let Some(root) = root_opt else { continue };
            let Some(list) = root.get(field).and_then(|v| v.as_array()) else {
                continue;
            };
            for tier_group in list {
                let rank = {
                    let r = to_str(
                        tier_group
                            .get("tier")
                            .or_else(|| tier_group.get("label"))
                            .unwrap_or(&Value::Null),
                    );
                    if r.is_empty() { "B".to_string() } else { r.to_uppercase() }
                };
                if let Some(arr) = tier_group.get("augments").and_then(|v| v.as_array()) {
                    for raw_name in arr {
                        let aug_name = to_str(raw_name);
                        if aug_name.is_empty() {
                            continue;
                        }
                        let key = format!("{}:{}", aug_tier, aug_name);
                        if !seen.insert(key) {
                            continue;
                        }
                        augments.push(UnifiedAugment {
                            id: format!("ct-{}-{}", aug_tier, aug_name),
                            name: aug_name,
                            source: "CoachingTFT".to_string(),
                            rank: rank.clone(),
                            augment_tier: aug_tier.to_string(),
                            ..Default::default()
                        });
                    }
                }
            }
        }
    }

    let mut items = Vec::new();
    if let Some(ref items_val) = items_raw {
        let mut seen = HashSet::new();
        let tiers_opt = items_val
            .get("set19Tiers")
            .and_then(|v| v.as_array())
            .filter(|a| !a.is_empty())
            .or_else(|| {
                items_val
                    .pointer("/set19/tiers")
                    .and_then(|v| v.as_array())
                    .filter(|a| !a.is_empty())
            })
            .or_else(|| items_val.get("tiers").and_then(|v| v.as_array()));
        if let Some(tiers) = tiers_opt {
            for tier_group in tiers {
                let rank = {
                    let r = to_str(
                        tier_group
                            .get("tier")
                            .or_else(|| tier_group.get("label"))
                            .unwrap_or(&Value::Null),
                    );
                    if r.is_empty() { "B".to_string() } else { r.to_uppercase() }
                };
                if let Some(arr) = tier_group.get("items").and_then(|v| v.as_array()) {
                    for raw_name in arr {
                        let it_name = to_str(raw_name);
                        if it_name.is_empty() || !seen.insert(it_name.clone()) {
                            continue;
                        }
                        items.push(UnifiedItem {
                            id: format!("ct-it-{}", it_name),
                            name: it_name,
                            source: "CoachingTFT".to_string(),
                            rank: rank.clone(),
                            ..Default::default()
                        });
                    }
                }
            }
        }
    }

    let patch = comps.first().map(|c| c.patch.clone()).unwrap_or_default();
    Ok(RawSourceResult {
        source: "CoachingTFT".to_string(),
        ok: true,
        fetched_at: Utc::now().to_rfc3339(),
        patch,
        comps,
        augments,
        items,
        unit_top_builds: HashMap::new(),
        refs: Some(SourceRefs {
            champions: champ_refs,
            ..Default::default()
        }),
        catalog: None,
    })
}
