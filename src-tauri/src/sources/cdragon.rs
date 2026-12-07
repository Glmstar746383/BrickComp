use regex::Regex;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::HashMap;
use std::fs;
use std::sync::OnceLock;
use std::time::Duration;
use chrono::{DateTime, Utc};

use crate::data_dir::{cache_file, ensure_cache_dir};
use crate::vi_translator::{clean_tft_description, normalize_key_simple};

const SCHEMA_VERSION: u32 = 3;
const CACHE_TTL_SECS: i64 = 24 * 60 * 60;
const CDRAGON_URL_VI: &str = "https://raw.communitydragon.org/latest/cdragon/tft/vi_vn.json";
const CDRAGON_URL_EN: &str = "https://raw.communitydragon.org/latest/cdragon/tft/en_us.json";

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct CdChampionEntry {
    pub api_name: String,
    pub name: String,
    pub en_name: String,
    pub cost: i32,
    pub traits: Vec<String>,
    pub icon: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct CdTraitEntry {
    pub api_name: String,
    pub name: String,
    pub en_name: String,
    pub icon: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct CdItemEntry {
    pub api_name: String,
    pub name: String,
    pub en_name: String,
    pub icon: String,
    pub composition: Vec<String>,
    pub desc: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct CdragonIndex {
    pub schema_version: u32,
    pub fetched_at: String,
    pub latest_set_key: String,
    pub latest_set_name: String,
    pub error: Option<String>,
    pub counts: HashMap<String, usize>,
    pub champions: HashMap<String, CdChampionEntry>,
    pub items: HashMap<String, CdItemEntry>,
    pub traits: HashMap<String, CdTraitEntry>,
    pub augments: HashMap<String, CdItemEntry>,
}

pub fn to_cdragon_icon_url(raw: &str) -> String {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return String::new();
    }
    if trimmed.starts_with("http://") || trimmed.starts_with("https://") {
        return trimmed.to_string();
    }
    let mut clean = trimmed.trim_start_matches('/').to_ascii_lowercase();
    if let Some(stem) = clean.strip_suffix(".tex").or_else(|| clean.strip_suffix(".dds")) {
        clean = format!("{}.png", stem);
    }
    format!("https://raw.communitydragon.org/latest/game/{}", clean)
}

fn read_disk_cache() -> Option<CdragonIndex> {
    let path = cache_file("cdragon-index.json");
    let content = fs::read_to_string(path).ok()?;
    let data: CdragonIndex = serde_json::from_str(&content).ok()?;
    if data.schema_version != SCHEMA_VERSION || data.fetched_at.is_empty() {
        return None;
    }
    Some(data)
}

fn is_fresh(fetched_at: &str) -> bool {
    DateTime::parse_from_rfc3339(fetched_at)
        .map(|dt| (Utc::now() - dt.with_timezone(&Utc)).num_seconds() < CACHE_TTL_SECS)
        .unwrap_or(false)
}

fn fnv1a_hex(s: &str) -> String {
    let mut h: u32 = 0x811c9dc5;
    for b in s.to_ascii_lowercase().bytes() {
        h ^= b as u32;
        h = h.wrapping_mul(0x01000193);
    }
    format!("{{{:08x}}}", h)
}

fn resolve_cdragon_desc(raw_desc: &str, effects: Option<&serde_json::Map<String, Value>>) -> String {
    if raw_desc.is_empty() {
        return String::new();
    }
    let mut eff_map: HashMap<String, f64> = HashMap::new();
    if let Some(obj) = effects {
        for (k, v) in obj {
            if let Some(n) = v.as_f64() {
                if n.is_finite() {
                    eff_map.insert(k.to_ascii_lowercase(), n);
                }
            }
        }
    }
    static RE_VAR: OnceLock<Regex> = OnceLock::new();
    static RE_REM_VAR: OnceLock<Regex> = OnceLock::new();
    static RE_SPACE: OnceLock<Regex> = OnceLock::new();
    let re_var = RE_VAR.get_or_init(|| Regex::new(r"@([A-Za-z0-9_.]+?)(?:\*([0-9.]+))?@").unwrap());
    let re_rem = RE_REM_VAR.get_or_init(|| Regex::new(r"@[^@\s]+@").unwrap());
    let re_sp = RE_SPACE.get_or_init(|| Regex::new(r"[ \t]{2,}").unwrap());

    let substituted = re_var.replace_all(raw_desc, |caps: &regex::Captures| {
        let key_lower = caps[1].to_ascii_lowercase();
        let val_opt = eff_map
            .get(&key_lower)
            .copied()
            .or_else(|| eff_map.get(&fnv1a_hex(&key_lower)).copied());
        let Some(val) = val_opt else {
            return String::new();
        };
        let scaled = if let Some(m) = caps.get(2) {
            if let Ok(mult) = m.as_str().parse::<f64>() {
                val * mult
            } else {
                val
            }
        } else {
            val
        };
        let rounded_int = scaled.round();
        if (scaled - rounded_int).abs() < 0.01 {
            format!("{}", rounded_int as i64)
        } else {
            let one_dec = (scaled * 10.0).round() / 10.0;
            format!("{}", one_dec)
        }
    });
    let cleaned = clean_tft_description(&substituted);
    let no_tokens = re_rem.replace_all(&cleaned, "");
    re_sp.replace_all(&no_tokens, " ").trim().to_string()
}

fn put_augment_key(map: &mut HashMap<String, CdItemEntry>, key: String, entry: CdItemEntry) {
    if key.is_empty() {
        return;
    }
    let next_missing = entry.icon.is_empty() || entry.icon.to_ascii_lowercase().contains("missing-t");
    let should_insert = match map.get(&key) {
        None => true,
        Some(prev) => {
            let prev_missing = prev.icon.is_empty() || prev.icon.to_ascii_lowercase().contains("missing-t");
            prev_missing && !next_missing
        }
    };
    if should_insert {
        map.insert(key, entry);
    }
}

fn build_compact_index(raw_vi: &Value, raw_en: Option<&Value>) -> CdragonIndex {
    let mut champions = HashMap::new();
    let mut items = HashMap::new();
    let mut traits = HashMap::new();
    let mut augments = HashMap::new();

    let vi_sets = raw_vi.get("sets").and_then(|v| v.as_object());
    let en_sets = raw_en.and_then(|v| v.get("sets")).and_then(|v| v.as_object());

    let mut set_keys: Vec<(u32, String)> = vi_sets
        .map(|m| {
            m.keys()
                .filter_map(|k| k.parse::<u32>().ok().map(|n| (n, k.clone())))
                .collect()
        })
        .unwrap_or_default();
    set_keys.sort_by_key(|(n, _)| *n);

    let latest_key = set_keys.last().map(|(_, k)| k.clone()).unwrap_or_default();
    let latest_set = vi_sets.and_then(|m| m.get(&latest_key));
    let latest_set_name = latest_set
        .and_then(|s| s.get("name"))
        .and_then(|v| v.as_str())
        .map(|s| s.to_string())
        .unwrap_or_else(|| format!("Set {}", latest_key));

    let latest_champ_count = latest_set
        .and_then(|s| s.get("champions"))
        .and_then(|v| v.as_array())
        .map(|a| a.len())
        .unwrap_or(0);
    let latest_trait_count = latest_set
        .and_then(|s| s.get("traits"))
        .and_then(|v| v.as_array())
        .map(|a| a.len())
        .unwrap_or(0);

    for (_, sk) in &set_keys {
        let Some(vi_set) = vi_sets.and_then(|m| m.get(sk)) else {
            continue;
        };
        let en_set = en_sets.and_then(|m| m.get(sk));

        let mut en_champ_by_api: HashMap<String, String> = HashMap::new();
        if let Some(arr) = en_set.and_then(|s| s.get("champions")).and_then(|v| v.as_array()) {
            for c in arr {
                if let (Some(api), Some(name)) = (
                    c.get("apiName").and_then(|v| v.as_str()),
                    c.get("name").and_then(|v| v.as_str()),
                ) {
                    en_champ_by_api.insert(api.to_string(), name.to_string());
                }
            }
        }

        if let Some(arr) = vi_set.get("champions").and_then(|v| v.as_array()) {
            for c in arr {
                let Some(api_name) = c.get("apiName").and_then(|v| v.as_str()) else {
                    continue;
                };
                let Some(name) = c.get("name").and_then(|v| v.as_str()) else {
                    continue;
                };
                if api_name.is_empty() || name.is_empty() {
                    continue;
                }
                let raw_icon = c
                    .get("tileIcon")
                    .or_else(|| c.get("squareIcon"))
                    .or_else(|| c.get("icon"))
                    .and_then(|v| v.as_str())
                    .unwrap_or("");
                let en_name = en_champ_by_api
                    .get(api_name)
                    .cloned()
                    .unwrap_or_else(|| name.to_string());
                let cost = c.get("cost").and_then(|v| v.as_i64()).unwrap_or(1) as i32;
                let trait_list: Vec<String> = c
                    .get("traits")
                    .and_then(|v| v.as_array())
                    .map(|a| {
                        a.iter()
                            .filter_map(|x| x.as_str().map(|s| s.to_string()))
                            .collect()
                    })
                    .unwrap_or_default();

                let entry = CdChampionEntry {
                    api_name: api_name.to_string(),
                    name: name.to_string(),
                    en_name: en_name.clone(),
                    cost,
                    traits: trait_list,
                    icon: to_cdragon_icon_url(raw_icon),
                };
                champions.insert(api_name.to_string(), entry.clone());
                champions.insert(normalize_key_simple(api_name), entry.clone());
                champions.insert(normalize_key_simple(&en_name), entry.clone());
                champions.insert(normalize_key_simple(name), entry);
            }
        }

        let mut en_trait_by_api: HashMap<String, String> = HashMap::new();
        if let Some(arr) = en_set.and_then(|s| s.get("traits")).and_then(|v| v.as_array()) {
            for t in arr {
                if let (Some(api), Some(name)) = (
                    t.get("apiName").and_then(|v| v.as_str()),
                    t.get("name").and_then(|v| v.as_str()),
                ) {
                    en_trait_by_api.insert(api.to_string(), name.to_string());
                }
            }
        }

        if let Some(arr) = vi_set.get("traits").and_then(|v| v.as_array()) {
            for t in arr {
                let Some(api_name) = t.get("apiName").and_then(|v| v.as_str()) else {
                    continue;
                };
                let Some(name) = t.get("name").and_then(|v| v.as_str()) else {
                    continue;
                };
                if api_name.is_empty() || name.is_empty() {
                    continue;
                }
                let en_name = en_trait_by_api
                    .get(api_name)
                    .cloned()
                    .unwrap_or_else(|| name.to_string());
                let icon = to_cdragon_icon_url(t.get("icon").and_then(|v| v.as_str()).unwrap_or(""));
                let entry = CdTraitEntry {
                    api_name: api_name.to_string(),
                    name: name.to_string(),
                    en_name: en_name.clone(),
                    icon,
                };
                traits.insert(api_name.to_string(), entry.clone());
                traits.insert(normalize_key_simple(api_name), entry.clone());
                traits.insert(normalize_key_simple(&en_name), entry.clone());
                traits.insert(normalize_key_simple(name), entry);
            }
        }
    }

    let mut en_item_by_api: HashMap<String, String> = HashMap::new();
    if let Some(arr) = raw_en.and_then(|v| v.get("items")).and_then(|v| v.as_array()) {
        for it in arr {
            if let (Some(api), Some(name)) = (
                it.get("apiName").and_then(|v| v.as_str()),
                it.get("name").and_then(|v| v.as_str()),
            ) {
                en_item_by_api.insert(api.to_string(), name.to_string());
            }
        }
    }

    if let Some(all_items) = raw_vi.get("items").and_then(|v| v.as_array()) {
        for it in all_items {
            let Some(api_name) = it.get("apiName").and_then(|v| v.as_str()) else {
                continue;
            };
            let Some(name) = it.get("name").and_then(|v| v.as_str()) else {
                continue;
            };
            if api_name.is_empty() || name.is_empty() {
                continue;
            }
            let raw_icon = it.get("icon").and_then(|v| v.as_str()).unwrap_or("");
            let api_lower = api_name.to_ascii_lowercase();
            let icon_lower = raw_icon.to_ascii_lowercase();
            let composition: Vec<String> = it
                .get("composition")
                .and_then(|v| v.as_array())
                .map(|a| {
                    a.iter()
                        .filter_map(|x| x.as_str().map(|s| s.to_string()))
                        .collect()
                })
                .unwrap_or_default();
            let is_augment = api_lower.contains("augment")
                || icon_lower.contains("augment")
                || (api_lower.starts_with("da_")
                    && composition.is_empty()
                    && !api_lower.contains("emblem")
                    && !api_lower.contains("item"));
            let en_name = en_item_by_api
                .get(api_name)
                .cloned()
                .unwrap_or_else(|| name.to_string());
            let desc = resolve_cdragon_desc(
                it.get("desc").and_then(|v| v.as_str()).unwrap_or(""),
                it.get("effects").and_then(|v| v.as_object()),
            );

            let entry = CdItemEntry {
                api_name: api_name.to_string(),
                name: name.to_string(),
                en_name: en_name.clone(),
                icon: to_cdragon_icon_url(raw_icon),
                composition,
                desc,
            };

            if is_augment {
                put_augment_key(&mut augments, api_name.to_string(), entry.clone());
                put_augment_key(&mut augments, normalize_key_simple(api_name), entry.clone());
                put_augment_key(&mut augments, normalize_key_simple(&en_name), entry.clone());
                put_augment_key(&mut augments, normalize_key_simple(name), entry);
            } else {
                items.insert(api_name.to_string(), entry.clone());
                items.insert(normalize_key_simple(api_name), entry.clone());
                items.insert(normalize_key_simple(&en_name), entry.clone());
                items.insert(normalize_key_simple(name), entry);
            }
        }
    }

    let mut counts = HashMap::new();
    counts.insert("champions".to_string(), latest_champ_count);
    counts.insert("traits".to_string(), latest_trait_count);
    counts.insert("items".to_string(), items.len());
    counts.insert("augments".to_string(), augments.len());

    CdragonIndex {
        schema_version: SCHEMA_VERSION,
        fetched_at: Utc::now().to_rfc3339(),
        latest_set_key: latest_key,
        latest_set_name,
        error: None,
        counts,
        champions,
        items,
        traits,
        augments,
    }
}

pub async fn get_cdragon_index(client: &reqwest::Client, force: bool) -> CdragonIndex {
    let disk = read_disk_cache();
    if !force {
        if let Some(ref cached) = disk {
            if is_fresh(&cached.fetched_at) {
                return cached.clone();
            }
        }
    }

    let vi_fut = client
        .get(CDRAGON_URL_VI)
        .timeout(Duration::from_secs(25))
        .send();
    let en_fut = client
        .get(CDRAGON_URL_EN)
        .timeout(Duration::from_secs(25))
        .send();
    let (vi_res, en_res) = tokio::join!(vi_fut, en_fut);

    let err_msg = match vi_res {
        Ok(resp) if resp.status().is_success() => match resp.json::<Value>().await {
            Ok(raw_vi) => {
                let raw_en = match en_res {
                    Ok(r) if r.status().is_success() => r.json::<Value>().await.ok(),
                    _ => None,
                };
                let index = build_compact_index(&raw_vi, raw_en.as_ref());
                if ensure_cache_dir().is_ok() {
                    if let Ok(json_str) = serde_json::to_string(&index) {
                        let _ = fs::write(cache_file("cdragon-index.json"), json_str);
                    }
                }
                return index;
            }
            Err(e) => format!("CDragon VI parse: {}", e),
        },
        Ok(resp) => format!("CDragon VI HTTP {}", resp.status()),
        Err(e) => format!("CDragon VI fetch: {}", e),
    };

    if let Some(cached) = disk {
        return cached;
    }

    CdragonIndex {
        schema_version: SCHEMA_VERSION,
        fetched_at: Utc::now().to_rfc3339(),
        latest_set_name: "Offline Fallback".to_string(),
        error: Some(err_msg),
        ..Default::default()
    }
}
