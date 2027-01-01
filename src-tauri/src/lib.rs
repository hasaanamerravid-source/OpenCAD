pub mod aci;
pub mod dxf;
pub mod dxf_import;
pub mod files;
pub mod geometry;
pub mod model;
pub mod svg;

use files::AppState;
use model::{AppInfo, CadDocument, FileResult, OpenFileResult};
use tauri::State;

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
async fn save_document(
    app: tauri::AppHandle,
    state: State<'_, AppState>,
    document: CadDocument,
    save_as: bool,
) -> Result<Option<FileResult>, String> {
    files::save_document(&app, &state, document, save_as).await
}

#[tauri::command]
async fn open_document(
    app: tauri::AppHandle,
    state: State<'_, AppState>,
) -> Result<Option<OpenFileResult>, String> {
    files::open_document(&app, &state).await
}

#[tauri::command]
async fn export_document(
    app: tauri::AppHandle,
    state: State<'_, AppState>,
    document: CadDocument,
    format: String,
) -> Result<Option<FileResult>, String> {
    files::export_document(&app, &state, document, &format).await
}

#[tauri::command]
async fn autosave_document(app: tauri::AppHandle, document: CadDocument) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || files::autosave_document(&app, document))
        .await
        .map_err(|error| format!("Autosave task failed: {error}"))?
}

#[tauri::command]
fn clear_save_path(state: State<'_, AppState>) {
    files::clear_save_path(&state);
}

#[tauri::command]
fn clear_export_paths(state: State<'_, AppState>) {
    files::clear_export_paths(&state);
}

#[tauri::command]
fn has_recovery(app: tauri::AppHandle) -> Result<bool, String> {
    files::has_recovery(&app)
}

#[tauri::command]
fn load_recovery(app: tauri::AppHandle) -> Result<Option<OpenFileResult>, String> {
    files::load_recovery(&app)
}

#[tauri::command]
fn discard_recovery(app: tauri::AppHandle) -> Result<(), String> {
    files::discard_recovery(&app)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .manage(AppState::default())
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(tauri::generate_handler![
            app_info,
            save_document,
            open_document,
            export_document,
            autosave_document,
            clear_save_path,
            clear_export_paths,
            has_recovery,
            load_recovery,
            discard_recovery
        ])
        .run(tauri::generate_context!())
        .expect("error while running OpenCAD");
}
