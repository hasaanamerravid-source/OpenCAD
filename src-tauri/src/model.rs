use serde::{Deserialize, Serialize};
use std::collections::{HashMap, HashSet};

pub const FORMAT: &str = "opencad-json";
pub const FORMAT_VERSION: u32 = 1;

/// Limits applied to every file opened by the desktop application.
pub const MAX_FILE_BYTES: u64 = 32 * 1024 * 1024;
pub const MAX_ENTITIES: usize = 100_000;
pub const MAX_LAYERS: usize = 1_000;
pub const MAX_STRING_LEN: usize = 4_096;
pub const MAX_DXF_PAIRS: usize = 2_000_000;

pub const DEFAULT_COLOR: &str = "#d7dce2";

fn default_text_height() -> f64 {
    10.0
}

pub fn default_settings() -> DocumentSettings {
    DocumentSettings {
        units: "mm".to_string(),
        grid_enabled: true,
        grid_spacing: 20.0,
        snap_enabled: false,
        snap_spacing: 5.0,
        object_snap_enabled: true,
        ortho_enabled: false,
        polar_enabled: true,
        show_line_weights: true,
        text_height: default_text_height(),
    }
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Point {
    pub x: f64,
    pub y: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Layer {
    pub id: String,
    pub name: String,
    pub color: String,
    pub visible: bool,
    pub locked: bool,
    #[serde(default)]
    pub description: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DocumentSettings {
    pub units: String,
    pub grid_enabled: bool,
    pub grid_spacing: f64,
    pub snap_enabled: bool,
    pub snap_spacing: f64,
    pub object_snap_enabled: bool,
    pub ortho_enabled: bool,
    pub polar_enabled: bool,
    pub show_line_weights: bool,
    #[serde(default = "default_text_height")]
    pub text_height: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(
    tag = "type",
    rename_all = "camelCase",
    rename_all_fields = "camelCase"
)]
pub enum Entity {
    Line {
        id: String,
        layer_id: String,
        #[serde(default)]
        color: Option<String>,
        #[serde(default)]
        line_weight: Option<f64>,
        start: Point,
        end: Point,
    },
    Polyline {
        id: String,
        layer_id: String,
        #[serde(default)]
        color: Option<String>,
        #[serde(default)]
        line_weight: Option<f64>,
        points: Vec<Point>,
        closed: bool,
    },
    Circle {
        id: String,
        layer_id: String,
        #[serde(default)]
        color: Option<String>,
        #[serde(default)]
        line_weight: Option<f64>,
        center: Point,
        radius: f64,
    },
    Arc {
        id: String,
        layer_id: String,
        #[serde(default)]
        color: Option<String>,
        #[serde(default)]
        line_weight: Option<f64>,
        center: Point,
        radius: f64,
        start_angle: f64,
        sweep_angle: f64,
    },
    Text {
        id: String,
        layer_id: String,
        #[serde(default)]
        color: Option<String>,
        #[serde(default)]
        line_weight: Option<f64>,
        position: Point,
        content: String,
        height: f64,
        rotation: f64,
    },
    Dimension {
        id: String,
        layer_id: String,
        #[serde(default)]
        color: Option<String>,
        #[serde(default)]
        line_weight: Option<f64>,
        start: Point,
        end: Point,
        dim_line: Point,
        #[serde(default)]
        text: Option<String>,
    },
}

impl Entity {
    pub fn id(&self) -> &str {
        match self {
            Entity::Line { id, .. }
            | Entity::Polyline { id, .. }
            | Entity::Circle { id, .. }
            | Entity::Arc { id, .. }
            | Entity::Text { id, .. }
            | Entity::Dimension { id, .. } => id,
        }
    }

    pub fn layer_id(&self) -> &str {
        match self {
            Entity::Line { layer_id, .. }
            | Entity::Polyline { layer_id, .. }
            | Entity::Circle { layer_id, .. }
            | Entity::Arc { layer_id, .. }
            | Entity::Text { layer_id, .. }
            | Entity::Dimension { layer_id, .. } => layer_id,
        }
    }

    pub fn color(&self) -> Option<&str> {
        match self {
            Entity::Line { color, .. }
            | Entity::Polyline { color, .. }
            | Entity::Circle { color, .. }
            | Entity::Arc { color, .. }
            | Entity::Text { color, .. }
            | Entity::Dimension { color, .. } => color.as_deref(),
        }
    }

    pub fn line_weight(&self) -> Option<f64> {
        match self {
            Entity::Line { line_weight, .. }
            | Entity::Polyline { line_weight, .. }
            | Entity::Circle { line_weight, .. }
            | Entity::Arc { line_weight, .. }
            | Entity::Text { line_weight, .. }
            | Entity::Dimension { line_weight, .. } => *line_weight,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CadDocument {
    pub id: String,
    pub name: String,
    pub format: String,
    pub version: u32,
    pub units: String,
    pub created_at: String,
    pub modified_at: String,
    pub layers: Vec<Layer>,
    pub entities: Vec<Entity>,
    pub settings: DocumentSettings,
    #[serde(default)]
    pub metadata: HashMap<String, String>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SkippedEntity {
    pub entity_type: String,
    pub count: usize,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportReport {
    #[serde(default)]
    pub skipped: Vec<SkippedEntity>,
    #[serde(default)]
    pub warnings: Vec<String>,
}

impl ImportReport {
    pub fn skip(&mut self, entity_type: &str) {
        let key = entity_type.trim().to_ascii_uppercase();
        if key.is_empty() {
            return;
        }
        if let Some(entry) = self.skipped.iter_mut().find(|item| item.entity_type == key) {
            entry.count += 1;
        } else {
            self.skipped.push(SkippedEntity {
                entity_type: key,
                count: 1,
            });
        }
        self.skipped
            .sort_by(|a, b| a.entity_type.cmp(&b.entity_type));
    }

    pub fn warn(&mut self, message: impl Into<String>) {
        let message = message.into();
        if !self.warnings.contains(&message) {
            self.warnings.push(message);
        }
    }

    pub fn is_empty(&self) -> bool {
        self.skipped.is_empty() && self.warnings.is_empty()
    }
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FileResult {
    pub path: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OpenFileResult {
    pub path: String,
    pub document: CadDocument,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub import_report: Option<ImportReport>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AppInfo {
    pub name: String,
    pub version: String,
    pub platform: String,
    pub arch: String,
}

/// Strictly parse #rgb or #rrggbb. Returns None for anything else.
pub fn parse_hex_color(value: &str) -> Option<(u8, u8, u8)> {
    let hex = value.trim().strip_prefix('#')?;
    let parse_channel = |pair: &str| u8::from_str_radix(pair, 16).ok();
    match hex.len() {
        3 => {
            let bytes = hex.as_bytes();
            if !bytes.iter().all(|b| b.is_ascii_hexdigit()) {
                return None;
            }
            let expand = |b: u8| {
                let digit = (b as char).to_digit(16)? as u8;
                Some(digit * 17)
            };
            Some((expand(bytes[0])?, expand(bytes[1])?, expand(bytes[2])?))
        }
        6 => {
            if !hex.as_bytes().iter().all(|b| b.is_ascii_hexdigit()) {
                return None;
            }
            Some((
                parse_channel(&hex[0..2])?,
                parse_channel(&hex[2..4])?,
                parse_channel(&hex[4..6])?,
            ))
        }
        _ => None,
    }
}

pub fn normalize_color(value: &str, fallback: &str) -> String {
    match parse_hex_color(value) {
        Some((r, g, b)) => format!("#{r:02x}{g:02x}{b:02x}"),
        None => fallback.to_string(),
    }
}

fn is_xml_allowed(character: char) -> bool {
    let code = character as u32;
    code == 0x9
        || code == 0xA
        || code == 0xD
        || (0x20..=0xD7FF).contains(&code)
        || (0xE000..=0xFFFD).contains(&code)
        || (0x10000..=0x10FFFF).contains(&code)
}

/// Character-safe cleanup of free-form strings: remove control characters that
/// can break SVG/XML or inject extra DXF group codes.
pub fn sanitize_text(value: &str, max_len: usize) -> String {
    value
        .chars()
        .filter(|c| is_xml_allowed(*c) && *c != '\u{FFFE}' && *c != '\u{FFFF}')
        .take(max_len)
        .collect()
}

/// Character-safe cleanup of names also used in DXF group-code values.
pub fn sanitize_name(value: &str, max_len: usize) -> String {
    value
        .chars()
        .filter(|c| {
            is_xml_allowed(*c)
                && !matches!(
                    c,
                    '<' | '>'
                        | '/'
                        | '\\'
                        | '"'
                        | '?'
                        | '*'
                        | '|'
                        | ';'
                        | ':'
                        | '='
                        | ','
                        | '\r'
                        | '\n'
                        | '\t'
                )
        })
        .take(max_len)
        .collect::<String>()
        .trim()
        .to_string()
}

fn finite_or(default: f64, value: f64) -> f64 {
    if value.is_finite() {
        value
    } else {
        default
    }
}

fn valid_point(point: &mut Point) -> Result<(), String> {
    if !point.x.is_finite() || !point.y.is_finite() {
        return Err("Drawing contains a non-finite coordinate.".to_string());
    }
    Ok(())
}

/// Validate and sanitize a loaded document. Rejects structural corruption
/// (invalid layer references, non-finite coordinates, bad radii, duplicate
/// ids) while normalizing colors, names and string lengths.
pub fn validate_document(doc: &mut CadDocument) -> Result<(), String> {
    if doc.format != FORMAT {
        return Err(format!(
            "Unsupported document format “{}”; expected {FORMAT}.",
            sanitize_text(&doc.format, 128)
        ));
    }
    if doc.version > FORMAT_VERSION {
        return Err(format!(
            "Drawing format v{} is newer than this build supports (v{FORMAT_VERSION}).",
            doc.version
        ));
    }
    if doc.entities.len() > MAX_ENTITIES {
        return Err(format!(
            "Drawing has {} objects; limit is {MAX_ENTITIES}.",
            doc.entities.len()
        ));
    }
    if doc.layers.len() > MAX_LAYERS {
        return Err(format!(
            "Drawing has {} layers; limit is {MAX_LAYERS}.",
            doc.layers.len()
        ));
    }

    doc.id = sanitize_name(&doc.id, 128);
    doc.name = sanitize_name(&doc.name, 512);
    if doc.name.is_empty() {
        doc.name = "Untitled Drawing".to_string();
    }
    doc.units = sanitize_name(&doc.units, 32);
    if doc.units.is_empty() {
        doc.units = "mm".to_string();
    }
    doc.created_at = sanitize_text(&doc.created_at, 64);
    doc.modified_at = sanitize_text(&doc.modified_at, 64);

    if doc.layers.is_empty() {
        doc.layers.push(Layer {
            id: "layer_0".to_string(),
            name: "0".to_string(),
            color: DEFAULT_COLOR.to_string(),
            visible: true,
            locked: false,
            description: None,
        });
    }

    let mut layer_ids = HashSet::with_capacity(doc.layers.len());
    let mut layer_names = HashSet::with_capacity(doc.layers.len());
    for (index, layer) in doc.layers.iter_mut().enumerate() {
        layer.id = if layer.id.trim().is_empty() {
            format!("layer_{index}")
        } else {
            sanitize_name(&layer.id, 128)
        };
        if !layer_ids.insert(layer.id.clone()) {
            return Err(format!(
                "Drawing contains duplicate layer id “{}”.",
                layer.id
            ));
        }
        layer.name = if index == 0 && layer.name == "0" {
            "0".to_string()
        } else {
            let cleaned = sanitize_name(&layer.name, 256);
            if cleaned.is_empty() {
                format!("Layer {index}")
            } else {
                cleaned
            }
        };
        if index == 0 {
            layer.name = "0".to_string();
        }
        let lower = layer.name.to_lowercase();
        if !layer_names.insert(lower.clone()) {
            let mut suffix = 2usize;
            let mut unique = format!("{} ({suffix})", layer.name);
            while !layer_names.insert(unique.to_lowercase()) {
                suffix += 1;
                unique = format!("{} ({suffix})", layer.name);
            }
            layer.name = unique;
        }
        layer.color = normalize_color(&layer.color, DEFAULT_COLOR);
        layer.description = layer
            .description
            .take()
            .map(|value| sanitize_text(&value, MAX_STRING_LEN));
    }
    if !layer_ids.contains("layer_0") {
        if !layer_names.contains("0") {
            doc.layers[0].name = "0".to_string();
            layer_names.insert("0".to_string());
        }
        // Entities from older files may reference layer_0; ensure that id exists.
        let mut fallback_name = "Layer 0".to_string();
        let mut suffix = 2usize;
        while layer_names.contains(&fallback_name.to_lowercase()) {
            fallback_name = format!("Layer 0 ({suffix})");
            suffix += 1;
        }
        layer_names.insert(fallback_name.to_lowercase());
        doc.layers.insert(
            0,
            Layer {
                id: "layer_0".to_string(),
                name: fallback_name,
                color: DEFAULT_COLOR.to_string(),
                visible: true,
                locked: false,
                description: None,
            },
        );
        layer_ids.insert("layer_0".to_string());
    }

    doc.settings.units = sanitize_name(&doc.settings.units, 32);
    if doc.settings.units.is_empty() {
        doc.settings.units = "mm".to_string();
    }
    doc.settings.grid_spacing = finite_or(20.0, doc.settings.grid_spacing).abs().max(0.001);
    doc.settings.snap_spacing = finite_or(5.0, doc.settings.snap_spacing).abs().max(0.001);
    doc.settings.text_height = finite_or(10.0, doc.settings.text_height).abs().max(0.1);

    doc.metadata = doc
        .metadata
        .drain()
        .map(|(key, value)| {
            (
                sanitize_name(&key, 128),
                sanitize_text(&value, MAX_STRING_LEN),
            )
        })
        .collect();

    let mut entity_ids = HashSet::with_capacity(doc.entities.len());
    for entity in &mut doc.entities {
        let id = sanitize_name(entity.id(), 128);
        if id.is_empty() || !entity_ids.insert(id.clone()) {
            return Err(format!(
                "Drawing contains a duplicate or empty entity id “{id}”."
            ));
        }
        if !layer_ids.contains(entity.layer_id()) {
            return Err(format!(
                "Object “{id}” references missing layer “{}”.",
                sanitize_text(entity.layer_id(), 128)
            ));
        }
        if let Some(color) = entity
            .color()
            .map(|value| normalize_color(value, DEFAULT_COLOR))
        {
            match entity {
                Entity::Line { color: c, .. }
                | Entity::Polyline { color: c, .. }
                | Entity::Circle { color: c, .. }
                | Entity::Arc { color: c, .. }
                | Entity::Text { color: c, .. }
                | Entity::Dimension { color: c, .. } => *c = Some(color),
            }
        }
        if let Some(weight) = entity.line_weight() {
            let weight = finite_or(0.0, weight);
            if !(0.0..=100.0).contains(&weight) {
                return Err(format!("Object “{id}” has an invalid lineweight."));
            }
            match entity {
                Entity::Line { line_weight: w, .. }
                | Entity::Polyline { line_weight: w, .. }
                | Entity::Circle { line_weight: w, .. }
                | Entity::Arc { line_weight: w, .. }
                | Entity::Text { line_weight: w, .. }
                | Entity::Dimension { line_weight: w, .. } => *w = Some(weight),
            }
        }

        match entity {
            Entity::Line { start, end, .. } => {
                valid_point(start)?;
                valid_point(end)?;
            }
            Entity::Polyline { points, .. } => {
                if points.len() > MAX_ENTITIES {
                    return Err("Polyline has too many vertices.".to_string());
                }
                for point in points.iter_mut() {
                    valid_point(point)?;
                }
            }
            Entity::Circle { center, radius, .. } => {
                valid_point(center)?;
                if !radius.is_finite() || *radius <= 0.0 {
                    return Err(format!("Circle “{id}” has a non-positive radius."));
                }
            }
            Entity::Arc {
                center,
                radius,
                start_angle,
                sweep_angle,
                ..
            } => {
                valid_point(center)?;
                if !radius.is_finite() || *radius <= 0.0 {
                    return Err(format!("Arc “{id}” has a non-positive radius."));
                }
                *start_angle = finite_or(0.0, *start_angle);
                *sweep_angle = finite_or(0.0, *sweep_angle)
                    .clamp(-2.0 * std::f64::consts::PI, 2.0 * std::f64::consts::PI);
                if sweep_angle.abs() < 1e-9 {
                    return Err(format!("Arc “{id}” has a zero sweep angle."));
                }
            }
            Entity::Text {
                position,
                content,
                height,
                rotation,
                ..
            } => {
                valid_point(position)?;
                *content = sanitize_text(content, MAX_STRING_LEN);
                if !height.is_finite() || *height <= 0.0 {
                    return Err(format!("Text “{id}” has a non-positive height."));
                }
                *rotation = finite_or(0.0, *rotation);
            }
            Entity::Dimension {
                start,
                end,
                dim_line,
                text,
                ..
            } => {
                valid_point(start)?;
                valid_point(end)?;
                valid_point(dim_line)?;
                *text = text
                    .take()
                    .map(|value| sanitize_text(&value, MAX_STRING_LEN))
                    .filter(|value| !value.is_empty());
            }
        }
        // Replace the (possibly sanitized) id in the enum.
        match entity {
            Entity::Line { id: slot, .. }
            | Entity::Polyline { id: slot, .. }
            | Entity::Circle { id: slot, .. }
            | Entity::Arc { id: slot, .. }
            | Entity::Text { id: slot, .. }
            | Entity::Dimension { id: slot, .. } => *slot = id,
        }
    }

    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::dxf::tests::sample_document_for_test;

    #[test]
    fn strict_color_parsing_rejects_script_payloads() {
        assert_eq!(parse_hex_color("#abc"), Some((0xaa, 0xbb, 0xcc)));
        assert_eq!(parse_hex_color("#1a2B3c"), Some((0x1a, 0x2b, 0x3c)));
        assert_eq!(parse_hex_color("red\" onload=\"alert(1)"), None);
        assert_eq!(parse_hex_color("#12345"), None);
        assert_eq!(parse_hex_color("#gggggg"), None);
    }

    #[test]
    fn sanitize_name_strips_xml_and_dxf_control_characters() {
        let cleaned = sanitize_name("A\n0\nLAYER\r\nB<>?\"", 256);
        assert!(!cleaned.contains('\n'));
        assert!(!cleaned.contains('<'));
        assert!(!cleaned.contains('?'));
    }

    #[test]
    fn validation_accepts_sample_document() {
        let mut doc = sample_document_for_test();
        validate_document(&mut doc).expect("valid sample document");
    }

    #[test]
    fn validation_rejects_non_finite_coordinates_and_bad_layer_references() {
        let mut doc = sample_document_for_test();
        if let Entity::Line { start, .. } = &mut doc.entities[0] {
            start.x = f64::NAN;
        }
        assert!(validate_document(&mut doc).is_err());

        let mut doc = sample_document_for_test();
        doc.entities[0] = match doc.entities[0].clone() {
            Entity::Line {
                id,
                color,
                line_weight,
                start,
                end,
                ..
            } => Entity::Line {
                id,
                layer_id: "missing_layer".to_string(),
                color,
                line_weight,
                start,
                end,
            },
            _ => unreachable!(),
        };
        assert!(validate_document(&mut doc).is_err());
    }

    #[test]
    fn validation_normalizes_unsafe_colors() {
        let mut doc = sample_document_for_test();
        doc.layers[0].color = "#fff\" onload=\"alert(1)".to_string();
        validate_document(&mut doc).expect("sanitized");
        assert_eq!(doc.layers[0].color, DEFAULT_COLOR);
    }
}
