use chrono::Utc;
use regex::Regex;
use scraper::{Html, Selector};
use std::collections::{HashMap, HashSet};
use std::sync::OnceLock;
use std::time::Duration;

use crate::models::{BoardItem, BoardUnit, CarryBuild, UnifiedComp};
use crate::sources::RawSourceResult;

const URL: &str = "https://tftactics.gg/tierlist/team-comps/";

pub async fn fetch_tftactics(client: &reqwest::Client) -> Result<RawSourceResult, String> {
    let resp = client
        .get(URL)
        .header(
            "User-Agent",
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
        )
        .header("Accept", "text/html,application/xhtml+xml")
        .timeout(Duration::from_secs(15))
        .send()
        .await
        .map_err(|e| format!("TFTactics fetch: {}", e))?;
    if !resp.status().is_success() {
        return Err(format!("TFTactics HTTP {}", resp.status()));
    }
    let html = resp.text().await.map_err(|e| format!("TFTactics body: {}", e))?;
    let doc = Html::parse_document(&html);

    let sel_card = Selector::parse(".team-portrait").unwrap();
    let sel_rank = Selector::parse(".team-rank").unwrap();
    let sel_playstyle = Selector::parse(".team-playstyle").unwrap();
    let sel_name = Selector::parse(".team-name-elipsis").unwrap();
    let sel_name_extra = Selector::parse(".team-name-extra").unwrap();
    let sel_char_link = Selector::parse(".team-characters > a.characters-item").unwrap();
    let sel_char_name = Selector::parse(".team-character-name").unwrap();
    let sel_char_img = Selector::parse(".character-wrapper > img.character-icon").unwrap();
    let sel_item_img = Selector::parse(".character-items img.character-icon").unwrap();
    let sel_any_char_img = Selector::parse("img.character-icon").unwrap();

    static RE_SLOW_ROLL: OnceLock<Regex> = OnceLock::new();
    static RE_TANK: OnceLock<Regex> = OnceLock::new();
    static RE_SLUG: OnceLock<Regex> = OnceLock::new();
    let re_sr = RE_SLOW_ROLL.get_or_init(|| Regex::new(r"(?i)Slow Roll\s*\((\d+)\)").unwrap());
    let re_tank = RE_TANK.get_or_init(|| {
        Regex::new(r"(?i)Warmog|Gargoyle|Sunfire|Bramble|Dragon|Steadfast|Crownguard|Ionic|Adaptive").unwrap()
    });
    let re_slug = RE_SLUG.get_or_init(|| Regex::new(r"[^a-z0-9]+").unwrap());

    let mut comps = Vec::new();
    for (idx, card) in doc.select(&sel_card).enumerate() {
        let rank = card
            .select(&sel_rank)
            .next()
            .map(|el| el.text().collect::<String>().trim().to_string())
            .filter(|s| !s.is_empty())
            .unwrap_or_else(|| "A".to_string());

        let raw_playstyle = card
            .select(&sel_playstyle)
            .next()
            .map(|el| el.text().collect::<String>().trim().to_string())
            .filter(|s| !s.is_empty())
            .unwrap_or_else(|| "Chuẩn".to_string());
        let playstyle = re_sr.replace_all(&raw_playstyle, "Reroll (Cấp $1)").to_string();

        let name = if let Some(name_el) = card.select(&sel_name).next() {
            let full: String = name_el.text().collect();
            let extra: String = name_el
                .select(&sel_name_extra)
                .map(|e| e.text().collect::<String>())
                .collect();
            let trimmed = full.strip_suffix(&extra).unwrap_or(&full).trim().to_string();
            if trimmed.is_empty() { format!("TFTactics Comp #{}", idx + 1) } else { trimmed }
        } else {
            format!("TFTactics Comp #{}", idx + 1)
        };

        let mut champions = Vec::new();
        let mut board = Vec::new();
        let mut all_items = Vec::new();
        let mut seen_items = HashSet::new();

        for (c_idx, ch) in card.select(&sel_char_link).enumerate() {
            let ch_name = ch
                .select(&sel_char_name)
                .next()
                .map(|el| el.text().collect::<String>().trim().to_string())
                .filter(|s| !s.is_empty())
                .or_else(|| {
                    ch.select(&sel_any_char_img)
                        .next()
                        .and_then(|img| img.value().attr("alt"))
                        .map(|s| s.trim().to_string())
                })
                .unwrap_or_default();
            if ch_name.is_empty() {
                continue;
            }
            let ch_img = ch
                .select(&sel_char_img)
                .next()
                .and_then(|img| img.value().attr("src"))
                .unwrap_or("")
                .to_string();
            champions.push(ch_name.clone());

            let mut unit_items = Vec::new();
            for it_el in ch.select(&sel_item_img) {
                let it_name = it_el.value().attr("alt").unwrap_or("").trim().to_string();
                let it_img = it_el.value().attr("src").unwrap_or("").trim().to_string();
                if !it_name.is_empty() {
                    if seen_items.insert(it_name.clone()) {
                        all_items.push(it_name.clone());
                    }
                    unit_items.push(BoardItem {
                        id: it_name.clone(),
                        name: it_name,
                        image_url: if it_img.is_empty() { None } else { Some(it_img) },
                    });
                }
            }

            let joined: String = unit_items.iter().map(|i| i.name.as_str()).collect::<Vec<_>>().join(" ");
            let is_front = unit_items.is_empty() || re_tank.is_match(&joined);
            let is_slow_roll = raw_playstyle.to_lowercase().contains("slow roll");
            board.push(BoardUnit {
                champion_id: ch_name.clone(),
                name: ch_name,
                star_level: if is_slow_roll && c_idx < 2 { 3 } else { 2 },
                cost: 0,
                row: if is_front { if c_idx % 2 == 0 { 0 } else { 1 } } else { 3 },
                col: (c_idx % 7) as i32,
                image_url: if ch_img.is_empty() { None } else { Some(ch_img) },
                items: unit_items,
            });
        }

        if !champions.is_empty() {
            let slug = re_slug.replace_all(&name.to_lowercase(), "-").trim_matches('-').to_string();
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

            comps.push(UnifiedComp {
                id: format!("tt-{}-{}", idx, slug),
                source: "TFTactics".to_string(),
                name,
                patch: "Live".to_string(),
                tier: rank.to_uppercase(),
                playstyle: playstyle.clone(),
                level_plan: playstyle.clone(),
                style: format!("{} • {} tướng", playstyle, champions.len()),
                guide: format!(
                    "Tướng chính: {}. Trang bị ưu tiên: {}.",
                    champions.join(", "),
                    if all_items.is_empty() {
                        "Linh hoạt".to_string()
                    } else {
                        all_items.join(", ")
                    }
                ),
                champions,
                carries,
                item_priorities: all_items.iter().take(5).cloned().collect(),
                items: all_items,
                carry_builds,
                board,
                ..Default::default()
            });
        }
    }

    Ok(RawSourceResult {
        source: "TFTactics".to_string(),
        ok: !comps.is_empty(),
        fetched_at: Utc::now().to_rfc3339(),
        patch: "Live".to_string(),
        comps,
        augments: Vec::new(),
        items: Vec::new(),
        unit_top_builds: HashMap::new(),
        refs: None,
        catalog: None,
    })
}
