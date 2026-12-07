use chrono::Utc;
use serde_json::Value;
use std::fs;
use std::path::PathBuf;
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use crate::data_dir::{cache_file, ensure_cache_dir};
use crate::models::{JournalAddInput, JournalAddResult, JournalEntry, LiveGameState, LivePlayer};

const JOURNAL_FILE: &str = "match-journal.json";

fn detect_league_lockfile() -> Option<PathBuf> {
    let mut candidates = vec![
        PathBuf::from(r"C:\Riot Games\League of Legends\lockfile"),
        PathBuf::from(r"D:\Riot Games\League of Legends\lockfile"),
        PathBuf::from(r"E:\Riot Games\League of Legends\lockfile"),
    ];
    if let Ok(local) = std::env::var("LOCALAPPDATA") {
        candidates.push(
            PathBuf::from(local)
                .join("Riot Games")
                .join("League of Legends")
                .join("lockfile"),
        );
    }
    candidates.into_iter().find(|p| p.exists())
}

fn b64_encode(input: &[u8]) -> String {
    const TABLE: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut out = String::with_capacity(((input.len() + 2) / 3) * 4);
    for chunk in input.chunks(3) {
        let b0 = chunk[0] as u32;
        let b1 = if chunk.len() > 1 { chunk[1] as u32 } else { 0 };
        let b2 = if chunk.len() > 2 { chunk[2] as u32 } else { 0 };
        let n = (b0 << 16) | (b1 << 8) | b2;
        out.push(TABLE[((n >> 18) & 63) as usize] as char);
        out.push(TABLE[((n >> 12) & 63) as usize] as char);
        out.push(if chunk.len() > 1 { TABLE[((n >> 6) & 63) as usize] as char } else { '=' });
        out.push(if chunk.len() > 2 { TABLE[(n & 63) as usize] as char } else { '=' });
    }
    out
}

async fn fetch_lcu_current_riot_id(client: &reqwest::Client, lock_path: Option<&PathBuf>) -> Option<String> {
    let path = lock_path?;
    let raw = fs::read_to_string(path).ok()?;
    let parts: Vec<&str> = raw.trim().split(':').collect();
    if parts.len() < 4 {
        return None;
    }
    let port: u16 = parts[2].parse().ok()?;
    let password = parts[3];
    if port == 0 || password.is_empty() {
        return None;
    }
    let auth = b64_encode(format!("riot:{}", password).as_bytes());
    let url = format!("https://127.0.0.1:{}/lol-summoner/v1/current-summoner", port);
    let resp = client
        .get(&url)
        .header("Authorization", format!("Basic {}", auth))
        .timeout(Duration::from_millis(1200))
        .send()
        .await
        .ok()?;
    if !resp.status().is_success() {
        return None;
    }
    let json: Value = resp.json().await.ok()?;
    let gname = json.get("gameName").and_then(|v| v.as_str()).unwrap_or("").trim();
    let tag = json.get("tagLine").and_then(|v| v.as_str()).unwrap_or("").trim();
    if gname.is_empty() || tag.is_empty() {
        None
    } else {
        Some(format!("{}#{}", gname, tag))
    }
}

async fn fetch_loopback_live_data(client: &reqwest::Client, client_riot_id: Option<String>) -> Option<LiveGameState> {
    let resp = client
        .get("https://127.0.0.1:2999/liveclientdata/allgamedata")
        .timeout(Duration::from_millis(1800))
        .send()
        .await
        .ok()?;
    if !resp.status().is_success() {
        return None;
    }
    let json: Value = resp.json().await.ok()?;
    let game_mode = json
        .pointer("/gameData/gameMode")
        .and_then(|v| v.as_str())
        .unwrap_or("TFT")
        .to_string();
    let game_time = json
        .pointer("/gameData/gameTime")
        .and_then(|v| v.as_f64())
        .unwrap_or(0.0)
        .round() as i64;
    let active_player = json
        .pointer("/activePlayer/summonerName")
        .and_then(|v| v.as_str())
        .map(|s| s.to_string());
    let players = json
        .get("allPlayers")
        .and_then(|v| v.as_array())
        .map(|arr| {
            arr.iter()
                .map(|p| LivePlayer {
                    summoner_name: p
                        .get("summonerName")
                        .and_then(|v| v.as_str())
                        .unwrap_or("")
                        .to_string(),
                    team: p
                        .get("team")
                        .and_then(|v| v.as_str())
                        .unwrap_or("")
                        .to_string(),
                    is_dead: p.get("isDead").and_then(|v| v.as_bool()).unwrap_or(false),
                    level: p.get("level").and_then(|v| v.as_i64()).unwrap_or(1) as i32,
                })
                .collect()
        })
        .unwrap_or_default();

    Some(LiveGameState {
        checked_at: Utc::now().to_rfc3339(),
        client_running: true,
        in_game: true,
        game_mode: Some(game_mode),
        game_time,
        active_player_name: active_player,
        client_riot_id,
        players,
        mode: "READ_ONLY_OFFICIAL_LOOPBACK".to_string(),
    })
}

pub fn build_insecure_loopback_client() -> reqwest::Client {
    reqwest::Client::builder()
        .danger_accept_invalid_certs(true)
        .build()
        .unwrap_or_else(|_| reqwest::Client::new())
}

pub async fn get_live_game_status(loopback_client: &reqwest::Client) -> LiveGameState {
    let lock_path = detect_league_lockfile();
    let lock_running = lock_path.is_some();
    let client_riot_id = fetch_lcu_current_riot_id(loopback_client, lock_path.as_ref()).await;
    if let Some(live) = fetch_loopback_live_data(loopback_client, client_riot_id.clone()).await {
        return live;
    }
    LiveGameState {
        checked_at: Utc::now().to_rfc3339(),
        client_running: lock_running,
        in_game: false,
        game_mode: None,
        game_time: 0,
        active_player_name: None,
        client_riot_id,
        players: Vec::new(),
        mode: "READ_ONLY_OFFICIAL_LOOPBACK".to_string(),
    }
}

pub fn read_journal() -> Vec<JournalEntry> {
    let Ok(content) = fs::read_to_string(cache_file(JOURNAL_FILE)) else {
        return Vec::new();
    };
    serde_json::from_str::<Vec<JournalEntry>>(&content).unwrap_or_default()
}

fn write_journal(entries: &[JournalEntry]) {
    if ensure_cache_dir().is_ok() {
        if let Ok(json) = serde_json::to_string_pretty(entries) {
            let _ = fs::write(cache_file(JOURNAL_FILE), json);
        }
    }
}

pub fn add_journal_entry(input: JournalAddInput) -> JournalAddResult {
    let mut list = read_journal();
    let ms = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis())
        .unwrap_or(0);
    let item = JournalEntry {
        id: format!("m-{}", ms),
        created_at: Utc::now().to_rfc3339(),
        placement: input.placement.unwrap_or(4).clamp(1, 8),
        comp_name: input
            .comp_name
            .unwrap_or_else(|| "Custom Comp".to_string())
            .trim()
            .to_string(),
        patch: input
            .patch
            .unwrap_or_else(|| "Live".to_string())
            .trim()
            .to_string(),
        lp_delta: input.lp_delta.unwrap_or(0),
        notes: input.notes.unwrap_or_default().trim().to_string(),
    };
    list.insert(0, item.clone());
    write_journal(&list);
    JournalAddResult {
        item,
        entries: list,
    }
}

pub fn delete_journal_entry(id: &str) -> Vec<JournalEntry> {
    let list: Vec<JournalEntry> = read_journal()
        .into_iter()
        .filter(|e| e.id != id)
        .collect();
    write_journal(&list);
    list
}
