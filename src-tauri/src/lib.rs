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
    let temp_pdf = temp_dir.join(format!("openpdf_convert_{}.pdf", ts));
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

    let script_path = temp_dir.join(format!("openpdf_convert_{}.ps1", ts));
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
            convert_office_to_pdf,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
