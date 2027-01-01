use crate::dxf::document_to_dxf;
use crate::dxf_import::{decode_dxf_bytes, import_dxf, validate_dxf_text};
use crate::model::{
    validate_document, CadDocument, FileResult, OpenFileResult, FORMAT, FORMAT_VERSION,
    MAX_FILE_BYTES,
};
use crate::svg::document_to_svg;
use std::collections::HashMap;
use std::fs::{self, File, OpenOptions};
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::{SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Manager};
use tauri_plugin_dialog::DialogExt;

/// Paths chosen by the user are kept in Rust state and never accepted from the webview.
#[derive(Debug, Default)]
pub struct AppState {
    save_path: Mutex<Option<PathBuf>>,
    export_paths: Mutex<HashMap<String, PathBuf>>,
}

impl AppState {
    pub fn clear_save_path(&self) {
        if let Ok(mut slot) = self.save_path.lock() {
            *slot = None;
        }
    }

    fn current_save_path(&self) -> Option<PathBuf> {
        self.save_path.lock().ok().and_then(|path| path.clone())
    }

    fn set_save_path(&self, path: PathBuf) {
        if let Ok(mut slot) = self.save_path.lock() {
            *slot = Some(path);
        }
    }

    pub fn clear_export_paths(&self) {
        if let Ok(mut paths) = self.export_paths.lock() {
            paths.clear();
        }
    }

    fn export_path(&self, format: &str) -> Option<PathBuf> {
        self.export_paths
            .lock()
            .ok()
            .and_then(|paths| paths.get(format).cloned())
    }

    fn set_export_path(&self, format: &str, path: PathBuf) {
        if let Ok(mut paths) = self.export_paths.lock() {
            paths.insert(format.to_string(), path);
        }
    }
}

fn safe_file_name(name: &str, extension: &str) -> String {
    let base: String = name
        .trim()
        .chars()
        .map(|character| {
            if character.is_ascii_alphanumeric() || matches!(character, '-' | '_' | ' ') {
                character
            } else {
                '_'
            }
        })
        .collect();
    let base = base.trim().trim_matches('_');
    let base = if base.is_empty() {
        "opencad-drawing"
    } else {
        base
    };
    format!("{base}.{extension}")
}

async fn ask_save_path(
    app: &AppHandle,
    file_name: &str,
    filter_name: &str,
    extensions: &[&str],
) -> Option<PathBuf> {
    let (sender, mut receiver) = tauri::async_runtime::channel(1);
    app.dialog()
        .file()
        .set_file_name(file_name)
        .add_filter(filter_name, extensions)
        .save_file(move |file_path| {
            let _ = sender.try_send(file_path.and_then(|path| path.into_path().ok()));
        });
    receiver.recv().await.flatten()
}

async fn ask_open_path(app: &AppHandle) -> Option<PathBuf> {
    let (sender, mut receiver) = tauri::async_runtime::channel(1);
    app.dialog()
        .file()
        .add_filter("OpenCAD / DXF Drawing", &["json", "ocad", "dxf"])
        .pick_file(move |file_path| {
            let _ = sender.try_send(file_path.and_then(|path| path.into_path().ok()));
        });
    receiver.recv().await.flatten()
}

fn unique_temp_path(target: &Path) -> PathBuf {
    let stamp = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_nanos();
    let name = target
        .file_name()
        .map(|value| value.to_string_lossy().to_string())
        .unwrap_or_else(|| "drawing".to_string());
    target.with_file_name(format!(".{name}.tmp-{}-{stamp}", std::process::id()))
}

/// Write to a temporary file in the same folder, fsync, back up the previous
/// version once, then rename atomically over the target.
fn atomic_write(target: &Path, content: &[u8]) -> Result<(), String> {
    if let Some(parent) = target.parent() {
        if !parent.as_os_str().is_empty() {
            fs::create_dir_all(parent)
                .map_err(|error| format!("Could not create folder: {error}"))?;
        }
    }
    let temp = unique_temp_path(target);
    let backup = target.with_file_name(format!(
        ".{}.bak",
        target
            .file_name()
            .map(|value| value.to_string_lossy().to_string())
            .unwrap_or_else(|| "drawing".to_string())
    ));
    let mut file = OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(&temp)
        .map_err(|error| format!("Could not create temporary file: {error}"))?;
    if let Err(error) = file
        .write_all(content)
        .and_then(|_| file.sync_all())
        .and_then(|_| file.flush())
    {
        let _ = fs::remove_file(&temp);
        return Err(format!("Could not write file: {error}"));
    }
    drop(file);

    if target.exists() {
        // Copy the previous version instead of moving it away: if anything
        // fails before the final rename, the original file is still in place.
        if let Err(error) = fs::copy(target, &backup) {
            let _ = fs::remove_file(&temp);
            return Err(format!("Could not back up previous file: {error}"));
        }
    }
    if let Err(error) = fs::rename(&temp, target) {
        let _ = fs::remove_file(&temp);
        return Err(format!("Could not replace file: {error}"));
    }
    // Best-effort directory fsync so the rename survives a sudden power loss.
    if let Some(parent) = target.parent() {
        if let Ok(dir) = File::open(parent) {
            let _ = dir.sync_all();
        }
    }
    Ok(())
}

fn recovery_path(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|error| format!("Could not locate application data folder: {error}"))?
        .join("recovery");
    Ok(dir.join("latest.ocad.json"))
}

fn write_recovery(app: &AppHandle, document: &CadDocument) -> Result<(), String> {
    let target = recovery_path(app)?;
    let json = serde_json::to_vec_pretty(document)
        .map_err(|error| format!("Could not serialize recovery copy: {error}"))?;
    atomic_write(&target, &json)
}

pub fn clear_save_path(state: &AppState) {
    state.clear_save_path();
}

pub fn clear_export_paths(state: &AppState) {
    state.clear_export_paths();
}

/// Update the remembered target paths after a successful open. DXF files are
/// import-only: saving must prompt for an OpenCAD JSON path and exports must
/// prompt again in the new drawing context.
fn remember_open_target(state: &AppState, target: &Path) {
    state.clear_export_paths();
    let is_dxf = target
        .extension()
        .and_then(|ext| ext.to_str())
        .is_some_and(|ext| ext.eq_ignore_ascii_case("dxf"));
    if is_dxf {
        state.clear_save_path();
    } else {
        state.set_save_path(target.to_path_buf());
    }
}

pub fn has_recovery(app: &AppHandle) -> Result<bool, String> {
    let path = recovery_path(app)?;
    Ok(path.is_file() && fs::metadata(&path).map(|m| m.len() > 0).unwrap_or(false))
}

pub fn load_recovery(app: &AppHandle) -> Result<Option<OpenFileResult>, String> {
    let path = recovery_path(app)?;
    if !path.is_file() {
        return Ok(None);
    }
    let bytes = read_limited(&path)?;
    let text =
        String::from_utf8(bytes).map_err(|_| "Recovery copy is not valid UTF-8.".to_string())?;
    let mut document: CadDocument = serde_json::from_str(&text)
        .map_err(|error| format!("Recovery copy is not a valid drawing: {error}"))?;
    validate_document(&mut document)?;
    Ok(Some(OpenFileResult {
        path: String::new(),
        document,
        import_report: None,
    }))
}

pub fn discard_recovery(app: &AppHandle) -> Result<(), String> {
    let path = recovery_path(app)?;
    if path.is_file() {
        fs::remove_file(&path)
            .map_err(|error| format!("Could not remove recovery copy: {error}"))?;
    }
    Ok(())
}

pub fn autosave_document(app: &AppHandle, mut document: CadDocument) -> Result<(), String> {
    validate_document(&mut document)?;
    write_recovery(app, &document)
}

fn read_limited(path: &Path) -> Result<Vec<u8>, String> {
    let metadata = fs::metadata(path)
        .map_err(|error| format!("Could not read {}: {error}", path.display()))?;
    if metadata.len() > MAX_FILE_BYTES {
        return Err(format!(
            "File is too large ({} bytes; limit is {MAX_FILE_BYTES} bytes).",
            metadata.len()
        ));
    }
    let mut file =
        File::open(path).map_err(|error| format!("Could not read {}: {error}", path.display()))?;
    let mut bytes = Vec::with_capacity(metadata.len() as usize);
    file.read_to_end(&mut bytes)
        .map_err(|error| format!("Could not read {}: {error}", path.display()))?;
    Ok(bytes)
}

fn parse_saved_document(bytes: Vec<u8>, path: &Path) -> Result<OpenFileResult, String> {
    let is_dxf = path
        .extension()
        .and_then(|ext| ext.to_str())
        .is_some_and(|ext| ext.eq_ignore_ascii_case("dxf"));
    if is_dxf {
        let (text, encoding_note) = decode_dxf_bytes(&bytes)?;
        validate_dxf_text(&text)?;
        let name = path
            .file_stem()
            .and_then(|stem| stem.to_str())
            .unwrap_or("DXF Import");
        let result = import_dxf(&text, name, encoding_note);
        return Ok(OpenFileResult {
            path: path.to_string_lossy().to_string(),
            document: result.document,
            import_report: Some(result.report),
        });
    }

    let text = String::from_utf8(bytes)
        .map_err(|_| "This is not a valid UTF-8 OpenCAD document.".to_string())?;
    let mut document: CadDocument = serde_json::from_str(&text)
        .map_err(|error| format!("This is not a valid OpenCAD document: {error}"))?;
    if document.format != FORMAT {
        return Err(format!(
            "Unsupported document format “{}”; expected {FORMAT}.",
            document.format
        ));
    }
    if document.version > FORMAT_VERSION {
        return Err(format!(
            "Drawing format v{} is newer than this build supports (v{FORMAT_VERSION}).",
            document.version
        ));
    }
    validate_document(&mut document)?;
    Ok(OpenFileResult {
        path: path.to_string_lossy().to_string(),
        document,
        import_report: None,
    })
}

pub async fn save_document(
    app: &AppHandle,
    state: &AppState,
    mut document: CadDocument,
    save_as: bool,
) -> Result<Option<FileResult>, String> {
    validate_document(&mut document)?;
    let target = if save_as {
        let default_name = safe_file_name(&document.name, "ocad.json");
        match ask_save_path(app, &default_name, "OpenCAD JSON", &["json"]).await {
            Some(path) => path,
            None => return Ok(None),
        }
    } else if let Some(existing) = state.current_save_path() {
        existing
    } else {
        let default_name = safe_file_name(&document.name, "ocad.json");
        match ask_save_path(app, &default_name, "OpenCAD JSON", &["json"]).await {
            Some(path) => path,
            None => return Ok(None),
        }
    };

    let json = serde_json::to_vec_pretty(&document)
        .map_err(|error| format!("Could not serialize drawing: {error}"))?;
    let write_target = target.clone();
    tauri::async_runtime::spawn_blocking(move || atomic_write(&write_target, &json))
        .await
        .map_err(|error| format!("Save task failed: {error}"))??;

    state.set_save_path(target.clone());
    // Recovery copies are written by the timed `autosave_document` command,
    // not on every explicit save; a successful save clears any stale recovery
    // via `discard_recovery` from the frontend.
    Ok(Some(FileResult {
        path: target.to_string_lossy().to_string(),
    }))
}

pub async fn open_document(
    app: &AppHandle,
    state: &AppState,
) -> Result<Option<OpenFileResult>, String> {
    let Some(target) = ask_open_path(app).await else {
        return Ok(None);
    };
    let bytes = read_limited(&target)?;
    let result = parse_saved_document(bytes, &target)?;
    remember_open_target(state, &target);
    Ok(Some(result))
}

pub async fn export_document(
    app: &AppHandle,
    state: &AppState,
    mut document: CadDocument,
    format: &str,
) -> Result<Option<FileResult>, String> {
    validate_document(&mut document)?;
    let normalized = format.trim().to_ascii_lowercase();
    let (extension, filter_name, extensions, content) = match normalized.as_str() {
        "dxf" => (
            "dxf",
            "Drawing Exchange Format",
            &["dxf"][..],
            document_to_dxf(&document).into_bytes(),
        ),
        "svg" => (
            "svg",
            "Scalable Vector Graphics",
            &["svg"][..],
            document_to_svg(&document).into_bytes(),
        ),
        other => return Err(format!("Unsupported export format: {other}")),
    };

    let target = if let Some(existing) = state.export_path(&normalized) {
        existing
    } else {
        let default_name = safe_file_name(&document.name, extension);
        match ask_save_path(app, &default_name, filter_name, extensions).await {
            Some(path) => path,
            None => return Ok(None),
        }
    };

    let write_target = target.clone();
    tauri::async_runtime::spawn_blocking(move || atomic_write(&write_target, &content))
        .await
        .map_err(|error| format!("Export task failed: {error}"))??;

    state.set_export_path(&normalized, target.clone());
    Ok(Some(FileResult {
        path: target.to_string_lossy().to_string(),
    }))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::dxf::tests::sample_document_for_test;

    #[test]
    fn atomic_write_creates_file_and_backup() {
        let dir = std::env::temp_dir().join(format!("opencad-atomic-{}", std::process::id()));
        fs::create_dir_all(&dir).unwrap();
        let target = dir.join("drawing.ocad.json");
        let _ = fs::remove_file(&target);
        atomic_write(&target, b"first").unwrap();
        atomic_write(&target, b"second").unwrap();
        assert_eq!(fs::read_to_string(&target).unwrap(), "second");
        assert_eq!(
            fs::read_to_string(dir.join(".drawing.ocad.json.bak")).unwrap(),
            "first"
        );
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn saved_document_validation_rejects_corrupt_json() {
        let dir = std::env::temp_dir().join(format!("opencad-parse-{}", std::process::id()));
        fs::create_dir_all(&dir).unwrap();
        let path = dir.join("bad.ocad.json");
        fs::write(&path, b"{}").unwrap();
        assert!(parse_saved_document(b"{}".to_vec(), &path).is_err());

        let doc = sample_document_for_test();
        let bytes = serde_json::to_vec(&doc).unwrap();
        let good = parse_saved_document(bytes, &path).unwrap();
        assert_eq!(good.document.layers.len(), 1);
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn opening_dxf_clears_previous_save_path_and_export_cache() {
        let state = AppState::default();
        state.set_save_path(PathBuf::from("/tmp/previous.ocad.json"));
        state.set_export_path("dxf", PathBuf::from("/tmp/previous.dxf"));
        remember_open_target(&state, Path::new("/tmp/imported.dxf"));
        assert_eq!(state.current_save_path(), None);
        assert_eq!(state.export_path("dxf"), None);

        state.set_save_path(PathBuf::from("/tmp/imported.ocad.json"));
        state.set_export_path("svg", PathBuf::from("/tmp/out.svg"));
        remember_open_target(&state, Path::new("/tmp/next.ocad.json"));
        assert_eq!(
            state.current_save_path(),
            Some(PathBuf::from("/tmp/next.ocad.json"))
        );
        assert_eq!(state.export_path("svg"), None);
    }

    #[test]
    fn import_report_is_provided_for_dxf() {
        let dir = std::env::temp_dir().join(format!("opencad-dxfparse-{}", std::process::id()));
        fs::create_dir_all(&dir).unwrap();
        let path = dir.join("sample.dxf");
        let dxf = crate::dxf::document_to_dxf(&sample_document_for_test());
        let result = parse_saved_document(dxf.into_bytes(), &path).unwrap();
        assert!(result.import_report.is_some());
        assert!(result.import_report.unwrap().skipped.is_empty());
        assert!(parse_saved_document(b"garbage".to_vec(), &path).is_err());
        let _ = fs::remove_dir_all(&dir);
    }
}
