use chrono::Utc;
use regex::Regex;
use serde_json::Value;
use std::collections::{HashMap, HashSet};
use std::fs;
use std::sync::{Arc, OnceLock};
use tokio::sync::RwLock;

use crate::data_dir::{cache_file, ensure_cache_dir};
use crate::models::{
    CatalogChampIcon, CatalogItemIcon, CdragonSummary, ChampionInfo, ChampionSkill, ChampionStats,
    ChampionUnlock, ItemIconRef, MetaSnapshot, SnapshotCatalog, SourceStatus, TraitChampionRef,
    TraitInfo, TraitLevel, UnifiedAugment, UnifiedComp, UnifiedItem, UnitTopBuild, UnlockRule,
};
use crate::sources::cdragon::{get_cdragon_index, CdragonIndex};
use crate::sources::coaching_tft::fetch_coaching_tft;
use crate::sources::lolchess::fetch_lolchess;
use crate::sources::meta_tft::fetch_meta_tft;
use crate::sources::opgg::fetch_opgg;
use crate::sources::tftactics::fetch_tftactics;
use crate::sources::{RawSourceResult, SourceCatalog, SourceRefs};
use crate::vi_translator::{
    clean_tft_description, clean_unit_display_name, format_vietnamese_comp_name, normalize_key_simple,
    normalize_lookup_key, translate_champ_role, translate_item_name, translate_role, translate_trait_name,
    AugViEntry, AugmentLookupRef, ChampLookupRef, ItemLookupRef,
};

const SCHEMA_VERSION: u32 = 13;
pub const DEFAULT_INTERVAL_MIN: u64 = 30;
const SNAPSHOT_FILE: &str = "meta-snapshot.json";

const UNLOCKS_JSON: &str = include_str!("../../electron/data/set19-unlocks.json");
const AUGMENTS_VI_JSON: &str = include_str!("../../electron/data/set19-augments-vi.json");

#[derive(Debug, Clone)]
struct UnlockEntry {
    champion: String,
    tft_id: String,
    vi: String,
    en: String,
}

fn load_augment_vi_map() -> HashMap<String, AugViEntry> {
    let mut map: HashMap<String, AugViEntry> = HashMap::new();
    let mut entries: Vec<AugViEntry> = Vec::new();
    let Ok(raw) = serde_json::from_str::<Value>(AUGMENTS_VI_JSON) else {
        return map;
    };
    let Some(obj) = raw.as_object() else {
        return map;
    };
    for (k, v) in obj {
        let list: Vec<String> = match v {
            Value::Array(arr) => arr
                .iter()
                .filter_map(|x| x.as_str().map(|s| s.to_string()))
                .filter(|s| !s.is_empty())
                .collect(),
            Value::String(s) if !s.is_empty() => vec![s.clone()],
            _ => Vec::new(),
        };
        if list.is_empty() {
            continue;
        }
        let primary = list
            .iter()
            .find(|s| s.chars().any(|c| ('\u{00c0}'..='\u{1ef9}').contains(&c)))
            .cloned()
            .unwrap_or_else(|| list[0].clone());
        let entry = AugViEntry {
            id: k.clone(),
            name: primary,
            aliases: list,
        };
        map.insert(k.clone(), entry.clone());
        map.insert(normalize_lookup_key(k), entry.clone());
        entries.push(entry);
    }
    for entry in entries {
        for alias in &entry.aliases {
            let ak = normalize_lookup_key(alias);
            if !ak.is_empty() && !map.contains_key(&ak) {
                map.insert(ak, entry.clone());
            }
        }
    }
    map
}

fn load_unlock_map() -> HashMap<String, UnlockEntry> {
    let mut map = HashMap::new();
    let Ok(raw) = serde_json::from_str::<Value>(UNLOCKS_JSON) else {
        return map;
    };
    let Some(units) = raw.get("units").and_then(|v| v.as_object()) else {
        return map;
    };
    static RE_TFT: OnceLock<Regex> = OnceLock::new();
    static RE_CAMEL: OnceLock<Regex> = OnceLock::new();
    let re_tft = RE_TFT.get_or_init(|| Regex::new(r"(?i)^TFT\d+_").unwrap());
    let re_camel = RE_CAMEL.get_or_init(|| Regex::new(r"([a-z])([A-Z])").unwrap());

    for (tft_id, info) in units {
        let Some(vi) = info.get("vi").and_then(|v| v.as_str()) else {
            continue;
        };
        if vi.is_empty() {
            continue;
        }
        let clean = re_camel
            .replace_all(&re_tft.replace(tft_id, ""), "$1 $2")
            .to_string();
        let entry = UnlockEntry {
            champion: clean.clone(),
            tft_id: tft_id.clone(),
            vi: vi.to_string(),
            en: info.get("en").and_then(|v| v.as_str()).unwrap_or("").to_string(),
        };
        map.insert(tft_id.clone(), entry.clone());
        map.insert(normalize_lookup_key(tft_id), entry.clone());
        if let Some(key) = info.get("key").and_then(|v| v.as_str()) {
            if !key.is_empty() {
                map.insert(key.to_string(), entry.clone());
                map.insert(normalize_lookup_key(key), entry.clone());
            }
        }
        map.insert(normalize_lookup_key(&clean), entry);
    }
    map
}

fn build_merged_lookup(
    cd: &CdragonIndex,
    extra_refs: &HashMap<String, SourceRefs>,
) -> (
    HashMap<String, ChampLookupRef>,
    HashMap<String, ItemLookupRef>,
    HashMap<String, String>,
) {
    let mut champ_map: HashMap<String, ChampLookupRef> = HashMap::new();
    let mut item_map: HashMap<String, ItemLookupRef> = HashMap::new();
    let mut trait_map: HashMap<String, String> = HashMap::new();

    for (k, v) in &cd.champions {
        let entry = ChampLookupRef {
            name: v.name.clone(),
            image_url: v.icon.clone(),
            cost: v.cost,
        };
        champ_map.insert(k.clone(), entry.clone());
        champ_map.insert(normalize_lookup_key(k), entry);
    }
    for (k, v) in &cd.items {
        let entry = ItemLookupRef {
            name: v.name.clone(),
            image_url: v.icon.clone(),
            desc: v.desc.clone(),
        };
        item_map.insert(k.clone(), entry.clone());
        item_map.insert(normalize_lookup_key(k), entry);
    }
    for (k, v) in &cd.traits {
        if !v.name.is_empty() {
            trait_map.insert(k.clone(), v.name.clone());
            trait_map.insert(normalize_lookup_key(k), v.name.clone());
        }
    }

    if let Some(ct_refs) = extra_refs.get("CoachingTFT") {
        for (k, v) in &ct_refs.champions {
            if v.image_url.is_empty() {
                continue;
            }
            champ_map.insert(k.clone(), v.clone());
            champ_map.insert(normalize_lookup_key(k), v.clone());
        }
    }

    if let Some(lc_refs) = extra_refs.get("LoLChess") {
        for (k, v) in &lc_refs.champions {
            if v.image_url.is_empty() {
                continue;
            }
            champ_map.insert(k.clone(), v.clone());
            champ_map.insert(normalize_lookup_key(k), v.clone());
        }
        for (k, v) in &lc_refs.items {
            if v.name.is_empty() {
                continue;
            }
            let nk = normalize_lookup_key(k);
            let prev = item_map.get(&nk).cloned().unwrap_or_default();
            let merged = ItemLookupRef {
                name: v.name.clone(),
                image_url: if v.image_url.is_empty() { prev.image_url } else { v.image_url.clone() },
                desc: prev.desc,
            };
            item_map.insert(k.clone(), merged.clone());
            item_map.insert(nk, merged);
        }
        for (k, v) in &lc_refs.traits {
            if !v.is_empty() {
                trait_map.insert(k.clone(), v.clone());
                trait_map.insert(normalize_lookup_key(k), v.clone());
            }
        }
    }

    if let Some(opgg_refs) = extra_refs.get("OP.GG") {
        for (k, v) in &opgg_refs.champions {
            if v.image_url.is_empty() {
                continue;
            }
            let nk = normalize_lookup_key(k);
            if !champ_map.contains_key(&nk) {
                champ_map.insert(k.clone(), v.clone());
                champ_map.insert(nk, v.clone());
            }
        }
        for (k, v) in &opgg_refs.items {
            if v.name.is_empty() {
                continue;
            }
            let nk = normalize_lookup_key(k);
            let prev = item_map.get(&nk).cloned().unwrap_or_default();
            let merged = ItemLookupRef {
                name: v.name.clone(),
                image_url: if v.image_url.is_empty() { prev.image_url } else { v.image_url.clone() },
                desc: if v.desc.is_empty() { prev.desc } else { v.desc.clone() },
            };
            item_map.insert(k.clone(), merged.clone());
            item_map.insert(nk, merged);
        }
        for (k, v) in &opgg_refs.traits {
            if !v.is_empty() {
                trait_map.insert(k.clone(), v.clone());
                trait_map.insert(normalize_lookup_key(k), v.clone());
            }
        }
    }

    (champ_map, item_map, trait_map)
}

fn style_code_to_name(v: Option<&Value>) -> String {
    match v {
        Some(Value::String(s)) => s.to_lowercase(),
        Some(Value::Number(n)) => match n.as_i64().unwrap_or(0) {
            1 | 2 => "bronze".to_string(),
            3 => "silver".to_string(),
            4 => "unique".to_string(),
            5 => "gold".to_string(),
            x if x >= 6 => "chromatic".to_string(),
            _ => "bronze".to_string(),
        },
        _ => "bronze".to_string(),
    }
}

fn build_champions_and_traits(
    extra_catalogs: &HashMap<String, SourceCatalog>,
    champ_map: &HashMap<String, ChampLookupRef>,
    item_map: &HashMap<String, ItemLookupRef>,
    trait_map: &HashMap<String, String>,
    unlock_map: &HashMap<String, UnlockEntry>,
) -> (Vec<ChampionInfo>, Vec<TraitInfo>) {
    let lc_champs = extra_catalogs
        .get("LoLChess")
        .map(|c| c.champions.as_slice())
        .unwrap_or(&[]);
    let lc_traits = extra_catalogs
        .get("LoLChess")
        .map(|c| c.traits.as_slice())
        .unwrap_or(&[]);
    let opgg_champs = extra_catalogs
        .get("OP.GG")
        .map(|c| c.champions.as_slice())
        .unwrap_or(&[]);
    let opgg_traits = extra_catalogs
        .get("OP.GG")
        .map(|c| c.traits.as_slice())
        .unwrap_or(&[]);

    let find_item_ref = |id_or_name: &str| -> Option<&ItemLookupRef> {
        item_map
            .get(id_or_name)
            .or_else(|| item_map.get(&normalize_lookup_key(id_or_name)))
            .or_else(|| item_map.get(&normalize_key_simple(id_or_name)))
    };
    let resolve_item = |raw: &str| -> ItemIconRef {
        let vi_name = translate_item_name(raw, Some(item_map));
        let iref = find_item_ref(raw).or_else(|| find_item_ref(&vi_name));
        ItemIconRef {
            name: vi_name,
            image_url: iref.map(|r| r.image_url.clone()).filter(|s| !s.is_empty()),
        }
    };

    let mut opgg_champ_by_key: HashMap<String, &Value> = HashMap::new();
    for c in opgg_champs {
        if let Some(k) = c.get("key").and_then(|v| v.as_str()) {
            opgg_champ_by_key.insert(k.to_string(), c);
            opgg_champ_by_key.insert(normalize_lookup_key(k), c);
        }
        if let Some(n) = c.get("name").and_then(|v| v.as_str()) {
            opgg_champ_by_key.insert(normalize_lookup_key(n), c);
        }
    }

    let mut opgg_trait_by_key: HashMap<String, &Value> = HashMap::new();
    for t in opgg_traits {
        if let Some(k) = t.get("key").and_then(|v| v.as_str()) {
            opgg_trait_by_key.insert(k.to_string(), t);
            opgg_trait_by_key.insert(normalize_lookup_key(k), t);
        }
        if let Some(n) = t.get("name").and_then(|v| v.as_str()) {
            opgg_trait_by_key.insert(normalize_lookup_key(n), t);
        }
    }

    let mut lc_trait_name_by_key: HashMap<String, String> = HashMap::new();
    for t in lc_traits {
        let Some(name) = t.get("name").and_then(|v| v.as_str()).filter(|s| !s.is_empty()) else {
            continue;
        };
        if let Some(k) = t.get("key").and_then(|v| v.as_str()) {
            lc_trait_name_by_key.insert(k.to_string(), name.to_string());
            lc_trait_name_by_key.insert(normalize_lookup_key(k), name.to_string());
        }
        if let Some(ig) = t.get("ingameKey").and_then(|v| v.as_str()) {
            lc_trait_name_by_key.insert(ig.to_string(), name.to_string());
            lc_trait_name_by_key.insert(normalize_lookup_key(ig), name.to_string());
        }
    }

    let mut champ_by_key: HashMap<String, ChampionInfo> = HashMap::new();
    let mut upsert_champ = |raw: &Value, is_lc: bool, only_if_missing: bool| {
        let raw_id = raw
            .get("ingameKey")
            .or_else(|| raw.get("key"))
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .trim()
            .to_string();
        let raw_key = raw
            .get("key")
            .or_else(|| raw.get("ingameKey"))
            .or_else(|| raw.get("name"))
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .trim()
            .to_string();
        let raw_name = raw
            .get("name")
            .and_then(|v| v.as_str())
            .unwrap_or(&raw_key);
        let clean_name = clean_unit_display_name(raw_name);
        if clean_name.is_empty() {
            return;
        }

        let cost = match raw.get("cost") {
            Some(Value::Array(arr)) => arr.first().and_then(|v| v.as_i64()).unwrap_or(0) as i32,
            Some(Value::Number(n)) => n.as_i64().unwrap_or(0) as i32,
            _ => 0,
        };

        let skill_obj = if is_lc { raw.get("skill") } else { raw.get("ability") };
        let skill_name = skill_obj
            .and_then(|s| s.get("name"))
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .trim()
            .to_string();
        let skill_desc_raw = skill_obj
            .and_then(|s| if is_lc { s.get("desc") } else { s.get("description") })
            .and_then(|v| v.as_str())
            .unwrap_or("");
        let skill_desc = clean_tft_description(skill_desc_raw);
        let skill_icon = skill_obj
            .and_then(|s| s.get("imageUrl"))
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .trim()
            .to_string();
        let skill_stats: Vec<String> = skill_obj
            .and_then(|s| s.get("stats"))
            .and_then(|v| v.as_array())
            .map(|arr| {
                arr.iter()
                    .filter_map(|x| x.as_str())
                    .map(clean_tft_description)
                    .filter(|s| !s.is_empty())
                    .collect()
            })
            .unwrap_or_default();

        if cost <= 0 && skill_name.is_empty() {
            return;
        }

        let dedup_key = normalize_lookup_key(if !raw_id.is_empty() {
            &raw_id
        } else if !raw_key.is_empty() {
            &raw_key
        } else {
            &clean_name
        });

        if only_if_missing && champ_by_key.contains_key(&dedup_key) {
            return;
        }
        let existing = champ_by_key.get(&dedup_key).cloned();
        if let Some(ref ex) = existing {
            if !ex.skill.name.is_empty() && skill_name.is_empty() {
                return;
            }
        }

        let opgg_fb = if is_lc {
            opgg_champ_by_key
                .get(&raw_id)
                .or_else(|| opgg_champ_by_key.get(&normalize_lookup_key(&raw_id)))
                .or_else(|| opgg_champ_by_key.get(&normalize_lookup_key(&clean_name)))
                .copied()
        } else {
            None
        };

        let final_skill_name = if !skill_name.is_empty() {
            skill_name
        } else {
            opgg_fb
                .and_then(|o| o.pointer("/ability/name"))
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .trim()
                .to_string()
        };
        let final_skill_desc = if !skill_desc.is_empty() {
            skill_desc
        } else {
            clean_tft_description(
                opgg_fb
                    .and_then(|o| o.pointer("/ability/description"))
                    .and_then(|v| v.as_str())
                    .unwrap_or(""),
            )
        };

        let cs = opgg_fb
            .and_then(|o| o.get("combatStats"))
            .or_else(|| raw.get("combatStats"));
        let mut hp_arr: Vec<i32> = raw
            .get("health")
            .and_then(|v| v.as_array())
            .map(|a| {
                a.iter()
                    .filter_map(|x| x.as_f64().map(|n| n.round() as i32))
                    .filter(|&n| n > 0)
                    .collect()
            })
            .unwrap_or_default();
        if hp_arr.is_empty() {
            if let Some(h) = cs.and_then(|c| c.get("health")).and_then(|v| v.as_i64()) {
                if h > 0 {
                    hp_arr.push(h as i32);
                }
            }
        }

        let mut ad_arr: Vec<i32> = raw
            .get("attackDamage")
            .and_then(|v| v.as_array())
            .map(|a| {
                a.iter()
                    .filter_map(|x| x.as_f64().map(|n| n.round() as i32))
                    .filter(|&n| n > 0)
                    .collect()
            })
            .unwrap_or_default();
        if ad_arr.is_empty() {
            if let Some(ad) = cs.and_then(|c| c.get("attackDamage")).and_then(|v| v.as_i64()) {
                if ad > 0 {
                    ad_arr.push(ad as i32);
                }
            }
        }

        let starting_mana = skill_obj
            .and_then(|s| s.get("startingMana"))
            .and_then(|v| v.as_i64())
            .or_else(|| cs.and_then(|c| c.get("initialMana")).and_then(|v| v.as_i64()))
            .unwrap_or(0) as i32;
        let max_mana = skill_obj
            .and_then(|s| s.get("skillMana"))
            .and_then(|v| v.as_i64())
            .or_else(|| cs.and_then(|c| c.get("mana")).and_then(|v| v.as_i64()))
            .unwrap_or(0) as i32;
        let armor = raw
            .get("armor")
            .and_then(|v| v.as_f64())
            .or_else(|| cs.and_then(|c| c.get("armor")).and_then(|v| v.as_f64()))
            .unwrap_or(0.0);
        let mr = raw
            .get("magicalResistance")
            .and_then(|v| v.as_f64())
            .or_else(|| cs.and_then(|c| c.get("magicResistance")).and_then(|v| v.as_f64()))
            .unwrap_or(0.0);
        let attack_speed = raw
            .get("attackSpeed")
            .and_then(|v| v.as_f64())
            .or_else(|| cs.and_then(|c| c.get("attackSpeed")).and_then(|v| v.as_f64()))
            .unwrap_or(0.0);
        let range = raw
            .get("attackRange")
            .and_then(|v| v.as_i64())
            .or_else(|| cs.and_then(|c| c.get("range")).and_then(|v| v.as_i64()))
            .unwrap_or(1) as i32;

        let mut vi_traits = Vec::new();
        if let Some(arr) = raw.get("traits").and_then(|v| v.as_array()) {
            for tr in arr {
                if let Some(tr_s) = tr.as_str().filter(|s| !s.is_empty()) {
                    let vi = lc_trait_name_by_key
                        .get(tr_s)
                        .or_else(|| lc_trait_name_by_key.get(&normalize_lookup_key(tr_s)))
                        .cloned()
                        .unwrap_or_else(|| translate_trait_name(tr_s, Some(trait_map)));
                    if !vi.is_empty() && !vi_traits.contains(&vi) {
                        vi_traits.push(vi);
                    }
                }
            }
        }

        let u_rule = unlock_map
            .get(&raw_id)
            .or_else(|| unlock_map.get(&normalize_lookup_key(&raw_id)))
            .or_else(|| unlock_map.get(&raw_key))
            .or_else(|| unlock_map.get(&normalize_lookup_key(&raw_key)))
            .or_else(|| unlock_map.get(&normalize_lookup_key(&clean_name)));
        let lc_unlock_desc = clean_tft_description(
            raw.pointer("/unlock/desc")
                .and_then(|v| v.as_str())
                .unwrap_or(""),
        );
        let unlock_rule = if let Some(u) = u_rule {
            Some(ChampionUnlock {
                vi: u.vi.clone(),
                en: if u.en.is_empty() { None } else { Some(u.en.clone()) },
            })
        } else if !lc_unlock_desc.is_empty() {
            Some(ChampionUnlock {
                vi: lc_unlock_desc,
                en: None,
            })
        } else {
            existing.as_ref().and_then(|e| e.unlock_rule.clone())
        };

        let recommend_items: Vec<ItemIconRef> = raw
            .get("recommendItems")
            .and_then(|v| v.as_array())
            .map(|a| {
                a.iter()
                    .filter_map(|x| x.as_str())
                    .take(6)
                    .map(&resolve_item)
                    .filter(|it| !it.name.is_empty())
                    .collect()
            })
            .unwrap_or_default();

        let c_ref = champ_map
            .get(&raw_id)
            .or_else(|| champ_map.get(&normalize_lookup_key(&raw_id)))
            .or_else(|| champ_map.get(&normalize_lookup_key(&clean_name)));
        let image_url = raw
            .get("imageUrl")
            .or_else(|| raw.get("originalImageUrl"))
            .and_then(|v| v.as_str())
            .filter(|s| !s.is_empty())
            .or_else(|| opgg_fb.and_then(|o| o.get("imageUrl")).and_then(|v| v.as_str()))
            .or_else(|| c_ref.map(|r| r.image_url.as_str()))
            .or_else(|| existing.as_ref().and_then(|e| e.image_url.as_deref()))
            .filter(|s| !s.is_empty())
            .map(|s| s.to_string());

        let ex_stats = existing.as_ref().map(|e| &e.stats);
        let ex_skill = existing.as_ref().map(|e| &e.skill);
        let role = {
            let r = translate_champ_role(raw.get("role").and_then(|v| v.as_str()).unwrap_or(""));
            if !r.is_empty() {
                r
            } else {
                existing.as_ref().map(|e| e.role.clone()).unwrap_or_default()
            }
        };

        let merged = ChampionInfo {
            id: if raw_id.is_empty() { raw_key.clone() } else { raw_id },
            key: raw_key,
            name: clean_name,
            image_url,
            cost: if cost > 0 {
                cost
            } else {
                existing.as_ref().map(|e| e.cost).unwrap_or(1)
            },
            role,
            traits: if !vi_traits.is_empty() {
                vi_traits
            } else {
                existing.as_ref().map(|e| e.traits.clone()).unwrap_or_default()
            },
            stats: ChampionStats {
                hp: if !hp_arr.is_empty() {
                    hp_arr
                } else {
                    ex_stats.map(|s| s.hp.clone()).unwrap_or_default()
                },
                ad: if !ad_arr.is_empty() {
                    ad_arr
                } else {
                    ex_stats.map(|s| s.ad.clone()).unwrap_or_default()
                },
                armor: if armor > 0.0 {
                    armor
                } else {
                    ex_stats.map(|s| s.armor).unwrap_or(0.0)
                },
                mr: if mr > 0.0 {
                    mr
                } else {
                    ex_stats.map(|s| s.mr).unwrap_or(0.0)
                },
                attack_speed: if attack_speed > 0.0 {
                    attack_speed
                } else {
                    ex_stats.map(|s| s.attack_speed).unwrap_or(0.0)
                },
                range: if range > 0 {
                    range
                } else {
                    ex_stats.map(|s| s.range).unwrap_or(1)
                },
                starting_mana: if starting_mana > 0 {
                    starting_mana
                } else {
                    ex_stats.map(|s| s.starting_mana).unwrap_or(0)
                },
                max_mana: if max_mana > 0 {
                    max_mana
                } else {
                    ex_stats.map(|s| s.max_mana).unwrap_or(0)
                },
            },
            skill: ChampionSkill {
                name: if !final_skill_name.is_empty() {
                    final_skill_name
                } else {
                    ex_skill.map(|s| s.name.clone()).unwrap_or_default()
                },
                image_url: if !skill_icon.is_empty() {
                    Some(skill_icon)
                } else {
                    ex_skill.and_then(|s| s.image_url.clone())
                },
                desc: if !final_skill_desc.is_empty() {
                    final_skill_desc
                } else {
                    ex_skill.map(|s| s.desc.clone()).unwrap_or_default()
                },
                stats: if !skill_stats.is_empty() {
                    skill_stats
                } else {
                    ex_skill.map(|s| s.stats.clone()).unwrap_or_default()
                },
            },
            recommend_items: if !recommend_items.is_empty() {
                recommend_items
            } else {
                existing.as_ref().map(|e| e.recommend_items.clone()).unwrap_or_default()
            },
            unlock_rule,
            planner_code: None,
        };

        champ_by_key.insert(dedup_key, merged);
    };

    for c in lc_champs {
        upsert_champ(c, true, false);
    }
    for c in opgg_champs {
        upsert_champ(c, false, true);
    }

    let mut champions: Vec<ChampionInfo> = champ_by_key.into_values().collect();
    champions.sort_by(|a, b| a.cost.cmp(&b.cost).then_with(|| a.name.cmp(&b.name)));

    // Traits list
    let mut trait_by_key: HashMap<String, TraitInfo> = HashMap::new();
    let raw_traits = if !lc_traits.is_empty() { lc_traits } else { opgg_traits };

    for t in raw_traits {
        let Some(t_name_raw) = t.get("name").and_then(|v| v.as_str()).filter(|s| !s.is_empty()) else {
            continue;
        };
        let raw_id = t
            .get("ingameKey")
            .or_else(|| t.get("key"))
            .and_then(|v| v.as_str())
            .unwrap_or(t_name_raw)
            .to_string();
        let raw_key = t
            .get("key")
            .or_else(|| t.get("ingameKey"))
            .and_then(|v| v.as_str())
            .unwrap_or(t_name_raw)
            .to_string();
        let norm_t = normalize_lookup_key(&raw_id);
        let opgg_t = opgg_trait_by_key
            .get(&raw_id)
            .or_else(|| opgg_trait_by_key.get(&norm_t))
            .or_else(|| opgg_trait_by_key.get(&normalize_lookup_key(&raw_key)))
            .or_else(|| opgg_trait_by_key.get(&normalize_lookup_key(t_name_raw)))
            .copied();

        let vi_name = t_name_raw.trim().to_string();
        let desc = clean_tft_description(
            t.get("desc")
                .or_else(|| t.get("description"))
                .and_then(|v| v.as_str())
                .or_else(|| opgg_t.and_then(|o| o.get("description")).and_then(|v| v.as_str()))
                .unwrap_or(""),
        );
        let image_url = t
            .get("whiteImageUrl")
            .or_else(|| t.get("imageUrl"))
            .and_then(|v| v.as_str())
            .filter(|s| !s.is_empty())
            .or_else(|| opgg_t.and_then(|o| o.get("imageUrl")).and_then(|v| v.as_str()))
            .filter(|s| !s.is_empty())
            .map(|s| s.to_string());

        let mut levels = Vec::new();
        let lc_styles = t.get("styles").and_then(|v| v.as_array());
        let lc_stats = t.get("stats").and_then(|v| v.as_object());
        let opgg_levels = opgg_t.and_then(|o| o.get("levels")).and_then(|v| v.as_array());

        if let (Some(styles), Some(stats)) = (lc_styles, lc_stats) {
            if !styles.is_empty() && !stats.is_empty() {
                for st in styles {
                    let cnt = st.get("min").and_then(|v| v.as_i64()).unwrap_or(0) as i32;
                    if cnt == 0 {
                        continue;
                    }
                    let stat_desc = clean_tft_description(
                        stats.get(&cnt.to_string()).and_then(|v| v.as_str()).unwrap_or(""),
                    );
                    levels.push(TraitLevel {
                        count: cnt,
                        style: style_code_to_name(st.get("style")),
                        desc: stat_desc,
                    });
                }
            }
        }
        if levels.is_empty() {
            if let Some(olvs) = opgg_levels {
                for lv in olvs {
                    let cnt = lv.get("count").and_then(|v| v.as_i64()).unwrap_or(0) as i32;
                    if cnt == 0 {
                        continue;
                    }
                    let raw_d = clean_tft_description(
                        lv.get("description").and_then(|v| v.as_str()).unwrap_or(""),
                    );
                    let pat = format!(r"^\(?{}\)?\s*[:)]?\s*", cnt);
                    let cleaned = Regex::new(&pat)
                        .map(|re| re.replace(&raw_d, "").to_string())
                        .unwrap_or(raw_d);
                    levels.push(TraitLevel {
                        count: cnt,
                        style: style_code_to_name(lv.get("style")),
                        desc: cleaned,
                    });
                }
            } else if let Some(styles) = lc_styles {
                for st in styles {
                    let cnt = st.get("min").and_then(|v| v.as_i64()).unwrap_or(0) as i32;
                    if cnt == 0 {
                        continue;
                    }
                    let stat_desc = clean_tft_description(
                        lc_stats
                            .and_then(|m| m.get(&cnt.to_string()))
                            .and_then(|v| v.as_str())
                            .unwrap_or(""),
                    );
                    levels.push(TraitLevel {
                        count: cnt,
                        style: style_code_to_name(st.get("style")),
                        desc: stat_desc,
                    });
                }
            }
        }

        let norm_vi = normalize_lookup_key(&vi_name);
        let norm_rk = normalize_lookup_key(&raw_key);
        let mut trait_champs: Vec<TraitChampionRef> = champions
            .iter()
            .filter(|ch| {
                ch.traits.iter().any(|tr_name| {
                    let n = normalize_lookup_key(tr_name);
                    n == norm_vi || n == norm_rk
                })
            })
            .map(|ch| TraitChampionRef {
                name: ch.name.clone(),
                cost: ch.cost,
                image_url: ch.image_url.clone(),
                unlockable: ch.unlock_rule.is_some(),
            })
            .collect();

        if trait_champs.is_empty() {
            if let Some(ocs) = opgg_t.and_then(|o| o.get("champions")).and_then(|v| v.as_array()) {
                for oc in ocs {
                    let cname = clean_unit_display_name(
                        oc.get("name")
                            .or_else(|| oc.get("key"))
                            .and_then(|v| v.as_str())
                            .unwrap_or(""),
                    );
                    if cname.is_empty() {
                        continue;
                    }
                    let matched = champions
                        .iter()
                        .find(|ch| normalize_lookup_key(&ch.name) == normalize_lookup_key(&cname));
                    trait_champs.push(TraitChampionRef {
                        name: matched.map(|m| m.name.clone()).unwrap_or(cname),
                        cost: matched.map(|m| m.cost).unwrap_or_else(|| {
                            oc.get("cost").and_then(|v| v.as_i64()).unwrap_or(1) as i32
                        }),
                        image_url: matched.and_then(|m| m.image_url.clone()).or_else(|| {
                            oc.get("tileImageUrl")
                                .and_then(|v| v.as_str())
                                .filter(|s| !s.is_empty())
                                .map(|s| s.to_string())
                        }),
                        unlockable: matched.map(|m| m.unlock_rule.is_some()).unwrap_or(false),
                    });
                }
                trait_champs.sort_by(|a, b| a.cost.cmp(&b.cost).then_with(|| a.name.cmp(&b.name)));
            }
        }

        let is_unique = (levels.len() == 1 && levels[0].count == 1)
            || (levels.is_empty() && trait_champs.len() <= 1);
        let trait_type = if t
            .get("type")
            .and_then(|v| v.as_str())
            .unwrap_or("ORIGIN")
            .eq_ignore_ascii_case("CLASS")
        {
            "CLASS".to_string()
        } else {
            "ORIGIN".to_string()
        };

        trait_by_key.entry(norm_vi).or_insert_with(|| TraitInfo {
            id: raw_id,
            key: raw_key,
            name: vi_name,
            trait_type,
            is_unique,
            image_url,
            desc,
            levels,
            champions: trait_champs,
        });
    }

    let mut traits: Vec<TraitInfo> = trait_by_key.into_values().collect();
    traits.sort_by(|a, b| {
        a.is_unique
            .cmp(&b.is_unique)
            .then_with(|| {
                let oa = if a.trait_type == "ORIGIN" { 0 } else { 1 };
                let ob = if b.trait_type == "ORIGIN" { 0 } else { 1 };
                oa.cmp(&ob)
            })
            .then_with(|| a.name.cmp(&b.name))
    });

    (champions, traits)
}

fn enrich_all_data(
    comps: &mut [UnifiedComp],
    augments: &mut [UnifiedAugment],
    items: &mut [UnifiedItem],
    raw_unit_top_builds: HashMap<String, Vec<UnitTopBuild>>,
    cd: &CdragonIndex,
    extra_refs: &HashMap<String, SourceRefs>,
    extra_catalogs: &HashMap<String, SourceCatalog>,
) -> (HashMap<String, Vec<UnitTopBuild>>, Vec<ChampionInfo>, Vec<TraitInfo>) {
    let (champ_map, item_map, trait_map) = build_merged_lookup(cd, extra_refs);
    let unlock_map = load_unlock_map();
    let aug_vi_map = load_augment_vi_map();

    let find_champ = |id_or_name: &str| -> Option<&ChampLookupRef> {
        if id_or_name.is_empty() {
            return None;
        }
        champ_map
            .get(id_or_name)
            .or_else(|| champ_map.get(&normalize_lookup_key(id_or_name)))
            .or_else(|| champ_map.get(&normalize_key_simple(id_or_name)))
    };

    let find_item_ref = |id_or_name: &str| -> Option<&ItemLookupRef> {
        if id_or_name.is_empty() {
            return None;
        }
        item_map
            .get(id_or_name)
            .or_else(|| item_map.get(&normalize_lookup_key(id_or_name)))
            .or_else(|| item_map.get(&normalize_key_simple(id_or_name)))
    };

    let lc_augs = extra_refs.get("LoLChess").map(|r| &r.augments);
    let mt_augs = extra_refs.get("MetaTFT").map(|r| &r.augments);

    let find_aug = |id_or_name: &str, en_name: Option<&str>, mapped_id: Option<&str>| -> Option<AugmentLookupRef> {
        let mut cands: Vec<String> = Vec::new();
        let mut push_cand = |raw: &str| {
            let trimmed = raw.trim();
            if trimmed.is_empty() {
                return;
            }
            let clean = trimmed
                .strip_prefix("ct-aug-")
                .unwrap_or(trimmed)
                .trim()
                .to_string();
            cands.push(trimmed.to_string());
            if clean != trimmed {
                cands.push(clean.clone());
            }
            let mut stripped = clean.as_str();
            for sfx in ["PlusPlus", "Plus", "++", "+", " III", " II", " I"] {
                if let Some(rest) = stripped.strip_suffix(sfx) {
                    stripped = rest.trim();
                    break;
                }
            }
            if !stripped.is_empty() && stripped != clean {
                cands.push(stripped.to_string());
            }
        };
        if let Some(m) = mapped_id {
            push_cand(m);
        }
        push_cand(id_or_name);
        if let Some(en) = en_name {
            push_cand(en);
        }
        if cands.is_empty() {
            return None;
        }

        let lookup_ref_map = |dict_opt: Option<&HashMap<String, AugmentLookupRef>>| -> Option<AugmentLookupRef> {
            let dict = dict_opt?;
            for c in &cands {
                if let Some(v) = dict.get(c) {
                    return Some(v.clone());
                }
                let k1 = normalize_lookup_key(c);
                if !k1.is_empty() {
                    if let Some(v) = dict.get(&k1) {
                        return Some(v.clone());
                    }
                }
                let k2 = normalize_key_simple(c);
                if !k2.is_empty() {
                    if let Some(v) = dict.get(&k2) {
                        return Some(v.clone());
                    }
                }
            }
            None
        };

        let lc = lookup_ref_map(lc_augs);
        let mt = lookup_ref_map(mt_augs);
        let mut cd_hit = None;
        for c in &cands {
            if let Some(v) = cd.augments.get(c) {
                cd_hit = Some(v.clone());
                break;
            }
            let k1 = normalize_lookup_key(c);
            if !k1.is_empty() {
                if let Some(v) = cd.augments.get(&k1) {
                    cd_hit = Some(v.clone());
                    break;
                }
            }
            let k2 = normalize_key_simple(c);
            if !k2.is_empty() {
                if let Some(v) = cd.augments.get(&k2) {
                    cd_hit = Some(v.clone());
                    break;
                }
            }
        }
        if lc.is_none() && mt.is_none() && cd_hit.is_none() {
            return None;
        }

        let is_good_icon = |u: &str| !u.is_empty() && !u.to_ascii_lowercase().contains("missing-t");
        let icon = [
            lc.as_ref().map(|x| x.image_url.as_str()).unwrap_or(""),
            mt.as_ref().map(|x| x.image_url.as_str()).unwrap_or(""),
            cd_hit.as_ref().map(|x| x.icon.as_str()).unwrap_or(""),
        ]
        .into_iter()
        .find(|u| is_good_icon(u))
        .or_else(|| {
            [
                lc.as_ref().map(|x| x.image_url.as_str()).unwrap_or(""),
                mt.as_ref().map(|x| x.image_url.as_str()).unwrap_or(""),
                cd_hit.as_ref().map(|x| x.icon.as_str()).unwrap_or(""),
            ]
            .into_iter()
            .find(|u| !u.is_empty())
        })
        .unwrap_or("")
        .to_string();

        let pick_non_empty = |a: &str, b: &str, c: &str| -> String {
            if !a.is_empty() {
                a.to_string()
            } else if !b.is_empty() {
                b.to_string()
            } else {
                c.to_string()
            }
        };

        Some(AugmentLookupRef {
            api_name: pick_non_empty(
                lc.as_ref().map(|x| x.api_name.as_str()).unwrap_or(""),
                mt.as_ref().map(|x| x.api_name.as_str()).unwrap_or(""),
                cd_hit.as_ref().map(|x| x.api_name.as_str()).unwrap_or(""),
            ),
            name: pick_non_empty(
                lc.as_ref().map(|x| x.name.as_str()).unwrap_or(""),
                mt.as_ref().map(|x| x.name.as_str()).unwrap_or(""),
                cd_hit.as_ref().map(|x| x.name.as_str()).unwrap_or(""),
            ),
            en_name: pick_non_empty(
                lc.as_ref().map(|x| x.en_name.as_str()).unwrap_or(""),
                mt.as_ref().map(|x| x.en_name.as_str()).unwrap_or(""),
                cd_hit.as_ref().map(|x| x.en_name.as_str()).unwrap_or(""),
            ),
            image_url: icon,
            desc: pick_non_empty(
                lc.as_ref().map(|x| x.desc.as_str()).unwrap_or(""),
                cd_hit.as_ref().map(|x| x.desc.as_str()).unwrap_or(""),
                mt.as_ref().map(|x| x.desc.as_str()).unwrap_or(""),
            ),
            tier: lc.as_ref().map(|x| x.tier.clone()).unwrap_or_default(),
        })
    };

    let resolve_item_ref = |raw: &str| -> ItemIconRef {
        let vi_name = translate_item_name(raw, Some(&item_map));
        let iref = find_item_ref(raw).or_else(|| find_item_ref(&vi_name));
        ItemIconRef {
            name: vi_name,
            image_url: iref.map(|r| r.image_url.clone()).filter(|s| !s.is_empty()),
        }
    };

    static RE_TRAIT_CNT: OnceLock<Regex> = OnceLock::new();
    let re_tc = RE_TRAIT_CNT.get_or_init(|| Regex::new(r"^(.*?)\s+(\d+)$").unwrap());

    for c in comps.iter_mut() {
        let mut board_champ_img: HashMap<String, (String, i32)> = HashMap::new();
        for u in &mut c.board {
            if let Some(cref) = find_champ(&u.champion_id).or_else(|| find_champ(&u.name)) {
                if u.image_url.as_deref().unwrap_or("").is_empty() && !cref.image_url.is_empty() {
                    u.image_url = Some(cref.image_url.clone());
                }
                if u.cost == 0 && cref.cost > 0 {
                    u.cost = cref.cost;
                }
            }
            if !u.name.is_empty() {
                board_champ_img.insert(
                    normalize_lookup_key(&u.name),
                    (u.image_url.clone().unwrap_or_default(), u.cost),
                );
            }
            for it in &mut u.items {
                let iref = find_item_ref(&it.id).or_else(|| find_item_ref(&it.name));
                let raw_name = if it.name.is_empty() { it.id.clone() } else { it.name.clone() };
                it.name = translate_item_name(&raw_name, Some(&item_map));
                if it.image_url.as_deref().unwrap_or("").is_empty() {
                    if let Some(r) = iref {
                        if !r.image_url.is_empty() {
                            it.image_url = Some(r.image_url.clone());
                        }
                    }
                }
            }
        }

        c.champions = c
            .champions
            .iter()
            .map(|n| clean_unit_display_name(n))
            .filter(|s| !s.is_empty())
            .collect();
        c.carries = c
            .carries
            .iter()
            .map(|n| clean_unit_display_name(n))
            .filter(|s| !s.is_empty())
            .collect();
        for u in &mut c.board {
            u.name = clean_unit_display_name(&u.name);
        }

        c.items = c
            .items
            .iter()
            .map(|n| translate_item_name(n, Some(&item_map)))
            .collect();
        c.item_priorities = c
            .item_priorities
            .iter()
            .map(|n| translate_item_name(n, Some(&item_map)))
            .collect();
        let prio_src = if !c.item_priorities.is_empty() {
            &c.item_priorities
        } else {
            &c.items
        };
        c.item_priority_icons = prio_src.iter().take(8).map(|n| resolve_item_ref(n)).collect();

        for cb in &mut c.carry_builds {
            let vi_items: Vec<String> = cb
                .items
                .iter()
                .map(|n| translate_item_name(n, Some(&item_map)))
                .collect();
            let clean_champ = clean_unit_display_name(&cb.champion);
            let c_ref = find_champ(&clean_champ);
            let b_ref = board_champ_img.get(&normalize_lookup_key(&clean_champ));
            cb.champion = clean_champ;
            cb.champion_image_url = c_ref
                .map(|r| r.image_url.clone())
                .filter(|s| !s.is_empty())
                .or_else(|| b_ref.map(|b| b.0.clone()).filter(|s| !s.is_empty()));
            cb.champion_cost = c_ref.map(|r| r.cost).filter(|&v| v > 0).or_else(|| b_ref.map(|b| b.1)).unwrap_or(0);
            cb.role = translate_role(&cb.role, &vi_items);
            cb.item_icons = vi_items.iter().map(|n| resolve_item_ref(n)).collect();
            cb.items = vi_items;
        }

        // Attach Set 19 champion unlock rules
        let mut unlock_seen = HashSet::new();
        let mut unlock_rules = Vec::new();
        let mut candidates: Vec<(String, String, String, i32)> = Vec::new();
        for u in &c.board {
            candidates.push((
                u.name.clone(),
                u.champion_id.clone(),
                u.image_url.clone().unwrap_or_default(),
                u.cost,
            ));
        }
        for name in &c.champions {
            candidates.push((name.clone(), name.clone(), String::new(), 0));
        }
        for (name, id, img, cost) in candidates {
            let u_rule = unlock_map
                .get(&id)
                .or_else(|| unlock_map.get(&normalize_lookup_key(&id)))
                .or_else(|| unlock_map.get(&normalize_lookup_key(&name)));
            let Some(u_rule) = u_rule else { continue };
            if !unlock_seen.insert(u_rule.tft_id.clone()) {
                continue;
            }
            let c_ref = find_champ(&id)
                .or_else(|| find_champ(&name))
                .or_else(|| find_champ(&u_rule.champion));
            unlock_rules.push(UnlockRule {
                champion: if name.is_empty() { u_rule.champion.clone() } else { name },
                image_url: if !img.is_empty() {
                    Some(img)
                } else {
                    c_ref.map(|r| r.image_url.clone()).filter(|s| !s.is_empty())
                },
                cost: Some(if cost > 0 { cost } else { c_ref.map(|r| r.cost).unwrap_or(0) }),
                vi: u_rule.vi.clone(),
                en: if u_rule.en.is_empty() { None } else { Some(u_rule.en.clone()) },
            });
        }
        c.unlock_rules = unlock_rules;

        c.traits = c
            .traits
            .iter()
            .map(|tr| {
                if let Some(caps) = re_tc.captures(tr) {
                    format!("{} {}", translate_trait_name(&caps[1], Some(&trait_map)), &caps[2])
                } else {
                    translate_trait_name(tr, Some(&trait_map))
                }
            })
            .collect();

        if c.source != "CoachingTFT" {
            c.name = format_vietnamese_comp_name(c, &trait_map, &aug_vi_map);
            let top_list: Vec<String> = if !c.item_priorities.is_empty() {
                c.item_priorities.iter().take(5).cloned().collect()
            } else {
                c.items.iter().take(5).cloned().collect()
            };
            c.guide = format!(
                "Tướng chính: {}. Trang bị ưu tiên: {}.",
                c.champions.join(", "),
                if top_list.is_empty() {
                    "Linh hoạt".to_string()
                } else {
                    top_list.join(", ")
                }
            );
        }

        for a in &mut c.augments {
            let vi_override = aug_vi_map
                .get(&a.id)
                .or_else(|| aug_vi_map.get(&normalize_lookup_key(&a.id)))
                .or_else(|| aug_vi_map.get(&normalize_lookup_key(&a.name)));
            let aref = find_aug(&a.id, Some(&a.name), vi_override.map(|v| v.id.as_str()));
            if let Some(vo) = vi_override {
                a.name = vo.name.clone();
            } else if c.source == "MetaTFT" {
                if let Some(ref ar) = aref {
                    if !ar.name.is_empty() {
                        a.name = ar.name.clone();
                    }
                }
            }
            if let Some(ref ar) = aref {
                if a.image_url.as_deref().unwrap_or("").is_empty() && !ar.image_url.is_empty() {
                    a.image_url = Some(ar.image_url.clone());
                }
            }
        }
    }

    // Deduplicate identical Vietnamese comp names within the same source
    let mut name_counts: HashMap<String, usize> = HashMap::new();
    for c in comps.iter_mut() {
        if c.source == "CoachingTFT" {
            continue;
        }
        let key = format!("{}:{}", c.source, c.name);
        let prev = *name_counts.get(&key).unwrap_or(&0);
        name_counts.insert(key, prev + 1);
        if prev > 0 {
            let extra = c.carries.get(1).or_else(|| c.champions.get(1)).cloned().unwrap_or_else(|| c.playstyle.clone());
            if !extra.is_empty() && !c.name.to_lowercase().contains(&extra.to_lowercase()) {
                c.name = format!("{} ({})", c.name, extra);
            } else {
                c.name = format!("{} #{}", c.name, prev + 1);
            }
        }
    }

    for a in augments.iter_mut() {
        if a.en_name.is_none() && a.source == "MetaTFT" {
            a.en_name = Some(a.name.clone());
        }
        let clean_id = a.id.strip_prefix("ct-aug-").unwrap_or(&a.id);
        let vi_override = aug_vi_map
            .get(&a.id)
            .or_else(|| aug_vi_map.get(clean_id))
            .or_else(|| aug_vi_map.get(&normalize_lookup_key(clean_id)))
            .or_else(|| aug_vi_map.get(&normalize_lookup_key(&a.name)))
            .or_else(|| a.en_name.as_deref().and_then(|en| aug_vi_map.get(&normalize_lookup_key(en))));
        let aref = find_aug(&a.id, a.en_name.as_deref().or(Some(&a.name)), vi_override.map(|v| v.id.as_str()));
        if let Some(vo) = vi_override {
            if a.source == "MetaTFT" || aref.as_ref().map(|r| r.name.is_empty()).unwrap_or(true) {
                a.name = vo.name.clone();
            } else if let Some(ref ar) = aref {
                a.name = ar.name.clone();
            }
            a.aliases = Some(vo.aliases.clone());
        } else if let Some(ref ar) = aref {
            if a.source == "MetaTFT" && !ar.name.is_empty() {
                a.name = ar.name.clone();
            }
        }
        if let Some(ref ar) = aref {
            if a.en_name.is_none() && !ar.en_name.is_empty() {
                a.en_name = Some(ar.en_name.clone());
            }
            let cur_img = a.image_url.as_deref().unwrap_or("");
            if !ar.image_url.is_empty() && (cur_img.is_empty() || cur_img.to_ascii_lowercase().contains("missing-t")) {
                a.image_url = Some(ar.image_url.clone());
            }
            if a.desc.as_deref().unwrap_or("").is_empty() && !ar.desc.is_empty() {
                a.desc = Some(ar.desc.clone());
            }
            if (a.augment_tier.is_empty() || a.augment_tier == "all") && !ar.tier.is_empty() {
                a.augment_tier = ar.tier.clone();
            }
        }
    }

    for it in items.iter_mut() {
        let iref = find_item_ref(&it.id).or_else(|| find_item_ref(&it.name));
        let raw_n = if it.name.is_empty() { it.id.clone() } else { it.name.clone() };
        it.name = translate_item_name(&raw_n, Some(&item_map));
        if let Some(ir) = iref {
            if it.image_url.as_deref().unwrap_or("").is_empty() && !ir.image_url.is_empty() {
                it.image_url = Some(ir.image_url.clone());
            }
            if !ir.desc.is_empty() {
                it.desc = Some(ir.desc.clone());
            }
        }
    }

    let mut unit_top_builds: HashMap<String, Vec<UnitTopBuild>> = HashMap::new();
    for (unit_name, builds) in raw_unit_top_builds {
        let norm_k = normalize_lookup_key(&unit_name);
        let mapped: Vec<UnitTopBuild> = builds
            .into_iter()
            .map(|b| UnitTopBuild {
                champion: unit_name.clone(),
                avg: b.avg,
                count: b.count,
                items: b.items.into_iter().map(|it| resolve_item_ref(&it.name)).collect(),
            })
            .collect();
        unit_top_builds.insert(norm_k, mapped);
    }

    let (champions, traits) =
        build_champions_and_traits(extra_catalogs, &champ_map, &item_map, &trait_map, &unlock_map);

    let mut champ_traits_by_norm: HashMap<String, Vec<String>> = HashMap::new();
    for ch in &champions {
        champ_traits_by_norm.insert(normalize_lookup_key(&ch.name), ch.traits.clone());
        if !ch.key.is_empty() {
            champ_traits_by_norm.insert(normalize_lookup_key(&ch.key), ch.traits.clone());
        }
        if !ch.id.is_empty() {
            champ_traits_by_norm.insert(normalize_lookup_key(&ch.id), ch.traits.clone());
        }
    }
    let mut trait_info_by_norm: HashMap<String, &TraitInfo> = HashMap::new();
    for tr in &traits {
        trait_info_by_norm.insert(normalize_lookup_key(&tr.name), tr);
        if !tr.key.is_empty() {
            trait_info_by_norm.insert(normalize_lookup_key(&tr.key), tr);
        }
        if !tr.id.is_empty() {
            trait_info_by_norm.insert(normalize_lookup_key(&tr.id), tr);
        }
    }

    static RE_UNIQUE_SUFFIX: OnceLock<Regex> = OnceLock::new();
    let re_unique_suffix = RE_UNIQUE_SUFFIX
        .get_or_init(|| Regex::new(r"(?i)(?:Unique\s*Trait|Superstar\s*Trait).*$").unwrap());

    for c in comps.iter_mut() {
        let mut board_counts: HashMap<String, i32> = HashMap::new();
        let mut seen_board_champs: HashSet<String> = HashSet::new();
        for u in &c.board {
            let ck = normalize_lookup_key(if !u.name.is_empty() { &u.name } else { &u.champion_id });
            if !ck.is_empty() && seen_board_champs.insert(ck.clone()) {
                if let Some(tr_list) = champ_traits_by_norm.get(&ck) {
                    for tr_name in tr_list {
                        let tk = normalize_lookup_key(tr_name);
                        *board_counts.entry(tk).or_insert(0) += 1;
                    }
                }
            }
            for it in &u.items {
                if let Some(rest) = it.name.strip_prefix("Ấn ") {
                    if let Some(ti) = trait_info_by_norm.get(&normalize_lookup_key(rest)).copied() {
                        let tk = normalize_lookup_key(&ti.name);
                        *board_counts.entry(tk).or_insert(0) += 1;
                    }
                }
            }
        }

        let has_board_traits = !board_counts.is_empty();
        let mut resolved_map: HashMap<String, (String, i32, Option<&TraitInfo>)> = HashMap::new();
        if !c.traits.is_empty() {
            for tr_str in &c.traits {
                let (raw_name, raw_num) = if let Some(caps) = re_tc.captures(tr_str) {
                    (
                        caps[1].trim().to_string(),
                        caps[2].parse::<i32>().unwrap_or(1),
                    )
                } else {
                    (tr_str.trim().to_string(), 1)
                };
                let tk = normalize_lookup_key(&raw_name);
                let mut tr_info = trait_info_by_norm.get(&tk).copied();
                if tr_info.is_none() && re_unique_suffix.is_match(&raw_name) {
                    let prefix = re_unique_suffix.replace(&raw_name, "");
                    let ck = normalize_lookup_key(&prefix);
                    if let Some(tr_list) = champ_traits_by_norm.get(&ck) {
                        for tn in tr_list {
                            if let Some(ti) = trait_info_by_norm.get(&normalize_lookup_key(tn)).copied() {
                                if ti.is_unique {
                                    tr_info = Some(ti);
                                    break;
                                }
                            }
                        }
                    }
                }
                if tr_info.is_none() && has_board_traits {
                    continue;
                }
                let final_name = tr_info.map(|t| t.name.clone()).unwrap_or(raw_name);
                let final_key = normalize_lookup_key(&final_name);
                let board_cnt = *board_counts.get(&final_key).unwrap_or(&0);
                let final_count = if c.source == "MetaTFT" {
                    if let Some(ti) = tr_info {
                        if ti.is_unique {
                            board_cnt.max(1)
                        } else if !ti.levels.is_empty() {
                            let idx = (raw_num - 1).max(0) as usize;
                            let tier_min = ti.levels.get(idx).map(|l| l.count).unwrap_or(raw_num);
                            board_cnt.max(tier_min)
                        } else if board_cnt > 0 {
                            board_cnt
                        } else {
                            raw_num
                        }
                    } else if board_cnt > 0 {
                        board_cnt
                    } else {
                        raw_num
                    }
                } else if board_cnt > 0 {
                    raw_num.max(board_cnt)
                } else {
                    raw_num
                };

                if !final_name.is_empty() && !resolved_map.contains_key(&final_key) {
                    resolved_map.insert(final_key, (final_name, final_count, tr_info));
                }
            }
        }
        if has_board_traits {
            for (tk, cnt) in &board_counts {
                if let Some(tr_info) = trait_info_by_norm.get(tk).copied() {
                    let min_req = if tr_info.is_unique {
                        1
                    } else {
                        tr_info.levels.first().map(|l| l.count).unwrap_or(2)
                    };
                    if *cnt >= min_req {
                        let final_key = normalize_lookup_key(&tr_info.name);
                        resolved_map
                            .entry(final_key)
                            .and_modify(|e| {
                                if *cnt > e.1 {
                                    e.1 = *cnt;
                                }
                            })
                            .or_insert_with(|| (tr_info.name.clone(), *cnt, Some(tr_info)));
                    }
                }
            }
        }

        let style_weight = |cnt: i32, tr_opt: Option<&TraitInfo>| -> i32 {
            let Some(ti) = tr_opt else { return 1 };
            if ti.is_unique && cnt >= 1 {
                return 2;
            }
            let mut best = 0;
            for lv in &ti.levels {
                if lv.count <= cnt {
                    let w = match lv.style.as_str() {
                        "chromatic" => 6,
                        "gold" => 5,
                        "silver" => 4,
                        "bronze" => 3,
                        _ => 2,
                    };
                    if w > best {
                        best = w;
                    }
                }
            }
            best
        };

        let mut items_vec: Vec<(String, i32, i32)> = resolved_map
            .into_values()
            .map(|(n, cnt, ti)| {
                let w = style_weight(cnt, ti);
                (n, cnt, w)
            })
            .collect();
        items_vec.sort_by(|a, b| b.2.cmp(&a.2).then_with(|| b.1.cmp(&a.1)));
        c.traits = items_vec
            .into_iter()
            .map(|(n, cnt, _)| format!("{} {}", n, cnt))
            .collect();
    }

    (unit_top_builds, champions, traits)
}

fn is_old_set_patch(patch: &str, live_set_num: i32) -> bool {
    if patch.trim().is_empty() || live_set_num <= 0 {
        return false;
    }
    static RE_PATCH_SET: OnceLock<Regex> = OnceLock::new();
    let re = RE_PATCH_SET
        .get_or_init(|| Regex::new(r"(?i)(?:^|v|set\s*|tftset)(\d{1,2})(?:\.\d|[a-z]|\b|$)").unwrap());
    let Some(caps) = re.captures(patch.trim()) else {
        return false;
    };
    let Ok(num) = caps[1].parse::<i32>() else {
        return false;
    };
    num >= 1 && num < live_set_num
}

fn filter_current_set_comps(
    comps: Vec<UnifiedComp>,
    live_set_name: &str,
    champions: &[ChampionInfo],
) -> Vec<UnifiedComp> {
    static RE_SET_NUM: OnceLock<Regex> = OnceLock::new();
    let re_num = RE_SET_NUM.get_or_init(|| Regex::new(r"(\d{1,2})").unwrap());
    let live_set_num = re_num
        .captures(live_set_name)
        .and_then(|c| c[1].parse::<i32>().ok())
        .unwrap_or(19);

    let mut active_champ_set: HashSet<String> = HashSet::new();
    for ch in champions {
        if !ch.name.is_empty() {
            active_champ_set.insert(normalize_lookup_key(&ch.name));
        }
        if !ch.key.is_empty() {
            active_champ_set.insert(normalize_lookup_key(&ch.key));
        }
        if !ch.id.is_empty() {
            active_champ_set.insert(normalize_lookup_key(&ch.id));
        }
    }

    comps
        .into_iter()
        .filter(|c| {
            if is_old_set_patch(&c.patch, live_set_num) {
                return false;
            }
            if active_champ_set.len() >= 40 {
                let units: Vec<String> = if !c.champions.is_empty() {
                    c.champions.iter().filter(|s| !s.is_empty()).cloned().collect()
                } else {
                    c.board
                        .iter()
                        .map(|u| u.name.clone())
                        .filter(|s| !s.is_empty())
                        .collect()
                };
                if units.len() >= 4 {
                    let hits = units
                        .iter()
                        .filter(|u| active_champ_set.contains(&normalize_lookup_key(u)))
                        .count();
                    if (hits as f64) / (units.len() as f64) < 0.4 {
                        return false;
                    }
                }
            }
            true
        })
        .collect()
}

pub fn enrich_comp_details(mut details: Value, snap: &MetaSnapshot) -> Value {
    let mut champ_by_key: HashMap<String, &ChampionInfo> = HashMap::new();
    for ch in &snap.champions {
        if !ch.name.is_empty() {
            champ_by_key.insert(normalize_lookup_key(&ch.name), ch);
        }
        if !ch.key.is_empty() {
            champ_by_key.insert(normalize_lookup_key(&ch.key), ch);
        }
        if !ch.id.is_empty() {
            champ_by_key.insert(normalize_lookup_key(&ch.id), ch);
        }
    }

    #[derive(Clone, Default)]
    struct ItemRichRef {
        name: String,
        image_url: String,
        composition: Vec<String>,
    }
    let mut item_by_key: HashMap<String, ItemRichRef> = HashMap::new();
    for it in &snap.items {
        let img = it.image_url.clone().unwrap_or_default();
        let entry = ItemRichRef {
            name: it.name.clone(),
            image_url: img,
            composition: Vec::new(),
        };
        if !it.name.is_empty() {
            item_by_key.insert(normalize_lookup_key(&it.name), entry.clone());
        }
        if !it.id.is_empty() {
            item_by_key.insert(normalize_lookup_key(&it.id), entry);
        }
    }
    for (k, v) in &snap.catalog.items {
        let kn = normalize_lookup_key(k);
        let vn = normalize_lookup_key(&v.name);
        let prev_img = item_by_key
            .get(&kn)
            .or_else(|| item_by_key.get(&vn))
            .map(|x| x.image_url.clone())
            .unwrap_or_default();
        let img = if !v.icon.is_empty() { v.icon.clone() } else { prev_img };
        let entry = ItemRichRef {
            name: if v.name.is_empty() { k.clone() } else { v.name.clone() },
            image_url: img,
            composition: v.composition.clone(),
        };
        if !kn.is_empty() {
            item_by_key.insert(kn, entry.clone());
        }
        if !vn.is_empty() {
            item_by_key.insert(vn, entry);
        }
    }

    let mut trait_by_key: HashMap<String, &TraitInfo> = HashMap::new();
    for tr in &snap.traits {
        if !tr.name.is_empty() {
            trait_by_key.insert(normalize_lookup_key(&tr.name), tr);
        }
        if !tr.key.is_empty() {
            trait_by_key.insert(normalize_lookup_key(&tr.key), tr);
        }
        if !tr.id.is_empty() {
            trait_by_key.insert(normalize_lookup_key(&tr.id), tr);
        }
    }

    let mut aug_by_key: HashMap<String, &UnifiedAugment> = HashMap::new();
    for a in &snap.augments {
        if !a.id.is_empty() {
            aug_by_key.insert(normalize_lookup_key(&a.id), a);
        }
        if !a.name.is_empty() {
            aug_by_key.insert(normalize_lookup_key(&a.name), a);
        }
        if let Some(ref en) = a.en_name {
            if !en.is_empty() {
                aug_by_key.insert(normalize_lookup_key(en), a);
            }
        }
        if let Some(ref aliases) = a.aliases {
            for al in aliases {
                aug_by_key.insert(normalize_lookup_key(al), a);
            }
        }
    }

    let mut comp_by_cluster: HashMap<String, &UnifiedComp> = HashMap::new();
    for c in &snap.comps {
        if c.source == "MetaTFT" {
            if let Some(ref cid) = c.cluster_id {
                comp_by_cluster.insert(cid.clone(), c);
            }
        }
    }

    let enrich_unit_obj = |u: &mut Value| {
        let id = u.get("id").and_then(|v| v.as_str()).unwrap_or("").to_string();
        let name = u.get("name").and_then(|v| v.as_str()).unwrap_or("").to_string();
        if let Some(ch) = champ_by_key
            .get(&normalize_lookup_key(&id))
            .or_else(|| champ_by_key.get(&normalize_lookup_key(&name)))
        {
            if let Some(obj) = u.as_object_mut() {
                obj.insert("name".to_string(), Value::String(ch.name.clone()));
                if let Some(ref img) = ch.image_url {
                    obj.insert("imageUrl".to_string(), Value::String(img.clone()));
                }
                obj.insert("cost".to_string(), serde_json::json!(ch.cost));
                obj.insert("unlockable".to_string(), Value::Bool(ch.unlock_rule.is_some()));
            }
        }
    };

    let resolve_item_full = |id: &str, name: &str| -> (String, String, Vec<String>) {
        let vi_name = translate_item_name(if !name.is_empty() { name } else { id }, None);
        let r = item_by_key
            .get(&normalize_lookup_key(id))
            .or_else(|| item_by_key.get(&normalize_lookup_key(&vi_name)))
            .or_else(|| item_by_key.get(&normalize_lookup_key(name)));
        let final_name = if let Some(ref rr) = r {
            if rr.name.chars().any(|c| ('\u{00c0}'..='\u{1ef9}').contains(&c)) {
                rr.name.clone()
            } else if !vi_name.is_empty() {
                vi_name
            } else {
                rr.name.clone()
            }
        } else if !vi_name.is_empty() {
            vi_name
        } else {
            name.to_string()
        };
        let img = r.map(|rr| rr.image_url.clone()).unwrap_or_default();
        let comp = r.map(|rr| rr.composition.clone()).unwrap_or_default();
        (final_name, img, comp)
    };

    if let Some(early) = details.get_mut("earlyOptions").and_then(|v| v.as_array_mut()) {
        for row in early.iter_mut() {
            if let Some(units) = row.get_mut("units").and_then(|v| v.as_array_mut()) {
                for u in units.iter_mut() {
                    enrich_unit_obj(u);
                }
            }
        }
    }

    static RE_TR_CNT: OnceLock<Regex> = OnceLock::new();
    let re_tr_cnt = RE_TR_CNT.get_or_init(|| Regex::new(r"^(.*?)\s+(\d+)$").unwrap());
    static RE_TR_VER: OnceLock<Regex> = OnceLock::new();
    let re_tr_ver = RE_TR_VER.get_or_init(|| Regex::new(r"(19|18|17)$").unwrap());

    if let Some(lvl_opts) = details.get_mut("levelOptions").and_then(|v| v.as_object_mut()) {
        for rows in lvl_opts.values_mut() {
            if let Some(arr) = rows.as_array_mut() {
                for r in arr.iter_mut() {
                    if let Some(units) = r.get_mut("units").and_then(|v| v.as_array_mut()) {
                        for u in units.iter_mut() {
                            enrich_unit_obj(u);
                        }
                    }
                    if let Some(traits_arr) = r.get_mut("traits").and_then(|v| v.as_array_mut()) {
                        for tv in traits_arr.iter_mut() {
                            let raw_s = tv.as_str().unwrap_or("").to_string();
                            let (t_name, tier_idx) = if let Some(caps) = re_tr_cnt.captures(&raw_s) {
                                (caps[1].to_string(), caps[2].parse::<usize>().unwrap_or(1))
                            } else {
                                (raw_s, 1)
                            };
                            let k = re_tr_ver.replace(&normalize_lookup_key(&t_name), "").to_string();
                            let tr_opt = trait_by_key.get(&k).copied().or_else(|| {
                                let vi_t = translate_trait_name(&t_name, None);
                                trait_by_key.get(&normalize_lookup_key(&vi_t)).copied()
                            });
                            let disp_name = tr_opt
                                .map(|tr| tr.name.clone())
                                .unwrap_or_else(|| translate_trait_name(&t_name, None));
                            let unit_cnt = tr_opt
                                .map(|tr| {
                                    if tr.is_unique {
                                        1
                                    } else {
                                        tr.levels
                                            .get(tier_idx.saturating_sub(1))
                                            .map(|l| l.count)
                                            .unwrap_or(tier_idx as i32)
                                    }
                                })
                                .unwrap_or(tier_idx as i32);
                            *tv = Value::String(format!("{} {}", unit_cnt, disp_name));
                        }
                    }
                }
            }
        }
    }

    if let Some(unit_stats) = details.get_mut("unitStats").and_then(|v| v.as_array_mut()) {
        for u in unit_stats.iter_mut() {
            enrich_unit_obj(u);
        }
    }

    let mut carousel_acc: HashMap<String, (String, String, i32)> = HashMap::new();
    if let Some(item_stats) = details.get_mut("itemStats").and_then(|v| v.as_array_mut()) {
        for (idx, it) in item_stats.iter_mut().enumerate() {
            let iid = it.get("id").and_then(|v| v.as_str()).unwrap_or("").to_string();
            let iname = it.get("name").and_then(|v| v.as_str()).unwrap_or("").to_string();
            let (final_name, img, comp) = resolve_item_full(&iid, &iname);
            if idx < 12 {
                for part in comp {
                    let (pn, pimg, _) = resolve_item_full(&part, &part);
                    if !pn.is_empty() {
                        carousel_acc
                            .entry(pn.clone())
                            .and_modify(|e| e.2 += 1)
                            .or_insert((pn, pimg, 1));
                    }
                }
            }
            if let Some(obj) = it.as_object_mut() {
                obj.insert("name".to_string(), Value::String(final_name));
                if !img.is_empty() {
                    obj.insert("imageUrl".to_string(), Value::String(img));
                }
                if let Some(holders) = obj.get_mut("units").and_then(|v| v.as_array_mut()) {
                    for h in holders.iter_mut() {
                        enrich_unit_obj(h);
                    }
                }
            }
        }
    }
    let mut carousel_vec: Vec<(String, String, i32)> = carousel_acc.into_values().collect();
    carousel_vec.sort_by(|a, b| b.2.cmp(&a.2));
    let carousel_counts: Vec<Value> = carousel_vec
        .into_iter()
        .take(10)
        .map(|(n, img, cnt)| serde_json::json!({ "name": n, "imageUrl": img, "count": cnt }))
        .collect();
    if let Some(obj) = details.as_object_mut() {
        obj.insert("carouselCounts".to_string(), Value::Array(carousel_counts));
    }

    if let Some(builds) = details.get_mut("builds").and_then(|v| v.as_array_mut()) {
        for b in builds.iter_mut() {
            let uid = b.get("unitId").and_then(|v| v.as_str()).unwrap_or("").to_string();
            let uname = b.get("unitName").and_then(|v| v.as_str()).unwrap_or("").to_string();
            if let Some(ch) = champ_by_key
                .get(&normalize_lookup_key(&uid))
                .or_else(|| champ_by_key.get(&normalize_lookup_key(&uname)))
            {
                if let Some(obj) = b.as_object_mut() {
                    obj.insert("unitName".to_string(), Value::String(ch.name.clone()));
                    if let Some(ref img) = ch.image_url {
                        obj.insert("unitImageUrl".to_string(), Value::String(img.clone()));
                    }
                    obj.insert("unitCost".to_string(), serde_json::json!(ch.cost));
                    obj.insert("unitUnlockable".to_string(), Value::Bool(ch.unlock_rule.is_some()));
                }
            }
            if let Some(items_arr) = b.get_mut("items").and_then(|v| v.as_array_mut()) {
                for it in items_arr.iter_mut() {
                    let iid = it.get("id").and_then(|v| v.as_str()).unwrap_or("").to_string();
                    let iname = it.get("name").and_then(|v| v.as_str()).unwrap_or("").to_string();
                    let (fn_name, img, _) = resolve_item_full(&iid, &iname);
                    if let Some(obj) = it.as_object_mut() {
                        obj.insert("name".to_string(), Value::String(fn_name));
                        if !img.is_empty() {
                            obj.insert("imageUrl".to_string(), Value::String(img));
                        }
                    }
                }
            }
        }
    }

    if let Some(tr_stats) = details.get_mut("traitStats").and_then(|v| v.as_array_mut()) {
        for t in tr_stats.iter_mut() {
            let tid = t.get("id").and_then(|v| v.as_str()).unwrap_or("").to_string();
            let tname = t.get("name").and_then(|v| v.as_str()).unwrap_or("").to_string();
            let tk = re_tr_ver.replace(&normalize_lookup_key(if !tid.is_empty() { &tid } else { &tname }), "").to_string();
            let tr_opt = trait_by_key
                .get(&tk)
                .copied()
                .or_else(|| trait_by_key.get(&normalize_lookup_key(&tname)).copied());
            if let Some(obj) = t.as_object_mut() {
                if let Some(tr) = tr_opt {
                    obj.insert("name".to_string(), Value::String(tr.name.clone()));
                    if let Some(ref img) = tr.image_url {
                        obj.insert("imageUrl".to_string(), Value::String(img.clone()));
                    }
                } else {
                    obj.insert("name".to_string(), Value::String(translate_trait_name(&tname, None)));
                }
                if let Some(lvs) = obj.get_mut("levels").and_then(|v| v.as_array_mut()) {
                    for lv in lvs.iter_mut() {
                        let lvl_num = lv.get("level").and_then(|v| v.as_u64()).unwrap_or(1) as usize;
                        if let Some(tr) = tr_opt {
                            let (uc, st) = if tr.is_unique {
                                (1, "unique".to_string())
                            } else if let Some(m) = tr.levels.get(lvl_num.saturating_sub(1)) {
                                (m.count, m.style.clone())
                            } else {
                                (lvl_num as i32, "bronze".to_string())
                            };
                            if let Some(lv_obj) = lv.as_object_mut() {
                                lv_obj.insert("unitCount".to_string(), serde_json::json!(uc));
                                lv_obj.insert("style".to_string(), Value::String(st));
                            }
                        }
                    }
                }
            }
        }
    }

    if let Some(aug_tiers) = details.pointer_mut("/proGuide/augmentTiers").and_then(|v| v.as_array_mut()) {
        for tg in aug_tiers.iter_mut() {
            if let Some(augs) = tg.get_mut("augments").and_then(|v| v.as_array_mut()) {
                for a in augs.iter_mut() {
                    let aid = a.get("id").and_then(|v| v.as_str()).unwrap_or("").to_string();
                    let aname = a.get("name").and_then(|v| v.as_str()).unwrap_or("").to_string();
                    if let Some(found) = aug_by_key
                        .get(&normalize_lookup_key(&aid))
                        .or_else(|| aug_by_key.get(&normalize_lookup_key(&aname)))
                    {
                        if let Some(obj) = a.as_object_mut() {
                            obj.insert("name".to_string(), Value::String(found.name.clone()));
                            if let Some(ref img) = found.image_url {
                                obj.insert("imageUrl".to_string(), Value::String(img.clone()));
                            }
                            if let Some(ref d) = found.desc {
                                obj.insert("desc".to_string(), Value::String(d.clone()));
                            }
                        }
                    }
                }
            }
        }
    }

    let enrich_counter_list = |arr: &mut Vec<Value>| {
        for row in arr.iter_mut() {
            let cid = row.get("clusterId").and_then(|v| v.as_str()).unwrap_or("").to_string();
            if let Some(opp) = comp_by_cluster.get(&cid) {
                let units_val: Vec<Value> = opp
                    .board
                    .iter()
                    .take(9)
                    .map(|u| {
                        let ch = champ_by_key
                            .get(&normalize_lookup_key(&u.champion_id))
                            .or_else(|| champ_by_key.get(&normalize_lookup_key(&u.name)));
                        let img = u
                            .image_url
                            .as_deref()
                            .filter(|s| !s.is_empty())
                            .or_else(|| ch.and_then(|c| c.image_url.as_deref()))
                            .unwrap_or("");
                        let cost = if u.cost > 0 { u.cost } else { ch.map(|c| c.cost).unwrap_or(1) };
                        let unlockable = ch.map(|c| c.unlock_rule.is_some()).unwrap_or(false);
                        serde_json::json!({
                            "id": u.champion_id,
                            "name": u.name,
                            "imageUrl": img,
                            "cost": cost,
                            "unlockable": unlockable,
                        })
                    })
                    .collect();
                if let Some(obj) = row.as_object_mut() {
                    obj.insert("compName".to_string(), Value::String(opp.name.clone()));
                    obj.insert("units".to_string(), Value::Array(units_val));
                }
            } else if let Some(obj) = row.as_object_mut() {
                obj.insert("compName".to_string(), Value::String(format!("Đội hình #{}", cid)));
            }
        }
    };
    if let Some(fav) = details.pointer_mut("/counters/favorable").and_then(|v| v.as_array_mut()) {
        enrich_counter_list(fav);
    }
    if let Some(unfav) = details.pointer_mut("/counters/unfavorable").and_then(|v| v.as_array_mut()) {
        enrich_counter_list(unfav);
    }

    if let Some(carousel) = details.get_mut("firstCarousel").and_then(|v| v.as_array_mut()) {
        for it in carousel.iter_mut() {
            let name = it.get("name").and_then(|v| v.as_str()).unwrap_or("").to_string();
            let (fn_name, img, _) = resolve_item_full(&name, &name);
            if let Some(obj) = it.as_object_mut() {
                obj.insert("name".to_string(), Value::String(fn_name));
                if !img.is_empty() {
                    obj.insert("imageUrl".to_string(), Value::String(img));
                }
            }
        }
    }
    details
}

#[derive(Clone)]
pub struct Aggregator {
    inner: Arc<AggregatorInner>,
}

struct AggregatorInner {
    snapshot: RwLock<Option<MetaSnapshot>>,
    auto_sync_minutes: RwLock<u64>,
    client: reqwest::Client,
}

impl Aggregator {
    pub fn new() -> Self {
        let disk = Self::load_disk_cache();
        let client = reqwest::Client::builder()
            .gzip(true)
            .deflate(true)
            .build()
            .unwrap_or_else(|_| reqwest::Client::new());
        Self {
            inner: Arc::new(AggregatorInner {
                snapshot: RwLock::new(disk),
                auto_sync_minutes: RwLock::new(DEFAULT_INTERVAL_MIN),
                client,
            }),
        }
    }

    pub fn client(&self) -> &reqwest::Client {
        &self.inner.client
    }

    pub fn load_disk_cache() -> Option<MetaSnapshot> {
        let content = fs::read_to_string(cache_file(SNAPSHOT_FILE)).ok()?;
        let parsed: MetaSnapshot = serde_json::from_str(&content).ok()?;
        if parsed.schema_version != SCHEMA_VERSION {
            return None;
        }
        Some(parsed)
    }

    fn save_disk_cache(snap: &MetaSnapshot) {
        if ensure_cache_dir().is_ok() {
            if let Ok(json_str) = serde_json::to_string(snap) {
                let _ = fs::write(cache_file(SNAPSHOT_FILE), json_str);
            }
        }
    }

    pub async fn get_cached(&self) -> Option<MetaSnapshot> {
        self.inner.snapshot.read().await.clone()
    }

    pub async fn get_snapshot(&self) -> MetaSnapshot {
        if let Some(s) = self.inner.snapshot.read().await.clone() {
            return s;
        }
        self.sync_now().await
    }

    pub async fn set_interval_minutes(&self, mins: u64) -> u64 {
        let clamped = mins.max(5);
        *self.inner.auto_sync_minutes.write().await = clamped;
        clamped
    }

    pub async fn get_interval_minutes(&self) -> u64 {
        *self.inner.auto_sync_minutes.read().await
    }

    pub async fn sync_now(&self) -> MetaSnapshot {
        let client = &self.inner.client;
        let (cd, ct_res, meta_res, tt_res, lc_res, opgg_res) = tokio::join!(
            get_cdragon_index(client, false),
            fetch_coaching_tft(client),
            fetch_meta_tft(client),
            fetch_tftactics(client),
            fetch_lolchess(client),
            fetch_opgg(client),
        );

        let prev_snap = self.inner.snapshot.read().await.clone();

        let source_entries: [(&str, Result<RawSourceResult, String>); 5] = [
            ("CoachingTFT", ct_res),
            ("MetaTFT", meta_res),
            ("OP.GG", opgg_res),
            ("TFTactics", tt_res),
            ("LoLChess", lc_res),
        ];

        let mut comps: Vec<UnifiedComp> = Vec::new();
        let mut augments: Vec<UnifiedAugment> = Vec::new();
        let mut items: Vec<UnifiedItem> = Vec::new();
        let mut source_statuses: HashMap<String, SourceStatus> = HashMap::new();
        let mut extra_refs: HashMap<String, SourceRefs> = HashMap::new();
        let mut extra_catalogs: HashMap<String, SourceCatalog> = HashMap::new();
        let mut raw_unit_top_builds: HashMap<String, Vec<UnitTopBuild>> = HashMap::new();

        for (name, res) in source_entries {
            match res {
                Ok(v) => {
                    let count = v.comps.len();
                    let aug_cnt = v.augments.len();
                    let it_cnt = v.items.len();
                    comps.extend(v.comps);
                    augments.extend(v.augments);
                    items.extend(v.items);
                    if let Some(r) = v.refs {
                        extra_refs.insert(name.to_string(), r);
                    }
                    if let Some(cat) = v.catalog {
                        extra_catalogs.insert(name.to_string(), cat);
                    }
                    if !v.unit_top_builds.is_empty() {
                        raw_unit_top_builds = v.unit_top_builds;
                    }
                    source_statuses.insert(
                        name.to_string(),
                        SourceStatus {
                            ok: v.ok,
                            count,
                            augments: aug_cnt,
                            items: it_cnt,
                            patch: v.patch,
                            fetched_at: Some(v.fetched_at),
                            error: None,
                        },
                    );
                }
                Err(err) => {
                    let prev_comps: Vec<UnifiedComp> = prev_snap
                        .as_ref()
                        .map(|p| p.comps.iter().filter(|c| c.source == name).cloned().collect())
                        .unwrap_or_default();
                    let prev_augs: Vec<UnifiedAugment> = prev_snap
                        .as_ref()
                        .map(|p| p.augments.iter().filter(|a| a.source == name).cloned().collect())
                        .unwrap_or_default();
                    let prev_items: Vec<UnifiedItem> = prev_snap
                        .as_ref()
                        .map(|p| p.items.iter().filter(|i| i.source == name).cloned().collect())
                        .unwrap_or_default();
                    let cnt = prev_comps.len();
                    let acnt = prev_augs.len();
                    let icnt = prev_items.len();
                    comps.extend(prev_comps);
                    augments.extend(prev_augs);
                    items.extend(prev_items);
                    source_statuses.insert(
                        name.to_string(),
                        SourceStatus {
                            ok: false,
                            count: cnt,
                            augments: acnt,
                            items: icnt,
                            patch: String::new(),
                            fetched_at: prev_snap
                                .as_ref()
                                .and_then(|p| p.sources.get(name))
                                .and_then(|s| s.fetched_at.clone()),
                            error: Some(err),
                        },
                    );
                }
            }
        }

        let (unit_top_builds, mut champions, traits) = enrich_all_data(
            &mut comps,
            &mut augments,
            &mut items,
            raw_unit_top_builds,
            &cd,
            &extra_refs,
            &extra_catalogs,
        );

        let mut champ_icons = HashMap::new();
        for (k, v) in &cd.champions {
            if !v.icon.is_empty() {
                champ_icons.insert(
                    k.clone(),
                    CatalogChampIcon {
                        name: v.name.clone(),
                        icon: v.icon.clone(),
                        cost: v.cost,
                        traits: v.traits.clone(),
                    },
                );
            }
        }
        let mut item_icons = HashMap::new();
        for (k, v) in &cd.items {
            if !v.icon.is_empty() {
                item_icons.insert(
                    k.clone(),
                    CatalogItemIcon {
                        name: v.name.clone(),
                        icon: v.icon.clone(),
                        composition: v.composition.clone(),
                    },
                );
            }
        }

        let set_name = source_statuses
            .get("MetaTFT")
            .map(|s| s.patch.clone())
            .filter(|s| !s.is_empty())
            .unwrap_or_else(|| {
                if !cd.latest_set_name.is_empty() {
                    cd.latest_set_name.clone()
                } else {
                    "TFTSet19".to_string()
                }
            });

        let mut comps = filter_current_set_comps(comps, &set_name, &champions);
        for (name, st) in source_statuses.iter_mut() {
            st.count = comps.iter().filter(|c| &c.source == name).count();
        }

        let empty_codes: HashMap<String, String> = HashMap::new();
        let planner_codes = extra_refs
            .get("MetaTFT")
            .map(|r| &r.planner_codes)
            .unwrap_or(&empty_codes);

        let resolve_unit_code = |raw_id: &str, raw_name: &str, hint: &str| -> Option<String> {
            let sid = raw_id.trim();
            let sname = raw_name.trim();
            if !sid.is_empty() {
                if let Some(hex) = planner_codes.get(sid) {
                    return Some(hex.clone());
                }
            }
            let kid = normalize_lookup_key(sid);
            let kname = normalize_lookup_key(sname);
            if kid == "akali" || kname == "akali" {
                let h = hint.to_ascii_lowercase();
                if h.contains("true damage") || h.contains("truedamage") {
                    return Some(
                        planner_codes
                            .get("akalitruedamage")
                            .cloned()
                            .unwrap_or_else(|| "3ea".to_string()),
                    );
                }
                return Some(
                    planner_codes
                        .get("akalikda")
                        .cloned()
                        .unwrap_or_else(|| "3ec".to_string()),
                );
            }
            let kid_trim = kid.trim_end_matches("19").trim_end_matches("18").trim_end_matches("17");
            let kname_trim = kname.trim_end_matches("19").trim_end_matches("18").trim_end_matches("17");
            planner_codes
                .get(&kid)
                .or_else(|| planner_codes.get(kid_trim))
                .or_else(|| planner_codes.get(&kname))
                .or_else(|| planner_codes.get(kname_trim))
                .cloned()
        };

        for ch in champions.iter_mut() {
            let hint = ch.traits.join(" ");
            let rid = if !ch.id.is_empty() { &ch.id } else { &ch.key };
            if let Some(code) = resolve_unit_code(rid, &ch.name, &hint) {
                ch.planner_code = Some(code);
            }
        }

        static RE_SET_KEY: OnceLock<Regex> = OnceLock::new();
        let re_set_key = RE_SET_KEY.get_or_init(|| Regex::new(r"(?i)TFTSet\d+(?:_Act\d+)?").unwrap());
        let team_set_key = re_set_key
            .find(&set_name)
            .map(|m| {
                let s = m.as_str();
                format!("TFTSet{}", &s[6..])
            })
            .unwrap_or_else(|| "TFTSet19".to_string());
        let team_prefix = if team_set_key == "TFTSet13" || team_set_key == "TFTSet4_Act2" {
            "01"
        } else {
            "02"
        };
        let pad_token = if team_prefix == "02" { "000" } else { "00" };

        for comp in comps.iter_mut() {
            let hint = format!("{} {}", comp.name, comp.traits.join(" "));
            let mut codes: Vec<String> = Vec::with_capacity(10);
            let mut seen: HashSet<String> = HashSet::new();
            if !comp.board.is_empty() {
                for u in &comp.board {
                    if let Some(hex) = resolve_unit_code(&u.champion_id, &u.name, &hint) {
                        if seen.insert(hex.clone()) {
                            codes.push(hex);
                            if codes.len() >= 10 {
                                break;
                            }
                        }
                    }
                }
            } else {
                for uname in &comp.champions {
                    if let Some(hex) = resolve_unit_code("", uname, &hint) {
                        if seen.insert(hex.clone()) {
                            codes.push(hex);
                            if codes.len() >= 10 {
                                break;
                            }
                        }
                    }
                }
            }
            if !codes.is_empty() {
                let mut tc = String::with_capacity(2 + 30 + team_set_key.len());
                tc.push_str(team_prefix);
                for i in 0..10 {
                    if let Some(c) = codes.get(i) {
                        tc.push_str(c);
                    } else {
                        tc.push_str(pad_token);
                    }
                }
                tc.push_str(&team_set_key);
                comp.team_code = Some(tc);
            }
        }

        let snap = MetaSnapshot {
            schema_version: SCHEMA_VERSION,
            synced_at: Utc::now().to_rfc3339(),
            auto_sync_minutes: self.get_interval_minutes().await,
            set_name,
            sources: source_statuses,
            cdragon: CdragonSummary {
                ok: cd.error.is_none(),
                set_name: cd.latest_set_name.clone(),
                counts: cd.counts.clone(),
                error: cd.error.clone(),
            },
            comps,
            augments,
            items,
            champions,
            traits,
            unit_top_builds,
            catalog: SnapshotCatalog {
                champions: champ_icons,
                items: item_icons,
            },
        };

        Self::save_disk_cache(&snap);
        *self.inner.snapshot.write().await = Some(snap.clone());
        snap
    }
}
