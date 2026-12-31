mod dxf;
mod dxf_import;
mod files;
mod geometry;
mod model;
mod svg;

use model::{AppInfo, CadDocument, FileResult, OpenFileResult};

#[tauri::command]
fn app_info() -> AppInfo {
    AppInfo {
        name: "OpenCAD".to_string(),
        version: env!("CARGO_PKG_VERSION").to_string(),
        platform: std::env::consts::OS.to_string(),
        arch: std::env::consts::ARCH.to_string(),
    }
}

#[tauri::command]
fn save_document(
    app: tauri::AppHandle,
    document: CadDocument,
    path: Option<String>,
) -> Result<Option<FileResult>, String> {
    files::save_document(&app, document, path)
}

#[tauri::command]
fn open_document(app: tauri::AppHandle) -> Result<Option<OpenFileResult>, String> {
    files::open_document(&app)
}

#[tauri::command]
fn export_document(
    app: tauri::AppHandle,
    document: CadDocument,
    format: String,
    path: Option<String>,
) -> Result<Option<FileResult>, String> {
    files::export_document(&app, document, &format, path)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(tauri::generate_handler![
            app_info,
            save_document,
            open_document,
            export_document
        ])
        .run(tauri::generate_context!())
        .expect("error while running OpenCAD");
}
