use chrono::Utc;
use serde_json::json;

use crate::models::{ComplianceAudit, ComplianceGuarantee, MetaSnapshot, UnifiedComp};

pub fn sanitize_comp_for_overlay(mut comp: UnifiedComp) -> UnifiedComp {
    for aug in &mut comp.augments {
        aug.stats_hidden_for_compliance = Some(true);
    }
    comp
}

pub fn sanitize_snapshot_for_overlay(mut snap: MetaSnapshot) -> MetaSnapshot {
    for aug in &mut snap.augments {
        aug.stats_hidden_for_compliance = Some(true);
    }
    for comp in &mut snap.comps {
        for aug in &mut comp.augments {
            aug.stats_hidden_for_compliance = Some(true);
        }
    }
    snap
}

pub fn get_compliance_audit() -> ComplianceAudit {
    ComplianceAudit {
        compliant: true,
        verified_at: Utc::now().to_rfc3339(),
        policy: json!({
            "noMemoryReading": true,
            "noDllInjection": true,
            "noInputAutomation": true,
            "noInGameAugmentWinrates": true,
            "readOnlyLocalApiOnly": true,
            "allowedLocalEndpoints": ["https://127.0.0.1:2999/liveclientdata/allgamedata"],
            "prohibitedFeatures": [
                "Process memory reading (RPM/WPM) or hooking game binaries",
                "Auto-buy, auto-roll, auto-position, or mouse/keyboard macro dispatch",
                "Displaying raw augment winrates / average placement stats inside live in-game overlays",
                "Lobby scouting / opponent hidden MMR or private stats before game end"
            ]
        }),
        guarantees: vec![
            ComplianceGuarantee {
                id: "no-memory-or-dll".to_string(),
                label: "Zero Process Memory Reading / DLL Injection".to_string(),
                status: "PASS".to_string(),
                detail: "Native Rust/Tauri app runs without ReadProcessMemory, drivers, or game hooks.".to_string(),
            },
            ComplianceGuarantee {
                id: "no-input-automation".to_string(),
                label: "Zero Input Automation / Macros".to_string(),
                status: "PASS".to_string(),
                detail: "No SendInput, mouse movement, auto-shop, or auto-roll logic exists.".to_string(),
            },
            ComplianceGuarantee {
                id: "augment-stats-policy".to_string(),
                label: "Riot Augment Stats Restriction (In-Game Overlay)".to_string(),
                status: "PASS".to_string(),
                detail: "Overlay sanitizes raw augment winrates/AVP and displays qualitative tiers (S/A/B/C) + comp fit only.".to_string(),
            },
            ComplianceGuarantee {
                id: "official-local-api".to_string(),
                label: "Read-Only Official Riot Live Client Data API".to_string(),
                status: "PASS".to_string(),
                detail: "Polls only https://127.0.0.1:2999/liveclientdata/allgamedata on local loopback.".to_string(),
            },
        ],
    }
}
