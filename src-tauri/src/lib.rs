use serde::{Deserialize, Serialize};
use std::collections::HashMap;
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
async fn convert_office_to_pdf(path: String) -> Result<Vec<u8>, String> {
    let input = PathBuf::from(&path);
    let ext = input
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or("")
        .to_lowercase();

    let temp_dir = std::env::temp_dir();
    let ts = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap()
        .as_millis();
    let temp_pdf = temp_dir.join(format!("pdfbos_convert_{}.pdf", ts));
    let temp_pdf_str = temp_pdf.to_str().ok_or("Invalid temp path")?;

    let script_body = match ext.as_str() {
        "doc" | "docx" | "odt" | "rtf" => {
            r#"param([string]$InputPath, [string]$OutputPath)
$word = New-Object -ComObject Word.Application
$word.Visible = $false
$doc = $word.Documents.Open($InputPath)
$doc.SaveAs([ref] $OutputPath, [ref] 17)
$doc.Close()
$word.Quit()
[System.Runtime.InteropServices.Marshal]::ReleaseComObject($word) | Out-Null"#
        }
        "xls" | "xlsx" | "ods" | "csv" => {
            r#"param([string]$InputPath, [string]$OutputPath)
$excel = New-Object -ComObject Excel.Application
$excel.Visible = $false
$excel.DisplayAlerts = $false
$wb = $excel.Workbooks.Open($InputPath)
$wb.ExportAsFixedFormat(0, $OutputPath)
$wb.Close($false)
$excel.Quit()
[System.Runtime.InteropServices.Marshal]::ReleaseComObject($excel) | Out-Null"#
        }
        "ppt" | "pptx" | "odp" => {
            r#"param([string]$InputPath, [string]$OutputPath)
$ppt = New-Object -ComObject PowerPoint.Application
$presentation = $ppt.Presentations.Open($InputPath, $false, $false, $false)
$presentation.SaveAs($OutputPath, 32)
$presentation.Close()
$ppt.Quit()
[System.Runtime.InteropServices.Marshal]::ReleaseComObject($ppt) | Out-Null"#
        }
        _ => return Err(format!("Unsupported file type: .{}", ext)),
    };

    let script_path = temp_dir.join(format!("pdfbos_convert_{}.ps1", ts));
    fs::write(&script_path, script_body).map_err(|e| e.to_string())?;

    let result = Command::new("powershell")
        .args([
            "-NonInteractive",
            "-NoProfile",
            "-ExecutionPolicy",
            "Bypass",
            "-File",
            script_path.to_str().unwrap(),
            "-InputPath",
            &path,
            "-OutputPath",
            temp_pdf_str,
        ])
        .output()
        .map_err(|e| e.to_string());

    let _ = fs::remove_file(&script_path);

    let output = result?;
    if !output.status.success() {
        let _ = fs::remove_file(&temp_pdf);
        let stderr = String::from_utf8_lossy(&output.stderr);
        let stdout = String::from_utf8_lossy(&output.stdout);
        let msg = if stderr.is_empty() { stdout } else { stderr };
        return Err(format!(
            "Conversion failed. Is Microsoft Office installed?\n\n{}",
            msg.trim()
        ));
    }

    if !temp_pdf.exists() {
        return Err(
            "Conversion produced no output. Is Microsoft Office installed?".to_string(),
        );
    }

    let pdf_bytes = fs::read(&temp_pdf).map_err(|e| e.to_string())?;
    let _ = fs::remove_file(&temp_pdf);
    Ok(pdf_bytes)
}

// Per-window initial-path map. Keyed by Tauri window label. The frontend's
// startup effect calls get_open_with_path() and we consume (remove) the entry
// so the same file isn't reopened on every call.
#[tauri::command]
async fn get_open_with_path(window: tauri::Window) -> Option<String> {
    let state = window.app_handle().state::<Mutex<HashMap<String, String>>>();
    let mut map = state.lock().unwrap();
    map.remove(window.label())
}

// Return the label of the PDF BOS window currently under the cursor, or None
// if the cursor is outside every window. Used by the tab drag-end handler to
// decide whether to spawn a new window (tear-off) or hand the tab to an
// existing window (drag-between-windows).
#[tauri::command]
async fn find_window_at_cursor(app: AppHandle) -> Option<String> {
    let any = app.webview_windows().values().next().cloned()?;
    let cursor = any.cursor_position().ok()?;
    let cx = cursor.x;
    let cy = cursor.y;
    for (label, win) in app.webview_windows() {
        let pos = match win.outer_position() {
            Ok(p) => p,
            Err(_) => continue,
        };
        let size = match win.outer_size() {
            Ok(s) => s,
            Err(_) => continue,
        };
        let x1 = pos.x as f64;
        let y1 = pos.y as f64;
        let x2 = x1 + size.width as f64;
        let y2 = y1 + size.height as f64;
        if cx >= x1 && cx <= x2 && cy >= y1 && cy <= y2 {
            return Some(label.clone());
        }
    }
    None
}

// Diagnostic version: returns a multi-line string showing cursor position +
// every window's bounds + whether each one matched. Used by the drag handler
// to surface a toast when the cross-window drop misses, so we can see why.
#[tauri::command]
async fn diagnose_drag_target(app: AppHandle) -> String {
    let mut out = String::new();
    let any = match app.webview_windows().values().next().cloned() {
        Some(w) => w,
        None => return "no webview windows".into(),
    };
    let cursor = match any.cursor_position() {
        Ok(c) => c,
        Err(e) => return format!("cursor_position error: {}", e),
    };
    let scale = any.scale_factor().unwrap_or(1.0);
    out.push_str(&format!(
        "cursor=({:.0},{:.0}) scale={:.2} ;; windows: ",
        cursor.x, cursor.y, scale
    ));
    for (label, win) in app.webview_windows() {
        let pos = match win.outer_position() {
            Ok(p) => p,
            Err(e) => {
                out.push_str(&format!("[{} pos err {}] ", label, e));
                continue;
            }
        };
        let size = match win.outer_size() {
            Ok(s) => s,
            Err(e) => {
                out.push_str(&format!("[{} size err {}] ", label, e));
                continue;
            }
        };
        let x1 = pos.x as f64;
        let y1 = pos.y as f64;
        let x2 = x1 + size.width as f64;
        let y2 = y1 + size.height as f64;
        let hit = cursor.x >= x1 && cursor.x <= x2 && cursor.y >= y1 && cursor.y <= y2;
        out.push_str(&format!(
            "[{} ({},{})-({},{}) {}] ",
            label,
            x1 as i32,
            y1 as i32,
            x2 as i32,
            y2 as i32,
            if hit { "HIT" } else { "miss" }
        ));
    }
    out
}

// Forward a PDF path to another PDF BOS window so it opens it as a new tab.
// Used when a tab is dragged from window A and dropped onto window B.
#[tauri::command]
async fn request_tab_drop(app: AppHandle, target_label: String, path: String) -> Result<(), String> {
    use tauri::Emitter;
    let target = app
        .get_webview_window(&target_label)
        .ok_or_else(|| format!("target window '{}' not found", target_label))?;
    let _ = target.set_focus();
    target
        .emit("open-file-request", path)
        .map_err(|e| e.to_string())?;
    Ok(())
}

// Spawn a brand-new Tauri webview window pointing at the same React app, with
// `path` queued as that window's initial open-with file. Used by the tab
// right-click "Open in new window" feature.
#[tauri::command]
async fn spawn_window_with_pdf(app: AppHandle, path: String) -> Result<(), String> {
    use tauri::{WebviewUrl, WebviewWindowBuilder};
    let label = format!(
        "w{}",
        SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_millis()
    );
    {
        let state = app.state::<Mutex<HashMap<String, String>>>();
        state.lock().unwrap().insert(label.clone(), path);
    }
    WebviewWindowBuilder::new(&app, &label, WebviewUrl::App("index.html".into()))
        .title("PDF BOS")
        .inner_size(1200.0, 800.0)
        .min_inner_size(600.0, 400.0)
        .build()
        .map_err(|e| e.to_string())?;
    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    // Capture the first .pdf argument passed on the command line (file association / CLI open)
    let open_with_path: Option<String> = std::env::args()
        .skip(1)
        .find(|a| a.to_lowercase().ends_with(".pdf"));

    // Per-window initial-open paths. Seeded with the first-launch argv under
    // the "main" label; later entries are added by spawn_window_with_pdf and
    // by the single-instance handler.
    let mut initial_paths: HashMap<String, String> = HashMap::new();
    if let Some(p) = open_with_path {
        initial_paths.insert("main".to_string(), p);
    }

    tauri::Builder::default()
        // Single-instance: if a second copy of PDF BOS is launched (e.g. user
        // double-clicks another PDF in Explorer with PDF BOS as the default
        // handler), forward the argv to the existing instance instead of
        // spawning a new OS process. The main window receives an
        // `open-file-request` event and opens it as a new tab.
        .plugin(tauri_plugin_single_instance::init(|app, argv, _cwd| {
            use tauri::Emitter;
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.set_focus();
                let _ = window.unminimize();
            }
            if let Some(path) = argv.iter().skip(1).find(|a| a.to_lowercase().ends_with(".pdf")) {
                let _ = app.emit("open-file-request", path.clone());
            }
        }))
        .plugin(tauri_plugin_dialog::init())
        .manage(Mutex::new(initial_paths))
        .invoke_handler(tauri::generate_handler![
            read_file,
            write_file,
            get_recent_files,
            add_recent_file,
            print_window,
            get_open_with_path,
            spawn_window_with_pdf,
            find_window_at_cursor,
            diagnose_drag_target,
            request_tab_drop,
            open_url,
            convert_office_to_pdf,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
