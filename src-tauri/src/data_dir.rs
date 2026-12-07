use std::fs;
use std::path::PathBuf;

pub fn get_cache_dir() -> PathBuf {
    let local_app_data = std::env::var_os("LOCALAPPDATA")
        .or_else(|| std::env::var_os("APPDATA"))
        .map(PathBuf::from)
        .unwrap_or_else(|| std::env::temp_dir());
    local_app_data
        .join("BrickComp")
        .join("cache")
}

pub fn ensure_cache_dir() -> std::io::Result<PathBuf> {
    let dir = get_cache_dir();
    fs::create_dir_all(&dir)?;
    Ok(dir)
}

pub fn cache_file(name: &str) -> PathBuf {
    get_cache_dir().join(name)
}
