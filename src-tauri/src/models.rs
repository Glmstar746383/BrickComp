use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::HashMap;

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct ItemIconRef {
    pub name: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub image_url: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct BoardItem {
    pub id: String,
    pub name: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub image_url: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct BoardUnit {
    pub champion_id: String,
    pub name: String,
    pub star_level: i32,
    pub cost: i32,
    pub row: i32,
    pub col: i32,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub image_url: Option<String>,
    #[serde(default)]
    pub items: Vec<BoardItem>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct CompAugment {
    pub id: String,
    pub name: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub tier: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub rank: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub round: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub image_url: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub stats_hidden_for_compliance: Option<bool>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct CarryBuild {
    pub champion: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub champion_image_url: Option<String>,
    #[serde(default)]
    pub champion_cost: i32,
    #[serde(default)]
    pub role: String,
    #[serde(default)]
    pub items: Vec<String>,
    #[serde(default)]
    pub item_icons: Vec<ItemIconRef>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct UnlockRule {
    pub champion: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub image_url: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub cost: Option<i32>,
    pub vi: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub en: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct UnitTopBuild {
    pub champion: String,
    pub avg: f64,
    pub count: i64,
    #[serde(default)]
    pub items: Vec<ItemIconRef>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct AugmentScanSlot {
    pub slot: usize,
    pub detected_text: String,
    pub matched_name: Option<String>,
    pub rank: Option<String>,
    pub source: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct UnifiedComp {
    pub id: String,
    pub source: String,
    pub name: String,
    #[serde(default)]
    pub patch: String,
    pub tier: String,
    #[serde(default)]
    pub playstyle: String,
    #[serde(default)]
    pub level_plan: String,
    #[serde(default)]
    pub difficulty: String,
    #[serde(default)]
    pub damage_type: String,
    pub avg_place: Option<f64>,
    pub top4_rate: Option<f64>,
    pub win_rate: Option<f64>,
    pub pick_rate: Option<f64>,
    #[serde(default)]
    pub style: String,
    #[serde(default)]
    pub guide: String,
    #[serde(default)]
    pub conditions: String,
    #[serde(default)]
    pub champions: Vec<String>,
    #[serde(default)]
    pub carries: Vec<String>,
    #[serde(default)]
    pub traits: Vec<String>,
    #[serde(default)]
    pub items: Vec<String>,
    #[serde(default)]
    pub item_priorities: Vec<String>,
    #[serde(default)]
    pub item_priority_icons: Vec<ItemIconRef>,
    #[serde(default)]
    pub carry_builds: Vec<CarryBuild>,
    #[serde(default)]
    pub unlock_rules: Vec<UnlockRule>,
    #[serde(default)]
    pub board: Vec<BoardUnit>,
    #[serde(default)]
    pub augments: Vec<CompAugment>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub cluster_id: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub meta_cluster_group: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub placement_dist: Option<Vec<f64>>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub team_code: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct UnifiedAugment {
    pub id: String,
    pub name: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub en_name: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub aliases: Option<Vec<String>>,
    pub source: String,
    pub rank: String,
    pub augment_tier: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub image_url: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub desc: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub stats_hidden_for_compliance: Option<bool>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct UnifiedItem {
    pub id: String,
    pub name: String,
    pub source: String,
    pub rank: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub avg_place: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub games: Option<i64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub image_url: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub desc: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct ChampionSkill {
    pub name: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub image_url: Option<String>,
    pub desc: String,
    #[serde(default)]
    pub stats: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct ChampionStats {
    #[serde(default)]
    pub hp: Vec<i32>,
    #[serde(default)]
    pub ad: Vec<i32>,
    pub armor: f64,
    pub mr: f64,
    pub attack_speed: f64,
    pub range: i32,
    pub starting_mana: i32,
    pub max_mana: i32,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct ChampionUnlock {
    pub vi: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub en: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct ChampionInfo {
    pub id: String,
    pub key: String,
    pub name: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub image_url: Option<String>,
    pub cost: i32,
    pub role: String,
    #[serde(default)]
    pub traits: Vec<String>,
    pub stats: ChampionStats,
    pub skill: ChampionSkill,
    #[serde(default)]
    pub recommend_items: Vec<ItemIconRef>,
    pub unlock_rule: Option<ChampionUnlock>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub planner_code: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct TraitLevel {
    pub count: i32,
    pub style: String,
    pub desc: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct TraitChampionRef {
    pub name: String,
    pub cost: i32,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub image_url: Option<String>,
    #[serde(default)]
    pub unlockable: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct TraitInfo {
    pub id: String,
    pub key: String,
    pub name: String,
    #[serde(rename = "type")]
    pub trait_type: String,
    pub is_unique: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub image_url: Option<String>,
    pub desc: String,
    #[serde(default)]
    pub levels: Vec<TraitLevel>,
    #[serde(default)]
    pub champions: Vec<TraitChampionRef>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct SourceStatus {
    pub ok: bool,
    pub count: usize,
    pub augments: usize,
    pub items: usize,
    pub patch: String,
    pub fetched_at: Option<String>,
    pub error: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct CdragonSummary {
    pub ok: bool,
    pub set_name: String,
    pub counts: HashMap<String, usize>,
    pub error: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct CatalogChampIcon {
    pub name: String,
    pub icon: String,
    pub cost: i32,
    #[serde(default)]
    pub traits: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct CatalogItemIcon {
    pub name: String,
    pub icon: String,
    #[serde(default)]
    pub composition: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct SnapshotCatalog {
    #[serde(default)]
    pub champions: HashMap<String, CatalogChampIcon>,
    #[serde(default)]
    pub items: HashMap<String, CatalogItemIcon>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct MetaSnapshot {
    #[serde(default)]
    pub schema_version: u32,
    pub synced_at: String,
    pub auto_sync_minutes: u64,
    pub set_name: String,
    #[serde(default)]
    pub sources: HashMap<String, SourceStatus>,
    pub cdragon: CdragonSummary,
    #[serde(default)]
    pub comps: Vec<UnifiedComp>,
    #[serde(default)]
    pub augments: Vec<UnifiedAugment>,
    #[serde(default)]
    pub items: Vec<UnifiedItem>,
    #[serde(default)]
    pub champions: Vec<ChampionInfo>,
    #[serde(default)]
    pub traits: Vec<TraitInfo>,
    #[serde(default)]
    pub unit_top_builds: HashMap<String, Vec<UnitTopBuild>>,
    #[serde(default)]
    pub catalog: SnapshotCatalog,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct LivePlayer {
    pub summoner_name: String,
    pub team: String,
    pub is_dead: bool,
    pub level: i32,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct LiveGameState {
    pub checked_at: String,
    pub client_running: bool,
    pub in_game: bool,
    pub game_mode: Option<String>,
    pub game_time: i64,
    pub active_player_name: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub client_riot_id: Option<String>,
    #[serde(default)]
    pub players: Vec<LivePlayer>,
    pub mode: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct JournalEntry {
    pub id: String,
    pub created_at: String,
    pub placement: i32,
    pub comp_name: String,
    pub patch: String,
    pub lp_delta: i32,
    pub notes: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct JournalAddInput {
    #[serde(default)]
    pub placement: Option<i32>,
    #[serde(default)]
    pub comp_name: Option<String>,
    #[serde(default)]
    pub patch: Option<String>,
    #[serde(default)]
    pub lp_delta: Option<i32>,
    #[serde(default)]
    pub notes: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct JournalAddResult {
    pub item: JournalEntry,
    pub entries: Vec<JournalEntry>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct ComplianceGuarantee {
    pub id: String,
    pub label: String,
    pub status: String,
    pub detail: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct ComplianceAudit {
    pub compliant: bool,
    pub verified_at: String,
    pub policy: Value,
    pub guarantees: Vec<ComplianceGuarantee>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct OverlayState {
    pub visible: bool,
    pub click_through: bool,
    pub opacity: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OverlayPrefs {
    pub x: i32,
    pub y: i32,
    pub opacity: f64,
    #[serde(default = "default_overlay_width")]
    pub width: f64,
    #[serde(default = "default_overlay_height")]
    pub height: f64,
}

fn default_overlay_width() -> f64 {
    450.0
}

fn default_overlay_height() -> f64 {
    415.0
}

impl Default for OverlayPrefs {
    fn default() -> Self {
        Self {
            x: 24,
            y: 72,
            opacity: 0.94,
            width: 450.0,
            height: 415.0,
        }
    }
}
