pub mod cdragon;
pub mod coaching_tft;
pub mod lolchess;
pub mod meta_tft;
pub mod opgg;
pub mod tftactics;

use serde_json::Value;
use std::collections::HashMap;

use crate::models::{UnifiedAugment, UnifiedComp, UnifiedItem, UnitTopBuild};
use crate::vi_translator::{AugmentLookupRef, ChampLookupRef, ItemLookupRef};

#[derive(Debug, Clone, Default)]
pub struct SourceRefs {
    pub champions: HashMap<String, ChampLookupRef>,
    pub items: HashMap<String, ItemLookupRef>,
    pub traits: HashMap<String, String>,
    pub augments: HashMap<String, AugmentLookupRef>,
    pub planner_codes: HashMap<String, String>,
}

#[derive(Debug, Clone, Default)]
pub struct SourceCatalog {
    pub champions: Vec<Value>,
    pub traits: Vec<Value>,
}

#[derive(Debug, Clone, Default)]
pub struct RawSourceResult {
    pub source: String,
    pub ok: bool,
    pub fetched_at: String,
    pub patch: String,
    pub comps: Vec<UnifiedComp>,
    pub augments: Vec<UnifiedAugment>,
    pub items: Vec<UnifiedItem>,
    pub unit_top_builds: HashMap<String, Vec<UnitTopBuild>>,
    pub refs: Option<SourceRefs>,
    pub catalog: Option<SourceCatalog>,
}
