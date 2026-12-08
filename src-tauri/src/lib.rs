use serde::{Deserialize, Serialize};
use std::{fs, path::PathBuf, process::Command, time::{SystemTime, UNIX_EPOCH}};
use sysinfo::System;
use tauri::{AppHandle, Manager};

#[derive(Clone, Serialize, Deserialize)]
struct LocalGame {
    id: String,
    title: String,
    path: String,
    added_at: u64,
}

fn library_path(app: &AppHandle) -> Result<PathBuf, String> {
    let mut dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    dir.push("library.json");
    Ok(dir)
}

fn read_library(app: &AppHandle) -> Result<Vec<LocalGame>, String> {
    let path = library_path(app)?;
    if !path.exists() { return Ok(Vec::new()); }
    let raw = fs::read_to_string(path).map_err(|e| e.to_string())?;
    serde_json::from_str(&raw).map_err(|e| e.to_string())
}

fn write_library(app: &AppHandle, games: &[LocalGame]) -> Result<(), String> {
    let path = library_path(app)?;
    let temp = path.with_extension("json.tmp");
    fs::write(&temp, serde_json::to_vec_pretty(games).map_err(|e| e.to_string())?)
        .map_err(|e| e.to_string())?;
    fs::rename(temp, path).map_err(|e| e.to_string())
}

#[tauri::command]
fn list_local_games(app: AppHandle) -> Result<Vec<LocalGame>, String> { read_library(&app) }

#[tauri::command]
fn add_local_game(app: AppHandle, title: String, path: String) -> Result<Vec<LocalGame>, String> {
    let selected = PathBuf::from(&path);
    if !selected.is_file() && !(cfg!(target_os = "macos") && path.ends_with(".app") && selected.is_dir()) { return Err("Choose an existing game executable or a macOS .app bundle.".into()); }
    let mut games = read_library(&app)?;
    if games.iter().any(|g| g.path == path) { return Ok(games); }
    let id = SystemTime::now().duration_since(UNIX_EPOCH).map_err(|e| e.to_string())?.as_millis().to_string();
    games.push(LocalGame { id, title: title.trim().to_string(), path, added_at: SystemTime::now().duration_since(UNIX_EPOCH).unwrap_or_default().as_secs() });
    write_library(&app, &games)?;
    Ok(games)
}

#[tauri::command]
fn remove_local_game(app: AppHandle, id: String) -> Result<Vec<LocalGame>, String> {
    let mut games = read_library(&app)?;
    games.retain(|g| g.id != id);
    write_library(&app, &games)?;
    Ok(games)
}

#[tauri::command]
fn launch_local_game(app: AppHandle, id: String) -> Result<(), String> {
    let games = read_library(&app)?;
    let game = games.iter().find(|g| g.id == id).ok_or("Game not found in your library.")?;
    let executable = PathBuf::from(&game.path);
    if !executable.is_file() { return Err("The game file no longer exists. Remove it and add it again.".into()); }
    if cfg!(target_os = "macos") && game.path.ends_with(".app") { Command::new("open").arg(executable).spawn() } else { Command::new(executable).spawn() }.map(|_| ()).map_err(|e| format!("Could not launch game: {e}"))
}

#[derive(Serialize)]
struct DeviceInfo { os: String, cpu: String, memory_gb: f64, logical_cores: usize }

#[tauri::command]
fn get_device_info() -> DeviceInfo {
    let mut system = System::new_all();
    system.refresh_all();
    DeviceInfo {
        os: System::long_os_version().unwrap_or_else(|| std::env::consts::OS.to_string()),
        cpu: system.cpus().first().map(|c| c.brand().to_string()).unwrap_or_else(|| "Unknown CPU".into()),
        memory_gb: (system.total_memory() as f64 / 1_073_741_824.0 * 10.0).round() / 10.0,
        logical_cores: system.cpus().len(),
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(tauri::generate_handler![list_local_games, add_local_game, remove_local_game, launch_local_game, get_device_info])
        .run(tauri::generate_context!())
        .expect("error while running Quest Unlocked Launcher");
}
