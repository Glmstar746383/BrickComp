pub mod aggregator;
pub mod augment_scanner;
pub mod compliance;
pub mod data_dir;
pub mod models;
pub mod riot_client;
pub mod sources;
pub mod vi_translator;

use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::{HashMap, HashSet};
use std::fs;
use std::sync::Arc;
use std::time::{Duration, Instant};

const GITHUB_REPO: &str = "Glmstar746383/BrickComp";
const APP_VERSION: &str = env!("CARGO_PKG_VERSION");

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct UpdateCheckResult {
    current_version: String,
    latest_version: String,
    has_update: bool,
    release_url: String,
    release_notes: Option<String>,
    installer_url: Option<String>,
    asset_name: Option<String>,
    error: Option<String>,
}

fn parse_semver(v: &str) -> (u32, u32, u32) {
    let clean = v.trim().trim_start_matches(|c| c == 'v' || c == 'V');
    let mut parts = clean.split(|c: char| !c.is_ascii_digit()).filter(|s| !s.is_empty());
    let major = parts.next().and_then(|s| s.parse::<u32>().ok()).unwrap_or(0);
    let minor = parts.next().and_then(|s| s.parse::<u32>().ok()).unwrap_or(0);
    let patch = parts.next().and_then(|s| s.parse::<u32>().ok()).unwrap_or(0);
    (major, minor, patch)
}

fn is_newer_version(latest: &str, current: &str) -> bool {
    parse_semver(latest) > parse_semver(current)
}
use tauri::{
    AppHandle, Emitter, LogicalPosition, LogicalSize, Manager, Position, Size, State,
    WebviewUrl, WebviewWindow, WebviewWindowBuilder, WindowEvent,
};
use tauri_plugin_global_shortcut::{Code, GlobalShortcutExt, Modifiers, ShortcutState};
use tokio::sync::RwLock;

use aggregator::{enrich_comp_details, Aggregator};
use augment_scanner::{check_ocr_engine_ready, match_augment_name, scan_augments_on_screen};
use compliance::{get_compliance_audit, sanitize_comp_for_overlay, sanitize_snapshot_for_overlay};
use data_dir::{cache_file, ensure_cache_dir};
use models::{
    AugmentScanSlot, ComplianceAudit, JournalAddInput, JournalAddResult, JournalEntry,
    LiveGameState, MetaSnapshot, OverlayPrefs, OverlayState, UnifiedComp,
};
use riot_client::{
    add_journal_entry, build_insecure_loopback_client, delete_journal_entry, get_live_game_status,
    read_journal,
};
use sources::meta_tft::{fetch_meta_tft_comp_details, lookup_profile_by_riot_id};

const OVERLAY_PREFS_FILE: &str = "overlay-prefs.json";

fn load_overlay_prefs() -> OverlayPrefs {
    let Ok(raw) = fs::read_to_string(cache_file(OVERLAY_PREFS_FILE)) else {
        return OverlayPrefs::default();
    };
    let Ok(mut p) = serde_json::from_str::<OverlayPrefs>(&raw) else {
        return OverlayPrefs::default();
    };
    p.opacity = p.opacity.clamp(0.3, 1.0);
    p.width = p.width.clamp(260.0, 1400.0);
    p.height = p.height.clamp(220.0, 1200.0);
    p
}

fn save_overlay_prefs(prefs: &OverlayPrefs) {
    if ensure_cache_dir().is_ok() {
        if let Ok(s) = serde_json::to_string_pretty(prefs) {
            let _ = fs::write(cache_file(OVERLAY_PREFS_FILE), s);
        }
    }
}

pub struct AppState {
    pub aggregator: Aggregator,
    pub loopback_client: reqwest::Client,
    pub pinned_comp: RwLock<Option<UnifiedComp>>,
    pub overlay_prefs: RwLock<OverlayPrefs>,
    pub overlay_click_through: RwLock<bool>,
    pub auto_augment_scan: RwLock<bool>,
    pub auto_shown_augments: RwLock<bool>,
    pub last_augment_slots: RwLock<Vec<AugmentScanSlot>>,
    pub last_move_save: RwLock<Option<Instant>>,
    pub comp_details_cache: RwLock<HashMap<String, Value>>,
}

impl AppState {
    fn new() -> Self {
        Self {
            aggregator: Aggregator::new(),
            loopback_client: build_insecure_loopback_client(),
            pinned_comp: RwLock::new(None),
            overlay_prefs: RwLock::new(load_overlay_prefs()),
            overlay_click_through: RwLock::new(false),
            auto_augment_scan: RwLock::new(true),
            auto_shown_augments: RwLock::new(false),
            last_augment_slots: RwLock::new(Vec::new()),
            last_move_save: RwLock::new(None),
            comp_details_cache: RwLock::new(HashMap::new()),
        }
    }
}

async fn current_overlay_state(app: &AppHandle, state: &AppState) -> OverlayState {
    let visible = app
        .get_webview_window("overlay")
        .and_then(|w| w.is_visible().ok())
        .unwrap_or(false);
    let click_through = *state.overlay_click_through.read().await;
    let opacity = state.overlay_prefs.read().await.opacity;
    OverlayState {
        visible,
        click_through,
        opacity,
    }
}

async fn broadcast_overlay_state(app: &AppHandle, state: &AppState) -> OverlayState {
    let st = current_overlay_state(app, state).await;
    let _ = app.emit("overlay:stateChanged", st.clone());
    st
}

fn ensure_overlay_window(app: &AppHandle, state: &Arc<AppState>) -> Option<WebviewWindow> {
    if let Some(w) = app.get_webview_window("overlay") {
        return Some(w);
    }

    let prefs = load_overlay_prefs();
    let click_through = state
        .overlay_click_through
        .try_read()
        .map(|v| *v)
        .unwrap_or(false);

    let builder = WebviewWindowBuilder::new(
        app,
        "overlay",
        WebviewUrl::App("index.html?mode=overlay".into()),
    )
    .title("BrickComp Overlay")
    .inner_size(prefs.width.clamp(260.0, 1400.0), prefs.height.clamp(220.0, 1200.0))
    .min_inner_size(260.0, 44.0)
    .position(prefs.x as f64, prefs.y as f64)
    .decorations(false)
    .transparent(true)
    .shadow(false)
    .always_on_top(true)
    .skip_taskbar(true)
    .resizable(true)
    .visible(false)
    .focused(false);

    let Ok(win) = builder.build() else {
        return None;
    };

    let _ = win.set_always_on_top(true);
    let _ = win.set_visible_on_all_workspaces(true);
    if click_through {
        let _ = win.set_ignore_cursor_events(true);
    }

    let app_handle = app.clone();
    let st_clone = state.clone();
    win.on_window_event(move |event| match event {
        WindowEvent::Moved(pos) => {
            let app_c = app_handle.clone();
            let st_c = st_clone.clone();
            let px = pos.x;
            let py = pos.y;
            tauri::async_runtime::spawn(async move {
                let scale = app_c
                    .get_webview_window("overlay")
                    .and_then(|w| w.scale_factor().ok())
                    .unwrap_or(1.0);
                let lx = ((px as f64) / scale).round() as i32;
                let ly = ((py as f64) / scale).round() as i32;
                let mut prefs = st_c.overlay_prefs.write().await;
                prefs.x = lx;
                prefs.y = ly;
                save_overlay_prefs(&prefs);
            });
        }
        WindowEvent::Resized(sz) => {
            let app_c = app_handle.clone();
            let st_c = st_clone.clone();
            let pw = sz.width;
            let ph = sz.height;
            tauri::async_runtime::spawn(async move {
                let scale = app_c
                    .get_webview_window("overlay")
                    .and_then(|w| w.scale_factor().ok())
                    .unwrap_or(1.0);
                let lw = ((pw as f64) / scale).round();
                let lh = ((ph as f64) / scale).round();
                if lh >= 180.0 {
                    let mut prefs = st_c.overlay_prefs.write().await;
                    prefs.width = lw.clamp(260.0, 1400.0);
                    prefs.height = lh.clamp(220.0, 1200.0);
                    save_overlay_prefs(&prefs);
                }
            });
        }
        _ => {}
    });

    Some(win)
}

fn ensure_augment_overlay_window(app: &AppHandle) -> Option<WebviewWindow> {
    if let Some(w) = app.get_webview_window("augment-overlay") {
        return Some(w);
    }

    let (disp_x, disp_y, disp_w, disp_h) = app
        .primary_monitor()
        .ok()
        .flatten()
        .map(|m| {
            let s = m.scale_factor();
            let p = m.position();
            let sz = m.size();
            (
                (p.x as f64) / s,
                (p.y as f64) / s,
                (sz.width as f64) / s,
                (sz.height as f64) / s,
            )
        })
        .unwrap_or((0.0, 0.0, 1920.0, 1080.0));

    let w = disp_w.min((disp_h * 1.12).round());
    let h = 104.0;
    let x = (disp_x + (disp_w - w) / 2.0).round();
    let y = (disp_y + disp_h * 0.65).round();

    let builder = WebviewWindowBuilder::new(
        app,
        "augment-overlay",
        WebviewUrl::App("index.html?mode=augment-overlay".into()),
    )
    .title("TFT Augment Tiers")
    .inner_size(w, h)
    .position(x, y)
    .decorations(false)
    .transparent(true)
    .shadow(false)
    .always_on_top(true)
    .skip_taskbar(true)
    .resizable(false)
    .focusable(false)
    .visible(false);

    let Ok(win) = builder.build() else {
        return None;
    };

    let _ = win.set_always_on_top(true);
    let _ = win.set_visible_on_all_workspaces(true);
    let _ = win.set_ignore_cursor_events(true);
    Some(win)
}

async fn trigger_augment_scan(
    app: &AppHandle,
    state: &Arc<AppState>,
    show_even_if_empty: bool,
    is_auto: bool,
) -> Vec<AugmentScanSlot> {
    let mut restore_overlay = false;
    if !is_auto {
        if let Some(aw) = app.get_webview_window("augment-overlay") {
            if aw.is_visible().unwrap_or(false) {
                let _ = aw.hide();
            }
        }
        if let Some(ow) = app.get_webview_window("overlay") {
            if ow.is_visible().unwrap_or(false) {
                let _ = ow.hide();
                restore_overlay = true;
            }
        }
        if restore_overlay {
            tokio::time::sleep(Duration::from_millis(110)).await;
        }
    }

    let snap = state.aggregator.get_snapshot().await;
    let slots_opt = scan_augments_on_screen(&snap.augments).await;

    if restore_overlay {
        if let Some(ow) = app.get_webview_window("overlay") {
            let _ = ow.show();
        }
    }

    let Some(slots) = slots_opt else {
        return state.last_augment_slots.read().await.clone();
    };

    *state.last_augment_slots.write().await = slots.clone();
    let match_count = slots.iter().filter(|s| s.rank.is_some()).count();

    if is_auto {
        if match_count >= 2 {
            if let Some(win) = ensure_augment_overlay_window(app) {
                let _ = app.emit("augment:results", slots.clone());
                let _ = win.show();
                *state.auto_shown_augments.write().await = true;
            }
        } else if *state.auto_shown_augments.read().await {
            *state.auto_shown_augments.write().await = false;
            if let Some(aw) = app.get_webview_window("augment-overlay") {
                let _ = aw.hide();
            }
        }
        return slots;
    }

    if show_even_if_empty || match_count > 0 {
        if let Some(win) = ensure_augment_overlay_window(app) {
            let _ = app.emit("augment:results", slots.clone());
            let _ = win.show();
        }
    }

    slots
}

#[tauri::command]
async fn meta_get(state: State<'_, Arc<AppState>>) -> Result<MetaSnapshot, String> {
    Ok(state.aggregator.get_snapshot().await)
}

#[tauri::command]
async fn overlay_get_meta(state: State<'_, Arc<AppState>>) -> Result<MetaSnapshot, String> {
    let snap = state.aggregator.get_snapshot().await;
    Ok(sanitize_snapshot_for_overlay(snap))
}

#[tauri::command]
async fn meta_sync(
    app: AppHandle,
    state: State<'_, Arc<AppState>>,
) -> Result<MetaSnapshot, String> {
    let snap = state.aggregator.sync_now().await;
    let _ = app.emit_to("main", "meta:updated", snap.clone());
    let _ = app.emit_to("overlay", "meta:updated", sanitize_snapshot_for_overlay(snap.clone()));
    Ok(snap)
}

#[tauri::command]
async fn meta_set_interval(
    mins: u64,
    state: State<'_, Arc<AppState>>,
) -> Result<Value, String> {
    let actual = state.aggregator.set_interval_minutes(mins).await;
    Ok(serde_json::json!({ "autoSyncMinutes": actual }))
}

#[tauri::command]
async fn meta_comp_details(
    cluster: String,
    cluster_group: Option<String>,
    state: State<'_, Arc<AppState>>,
) -> Result<Value, String> {
    let cache_key = format!("{}:{}", cluster.trim(), cluster_group.as_deref().unwrap_or(""));
    if let Some(cached) = state.comp_details_cache.read().await.get(&cache_key).cloned() {
        return Ok(cached);
    }
    let raw = fetch_meta_tft_comp_details(
        state.aggregator.client(),
        &cluster,
        cluster_group.as_deref(),
    )
    .await?;
    let snap = state.aggregator.get_snapshot().await;
    let enriched = enrich_comp_details(raw, &snap);
    state
        .comp_details_cache
        .write()
        .await
        .insert(cache_key, enriched.clone());
    Ok(enriched)
}

#[tauri::command]
async fn compliance_get() -> Result<ComplianceAudit, String> {
    Ok(get_compliance_audit())
}

#[tauri::command]
async fn live_status(state: State<'_, Arc<AppState>>) -> Result<LiveGameState, String> {
    Ok(get_live_game_status(&state.loopback_client).await)
}

#[tauri::command]
async fn profile_lookup(
    region: String,
    name: String,
    tag: String,
    state: State<'_, Arc<AppState>>,
) -> Result<Value, String> {
    lookup_profile_by_riot_id(state.aggregator.client(), &region, &name, &tag).await
}

#[tauri::command]
async fn journal_get() -> Result<Vec<JournalEntry>, String> {
    Ok(read_journal())
}

#[tauri::command]
async fn journal_add(entry: JournalAddInput) -> Result<JournalAddResult, String> {
    Ok(add_journal_entry(entry))
}

#[tauri::command]
async fn journal_delete(id: String) -> Result<Vec<JournalEntry>, String> {
    Ok(delete_journal_entry(&id))
}

#[tauri::command]
async fn overlay_get_pinned(state: State<'_, Arc<AppState>>) -> Result<Option<UnifiedComp>, String> {
    Ok(state
        .pinned_comp
        .read()
        .await
        .clone()
        .map(sanitize_comp_for_overlay))
}

#[tauri::command]
async fn overlay_pin(
    comp: Option<UnifiedComp>,
    app: AppHandle,
    state: State<'_, Arc<AppState>>,
) -> Result<Option<UnifiedComp>, String> {
    let safe = comp.map(sanitize_comp_for_overlay);
    *state.pinned_comp.write().await = safe.clone();
    let win = ensure_overlay_window(&app, &state);
    if safe.is_some() {
        if let Some(ref w) = win {
            let _ = w.show();
        }
    }
    let _ = app.emit("overlay:pinnedUpdated", safe.clone());
    broadcast_overlay_state(&app, &state).await;
    Ok(safe)
}

#[tauri::command]
async fn overlay_toggle(
    app: AppHandle,
    state: State<'_, Arc<AppState>>,
) -> Result<OverlayState, String> {
    if let Some(w) = ensure_overlay_window(&app, &state) {
        if w.is_visible().unwrap_or(false) {
            let _ = w.hide();
        } else {
            let _ = w.show();
        }
    }
    Ok(broadcast_overlay_state(&app, &state).await)
}

#[tauri::command]
async fn overlay_resize(width: f64, height: f64, app: AppHandle) -> Result<(), String> {
    if let Some(w) = app.get_webview_window("overlay") {
        let clamped_w = width.clamp(260.0, 1400.0).round();
        let clamped_h = height.clamp(44.0, 1200.0).round();
        let _ = w.set_size(Size::Logical(LogicalSize::new(clamped_w, clamped_h)));
    }
    Ok(())
}

#[tauri::command]
async fn overlay_show_main(app: AppHandle) -> Result<(), String> {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.unminimize();
        let _ = w.show();
        let _ = w.set_focus();
    }
    Ok(())
}

#[tauri::command]
async fn overlay_set_click_through(
    locked: bool,
    app: AppHandle,
    state: State<'_, Arc<AppState>>,
) -> Result<OverlayState, String> {
    *state.overlay_click_through.write().await = locked;
    if let Some(w) = app.get_webview_window("overlay") {
        let _ = w.set_ignore_cursor_events(locked);
    }
    Ok(broadcast_overlay_state(&app, &state).await)
}

#[tauri::command]
async fn overlay_set_opacity(
    opacity: f64,
    app: AppHandle,
    state: State<'_, Arc<AppState>>,
) -> Result<OverlayState, String> {
    let clamped = opacity.clamp(0.3, 1.0);
    {
        let mut prefs = state.overlay_prefs.write().await;
        prefs.opacity = clamped;
        save_overlay_prefs(&prefs);
    }
    Ok(broadcast_overlay_state(&app, &state).await)
}

#[tauri::command]
async fn overlay_state(
    app: AppHandle,
    state: State<'_, Arc<AppState>>,
) -> Result<OverlayState, String> {
    Ok(current_overlay_state(&app, &state).await)
}

#[tauri::command]
async fn augment_scan_now(
    app: AppHandle,
    state: State<'_, Arc<AppState>>,
) -> Result<Vec<AugmentScanSlot>, String> {
    Ok(trigger_augment_scan(&app, &state, true, false).await)
}

#[tauri::command]
async fn augment_hide(app: AppHandle) -> Result<(), String> {
    if let Some(w) = app.get_webview_window("augment-overlay") {
        let _ = w.hide();
    }
    Ok(())
}

#[tauri::command]
async fn augment_get_results(
    state: State<'_, Arc<AppState>>,
) -> Result<Vec<AugmentScanSlot>, String> {
    Ok(state.last_augment_slots.read().await.clone())
}

#[tauri::command]
async fn augment_get_auto_scan(state: State<'_, Arc<AppState>>) -> Result<Value, String> {
    let enabled = *state.auto_augment_scan.read().await;
    Ok(serde_json::json!({ "enabled": enabled }))
}

#[tauri::command]
async fn augment_set_auto_scan(
    enabled: bool,
    state: State<'_, Arc<AppState>>,
) -> Result<Value, String> {
    *state.auto_augment_scan.write().await = enabled;
    Ok(serde_json::json!({ "enabled": enabled }))
}

#[tauri::command]
async fn updater_check(state: State<'_, Arc<AppState>>) -> Result<UpdateCheckResult, String> {
    let fallback_url = format!("https://github.com/{}/releases", GITHUB_REPO);
    let api_url = format!("https://api.github.com/repos/{}/releases/latest", GITHUB_REPO);
    let resp = state
        .aggregator
        .client()
        .get(&api_url)
        .header("User-Agent", format!("BrickComp/{}", APP_VERSION))
        .header("Accept", "application/vnd.github+json")
        .timeout(Duration::from_secs(12))
        .send()
        .await;

    let Ok(r) = resp else {
        let err = resp.err().map(|e| e.to_string()).unwrap_or_else(|| "Network error".to_string());
        return Ok(UpdateCheckResult {
            current_version: APP_VERSION.to_string(),
            latest_version: APP_VERSION.to_string(),
            has_update: false,
            release_url: fallback_url,
            release_notes: None,
            installer_url: None,
            asset_name: None,
            error: Some(err),
        });
    };

    if r.status().as_u16() == 404 {
        return Ok(UpdateCheckResult {
            current_version: APP_VERSION.to_string(),
            latest_version: APP_VERSION.to_string(),
            has_update: false,
            release_url: fallback_url,
            release_notes: None,
            installer_url: None,
            asset_name: None,
            error: None,
        });
    }
    if !r.status().is_success() {
        return Ok(UpdateCheckResult {
            current_version: APP_VERSION.to_string(),
            latest_version: APP_VERSION.to_string(),
            has_update: false,
            release_url: fallback_url,
            release_notes: None,
            installer_url: None,
            asset_name: None,
            error: Some(format!("GitHub API HTTP {}", r.status())),
        });
    }

    let json = r.json::<Value>().await.map_err(|e| e.to_string())?;
    let tag = json.get("tag_name").and_then(|v| v.as_str()).unwrap_or(APP_VERSION);
    let latest_version = tag.trim().trim_start_matches(|c| c == 'v' || c == 'V').to_string();
    let release_url = json
        .get("html_url")
        .and_then(|v| v.as_str())
        .map(|s| s.to_string())
        .unwrap_or(fallback_url);
    let release_notes = json
        .get("body")
        .and_then(|v| v.as_str())
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty());

    let assets = json.get("assets").and_then(|v| v.as_array());
    let chosen_asset = assets.and_then(|arr| {
        arr.iter()
            .find(|a| {
                let n = a.get("name").and_then(|v| v.as_str()).unwrap_or("").to_ascii_lowercase();
                n.ends_with(".exe") && n.contains("setup")
            })
            .or_else(|| {
                arr.iter().find(|a| {
                    a.get("name")
                        .and_then(|v| v.as_str())
                        .unwrap_or("")
                        .to_ascii_lowercase()
                        .ends_with(".exe")
                })
            })
    });
    let installer_url = chosen_asset
        .and_then(|a| a.get("browser_download_url"))
        .and_then(|v| v.as_str())
        .map(|s| s.to_string());
    let asset_name = chosen_asset
        .and_then(|a| a.get("name"))
        .and_then(|v| v.as_str())
        .map(|s| s.to_string());

    Ok(UpdateCheckResult {
        current_version: APP_VERSION.to_string(),
        latest_version: latest_version.clone(),
        has_update: is_newer_version(&latest_version, APP_VERSION),
        release_url,
        release_notes,
        installer_url,
        asset_name,
        error: None,
    })
}

#[tauri::command]
async fn updater_install(
    download_url: String,
    app: AppHandle,
    state: State<'_, Arc<AppState>>,
) -> Result<Value, String> {
    let expected_repo_prefix = format!("https://github.com/{}/", GITHUB_REPO);
    if !download_url.starts_with(&expected_repo_prefix)
        && !download_url.starts_with("https://objects.githubusercontent.com/")
        && !download_url.starts_with("https://release-assets.githubusercontent.com/")
    {
        return Err("Untrusted download URL".to_string());
    }

    let resp = state
        .aggregator
        .client()
        .get(&download_url)
        .header("User-Agent", format!("BrickComp/{}", APP_VERSION))
        .timeout(Duration::from_secs(180))
        .send()
        .await
        .map_err(|e| format!("Tải bộ cài thất bại: {}", e))?;
    if !resp.status().is_success() {
        return Err(format!("Tải bộ cài thất bại: HTTP {}", resp.status()));
    }
    let bytes = resp.bytes().await.map_err(|e| e.to_string())?;
    let installer_path = std::env::temp_dir().join("BrickComp-Update-Setup.exe");
    fs::write(&installer_path, &bytes).map_err(|e| format!("Không thể lưu file cài đặt: {}", e))?;

    let mut cmd = std::process::Command::new(&installer_path);
    cmd.arg("/S");
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        if let Ok(exe_path) = std::env::current_exe() {
            let is_installed_exe = exe_path
                .file_name()
                .and_then(|n| n.to_str())
                .map(|n| n.eq_ignore_ascii_case("BrickComp.exe"))
                .unwrap_or(false);
            if is_installed_exe {
                if let Some(dir) = exe_path.parent().and_then(|p| p.to_str()) {
                    let clean_dir = dir.strip_prefix(r"\\?\").unwrap_or(dir);
                    if !clean_dir.is_empty() {
                        cmd.raw_arg(format!("/D={}", clean_dir));
                    }
                }
            }
        }
    }
    cmd.spawn()
        .map_err(|e| format!("Không thể chạy trình cập nhật: {}", e))?;

    let app_exit = app.clone();
    tauri::async_runtime::spawn(async move {
        tokio::time::sleep(Duration::from_millis(300)).await;
        app_exit.exit(0);
    });
    Ok(serde_json::json!({ "started": true }))
}

pub fn run_cli_verify() -> i32 {
    let rt = tokio::runtime::Runtime::new().expect("tokio runtime");
    rt.block_on(async {
        let agg = Aggregator::new();
        println!("1) Syncing live TFT data (Rust reqwest + scraper)...");
        let snap = agg.sync_now().await;
        println!("Set: {}", snap.set_name);
        println!("CDragon counts: {:?}", snap.cdragon.counts);
        for (name, st) in &snap.sources {
            println!(
                "  - {}: ok={} comps={} augs={} items={} err={}",
                name,
                st.ok,
                st.count,
                st.augments,
                st.items,
                st.error.as_deref().unwrap_or("none")
            );
        }
        println!(
            "Total aggregated: {} comps, {} augments, {} items",
            snap.comps.len(),
            snap.augments.len(),
            snap.items.len()
        );

        let ok_sources = snap
            .sources
            .values()
            .filter(|s| s.ok && s.count > 0)
            .count();
        if ok_sources < 3 || snap.comps.len() < 100 {
            eprintln!("FAIL: ok_sources={} comps={}", ok_sources, snap.comps.len());
            return 1;
        }
        let old_set_cnt = snap
            .comps
            .iter()
            .filter(|c| c.patch.starts_with("18") || c.patch.starts_with("17"))
            .count();
        if old_set_cnt > 0 {
            eprintln!("FAIL: {} old-set comps leaked", old_set_cnt);
            return 1;
        }
        let meta_s_cnt = snap
            .comps
            .iter()
            .filter(|c| c.source == "MetaTFT" && c.tier == "S")
            .count();
        if meta_s_cnt < 5 {
            eprintln!("FAIL: expected >= 5 MetaTFT Tier S comps, got {}", meta_s_cnt);
            return 1;
        }
        let ct_19_cnt = snap
            .comps
            .iter()
            .filter(|c| c.source == "CoachingTFT" && c.patch.starts_with("19"))
            .count();
        if ct_19_cnt < 15 {
            eprintln!("FAIL: expected >= 15 Set 19 CoachingTFT comps, got {}", ct_19_cnt);
            return 1;
        }
        println!(
            "Set 19 & Tier S check passed: CoachingTFT_19={}, MetaTFT_S={}",
            ct_19_cnt, meta_s_cnt
        );

        let mut total_units = 0usize;
        let mut with_img = 0usize;
        for c in &snap.comps {
            for u in &c.board {
                total_units += 1;
                if u.image_url
                    .as_deref()
                    .map(|s| s.starts_with("http"))
                    .unwrap_or(false)
                {
                    with_img += 1;
                }
            }
        }
        let portrait_pct = if total_units > 0 {
            (with_img as f64) * 100.0 / (total_units as f64)
        } else {
            0.0
        };
        println!(
            "Portrait coverage: {}/{} ({:.1}%)",
            with_img, total_units, portrait_pct
        );
        if portrait_pct < 95.0 {
            eprintln!("FAIL: portrait_pct={:.1}%", portrait_pct);
            return 1;
        }

        let forbidden: HashSet<&str> = [
            "Bloodthirster",
            "Edge Of Night",
            "Titans Resolve",
            "Deathblade",
            "Infinity Edge",
            "Dragons Claw",
            "Spirit Visage",
            "Warmogs Armor",
            "Gargoyle Stoneplate",
            "Hand Of Justice",
        ]
        .into_iter()
        .collect();

        for c in &snap.comps {
            for it in c
                .items
                .iter()
                .chain(c.item_priorities.iter())
                .chain(c.carry_builds.iter().flat_map(|b| b.items.iter()))
            {
                if forbidden.contains(it.as_str()) {
                    eprintln!("FAIL: untranslated EN item {} in {}:{}", it, c.source, c.name);
                    return 1;
                }
            }
        }

        if snap.unit_top_builds.len() < 50 {
            eprintln!("FAIL: unit_top_builds={}", snap.unit_top_builds.len());
            return 1;
        }
        let champs_with_skills = snap
            .champions
            .iter()
            .filter(|c| !c.skill.name.is_empty() && !c.skill.desc.is_empty())
            .count();
        let unlockable_cnt = snap
            .champions
            .iter()
            .filter(|c| c.unlock_rule.as_ref().map(|u| !u.vi.is_empty()).unwrap_or(false))
            .count();
        if snap.champions.len() < 80 || champs_with_skills < 75 || unlockable_cnt < 25 {
            eprintln!(
                "FAIL: champs={} skills={} unlockable={}",
                snap.champions.len(),
                champs_with_skills,
                unlockable_cnt
            );
            return 1;
        }
        if snap.traits.len() < 30 {
            eprintln!("FAIL: traits={}", snap.traits.len());
            return 1;
        }
        for c in &snap.champions {
            if c.skill.desc.contains("%i:") || c.skill.desc.contains("<br") {
                eprintln!("FAIL: raw token leaked in champion {}", c.name);
                return 1;
            }
        }
        for tr in &snap.traits {
            if tr.desc.contains("%i:") || tr.desc.contains("<br") {
                eprintln!("FAIL: raw token leaked in trait {}", tr.name);
                return 1;
            }
            if tr.image_url.as_deref().unwrap_or("").is_empty() {
                eprintln!("FAIL: trait missing image_url: {}", tr.name);
                return 1;
            }
            if tr.desc.is_empty() && tr.levels.is_empty() {
                eprintln!("FAIL: trait missing desc & levels: {}", tr.name);
                return 1;
            }
        }
        let re_raw_var = regex::Regex::new(r"@[^@\s]+@|<TFTCurveTable").unwrap();
        let mut rich_augs = 0usize;
        for a in &snap.augments {
            if let Some(d) = a.desc.as_deref() {
                if re_raw_var.is_match(d) || d.contains("%i:") {
                    eprintln!("FAIL: raw token leaked in augment {}: {}", a.name, d);
                    return 1;
                }
                if !d.is_empty() && !a.image_url.as_deref().unwrap_or("").is_empty() {
                    rich_augs += 1;
                }
            }
        }
        let aug_pct = if !snap.augments.is_empty() {
            (rich_augs as f64) * 100.0 / (snap.augments.len() as f64)
        } else {
            0.0
        };
        println!(
            "Augment icon+desc coverage: {}/{} ({:.1}%)",
            rich_augs,
            snap.augments.len(),
            aug_pct
        );
        if aug_pct < 90.0 {
            eprintln!("FAIL: aug_pct={:.1}% < 90%", aug_pct);
            return 1;
        }
        let trait_key_set: HashSet<String> = snap
            .traits
            .iter()
            .flat_map(|tr| {
                [
                    crate::vi_translator::normalize_lookup_key(&tr.name),
                    crate::vi_translator::normalize_lookup_key(&tr.key),
                    crate::vi_translator::normalize_lookup_key(&tr.id),
                ]
            })
            .filter(|k| !k.is_empty())
            .collect();
        let re_tr_cnt = regex::Regex::new(r"^(.*?)\s+\d+$").unwrap();
        let mut bad_comp_traits = 0usize;
        for c in &snap.comps {
            for raw_tr in &c.traits {
                let tr_name = re_tr_cnt
                    .captures(raw_tr)
                    .map(|cap| cap[1].to_string())
                    .unwrap_or_else(|| raw_tr.clone());
                let k = crate::vi_translator::normalize_lookup_key(&tr_name);
                if !trait_key_set.contains(&k) {
                    if bad_comp_traits < 5 {
                        eprintln!("WARN/FAIL bad comp trait: {}:{} -> {}", c.source, c.name, raw_tr);
                    }
                    bad_comp_traits += 1;
                }
            }
        }
        if bad_comp_traits > 0 {
            eprintln!("FAIL: {} unrecognized comp.traits missing from snap.traits", bad_comp_traits);
            return 1;
        }

        let re_team_code = regex::Regex::new(r"^02([0-9a-f]{3}){10}TFTSet\d+$").unwrap();
        let mut valid_team_codes = 0usize;
        for c in &snap.comps {
            let ok = c
                .team_code
                .as_deref()
                .map(|s| re_team_code.is_match(s))
                .unwrap_or(false);
            if ok {
                valid_team_codes += 1;
            } else {
                eprintln!("FAIL: invalid/missing team_code on {}:{} -> {:?}", c.source, c.name, c.team_code);
            }
        }
        if valid_team_codes < snap.comps.len() {
            eprintln!("FAIL: only {}/{} comps have valid team_code", valid_team_codes, snap.comps.len());
            return 1;
        }
        println!(
            "Team Planner codes verified: {}/{} valid (sample: {} -> {:?})",
            valid_team_codes,
            snap.comps.len(),
            snap.comps.first().map(|c| c.name.as_str()).unwrap_or(""),
            snap.comps.first().and_then(|c| c.team_code.as_deref())
        );

        let m1 = match_augment_name("Ngee Chi Mong", &snap.augments);
        let m2 = match_augment_name("Riu Khüc Dinh", &snap.augments);
        let m3 = match_augment_name("Cuöc Vién Chinh", &snap.augments);
        if m1.is_none() || m2.is_none() || m3.is_none() {
            eprintln!("FAIL: augment OCR fuzzy match");
            return 1;
        }

        let ocr_lang = check_ocr_engine_ready();
        println!(
            "WinRT OCR Engine check: {:?} | Fuzzy matches: {:?}, {:?}, {:?}",
            ocr_lang,
            m1.map(|x| format!("{} [{}]", x.matched_name, x.rank)),
            m2.map(|x| format!("{} [{}]", x.matched_name, x.rank)),
            m3.map(|x| format!("{} [{}]", x.matched_name, x.rank)),
        );

        let audit = get_compliance_audit();
        let overlay_snap = sanitize_snapshot_for_overlay(snap.clone());
        let reload_ok = Aggregator::load_disk_cache()
            .map(|d| d.champions.len() == snap.champions.len() && d.traits.len() == snap.traits.len())
            .unwrap_or(false);

        println!(
            "RUST_VERIFY_OK {{ compliant: {}, comps: {}, augments: {}, champs: {}, unlockable: {}, traits: {}, unitTopBuilds: {}, overlayChamps: {}, diskCacheOk: {} }}",
            audit.compliant,
            snap.comps.len(),
            snap.augments.len(),
            snap.champions.len(),
            unlockable_cnt,
            snap.traits.len(),
            snap.unit_top_builds.len(),
            overlay_snap.champions.len(),
            reload_ok
        );

        if !audit.compliant || !reload_ok {
            1
        } else {
            0
        }
    })
}

pub fn run() {
    let state = Arc::new(AppState::new());

    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            if let Some(w) = app.get_webview_window("main") {
                let _ = w.unminimize();
                let _ = w.show();
                let _ = w.set_focus();
            }
        }))
        .plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_handler(|app, shortcut, event| {
                    if event.state() != ShortcutState::Pressed {
                        return;
                    }
                    let state = app.state::<Arc<AppState>>().inner().clone();
                    let app_h = app.clone();
                    let key = shortcut.key;
                    match key {
                        Code::KeyD => {
                            if let Some(w) = app_h.get_webview_window("main") {
                                if w.is_visible().unwrap_or(false) {
                                    let _ = w.hide();
                                } else {
                                    let _ = w.show();
                                    let _ = w.set_focus();
                                }
                            }
                        }
                        Code::KeyP => {
                            tauri::async_runtime::spawn(async move {
                                if let Some(w) = ensure_overlay_window(&app_h, &state) {
                                    if w.is_visible().unwrap_or(false) {
                                        let _ = w.hide();
                                    } else {
                                        let _ = w.show();
                                    }
                                }
                                broadcast_overlay_state(&app_h, &state).await;
                            });
                        }
                        Code::KeyL => {
                            tauri::async_runtime::spawn(async move {
                                let next = {
                                    let mut cur = state.overlay_click_through.write().await;
                                    *cur = !*cur;
                                    *cur
                                };
                                if let Some(w) = app_h.get_webview_window("overlay") {
                                    let _ = w.set_ignore_cursor_events(next);
                                }
                                broadcast_overlay_state(&app_h, &state).await;
                            });
                        }
                        Code::KeyA => {
                            tauri::async_runtime::spawn(async move {
                                if let Some(aw) = app_h.get_webview_window("augment-overlay") {
                                    if aw.is_visible().unwrap_or(false) {
                                        let _ = aw.hide();
                                        return;
                                    }
                                }
                                let _ = trigger_augment_scan(&app_h, &state, true, false).await;
                            });
                        }
                        _ => {}
                    }
                })
                .build(),
        )
        .manage(state.clone())
        .invoke_handler(tauri::generate_handler![
            meta_get,
            overlay_get_meta,
            meta_sync,
            meta_set_interval,
            meta_comp_details,
            compliance_get,
            live_status,
            profile_lookup,
            journal_get,
            journal_add,
            journal_delete,
            overlay_get_pinned,
            overlay_pin,
            overlay_toggle,
            overlay_resize,
            overlay_show_main,
            overlay_set_click_through,
            overlay_set_opacity,
            overlay_state,
            augment_scan_now,
            augment_hide,
            augment_get_results,
            augment_get_auto_scan,
            augment_set_auto_scan,
            updater_check,
            updater_install,
        ])
        .setup(|app| {
            let main_win = WebviewWindowBuilder::new(app, "main", WebviewUrl::App("index.html".into()))
                .title("BrickComp")
                .inner_size(1400.0, 880.0)
                .min_inner_size(1080.0, 680.0)
                .build()?;

            let app_on_close = app.handle().clone();
            main_win.on_window_event(move |event| {
                if let WindowEvent::CloseRequested { .. } | WindowEvent::Destroyed = event {
                    if let Some(ow) = app_on_close.get_webview_window("overlay") {
                        let _ = ow.destroy();
                    }
                    if let Some(aw) = app_on_close.get_webview_window("augment-overlay") {
                        let _ = aw.destroy();
                    }
                    app_on_close.exit(0);
                }
            });

            // Register global shortcuts: Alt+D, Alt+P, Alt+L, Alt+A
            let gs = app.global_shortcut();
            for (mods, code) in [
                (Some(Modifiers::ALT), Code::KeyD),
                (Some(Modifiers::ALT), Code::KeyP),
                (Some(Modifiers::ALT), Code::KeyL),
                (Some(Modifiers::ALT), Code::KeyA),
            ] {
                let sc = tauri_plugin_global_shortcut::Shortcut::new(mods, code);
                let _ = gs.register(sc);
            }

            // Initial sync + periodic auto-sync
            let app_sync = app.handle().clone();
            let st_sync = app.state::<Arc<AppState>>().inner().clone();
            tauri::async_runtime::spawn(async move {
                let need_sync = st_sync
                    .aggregator
                    .get_cached()
                    .await
                    .map(|c| {
                        chrono::DateTime::parse_from_rfc3339(&c.synced_at)
                            .map(|dt| (chrono::Utc::now() - dt.with_timezone(&chrono::Utc)).num_minutes() >= 30)
                            .unwrap_or(true)
                    })
                    .unwrap_or(true);
                if need_sync {
                    let snap = st_sync.aggregator.sync_now().await;
                    let _ = app_sync.emit_to("main", "meta:updated", snap.clone());
                    let _ = app_sync.emit_to("overlay", "meta:updated", sanitize_snapshot_for_overlay(snap));
                }

                loop {
                    let mins = st_sync.aggregator.get_interval_minutes().await;
                    tokio::time::sleep(Duration::from_secs(mins * 60)).await;
                    let snap = st_sync.aggregator.sync_now().await;
                    let _ = app_sync.emit_to("main", "meta:updated", snap.clone());
                    let _ = app_sync.emit_to("overlay", "meta:updated", sanitize_snapshot_for_overlay(snap));
                }
            });

            // Periodic 2.5s auto-augment scan loop when in game
            let app_aug = app.handle().clone();
            let st_aug = app.state::<Arc<AppState>>().inner().clone();
            tauri::async_runtime::spawn(async move {
                loop {
                    tokio::time::sleep(Duration::from_millis(2500)).await;
                    if !*st_aug.auto_augment_scan.read().await {
                        continue;
                    }
                    let live = get_live_game_status(&st_aug.loopback_client).await;
                    if !live.in_game {
                        if *st_aug.auto_shown_augments.read().await {
                            *st_aug.auto_shown_augments.write().await = false;
                            if let Some(aw) = app_aug.get_webview_window("augment-overlay") {
                                let _ = aw.hide();
                            }
                        }
                        continue;
                    }
                    let _ = trigger_augment_scan(&app_aug, &st_aug, false, true).await;
                }
            });

            let _ = Position::Logical(LogicalPosition::new(24.0, 72.0));

            if std::env::args().any(|a| a == "--smoke-ui") {
                let app_smoke = app.handle().clone();
                tauri::async_runtime::spawn(async move {
                    tokio::time::sleep(Duration::from_secs(3)).await;
                    let url = app_smoke
                        .get_webview_window("main")
                        .and_then(|w| w.url().ok())
                        .map(|u| u.to_string())
                        .unwrap_or_default();
                    let ok = url.starts_with("http://tauri.localhost") || url.starts_with("tauri://");
                    if ok {
                        println!("GUI_SMOKE_OK url={}", url);
                        app_smoke.exit(0);
                    } else {
                        eprintln!("GUI_SMOKE_FAIL url={}", url);
                        app_smoke.exit(1);
                    }
                });
            }

            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
