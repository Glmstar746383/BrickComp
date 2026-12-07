use chrono::Utc;
use regex::Regex;
use serde_json::Value;
use std::collections::{HashMap, HashSet};
use std::sync::OnceLock;
use std::time::Duration;

use crate::models::{BoardItem, BoardUnit, CarryBuild, CompAugment, ItemIconRef, UnifiedComp};
use crate::sources::{RawSourceResult, SourceCatalog, SourceRefs};
use crate::vi_translator::{normalize_lookup_key, ChampLookupRef, ItemLookupRef};

const URL: &str = "https://op.gg/vi/tft/meta-trends/comps";

fn extract_balanced_value(s: &str, start_byte: usize) -> Option<Value> {
    let bytes = s.as_bytes();
    if start_byte >= bytes.len() {
        return None;
    }
    let open = bytes[start_byte];
    let close = if open == b'{' { b'}' } else if open == b'[' { b']' } else { return None };
    let mut depth: i32 = 0;
    let mut in_str = false;
    let mut escaped = false;

    for i in start_byte..bytes.len() {
        let b = bytes[i];
        if in_str {
            if escaped {
                escaped = false;
            } else if b == b'\\' {
                escaped = true;
            } else if b == b'"' {
                in_str = false;
            }
            continue;
        }
        if b == b'"' {
            in_str = true;
            continue;
        }
        if b == open {
            depth += 1;
        } else if b == close {
            depth -= 1;
            if depth == 0 {
                return serde_json::from_str::<Value>(&s[start_byte..=i]).ok();
            }
        }
    }
    None
}

fn find_enclosing_object_start(s: &str, before_idx: usize) -> Option<usize> {
    let bytes = s.as_bytes();
    let mut depth: i32 = 0;
    let mut in_str = false;
    let mut i = before_idx;
    while i > 0 {
        i -= 1;
        let b = bytes[i];
        if b == b'"' && (i == 0 || bytes[i - 1] != b'\\') {
            in_str = !in_str;
            continue;
        }
        if in_str {
            continue;
        }
        if b == b'}' || b == b']' {
            depth += 1;
        } else if b == b'{' || b == b'[' {
            if depth == 0 {
                return Some(i);
            }
            depth -= 1;
        }
    }
    None
}

fn extract_opgg_payload(html: &str) -> Result<(Value, Vec<Value>, Vec<Value>, Vec<Value>), String> {
    static RE_PUSH: OnceLock<Regex> = OnceLock::new();
    let re_push = RE_PUSH.get_or_init(|| Regex::new(r#"self\.__next_f\.push\(\[1,"((?:\\.|[^"\\])*)"\]\)"#).unwrap());

    let mut decoded = String::with_capacity(html.len() / 2);
    for caps in re_push.captures_iter(html) {
        let wrapped = format!("\"{}\"", &caps[1]);
        if let Ok(Value::String(s)) = serde_json::from_str::<Value>(&wrapped) {
            decoded.push_str(&s);
        }
    }
    if decoded.is_empty() {
        return Err("OP.GG RSC payload not found".to_string());
    }

    let comp_key = decoded
        .find(r#""comps":[{"id":""#)
        .ok_or_else(|| "OP.GG comps array not found in RSC payload".to_string())?;
    let obj_start = find_enclosing_object_start(&decoded, comp_key)
        .ok_or_else(|| "OP.GG container object not found".to_string())?;
    let container = extract_balanced_value(&decoded, obj_start)
        .ok_or_else(|| "OP.GG container JSON parse failed".to_string())?;

    let items_list = if let Some(items_idx) = decoded.find(r#""items":[{"key":""#) {
        extract_balanced_value(&decoded, items_idx + r#""items":"#.len())
            .and_then(|v| v.as_array().cloned())
            .unwrap_or_default()
    } else {
        Vec::new()
    };

    let mut detailed_champions: Vec<Value> = Vec::new();
    let mut c_pos = 0;
    while let Some(rel) = decoded[c_pos..].find(r#""champions":[{"#) {
        let abs = c_pos + rel;
        if let Some(Value::Array(arr)) = extract_balanced_value(&decoded, abs + r#""champions":"#.len()) {
            if arr.len() > detailed_champions.len() && arr.first().and_then(|x| x.get("ability")).is_some() {
                detailed_champions = arr;
            }
        }
        c_pos = abs + 14;
    }

    let mut detailed_traits: Vec<Value> = Vec::new();
    let mut t_pos = 0;
    while let Some(rel) = decoded[t_pos..].find(r#""traits":[{"#) {
        let abs = t_pos + rel;
        if let Some(Value::Array(arr)) = extract_balanced_value(&decoded, abs + r#""traits":"#.len()) {
            let has_detail = arr
                .first()
                .map(|x| x.get("key").is_some() && (x.get("description").is_some() || x.get("levels").is_some()))
                .unwrap_or(false);
            if arr.len() >= 20 && has_detail {
                detailed_traits = arr;
            }
        }
        t_pos = abs + 11;
    }

    Ok((container, items_list, detailed_champions, detailed_traits))
}

fn map_difficulty(diff: i64) -> String {
    match diff {
        1 => "Dễ".to_string(),
        2 => "Trung bình".to_string(),
        n if n >= 3 => "Khó".to_string(),
        _ => String::new(),
    }
}

fn map_tier(t: &str) -> String {
    let up = t.to_uppercase();
    if up == "OP" {
        return "S".to_string();
    }
    match up.as_str() {
        "S" | "A" | "B" | "C" | "D" => up,
        _ => "B".to_string(),
    }
}

fn strip_html_tags(s: &str) -> String {
    static RE: OnceLock<Regex> = OnceLock::new();
    RE.get_or_init(|| Regex::new(r"<[^>]+>").unwrap())
        .replace_all(s, "")
        .to_string()
}

pub async fn fetch_opgg(client: &reqwest::Client) -> Result<RawSourceResult, String> {
    let resp = client
        .get(URL)
        .header(
            "User-Agent",
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
        )
        .header("Accept-Language", "vi-VN,vi;q=0.9,en;q=0.8")
        .header("Accept", "text/html,application/xhtml+xml")
        .timeout(Duration::from_secs(15))
        .send()
        .await
        .map_err(|e| format!("OP.GG fetch: {}", e))?;

    if !resp.status().is_success() {
        return Err(format!("OP.GG HTTP {}", resp.status()));
    }
    let html = resp.text().await.map_err(|e| format!("OP.GG body: {}", e))?;
    let (container, items_list, detailed_champions, detailed_traits) = extract_opgg_payload(&html)?;

    let champ_catalog = container
        .get("champions")
        .and_then(|v| v.as_array())
        .cloned()
        .unwrap_or_default();
    let trait_catalog = container
        .get("traits")
        .and_then(|v| v.as_array())
        .cloned()
        .unwrap_or_default();
    let raw_comps = container
        .get("comps")
        .and_then(|v| v.as_array())
        .cloned()
        .unwrap_or_default();
    let patch = container
        .pointer("/generation/patch")
        .or_else(|| container.pointer("/metadata/currentPatch"))
        .and_then(|v| v.as_str())
        .unwrap_or("19.1")
        .to_string();

    let mut champ_refs = HashMap::new();
    for c in &champ_catalog {
        let Some(key) = c.get("key").and_then(|v| v.as_str()) else { continue };
        let entry = ChampLookupRef {
            name: c.get("name").and_then(|v| v.as_str()).unwrap_or(key).to_string(),
            image_url: c.get("imageUrl").and_then(|v| v.as_str()).unwrap_or("").to_string(),
            cost: c.get("cost").and_then(|v| v.as_i64()).unwrap_or(0) as i32,
        };
        champ_refs.insert(key.to_string(), entry.clone());
        champ_refs.insert(normalize_lookup_key(key), entry);
    }

    let mut item_refs = HashMap::new();
    for it in &items_list {
        let Some(key) = it.get("key").and_then(|v| v.as_str()) else { continue };
        let entry = ItemLookupRef {
            name: it.get("name").and_then(|v| v.as_str()).unwrap_or(key).to_string(),
            image_url: it.get("imageUrl").and_then(|v| v.as_str()).unwrap_or("").to_string(),
            desc: strip_html_tags(it.get("description").and_then(|v| v.as_str()).unwrap_or("")),
        };
        item_refs.insert(key.to_string(), entry.clone());
        item_refs.insert(normalize_lookup_key(key), entry);
    }

    let mut trait_refs = HashMap::new();
    for t in &trait_catalog {
        if let (Some(key), Some(name)) = (
            t.get("key").and_then(|v| v.as_str()),
            t.get("name").and_then(|v| v.as_str()),
        ) {
            trait_refs.insert(normalize_lookup_key(key), name.to_string());
        }
    }

    let mut comps = Vec::with_capacity(raw_comps.len());
    for (idx, c) in raw_comps.iter().enumerate() {
        let raw_units = c.get("units").and_then(|v| v.as_array()).cloned().unwrap_or_default();
        let mut champions = Vec::new();
        let mut all_items: Vec<String> = Vec::new();
        let mut seen_items = HashSet::new();
        let mut carries = Vec::new();
        let mut carry_builds = Vec::new();
        let mut occupied: HashSet<(i32, i32)> = HashSet::new();
        let mut front_idx: i32 = 0;
        let mut back_idx: i32 = 0;
        let mut board = Vec::with_capacity(raw_units.len());

        for u in &raw_units {
            let champ_idx = u.get("champion").and_then(|v| v.as_u64()).unwrap_or(usize::MAX as u64) as usize;
            let ref_c = champ_catalog.get(champ_idx);
            let u_key = ref_c.and_then(|r| r.get("key")).and_then(|v| v.as_str()).unwrap_or("");
            let u_name = ref_c
                .and_then(|r| r.get("name"))
                .and_then(|v| v.as_str())
                .filter(|s| !s.is_empty())
                .or_else(|| if u_key.is_empty() { None } else { Some(u_key) })
                .map(|s| s.to_string())
                .unwrap_or_else(|| format!("Unit {}", champ_idx));
            let u_img = ref_c.and_then(|r| r.get("imageUrl")).and_then(|v| v.as_str()).unwrap_or("").to_string();
            let u_cost = ref_c.and_then(|r| r.get("cost")).and_then(|v| v.as_i64()).unwrap_or(0) as i32;
            champions.push(u_name.clone());

            let unit_items: Vec<BoardItem> = u
                .get("items")
                .and_then(|v| v.as_array())
                .map(|arr| {
                    arr.iter()
                        .map(|it_val| {
                            let iref = it_val
                                .as_u64()
                                .and_then(|i| items_list.get(i as usize))
                                .unwrap_or(it_val);
                            let ikey = iref.get("key").and_then(|v| v.as_str()).unwrap_or("");
                            let iname = iref
                                .get("name")
                                .and_then(|v| v.as_str())
                                .filter(|s| !s.is_empty())
                                .or_else(|| if ikey.is_empty() { None } else { Some(ikey) })
                                .map(|s| s.to_string())
                                .unwrap_or_else(|| it_val.to_string());
                            let iimg = iref.get("imageUrl").and_then(|v| v.as_str()).unwrap_or("");
                            if seen_items.insert(iname.clone()) {
                                all_items.push(iname.clone());
                            }
                            BoardItem {
                                id: if ikey.is_empty() { iname.clone() } else { ikey.to_string() },
                                name: iname,
                                image_url: if iimg.is_empty() { None } else { Some(iimg.to_string()) },
                            }
                        })
                        .collect()
                })
                .unwrap_or_default();

            let role_raw = u.get("role").and_then(|v| v.as_str()).unwrap_or("");
            if role_raw == "carry" || !unit_items.is_empty() {
                if !carries.contains(&u_name) {
                    carries.push(u_name.clone());
                }
            }
            if !unit_items.is_empty() && carry_builds.len() < 4 {
                carry_builds.push(CarryBuild {
                    champion: u_name.clone(),
                    champion_image_url: if u_img.is_empty() { None } else { Some(u_img.clone()) },
                    champion_cost: u_cost,
                    role: if role_raw == "tank" { "Chống chịu".to_string() } else { "Chủ lực".to_string() },
                    items: unit_items.iter().map(|x| x.name.clone()).collect(),
                    item_icons: unit_items
                        .iter()
                        .map(|x| ItemIconRef {
                            name: x.name.clone(),
                            image_url: x.image_url.clone(),
                        })
                        .collect(),
                });
            }

            let (mut row, mut col) = if let (Some(r), Some(co)) = (
                u.pointer("/cell/row").and_then(|v| v.as_i64()),
                u.pointer("/cell/col").and_then(|v| v.as_i64()),
            ) {
                (r as i32, co as i32)
            } else if role_raw == "tank" {
                let r = (front_idx / 7) % 2;
                let co = front_idx % 7;
                front_idx += 1;
                (r, co)
            } else {
                let r = 3 - ((back_idx / 7) % 2);
                let co = back_idx % 7;
                back_idx += 1;
                (r, co)
            };

            while occupied.contains(&(row, col)) {
                col = (col + 1) % 7;
                if col == 0 {
                    row = (row + 1) % 4;
                }
            }
            occupied.insert((row, col));

            board.push(BoardUnit {
                champion_id: if u_key.is_empty() { u_name.clone() } else { u_key.to_string() },
                name: u_name,
                star_level: u
                    .get("star")
                    .or_else(|| u.get("observedStar"))
                    .and_then(|v| v.as_i64())
                    .unwrap_or(2) as i32,
                cost: u_cost,
                row,
                col,
                image_url: if u_img.is_empty() { None } else { Some(u_img) },
                items: unit_items,
            });
        }

        let traits: Vec<String> = c
            .get("traits")
            .and_then(|v| v.as_array())
            .map(|arr| {
                arr.iter()
                    .filter_map(|tr| {
                        let idx = tr.get("trait").and_then(|v| v.as_u64())? as usize;
                        let t_ref = trait_catalog.get(idx)?;
                        let t_name = t_ref.get("name").and_then(|v| v.as_str())?;
                        let cnt = tr.get("count").and_then(|v| v.as_i64()).unwrap_or(0);
                        Some(format!("{} {}", t_name, cnt))
                    })
                    .collect()
            })
            .unwrap_or_default();

        let badges = c
            .get("requirementBadges")
            .and_then(|v| v.as_array())
            .cloned()
            .unwrap_or_default();

        let augments: Vec<CompAugment> = badges
            .iter()
            .filter(|b| b.get("type").and_then(|v| v.as_str()) == Some("augment"))
            .map(|b| {
                let b_key = b.get("key").and_then(|v| v.as_str()).unwrap_or("");
                let b_name = b.get("name").and_then(|v| v.as_str()).unwrap_or(b_key);
                CompAugment {
                    id: if b_key.is_empty() { b_name.to_string() } else { b_key.to_string() },
                    name: b_name.to_string(),
                    tier: Some("gold".to_string()),
                    rank: Some("S".to_string()),
                    image_url: b
                        .get("imageUrl")
                        .and_then(|v| v.as_str())
                        .filter(|s| !s.is_empty())
                        .map(|s| s.to_string()),
                    ..Default::default()
                }
            })
            .collect();

        let conditions = badges
            .iter()
            .filter_map(|b| b.get("description").and_then(|v| v.as_str()))
            .filter(|s| !s.is_empty())
            .collect::<Vec<_>>()
            .join(" ");

        let is_reroll = c.get("isReroll").and_then(|v| v.as_bool()).unwrap_or(false);
        let strat_lvl = c.get("strategyLevel").and_then(|v| v.as_i64()).unwrap_or(6);
        let lvl = c.get("level").and_then(|v| v.as_i64()).unwrap_or(8);
        let playstyle = if is_reroll {
            format!("Reroll (Cấp {})", strat_lvl)
        } else {
            format!("Fast {}", lvl)
        };

        let st = c.get("stats").unwrap_or(&Value::Null);
        let avg_place = st
            .get("avgPlacement")
            .and_then(|v| v.as_f64())
            .filter(|&n| n > 0.0)
            .map(|n| (n * 100.0).round() / 100.0);
        let top4_rate = st
            .get("top4Rate")
            .and_then(|v| v.as_f64())
            .filter(|&n| n > 0.0)
            .map(|n| (n * 1000.0).round() / 10.0);
        let win_rate = st
            .get("winRate")
            .and_then(|v| v.as_f64())
            .filter(|&n| n > 0.0)
            .map(|n| (n * 1000.0).round() / 10.0);
        let pick_rate = st
            .get("pickRate")
            .and_then(|v| v.as_f64())
            .filter(|&n| n > 0.0)
            .map(|n| (n * 10000.0).round() / 100.0);
        let st_count = st.get("count").and_then(|v| v.as_i64()).unwrap_or(0);

        let cid = c
            .get("id")
            .and_then(|v| v.as_str())
            .map(|s| s.to_string())
            .unwrap_or_else(|| idx.to_string());
        let cname = c
            .get("name")
            .and_then(|v| v.as_str())
            .filter(|s| !s.is_empty())
            .map(|s| s.to_string())
            .unwrap_or_else(|| format!("OP.GG Comp #{}", idx + 1));

        comps.push(UnifiedComp {
            id: format!("opgg-{}", cid),
            source: "OP.GG".to_string(),
            name: cname,
            patch: patch.clone(),
            tier: map_tier(st.get("tier").and_then(|v| v.as_str()).unwrap_or("B")),
            playstyle: playstyle.clone(),
            level_plan: format!("Cấp {}", c.get("strategyLevel").or_else(|| c.get("level")).and_then(|v| v.as_i64()).unwrap_or(8)),
            difficulty: map_difficulty(c.get("difficulty").and_then(|v| v.as_i64()).unwrap_or(0)),
            avg_place,
            top4_rate,
            win_rate,
            pick_rate,
            style: if st_count > 0 {
                format!("{} • {} tướng • {} trận", playstyle, champions.len(), st_count)
            } else {
                format!("{} • {} tướng", playstyle, champions.len())
            },
            conditions,
            champions,
            carries: carries.into_iter().take(3).collect(),
            traits,
            item_priorities: all_items.iter().take(6).cloned().collect(),
            items: all_items,
            carry_builds,
            board,
            augments,
            ..Default::default()
        });
    }

    Ok(RawSourceResult {
        source: "OP.GG".to_string(),
        ok: !comps.is_empty(),
        fetched_at: Utc::now().to_rfc3339(),
        patch,
        comps,
        augments: Vec::new(),
        items: Vec::new(),
        unit_top_builds: HashMap::new(),
        refs: Some(SourceRefs {
            champions: champ_refs,
            items: item_refs,
            traits: trait_refs,
            augments: HashMap::new(),
            ..Default::default()
        }),
        catalog: Some(SourceCatalog {
            champions: detailed_champions,
            traits: detailed_traits,
        }),
    })
}
