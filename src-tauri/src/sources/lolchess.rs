use chrono::Utc;
use regex::Regex;
use serde_json::Value;
use std::collections::{HashMap, HashSet};
use std::sync::OnceLock;
use std::time::Duration;

use crate::models::{BoardItem, BoardUnit, CarryBuild, UnifiedComp};
use crate::sources::{RawSourceResult, SourceCatalog, SourceRefs};
use crate::vi_translator::{
    clean_tft_description, normalize_lookup_key, AugmentLookupRef, ChampLookupRef, ItemLookupRef,
};

const URL_VI: &str = "https://lolchess.gg/meta?hl=vi";
const URL_EN: &str = "https://lolchess.gg/meta?hl=en";
const DAKGG_AUGS_VI: &str = "https://tft.dakgg.io/api/v1/data/augments?hl=vi&season=set19";
const DAKGG_AUGS_EN: &str = "https://tft.dakgg.io/api/v1/data/augments?hl=en&season=set19";

fn extract_next_data(html: &str) -> Result<Value, String> {
    static RE: OnceLock<Regex> = OnceLock::new();
    let re = RE.get_or_init(|| {
        Regex::new(r#"<script id="__NEXT_DATA__" type="application/json">([\s\S]*?)</script>"#).unwrap()
    });
    let caps = re
        .captures(html)
        .ok_or_else(|| "LoLChess __NEXT_DATA__ not found".to_string())?;
    serde_json::from_str::<Value>(&caps[1]).map_err(|e| format!("LoLChess JSON parse: {}", e))
}

struct ExtractedLcData {
    champions: Vec<Value>,
    items: Vec<Value>,
    traits: Vec<Value>,
    guide_decks: Vec<Value>,
    patch_name: String,
}

fn extract_queries_data(next_data: &Value) -> ExtractedLcData {
    let mut out = ExtractedLcData {
        champions: Vec::new(),
        items: Vec::new(),
        traits: Vec::new(),
        guide_decks: Vec::new(),
        patch_name: String::new(),
    };
    let Some(queries) = next_data
        .pointer("/props/pageProps/dehydratedState/queries")
        .and_then(|v| v.as_array())
    else {
        return out;
    };
    for q in queries {
        let Some(data) = q.pointer("/state/data").and_then(|v| v.as_object()) else {
            continue;
        };
        if let Some(arr) = data.get("champions").and_then(|v| v.as_array()) {
            out.champions.extend(arr.iter().cloned());
        }
        if let Some(arr) = data.get("items").and_then(|v| v.as_array()) {
            out.items.extend(arr.iter().cloned());
        }
        if let Some(arr) = data.get("traits").and_then(|v| v.as_array()) {
            out.traits.extend(arr.iter().cloned());
        }
        if let Some(arr) = data.get("guideDecks").and_then(|v| v.as_array()) {
            out.guide_decks = arr.clone();
        }
        if let Some(name) = data
            .get("guides")
            .and_then(|v| v.as_array())
            .and_then(|a| a.first())
            .and_then(|g| g.get("name"))
            .and_then(|v| v.as_str())
        {
            out.patch_name = name.to_string();
        }
    }
    out
}

async fn fetch_html(client: &reqwest::Client, url: &str) -> Result<String, String> {
    let resp = client
        .get(url)
        .header(
            "User-Agent",
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
        )
        .header("Accept", "text/html,application/xhtml+xml")
        .timeout(Duration::from_secs(15))
        .send()
        .await
        .map_err(|e| format!("LoLChess {}: {}", url, e))?;
    if !resp.status().is_success() {
        return Err(format!("LoLChess HTTP {}", resp.status()));
    }
    resp.text().await.map_err(|e| e.to_string())
}

async fn fetch_optional_json(client: &reqwest::Client, url: &str) -> Option<Value> {
    let resp = client
        .get(url)
        .header("User-Agent", "BrickComp/1.0")
        .timeout(Duration::from_secs(15))
        .send()
        .await
        .ok()?;
    if !resp.status().is_success() {
        return None;
    }
    resp.json::<Value>().await.ok()
}

pub async fn fetch_lolchess(client: &reqwest::Client) -> Result<RawSourceResult, String> {
    let (vi_res, en_res, aug_vi_opt, aug_en_opt) = tokio::join!(
        fetch_html(client, URL_VI),
        fetch_html(client, URL_EN),
        fetch_optional_json(client, DAKGG_AUGS_VI),
        fetch_optional_json(client, DAKGG_AUGS_EN),
    );
    let vi_html = vi_res?;
    let vi_data = extract_queries_data(&extract_next_data(&vi_html)?);
    let en_data = en_res
        .ok()
        .and_then(|h| extract_next_data(&h).ok())
        .map(|nd| extract_queries_data(&nd));

    let mut champ_map: HashMap<String, &Value> = HashMap::new();
    let mut item_map: HashMap<String, &Value> = HashMap::new();
    let mut champ_refs = HashMap::new();
    let mut item_refs = HashMap::new();
    let mut trait_refs = HashMap::new();
    let mut augment_refs: HashMap<String, AugmentLookupRef> = HashMap::new();

    let mut en_aug_by_key: HashMap<String, &Value> = HashMap::new();
    if let Some(arr) = aug_en_opt
        .as_ref()
        .and_then(|v| v.get("augments"))
        .and_then(|v| v.as_array())
    {
        for ea in arr {
            if let Some(k) = ea.get("key").and_then(|v| v.as_str()) {
                en_aug_by_key.insert(k.to_string(), ea);
            }
            if let Some(ig) = ea.get("ingameKey").and_then(|v| v.as_str()) {
                en_aug_by_key.insert(ig.to_string(), ea);
            }
        }
    }
    if let Some(arr) = aug_vi_opt
        .as_ref()
        .and_then(|v| v.get("augments"))
        .and_then(|v| v.as_array())
    {
        for va in arr {
            let Some(name) = va.get("name").and_then(|v| v.as_str()) else { continue };
            if name.is_empty() {
                continue;
            }
            let key = va.get("key").and_then(|v| v.as_str()).unwrap_or("");
            let ingame_key = va.get("ingameKey").and_then(|v| v.as_str()).unwrap_or("");
            let ea = en_aug_by_key
                .get(key)
                .or_else(|| en_aug_by_key.get(ingame_key))
                .copied();
            let en_name = ea
                .and_then(|x| x.get("name"))
                .and_then(|v| v.as_str())
                .unwrap_or(name)
                .to_string();
            let tier_num = va.get("tier").and_then(|v| v.as_i64()).unwrap_or(0);
            let tier = match tier_num {
                1 => "silver",
                2 => "gold",
                3 => "prismatic",
                _ => "",
            }
            .to_string();
            let api_name = if !ingame_key.is_empty() {
                ingame_key
            } else if !key.is_empty() {
                key
            } else {
                name
            }
            .to_string();
            let entry = AugmentLookupRef {
                api_name,
                name: name.to_string(),
                en_name: en_name.clone(),
                image_url: va
                    .get("imageUrl")
                    .and_then(|v| v.as_str())
                    .unwrap_or("")
                    .to_string(),
                desc: clean_tft_description(va.get("desc").and_then(|v| v.as_str()).unwrap_or("")),
                tier,
            };
            if !ingame_key.is_empty() {
                augment_refs.insert(ingame_key.to_string(), entry.clone());
                augment_refs.insert(normalize_lookup_key(ingame_key), entry.clone());
            }
            if !key.is_empty() {
                augment_refs.insert(key.to_string(), entry.clone());
                augment_refs.insert(normalize_lookup_key(key), entry.clone());
            }
            augment_refs.insert(normalize_lookup_key(name), entry.clone());
            if !en_name.is_empty() {
                augment_refs.insert(normalize_lookup_key(&en_name), entry);
            }
        }
    }

    for c in &vi_data.champions {
        let Some(key) = c.get("key").and_then(|v| v.as_str()) else { continue };
        champ_map.insert(key.to_string(), c);
        let cname = c.get("name").and_then(|v| v.as_str()).unwrap_or(key);
        let img = c
            .get("imageUrl")
            .or_else(|| c.get("originalImageUrl"))
            .and_then(|v| v.as_str())
            .unwrap_or("");
        let cost = match c.get("cost") {
            Some(Value::Array(arr)) => arr.first().and_then(|x| x.as_i64()).unwrap_or(0) as i32,
            Some(Value::Number(n)) => n.as_i64().unwrap_or(0) as i32,
            _ => 0,
        };
        let entry = ChampLookupRef {
            name: cname.to_string(),
            image_url: img.to_string(),
            cost,
        };
        champ_refs.insert(key.to_string(), entry.clone());
        if let Some(ig) = c.get("ingameKey").and_then(|v| v.as_str()) {
            champ_refs.insert(ig.to_string(), entry.clone());
        }
        champ_refs.insert(normalize_lookup_key(key), entry.clone());
        champ_refs.insert(normalize_lookup_key(cname), entry);
    }

    for it in &vi_data.items {
        let Some(key) = it.get("key").and_then(|v| v.as_str()) else { continue };
        item_map.insert(key.to_string(), it);
        let entry = ItemLookupRef {
            name: it.get("name").and_then(|v| v.as_str()).unwrap_or(key).to_string(),
            image_url: it.get("imageUrl").and_then(|v| v.as_str()).unwrap_or("").to_string(),
            desc: String::new(),
        };
        item_refs.insert(key.to_string(), entry.clone());
        if let Some(ig) = it.get("ingameKey").and_then(|v| v.as_str()) {
            item_refs.insert(ig.to_string(), entry.clone());
            item_refs.insert(normalize_lookup_key(ig), entry.clone());
        }
        item_refs.insert(normalize_lookup_key(key), entry);
    }

    if let Some(ref ed) = en_data {
        for it in &ed.items {
            if let (Some(k), Some(ename)) = (
                it.get("key").and_then(|v| v.as_str()),
                it.get("name").and_then(|v| v.as_str()),
            ) {
                if let Some(vi_ref) = item_refs.get(k).or_else(|| item_refs.get(&normalize_lookup_key(k))).cloned() {
                    item_refs.insert(normalize_lookup_key(ename), vi_ref);
                }
            }
        }
        for c in &ed.champions {
            if let (Some(k), Some(ename)) = (
                c.get("key").and_then(|v| v.as_str()),
                c.get("name").and_then(|v| v.as_str()),
            ) {
                if let Some(vi_ref) = champ_refs.get(k).cloned() {
                    champ_refs.insert(normalize_lookup_key(ename), vi_ref);
                }
            }
        }
        for t in &ed.traits {
            if let Some(k) = t.get("key").and_then(|v| v.as_str()) {
                if let Some(vi_t) = vi_data
                    .traits
                    .iter()
                    .find(|x| x.get("key").and_then(|v| v.as_str()) == Some(k))
                {
                    if let Some(vi_name) = vi_t.get("name").and_then(|v| v.as_str()) {
                        trait_refs.insert(normalize_lookup_key(k), vi_name.to_string());
                        if let Some(en_name) = t.get("name").and_then(|v| v.as_str()) {
                            trait_refs.insert(normalize_lookup_key(en_name), vi_name.to_string());
                        }
                    }
                }
            }
        }
    }

    for t in &vi_data.traits {
        if let (Some(k), Some(name)) = (
            t.get("key").and_then(|v| v.as_str()),
            t.get("name").and_then(|v| v.as_str()),
        ) {
            trait_refs.insert(normalize_lookup_key(k), name.to_string());
        }
    }

    let mut comps = Vec::with_capacity(vi_data.guide_decks.len());
    for (idx, deck) in vi_data.guide_decks.iter().enumerate() {
        let slots = deck
            .pointer("/data/slots")
            .and_then(|v| v.as_array())
            .cloned()
            .unwrap_or_default();
        let mut champions = Vec::new();
        let mut all_items = Vec::new();
        let mut seen_items = HashSet::new();
        let mut trait_counts: HashMap<String, i32> = HashMap::new();
        let mut board = Vec::with_capacity(slots.len());

        for s in &slots {
            let champ_key = s.get("champion").and_then(|v| v.as_str()).unwrap_or("Unknown");
            let c_ref = champ_map.get(champ_key).copied();
            let c_name = c_ref
                .and_then(|c| c.get("name"))
                .and_then(|v| v.as_str())
                .unwrap_or(champ_key)
                .to_string();
            champions.push(c_name.clone());

            if let Some(trs) = c_ref.and_then(|c| c.get("traits")).and_then(|v| v.as_array()) {
                for tr in trs {
                    if let Some(tr_s) = tr.as_str() {
                        let vi_tr = trait_refs
                            .get(&normalize_lookup_key(tr_s))
                            .cloned()
                            .unwrap_or_else(|| tr_s.to_string());
                        *trait_counts.entry(vi_tr).or_insert(0) += 1;
                    }
                }
            }

            let unit_items: Vec<BoardItem> = s
                .get("items")
                .and_then(|v| v.as_array())
                .map(|arr| {
                    arr.iter()
                        .filter_map(|v| v.as_str())
                        .map(|ik| {
                            let i_ref = item_map.get(ik).copied();
                            let i_name = i_ref
                                .and_then(|i| i.get("name"))
                                .and_then(|v| v.as_str())
                                .unwrap_or(ik)
                                .to_string();
                            let i_img = i_ref
                                .and_then(|i| i.get("imageUrl"))
                                .and_then(|v| v.as_str())
                                .filter(|x| !x.is_empty())
                                .map(|x| x.to_string());
                            if seen_items.insert(i_name.clone()) {
                                all_items.push(i_name.clone());
                            }
                            BoardItem {
                                id: ik.to_string(),
                                name: i_name,
                                image_url: i_img,
                            }
                        })
                        .collect()
                })
                .unwrap_or_default();

            let zero = s.get("index").and_then(|v| v.as_i64()).unwrap_or(1).saturating_sub(1).max(0) as i32;
            let row = (zero / 7).min(3);
            let col = zero % 7;
            let cost = c_ref
                .and_then(|c| c.get("cost"))
                .and_then(|v| match v {
                    Value::Array(a) => a.first().and_then(|x| x.as_i64()),
                    Value::Number(n) => n.as_i64(),
                    _ => None,
                })
                .unwrap_or(0) as i32;

            board.push(BoardUnit {
                champion_id: c_ref
                    .and_then(|c| c.get("ingameKey"))
                    .and_then(|v| v.as_str())
                    .unwrap_or(champ_key)
                    .to_string(),
                name: c_name,
                star_level: s.get("star").and_then(|v| v.as_i64()).unwrap_or(2) as i32,
                cost,
                row,
                col,
                image_url: c_ref
                    .and_then(|c| c.get("imageUrl").or_else(|| c.get("originalImageUrl")))
                    .and_then(|v| v.as_str())
                    .filter(|x| !x.is_empty())
                    .map(|x| x.to_string()),
                items: unit_items,
            });
        }

        let three_star_cnt = board.iter().filter(|u| u.star_level >= 3).count();
        let deck_cost = deck.get("cost").and_then(|v| v.as_i64()).unwrap_or(0);
        let playstyle = if three_star_cnt >= 2 {
            "Reroll (Slow Roll)".to_string()
        } else if deck_cost >= 95 {
            "Fast 8/9".to_string()
        } else {
            "Chuẩn".to_string()
        };

        let mut trait_pairs: Vec<(String, i32)> = trait_counts.into_iter().collect();
        trait_pairs.sort_by(|a, b| b.1.cmp(&a.1));
        let traits: Vec<String> = trait_pairs
            .into_iter()
            .take(6)
            .map(|(t, n)| format!("{} {}", t, n))
            .collect();

        let carries: Vec<String> = board
            .iter()
            .filter(|u| !u.items.is_empty())
            .map(|u| u.name.clone())
            .take(3)
            .collect();
        let carry_builds: Vec<CarryBuild> = board
            .iter()
            .filter(|u| !u.items.is_empty())
            .take(4)
            .map(|u| CarryBuild {
                champion: u.name.clone(),
                role: "Chủ lực".to_string(),
                items: u.items.iter().map(|it| it.name.clone()).collect(),
                ..Default::default()
            })
            .collect();

        let tb_key = deck
            .get("teamBuilderKey")
            .and_then(|v| v.as_str())
            .map(|s| s.to_string())
            .unwrap_or_else(|| idx.to_string());
        let patch_str = if !vi_data.patch_name.is_empty() {
            vi_data.patch_name.clone()
        } else {
            deck.get("season")
                .and_then(|v| v.as_str())
                .unwrap_or("Live")
                .to_string()
        };

        comps.push(UnifiedComp {
            id: format!("lc-{}", tb_key),
            source: "LoLChess".to_string(),
            name: deck
                .get("name")
                .and_then(|v| v.as_str())
                .unwrap_or(&format!("LoLChess #{}", idx + 1))
                .to_string(),
            patch: patch_str,
            tier: deck
                .get("tier")
                .and_then(|v| v.as_str())
                .unwrap_or("A")
                .to_uppercase(),
            playstyle: playstyle.clone(),
            level_plan: if deck_cost > 0 {
                format!("Tổng giá {} vàng", deck_cost)
            } else {
                playstyle.clone()
            },
            style: format!("{} • {} tướng • Tổng giá đội hình {} vàng", playstyle, champions.len(), deck_cost),
            guide: format!(
                "Đội hình chuẩn từ LoLChess ({}). Chủ lực: {}.",
                if vi_data.patch_name.is_empty() { "live" } else { vi_data.patch_name.as_str() },
                board
                    .iter()
                    .filter(|u| !u.items.is_empty())
                    .map(|u| u.name.as_str())
                    .collect::<Vec<_>>()
                    .join(", ")
            ),
            champions,
            carries,
            traits,
            item_priorities: all_items.iter().take(5).cloned().collect(),
            items: all_items,
            carry_builds,
            board,
            ..Default::default()
        });
    }

    Ok(RawSourceResult {
        source: "LoLChess".to_string(),
        ok: !comps.is_empty(),
        fetched_at: Utc::now().to_rfc3339(),
        patch: vi_data.patch_name,
        comps,
        augments: Vec::new(),
        items: Vec::new(),
        unit_top_builds: HashMap::new(),
        refs: Some(SourceRefs {
            champions: champ_refs,
            items: item_refs,
            traits: trait_refs,
            augments: augment_refs,
            ..Default::default()
        }),
        catalog: Some(SourceCatalog {
            champions: vi_data.champions,
            traits: vi_data.traits,
        }),
    })
}
