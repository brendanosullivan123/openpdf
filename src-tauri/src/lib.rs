use serde::{Deserialize, Serialize};
use std::fs;
use std::path::PathBuf;
use std::process::Command;
use std::sync::Mutex;
use std::time::{SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Manager, WebviewWindow};

#[derive(Debug, Serialize, Deserialize, Clone)]
struct RecentFile {
    path: String,
    name: String,
    #[serde(rename = "lastOpened")]
    last_opened: u64,
}

fn recents_path(app: &AppHandle) -> PathBuf {
    app.path().app_data_dir().unwrap().join("recents.json")
}

fn load_recents(app: &AppHandle) -> Vec<RecentFile> {
    let path = recents_path(app);
    if !path.exists() {
        return vec![];
    }
    fs::read_to_string(&path)
        .ok()
        .and_then(|s| serde_json::from_str(&s).ok())
        .unwrap_or_default()
}

#[tauri::command]
async fn read_file(path: String) -> Result<Vec<u8>, String> {
    fs::read(&path).map_err(|e| e.to_string())
}

#[tauri::command]
async fn write_file(path: String, data: Vec<u8>) -> Result<(), String> {
    // Write to temp first, then atomic rename to avoid data loss
    let temp_path = format!("{}.tmp", path);
    fs::write(&temp_path, &data).map_err(|e| e.to_string())?;
    fs::rename(&temp_path, &path).map_err(|e| e.to_string())
}

#[tauri::command]
async fn get_recent_files(app: AppHandle) -> Result<Vec<RecentFile>, String> {
    Ok(load_recents(&app))
}

#[tauri::command]
async fn add_recent_file(app: AppHandle, file_path: String) -> Result<(), String> {
    let name = PathBuf::from(&file_path)
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or(&file_path)
        .to_string();

    let mut recents = load_recents(&app);
    recents.retain(|r| r.path != file_path);
    recents.insert(
        0,
        RecentFile {
            path: file_path,
            name,
            last_opened: SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .unwrap()
                .as_millis() as u64,
        },
    );
    recents.truncate(20);

    let path = recents_path(&app);
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    let content = serde_json::to_string_pretty(&recents).map_err(|e| e.to_string())?;
    fs::write(&path, content).map_err(|e| e.to_string())
}

#[tauri::command]
async fn print_window(window: WebviewWindow) -> Result<(), String> {
    window.print().map_err(|e| e.to_string())
}

#[tauri::command]
async fn open_url(url: String) -> Result<(), String> {
    // Only allow http/https URLs to prevent command injection
    if !url.starts_with("http://") && !url.starts_with("https://") {
        return Err("Only http/https URLs are supported".to_string());
    }
    #[cfg(target_os = "windows")]
    Command::new("cmd")
        .args(["/c", "start", "", &url])
        .spawn()
        .map_err(|e| e.to_string())?;
    #[cfg(target_os = "macos")]
    Command::new("open").arg(&url).spawn().map_err(|e| e.to_string())?;
    #[cfg(target_os = "linux")]
    Command::new("xdg-open").arg(&url).spawn().map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
async fn get_open_with_path(app: AppHandle) -> Option<String> {
    let state = app.state::<Mutex<Option<String>>>();
    let guard = state.lock().unwrap();
    guard.clone()
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    // Capture the first .pdf argument passed on the command line (file association / CLI open)
    let open_with_path: Option<String> = std::env::args()
        .skip(1)
        .find(|a| a.to_lowercase().ends_with(".pdf"));

    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .manage(Mutex::new(open_with_path))
        .invoke_handler(tauri::generate_handler![
            read_file,
            write_file,
            get_recent_files,
            add_recent_file,
            print_window,
            get_open_with_path,
            open_url,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
