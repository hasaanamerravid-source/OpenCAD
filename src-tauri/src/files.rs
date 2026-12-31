use crate::dxf::document_to_dxf;
use crate::dxf_import::import_dxf;
use crate::model::{CadDocument, FileResult, OpenFileResult, FORMAT, FORMAT_VERSION};
use crate::svg::document_to_svg;
use std::collections::HashSet;
use std::fs;
use std::path::PathBuf;
use tauri::AppHandle;
use tauri_plugin_dialog::DialogExt;

fn safe_file_name(name: &str, extension: &str) -> String {
    let mut base: String = name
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
    base = base.trim().trim_matches('_').to_string();
    if base.is_empty() {
        base = "opencad-drawing".to_string();
    }
    format!("{base}.{extension}")
}

fn ask_save_path(
    app: &AppHandle,
    file_name: &str,
    filter_name: &str,
    extensions: &[&str],
) -> Option<PathBuf> {
    app.dialog()
        .file()
        .set_file_name(file_name)
        .add_filter(filter_name, extensions)
        .blocking_save_file()
        .and_then(|file_path| file_path.into_path().ok())
}

fn ask_open_path(app: &AppHandle) -> Option<PathBuf> {
    app.dialog()
        .file()
        .add_filter("OpenCAD / DXF Drawing", &["json", "ocad", "dxf"])
        .blocking_pick_file()
        .and_then(|file_path| file_path.into_path().ok())
}

pub fn save_document(
    app: &AppHandle,
    document: CadDocument,
    path: Option<String>,
) -> Result<Option<FileResult>, String> {
    let target = match path {
        Some(value) if !value.trim().is_empty() => PathBuf::from(value),
        _ => {
            let default_name = safe_file_name(&document.name, "ocad.json");
            match ask_save_path(app, &default_name, "OpenCAD JSON", &["json"]) {
                Some(path) => path,
                None => return Ok(None),
            }
        }
    };

    if let Some(parent) = target.parent() {
        fs::create_dir_all(parent).map_err(|error| format!("Could not create folder: {error}"))?;
    }

    let json = serde_json::to_string_pretty(&document)
        .map_err(|error| format!("Could not serialize drawing: {error}"))?;
    fs::write(&target, json).map_err(|error| format!("Could not write file: {error}"))?;

    Ok(Some(FileResult {
        path: target.to_string_lossy().to_string(),
    }))
}

pub fn open_document(app: &AppHandle) -> Result<Option<OpenFileResult>, String> {
    let Some(target) = ask_open_path(app) else {
        return Ok(None);
    };

    let text = fs::read_to_string(&target)
        .map_err(|error| format!("Could not read {}: {error}", target.display()))?;

    if target
        .extension()
        .and_then(|ext| ext.to_str())
        .is_some_and(|ext| ext.eq_ignore_ascii_case("dxf"))
    {
        let name = target
            .file_stem()
            .and_then(|stem| stem.to_str())
            .unwrap_or("DXF Import");
        let document = import_dxf(&text, name);
        return Ok(Some(OpenFileResult {
            path: target.to_string_lossy().to_string(),
            document,
        }));
    }

    let document: CadDocument = serde_json::from_str(&text)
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
    let mut entity_ids = HashSet::with_capacity(document.entities.len());
    for entity in &document.entities {
        if !entity_ids.insert(entity.id()) {
            return Err(format!(
                "Drawing contains duplicate entity id “{}”.",
                entity.id()
            ));
        }
    }

    Ok(Some(OpenFileResult {
        path: target.to_string_lossy().to_string(),
        document,
    }))
}

pub fn export_document(
    app: &AppHandle,
    document: CadDocument,
    format: &str,
    path: Option<String>,
) -> Result<Option<FileResult>, String> {
    let normalized = format.trim().to_ascii_lowercase();
    let (extension, filter_name, extensions, content) = match normalized.as_str() {
        "dxf" => (
            "dxf",
            "Drawing Exchange Format",
            &["dxf"][..],
            document_to_dxf(&document),
        ),
        "svg" => (
            "svg",
            "Scalable Vector Graphics",
            &["svg"][..],
            document_to_svg(&document),
        ),
        other => return Err(format!("Unsupported export format: {other}")),
    };

    let target = match path {
        Some(value) if !value.trim().is_empty() => PathBuf::from(value),
        _ => {
            let default_name = safe_file_name(&document.name, extension);
            match ask_save_path(app, &default_name, filter_name, extensions) {
                Some(path) => path,
                None => return Ok(None),
            }
        }
    };

    if let Some(parent) = target.parent() {
        fs::create_dir_all(parent).map_err(|error| format!("Could not create folder: {error}"))?;
    }
    fs::write(&target, content).map_err(|error| format!("Could not export file: {error}"))?;

    Ok(Some(FileResult {
        path: target.to_string_lossy().to_string(),
    }))
}
