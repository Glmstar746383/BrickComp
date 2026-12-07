use std::collections::HashMap;
use std::mem::{size_of, zeroed};
use std::slice;
use std::sync::atomic::{AtomicBool, Ordering};
use unicode_normalization::UnicodeNormalization;
use windows::core::HSTRING;
use windows::Globalization::Language;
use windows::Graphics::Imaging::{BitmapAlphaMode, BitmapPixelFormat, SoftwareBitmap};
use windows::Media::Ocr::OcrEngine;
use windows::Security::Cryptography::CryptographicBuffer;
use windows::Win32::Graphics::Gdi::{
    BitBlt, CreateCompatibleBitmap, CreateCompatibleDC, CreateDIBSection, DeleteDC, DeleteObject,
    GetDC, ReleaseDC, SelectObject, SetStretchBltMode, StretchBlt, BITMAPINFO, BITMAPINFOHEADER,
    BI_RGB, DIB_RGB_COLORS, HALFTONE, SRCCOPY,
};
use windows::Win32::UI::WindowsAndMessaging::{GetSystemMetrics, SetProcessDPIAware, SM_CXSCREEN, SM_CYSCREEN};

use crate::models::{AugmentScanSlot, UnifiedAugment};

static SCANNING: AtomicBool = AtomicBool::new(false);

pub fn strip_diacritics(s: &str) -> String {
    let nfd: String = s
        .nfd()
        .filter(|c| !('\u{0300}'..='\u{036f}').contains(c))
        .map(|c| match c {
            'đ' | 'Đ' => 'd',
            _ => c,
        })
        .collect();
    let cleaned: String = nfd
        .to_ascii_lowercase()
        .chars()
        .map(|c| if c.is_ascii_alphanumeric() { c } else { ' ' })
        .collect();
    cleaned.split_whitespace().collect::<Vec<_>>().join(" ")
}

fn bigrams(s: &str) -> Vec<String> {
    let chars: Vec<char> = s.chars().filter(|c| !c.is_whitespace()).collect();
    if chars.len() < 2 {
        return Vec::new();
    }
    chars.windows(2).map(|w| w.iter().collect()).collect()
}

fn dice_similarity(a: &str, b: &str) -> f64 {
    if a.is_empty() || b.is_empty() {
        return 0.0;
    }
    if a == b {
        return 1.0;
    }
    let bg_a = bigrams(a);
    let bg_b = bigrams(b);
    if bg_a.is_empty() || bg_b.is_empty() {
        return 0.0;
    }
    let mut counts: HashMap<String, usize> = HashMap::new();
    for x in &bg_a {
        *counts.entry(x.clone()).or_insert(0) += 1;
    }
    let mut hits = 0usize;
    for y in &bg_b {
        if let Some(c) = counts.get_mut(y) {
            if *c > 0 {
                hits += 1;
                *c -= 1;
            }
        }
    }
    (2.0 * (hits as f64)) / ((bg_a.len() + bg_b.len()) as f64)
}

fn levenshtein_ratio(a: &str, b: &str) -> f64 {
    if a.is_empty() || b.is_empty() {
        return 0.0;
    }
    if a == b {
        return 1.0;
    }
    let ca: Vec<char> = a.chars().collect();
    let cb: Vec<char> = b.chars().collect();
    let la = ca.len();
    let lb = cb.len();
    if (la as isize - lb as isize).unsigned_abs() as f64 > (la.max(lb) as f64) * 0.6 {
        return 0.0;
    }
    let mut dp: Vec<usize> = (0..=lb).collect();
    for i in 1..=la {
        let mut prev = dp[0];
        dp[0] = i;
        for j in 1..=lb {
            let tmp = dp[j];
            dp[j] = if ca[i - 1] == cb[j - 1] {
                prev
            } else {
                1 + prev.min(dp[j]).min(dp[j - 1])
            };
            prev = tmp;
        }
    }
    1.0 - (dp[lb] as f64) / (la.max(lb) as f64)
}

fn score_candidate(norm_ocr: &str, ocr_tokens: &[&str], candidate_text: &str) -> f64 {
    let norm_name = strip_diacritics(candidate_text);
    if norm_name.is_empty() {
        return 0.0;
    }
    if norm_ocr.contains(&norm_name) || norm_name.contains(norm_ocr) {
        return 0.95 + ((norm_name.len() as f64) / 200.0).min(0.05);
    }
    let name_tokens: Vec<&str> = norm_name
        .split(' ')
        .filter(|w| w.len() >= 2)
        .collect();
    let token_hits = name_tokens
        .iter()
        .filter(|&&nt| {
            ocr_tokens.iter().any(|&ot| {
                ot == nt || levenshtein_ratio(ot, nt) >= 0.65 || dice_similarity(ot, nt) >= 0.6
            })
        })
        .count();
    let token_ratio = if !name_tokens.is_empty() {
        (token_hits as f64) / (name_tokens.len() as f64)
    } else {
        0.0
    };
    let dice = dice_similarity(norm_ocr, &norm_name);
    let lev = levenshtein_ratio(&norm_ocr.replace(' ', ""), &norm_name.replace(' ', ""));
    token_ratio * 0.45 + dice * 0.30 + lev * 0.25
}

#[derive(Debug, Clone)]
pub struct AugmentMatch {
    pub matched_name: String,
    pub rank: String,
    pub source: String,
}

pub fn match_augment_name(ocr_text: &str, augments: &[UnifiedAugment]) -> Option<AugmentMatch> {
    let norm_ocr = strip_diacritics(ocr_text);
    if norm_ocr.len() < 3 || augments.is_empty() {
        return None;
    }
    let ocr_tokens: Vec<&str> = norm_ocr
        .split(' ')
        .filter(|w| w.len() >= 2)
        .collect();
    let mut best: Option<&UnifiedAugment> = None;
    let mut best_score = 0.0f64;

    for aug in augments {
        let mut candidates: Vec<&str> = Vec::new();
        if !aug.name.is_empty() {
            candidates.push(&aug.name);
        }
        if let Some(ref en) = aug.en_name {
            if !en.is_empty() {
                candidates.push(en);
            }
        }
        if let Some(ref aliases) = aug.aliases {
            for al in aliases {
                if !al.is_empty() {
                    candidates.push(al);
                }
            }
        }
        let mut score = 0.0f64;
        for cand in candidates {
            let s = score_candidate(&norm_ocr, &ocr_tokens, cand);
            if s > score {
                score = s;
            }
        }
        if score > best_score {
            best_score = score;
            best = Some(aug);
        }
    }

    if let Some(b) = best {
        if best_score >= 0.40 {
            return Some(AugmentMatch {
                matched_name: b.name.clone(),
                rank: if b.rank.is_empty() { "B".to_string() } else { b.rank.clone() },
                source: if b.source.is_empty() { "Live".to_string() } else { b.source.clone() },
            });
        }
    }
    None
}

fn create_winrt_ocr_engine() -> Result<OcrEngine, String> {
    if let Ok(lang) = Language::CreateLanguage(&HSTRING::from("en-US")) {
        if let Ok(engine) = OcrEngine::TryCreateFromLanguage(&lang) {
            return Ok(engine);
        }
    }
    OcrEngine::TryCreateFromUserProfileLanguages().map_err(|e| format!("WinRT OcrEngine unavailable: {}", e))
}

pub fn check_ocr_engine_ready() -> Result<String, String> {
    let engine = create_winrt_ocr_engine()?;
    let tag = engine
        .RecognizerLanguage()
        .and_then(|l| l.LanguageTag())
        .map(|s| s.to_string())
        .unwrap_or_else(|_| "unknown".to_string());
    Ok(tag)
}

unsafe fn capture_and_ocr_region(
    engine: &OcrEngine,
    rx: i32,
    ry: i32,
    rw: i32,
    rh: i32,
) -> String {
    if rw <= 0 || rh <= 0 {
        return String::new();
    }
    let scale = 3;
    let sw = rw * scale;
    let sh = rh * scale;

    let screen_dc = GetDC(None);
    if screen_dc.is_invalid() {
        return String::new();
    }
    let capture_dc = CreateCompatibleDC(screen_dc);
    let capture_bmp = CreateCompatibleBitmap(screen_dc, rw, rh);
    let old_cap = SelectObject(capture_dc, capture_bmp);

    let blt_ok = BitBlt(capture_dc, 0, 0, rw, rh, screen_dc, rx, ry, SRCCOPY).is_ok();
    if !blt_ok {
        SelectObject(capture_dc, old_cap);
        let _ = DeleteObject(capture_bmp);
        let _ = DeleteDC(capture_dc);
        ReleaseDC(None, screen_dc);
        return String::new();
    }

    let mut bmi: BITMAPINFO = zeroed();
    bmi.bmiHeader.biSize = size_of::<BITMAPINFOHEADER>() as u32;
    bmi.bmiHeader.biWidth = sw;
    bmi.bmiHeader.biHeight = -sh; // Top-down BGRA
    bmi.bmiHeader.biPlanes = 1;
    bmi.bmiHeader.biBitCount = 32;
    bmi.bmiHeader.biCompression = BI_RGB.0;

    let mut bits_ptr: *mut core::ffi::c_void = std::ptr::null_mut();
    let scaled_dc = CreateCompatibleDC(screen_dc);
    let dib_bmp = match CreateDIBSection(scaled_dc, &bmi, DIB_RGB_COLORS, &mut bits_ptr, None, 0) {
        Ok(b) => b,
        Err(_) => {
            let _ = DeleteDC(scaled_dc);
            SelectObject(capture_dc, old_cap);
            let _ = DeleteObject(capture_bmp);
            let _ = DeleteDC(capture_dc);
            ReleaseDC(None, screen_dc);
            return String::new();
        }
    };

    let old_scaled = SelectObject(scaled_dc, dib_bmp);
    SetStretchBltMode(scaled_dc, HALFTONE);
    let _ = StretchBlt(scaled_dc, 0, 0, sw, sh, capture_dc, 0, 0, rw, rh, SRCCOPY);

    let byte_len = (sw as usize) * (sh as usize) * 4;
    let mut text_out = String::new();

    if !bits_ptr.is_null() {
        let pixels = slice::from_raw_parts(bits_ptr as *const u8, byte_len);
        if let Ok(ibuf) = CryptographicBuffer::CreateFromByteArray(pixels) {
            if let Ok(sb) = SoftwareBitmap::CreateCopyWithAlphaFromBuffer(
                &ibuf,
                BitmapPixelFormat::Bgra8,
                sw,
                sh,
                BitmapAlphaMode::Premultiplied,
            ) {
                if let Ok(async_op) = engine.RecognizeAsync(&sb) {
                    if let Ok(ocr_res) = async_op.get() {
                        if let Ok(hstr) = ocr_res.Text() {
                            text_out = hstr.to_string().split_whitespace().collect::<Vec<_>>().join(" ");
                        }
                    }
                }
            }
        }
    }

    SelectObject(scaled_dc, old_scaled);
    let _ = DeleteObject(dib_bmp);
    let _ = DeleteDC(scaled_dc);
    SelectObject(capture_dc, old_cap);
    let _ = DeleteObject(capture_bmp);
    let _ = DeleteDC(capture_dc);
    ReleaseDC(None, screen_dc);

    text_out
}

fn run_winrt_ocr_sync() -> Vec<String> {
    let Ok(engine) = create_winrt_ocr_engine() else {
        return vec![String::new(), String::new(), String::new()];
    };

    unsafe {
        let _ = SetProcessDPIAware();
        let sw = GetSystemMetrics(SM_CXSCREEN);
        let sh = GetSystemMetrics(SM_CYSCREEN);
        if sw <= 0 || sh <= 0 {
            return vec![String::new(), String::new(), String::new()];
        }
        let cx_center = (sw as f64) / 2.0;
        let dx = 0.372 * (sh as f64);
        let centers = [cx_center - dx, cx_center, cx_center + dx];
        let ry = ((sh as f64) * 0.445) as i32;
        let base_rw = ((sh as f64) * 0.28).max(80.0) as i32;
        let rh = ((sh as f64) * 0.11).max(40.0) as i32;

        centers
            .iter()
            .map(|&cx| {
                let rx = (cx - (base_rw as f64) / 2.0).max(0.0) as i32;
                let rw = if rx + base_rw > sw { sw - rx } else { base_rw };
                capture_and_ocr_region(&engine, rx, ry, rw, rh)
            })
            .collect()
    }
}

pub async fn scan_augments_on_screen(augments: &[UnifiedAugment]) -> Option<Vec<AugmentScanSlot>> {
    if SCANNING
        .compare_exchange(false, true, Ordering::SeqCst, Ordering::SeqCst)
        .is_err()
    {
        return None;
    }

    let texts = tokio::task::spawn_blocking(run_winrt_ocr_sync)
        .await
        .unwrap_or_else(|_| vec![String::new(), String::new(), String::new()]);

    SCANNING.store(false, Ordering::SeqCst);

    let slots = (0..3)
        .map(|slot| {
            let detected_text = texts.get(slot).cloned().unwrap_or_default();
            let m = match_augment_name(&detected_text, augments);
            AugmentScanSlot {
                slot,
                detected_text,
                matched_name: m.as_ref().map(|x| x.matched_name.clone()),
                rank: m.as_ref().map(|x| x.rank.clone()),
                source: m.as_ref().map(|x| x.source.clone()),
            }
        })
        .collect();

    Some(slots)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn ocr_fuzzy_matching_diacritics_and_noise() {
        let augs = vec![
            UnifiedAugment {
                id: "1".into(),
                name: "Ngọc Chí Mạng".into(),
                source: "MetaTFT".into(),
                rank: "C".into(),
                augment_tier: "all".into(),
                ..Default::default()
            },
            UnifiedAugment {
                id: "2".into(),
                name: "Rìu Khúc Tột Đỉnh".into(),
                aliases: Some(vec!["Rìu Khúc Đỉnh".into()]),
                source: "CoachingTFT".into(),
                rank: "B".into(),
                augment_tier: "gold".into(),
                ..Default::default()
            },
            UnifiedAugment {
                id: "3".into(),
                name: "Cuộc Viễn Chinh".into(),
                source: "MetaTFT".into(),
                rank: "B".into(),
                augment_tier: "all".into(),
                ..Default::default()
            },
        ];

        assert_eq!(
            match_augment_name("Ngee Chi Mong", &augs).map(|m| m.matched_name),
            Some("Ngọc Chí Mạng".into())
        );
        assert_eq!(
            match_augment_name("Riu Khüc Dinh", &augs).map(|m| m.matched_name),
            Some("Rìu Khúc Tột Đỉnh".into())
        );
        assert_eq!(
            match_augment_name("Cuöc Vién Chinh", &augs).map(|m| m.matched_name),
            Some("Cuộc Viễn Chinh".into())
        );
    }
}
