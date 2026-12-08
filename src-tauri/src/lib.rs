use serde::{Deserialize, Serialize};
use std::{fs, io::{Read, Write}, net::IpAddr, path::PathBuf, process::Command, time::{SystemTime, UNIX_EPOCH}};
use sysinfo::System;
use tauri::{AppHandle, Emitter, Manager};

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

fn steam_library_roots() -> Vec<PathBuf> {
    let mut roots = Vec::new();
    #[cfg(target_os = "windows")]
    {
        if let Ok(base) = std::env::var("ProgramFiles(x86)") { roots.push(PathBuf::from(base).join("Steam")); }
        if let Ok(base) = std::env::var("ProgramFiles") { roots.push(PathBuf::from(base).join("Steam")); }
    }
    #[cfg(target_os = "macos")]
    {
        if let Ok(home) = std::env::var("HOME") { roots.push(PathBuf::from(home).join("Library/Application Support/Steam")); }
    }
    #[cfg(target_os = "linux")]
    {
        if let Ok(home) = std::env::var("HOME") {
            roots.push(PathBuf::from(&home).join(".local/share/Steam"));
            roots.push(PathBuf::from(home).join(".steam/steam"));
        }
    }
    let mut libraries = roots.clone();
    for root in &roots {
        let config = root.join("steamapps/libraryfolders.vdf");
        if let Ok(contents) = fs::read_to_string(config) {
            for line in contents.lines().filter(|line| line.contains("\"path\"")) {
                let parts: Vec<&str> = line.split('"').collect();
                if let Some(raw) = parts.get(3) {
                    libraries.push(PathBuf::from(raw.replace("\\\\", "\\")));
                }
            }
        }
    }
    libraries.sort();
    libraries.dedup();
    libraries
}

#[tauri::command]
fn scan_steam_games(app: AppHandle) -> Result<Vec<LocalGame>, String> {
    let mut games = read_library(&app)?;
    let mut known: std::collections::HashSet<String> = games.iter().map(|g| g.path.clone()).collect();
    let mut found = 0usize;
    for root in steam_library_roots() {
        let steamapps = root.join("steamapps");
        let entries = match fs::read_dir(&steamapps) { Ok(value) => value, Err(_) => continue };
        for entry in entries.flatten() {
            let path = entry.path();
            let filename = match path.file_name().and_then(|v| v.to_str()).map(str::to_owned) { Some(v) => v, None => continue };
            if !filename.starts_with("appmanifest_") || !filename.ends_with(".acf") { continue; }
            let app_id = filename.trim_start_matches("appmanifest_").trim_end_matches(".acf").to_string();
            if !app_id.chars().all(|c| c.is_ascii_digit()) { continue; }
            let launch_uri = format!("steam://rungameid/{}", app_id);
            if known.contains(&launch_uri) { continue; }
            let contents = match fs::read_to_string(path) { Ok(v) => v, Err(_) => continue };
            let title = contents.lines().find_map(|line| {
                let trimmed = line.trim();
                if trimmed.starts_with("\"name\"") { trimmed.split('"').nth(3).map(|v| v.to_string()) } else { None }
            }).unwrap_or_else(|| format!("Steam game {}", app_id));
            games.push(LocalGame { id: format!("steam-{}", app_id), title, path: launch_uri.clone(), added_at: SystemTime::now().duration_since(UNIX_EPOCH).unwrap_or_default().as_secs() });
            known.insert(launch_uri);
            found += 1;
        }
    }
    write_library(&app, &games)?;
    let _ = found;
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
    if game.path.starts_with("steam://rungameid/") {
        #[cfg(target_os = "windows")]
        { return Command::new("cmd").args(["/C", "start", "", &game.path]).spawn().map(|_| ()).map_err(|e| format!("Could not open Steam: {e}")); }
        #[cfg(target_os = "macos")]
        { return Command::new("open").arg(&game.path).spawn().map(|_| ()).map_err(|e| format!("Could not open Steam: {e}")); }
        #[cfg(target_os = "linux")]
        { return Command::new("xdg-open").arg(&game.path).spawn().map(|_| ()).map_err(|e| format!("Could not open Steam: {e}")); }
    }
    let executable = PathBuf::from(&game.path);
    if !executable.is_file() && !(cfg!(target_os = "macos") && game.path.ends_with(".app") && executable.is_dir()) { return Err("The game file no longer exists. Remove it and add it again.".into()); }
    if cfg!(target_os = "macos") && game.path.ends_with(".app") { Command::new("open").arg(executable).spawn() }
    else if game.path.ends_with(".sh") { Command::new("sh").arg(executable).spawn() }
    else { Command::new(executable).spawn() }.map(|_| ()).map_err(|e| format!("Could not launch game: {e}"))
}


fn safe_download_url(raw: &str) -> Result<url::Url, String> {
    let parsed = url::Url::parse(raw).map_err(|_| "Invalid download URL.".to_string())?;
    if parsed.scheme() != "https" || parsed.username() != "" || parsed.password().is_some() || parsed.port().map(|p| p != 443).unwrap_or(false) {
        return Err("Downloads must use a public HTTPS address.".into());
    }
    let host = parsed.host_str().ok_or("Download URL has no hostname.")?.to_lowercase();
    if host == "localhost" || host.ends_with(".localhost") || host.ends_with(".local") || host.ends_with(".internal") {
        return Err("Private network download addresses are blocked.".into());
    }
    if let Ok(ip) = host.parse::<IpAddr>() {
        let blocked = match ip {
            IpAddr::V4(v) => v.is_private() || v.is_loopback() || v.is_link_local() || v.is_unspecified() || v.is_broadcast() || v.is_multicast(),
            IpAddr::V6(v) => { let b = v.octets(); v.is_loopback() || v.is_unspecified() || (b[0] & 0xfe) == 0xfc || (b[0] == 0xfe && (b[1] & 0xc0) == 0x80) || b[0] == 0xff },
        };
        if blocked { return Err("Private network download addresses are blocked.".into()); }
    }
    Ok(parsed)
}

#[derive(Clone, Serialize)]
struct DownloadProgress {
    id: String,
    title: String,
    downloaded: u64,
    total: Option<u64>,
    status: String,
    path: Option<String>,
    error: Option<String>,
    game_id: String,
}

#[tauri::command]
fn download_game(app: AppHandle, id: String, title: String, url: String) -> Result<String, String> {
    safe_download_url(&url)?;
    let job_id = SystemTime::now().duration_since(UNIX_EPOCH).map_err(|e| e.to_string())?.as_millis().to_string();
    let app_handle = app.clone();
    let job = job_id.clone();
    let game_id = id;
    std::thread::spawn(move || {
        let outcome = (|| -> Result<(PathBuf, u64, Option<u64>), String> {
            let initial = safe_download_url(&url)?;
            let client = reqwest::blocking::Client::builder()
                .timeout(std::time::Duration::from_secs(60 * 60))
                .redirect(reqwest::redirect::Policy::custom(|attempt| {
                    if attempt.previous().len() >= 5 { return attempt.error("Too many redirects"); }
                    match safe_download_url(attempt.url().as_str()) {
                        Ok(_) => attempt.follow(),
                        Err(_) => attempt.stop(),
                    }
                }))
                .build().map_err(|e| e.to_string())?;
            let mut response = client.get(initial).send().map_err(|e| format!("Download request failed: {e}"))?;
            if !response.status().is_success() { return Err(format!("Download server returned HTTP {}.", response.status())); }
            let total = response.content_length();
            const MAX_DOWNLOAD: u64 = 20 * 1024 * 1024 * 1024;
            if total.map(|n| n > MAX_DOWNLOAD).unwrap_or(false) { return Err("This download exceeds the 20 GB safety limit.".into()); }
            let mut folder = app_handle.path().download_dir().unwrap_or(app_handle.path().app_data_dir().map_err(|e| e.to_string())?);
            folder.push("Quest Unlocked");
            fs::create_dir_all(&folder).map_err(|e| e.to_string())?;
            let clean: String = title.chars().map(|c| if c.is_ascii_alphanumeric() || c == '-' || c == '_' { c } else { '_' }).collect();
            let ext = url::Url::parse(&url).ok().and_then(|u| PathBuf::from(u.path()).extension().and_then(|e| e.to_str()).map(|s| s.to_string())).filter(|e| e.len() <= 8).unwrap_or_else(|| "download".into());
            let filename = format!("{}_{}.{}", if clean.is_empty() { "game" } else { &clean }, job, ext);
            let path = folder.join(filename);
            let temp = path.with_extension("partial");
            let mut file = fs::File::create(&temp).map_err(|e| e.to_string())?;
            let mut downloaded = 0u64;
            let mut buffer = [0u8; 1024 * 256];
            loop {
                let count = response.read(&mut buffer).map_err(|e| e.to_string())?;
                if count == 0 { break; }
                downloaded += count as u64;
                if downloaded > MAX_DOWNLOAD { let _ = fs::remove_file(&temp); return Err("Download exceeded the 20 GB safety limit.".into()); }
                file.write_all(&buffer[..count]).map_err(|e| e.to_string())?;
                let _ = app_handle.emit("download-progress", DownloadProgress { id: job.clone(), title: title.clone(), downloaded, total, status: "downloading".into(), path: None, error: None, game_id: game_id.clone() });
            }
            file.flush().map_err(|e| e.to_string())?;
            drop(file);
            fs::rename(&temp, &path).map_err(|e| e.to_string())?;
            #[cfg(unix)]
            if matches!(ext.to_ascii_lowercase().as_str(), "appimage" | "bin") {
                use std::os::unix::fs::PermissionsExt;
                fs::set_permissions(&path, fs::Permissions::from_mode(0o755)).map_err(|e| e.to_string())?;
            }
            Ok((path, downloaded, total))
        })();
        match outcome {
            Ok((path, downloaded, total)) => { let _ = app_handle.emit("download-progress", DownloadProgress { id: job.clone(), title, downloaded, total, status: "complete".into(), path: Some(path.to_string_lossy().to_string()), error: None, game_id: game_id.clone() }); }
            Err(error) => { let _ = app_handle.emit("download-progress", DownloadProgress { id: job.clone(), title, downloaded: 0, total: None, status: "error".into(), path: None, error: Some(error), game_id: game_id.clone() }); }
        }
    });
    Ok(job_id)
}

#[derive(Serialize)]
struct DeviceInfo { os: String, cpu: String, gpu: String, memory_gb: f64, logical_cores: usize }

fn detect_gpu() -> String {
    #[cfg(target_os = "windows")]
    {
        if let Ok(output) = Command::new("powershell").args(["-NoProfile", "-NonInteractive", "-Command", "Get-CimInstance Win32_VideoController | Select-Object -ExpandProperty Name"]).output() {
            let value = String::from_utf8_lossy(&output.stdout).trim().lines().collect::<Vec<_>>().join(", ");
            if !value.is_empty() { return value; }
        }
    }
    #[cfg(target_os = "macos")]
    {
        if let Ok(output) = Command::new("system_profiler").arg("SPDisplaysDataType").output() {
            let text = String::from_utf8_lossy(&output.stdout);
            let names: Vec<String> = text.lines().filter_map(|line| line.trim().strip_prefix("Chipset Model:").or_else(|| line.trim().strip_prefix("Chip:")).map(|s| s.trim().to_string())).collect();
            if !names.is_empty() { return names.join(", "); }
        }
    }
    #[cfg(target_os = "linux")]
    {
        if let Ok(output) = Command::new("sh").args(["-c", "lspci 2>/dev/null | grep -Ei 'VGA compatible controller|3D controller|Display controller' | cut -d ':' -f3- | sed 's/^ //'"]).output() {
            let value = String::from_utf8_lossy(&output.stdout).trim().lines().collect::<Vec<_>>().join(", ");
            if !value.is_empty() { return value; }
        }
    }
    "GPU detection unavailable".into()
}

#[tauri::command]
fn get_device_info() -> DeviceInfo {
    let mut system = System::new_all();
    system.refresh_all();
    DeviceInfo {
        os: System::long_os_version().unwrap_or_else(|| std::env::consts::OS.to_string()),
        cpu: system.cpus().first().map(|c| c.brand().to_string()).unwrap_or_else(|| "Unknown CPU".into()),
        gpu: detect_gpu(),
        memory_gb: (system.total_memory() as f64 / 1_073_741_824.0 * 10.0).round() / 10.0,
        logical_cores: system.cpus().len(),
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(tauri::generate_handler![list_local_games, add_local_game, remove_local_game, scan_steam_games, launch_local_game, download_game, get_device_info])
        .run(tauri::generate_context!())
        .expect("error while running Quest Unlocked Launcher");
}
