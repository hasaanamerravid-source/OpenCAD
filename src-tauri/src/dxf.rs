use crate::geometry::dimension_geometry;
use crate::model::{CadDocument, Entity, Layer, Point, MAX_STRING_LEN};
use std::collections::{HashMap, HashSet};
use std::fmt::Display;

struct DxfWriter {
    out: String,
}

impl DxfWriter {
    fn new() -> Self {
        Self {
            out: String::with_capacity(16 * 1024),
        }
    }

    fn pair(&mut self, code: i32, value: impl Display) {
        if let Some(value) = format!("{value}").lines().next() {
            self.out
                .push_str(&format!("{code}\n{}\n", fmt_value(value)));
        }
    }

    fn raw(&mut self, code: i32, value: &str) {
        self.pair(code, value);
    }
}

fn fmt_value(value: &str) -> String {
    let cleaned: String = value
        .chars()
        .filter(|c| {
            let code = *c as u32;
            code >= 0x20 && code != 0x7f
        })
        .take(MAX_STRING_LEN)
        .collect();
    cleaned.trim().to_string()
}

fn clean_text(value: &str) -> String {
    fmt_value(value).replace(['{', '}'], "")
}

fn clean_name(value: &str) -> String {
    let cleaned: String = fmt_value(value)
        .chars()
        .filter(|c| {
            !matches!(
                c,
                '<' | '>' | '/' | '\\' | '"' | '?' | '*' | '|' | ';' | ':' | '=' | ','
            )
        })
        .collect();
    cleaned.trim().to_string()
}

fn finite(value: f64) -> f64 {
    if value.is_finite() {
        value
    } else {
        0.0
    }
}

fn hex_to_rgb(hex: &str) -> Option<(u8, u8, u8)> {
    let trimmed = hex.trim().strip_prefix('#')?;
    let parse_channel = |start: usize| u8::from_str_radix(&trimmed[start..start + 2], 16).ok();
    match trimmed.len() {
        3 => {
            let bytes = trimmed.as_bytes();
            if !bytes.iter().all(|b| b.is_ascii_hexdigit()) {
                return None;
            }
            let expand = |b: u8| (b as char).to_digit(16).map(|digit| digit as u8 * 17);
            Some((expand(bytes[0])?, expand(bytes[1])?, expand(bytes[2])?))
        }
        6 => {
            if !trimmed.as_bytes().iter().all(|b| b.is_ascii_hexdigit()) {
                return None;
            }
            Some((parse_channel(0)?, parse_channel(2)?, parse_channel(4)?))
        }
        _ => None,
    }
}

fn aci_from_hex(hex: &str) -> i32 {
    let (r, g, b) = hex_to_rgb(hex).unwrap_or((180, 195, 210));
    // R12 DXF uses the AutoCAD Color Index (ACI); true color (420) is R2000+.
    let palette: [(i32, u8, u8, u8); 16] = [
        (1, 255, 0, 0),
        (2, 255, 255, 0),
        (3, 0, 255, 0),
        (4, 0, 255, 255),
        (5, 0, 0, 255),
        (6, 255, 0, 255),
        (7, 255, 255, 255),
        (8, 128, 128, 128),
        (9, 192, 192, 192),
        (30, 255, 127, 0),
        (40, 255, 191, 0),
        (50, 191, 255, 0),
        (60, 0, 255, 127),
        (70, 0, 191, 255),
        (130, 127, 0, 255),
        (140, 191, 0, 255),
    ];
    palette
        .into_iter()
        .min_by_key(|(_, pr, pg, pb)| {
            let dr = *pr as i32 - r as i32;
            let dg = *pg as i32 - g as i32;
            let db = *pb as i32 - b as i32;
            dr * dr + dg * dg + db * db
        })
        .map(|(index, _, _, _)| index)
        .unwrap_or(7)
}

fn layer_name_map(layers: &[Layer]) -> HashMap<&str, String> {
    let mut used = HashSet::new();
    let mut names = HashMap::new();
    for (index, layer) in layers.iter().enumerate() {
        let mut base = clean_name(&layer.name);
        if base.is_empty() {
            base = format!("Layer {index}");
        }
        let mut candidate = base.to_ascii_uppercase();
        let mut suffix = 2usize;
        while !used.insert(candidate.clone()) {
            candidate = format!("{base} ({suffix})").to_ascii_uppercase();
            suffix += 1;
        }
        names.insert(layer.id.as_str(), candidate);
    }
    if !used.contains("0") {
        let mut fallback = "0".to_string();
        let mut suffix = 2usize;
        while !used.insert(fallback.clone()) {
            fallback = format!("0 ({suffix})");
            suffix += 1;
        }
        names.insert("", fallback);
    }
    names
}

fn write_color(writer: &mut DxfWriter, color: Option<&str>) {
    if let Some(color) = color {
        if hex_to_rgb(color).is_some() {
            writer.pair(62, aci_from_hex(color));
        }
    }
}

fn write_dxf_line(
    writer: &mut DxfWriter,
    layer_name: &str,
    color: Option<&str>,
    a: &Point,
    b: &Point,
) {
    writer.raw(0, "LINE");
    writer.raw(8, layer_name);
    write_color(writer, color);
    writer.pair(10, finite(a.x));
    writer.pair(20, finite(a.y));
    writer.pair(30, 0.0);
    writer.pair(11, finite(b.x));
    writer.pair(21, finite(b.y));
    writer.pair(31, 0.0);
}

fn write_solid_arrow(
    writer: &mut DxfWriter,
    layer_name: &str,
    color: Option<&str>,
    tip: &Point,
    direction: (f64, f64),
    size: f64,
) {
    let (ux, uy) = direction;
    let (px, py) = (-uy, ux);
    let width = size * 0.32;
    let base_x = tip.x + ux * size;
    let base_y = tip.y + uy * size;
    writer.raw(0, "SOLID");
    writer.raw(8, layer_name);
    write_color(writer, color);
    writer.pair(10, finite(tip.x));
    writer.pair(20, finite(tip.y));
    writer.pair(30, 0.0);
    writer.pair(11, finite(base_x + px * width));
    writer.pair(21, finite(base_y + py * width));
    writer.pair(31, 0.0);
    writer.pair(12, finite(base_x - px * width));
    writer.pair(22, finite(base_y - py * width));
    writer.pair(32, 0.0);
    writer.pair(13, finite(base_x - px * width));
    writer.pair(23, finite(base_y - py * width));
    writer.pair(33, 0.0);
}

fn write_entity(writer: &mut DxfWriter, entity: &Entity, layer_name: &str, text_height: f64) {
    let color = entity.color();
    match entity {
        Entity::Line { start, end, .. } => {
            write_dxf_line(writer, layer_name, color, start, end);
        }
        Entity::Polyline { points, closed, .. } => {
            if points.len() < 2 {
                return;
            }
            // R12 uses POLYLINE/VERTEX/SEQEND (LWPOLYLINE was introduced in R14).
            writer.raw(0, "POLYLINE");
            writer.raw(8, layer_name);
            write_color(writer, color);
            writer.pair(66, 1);
            writer.pair(70, i32::from(*closed));
            writer.pair(10, 0.0);
            writer.pair(20, 0.0);
            writer.pair(30, 0.0);
            for point in points {
                writer.raw(0, "VERTEX");
                writer.raw(8, layer_name);
                write_color(writer, color);
                writer.pair(10, finite(point.x));
                writer.pair(20, finite(point.y));
                writer.pair(30, 0.0);
            }
            writer.raw(0, "SEQEND");
            writer.raw(8, layer_name);
        }
        Entity::Circle { center, radius, .. } => {
            writer.raw(0, "CIRCLE");
            writer.raw(8, layer_name);
            write_color(writer, color);
            writer.pair(10, finite(center.x));
            writer.pair(20, finite(center.y));
            writer.pair(30, 0.0);
            writer.pair(40, finite(*radius).max(1e-6));
        }
        Entity::Arc {
            center,
            radius,
            start_angle,
            sweep_angle,
            ..
        } => {
            let (dxf_start, dxf_end) = if *sweep_angle >= 0.0 {
                (*start_angle, start_angle + sweep_angle)
            } else {
                (start_angle + sweep_angle, *start_angle)
            };
            writer.raw(0, "ARC");
            writer.raw(8, layer_name);
            write_color(writer, color);
            writer.pair(10, finite(center.x));
            writer.pair(20, finite(center.y));
            writer.pair(30, 0.0);
            writer.pair(40, finite(*radius).max(1e-6));
            writer.pair(50, finite(dxf_start.to_degrees()).rem_euclid(360.0));
            writer.pair(51, finite(dxf_end.to_degrees()).rem_euclid(360.0));
        }
        Entity::Dimension {
            start,
            end,
            dim_line,
            text,
            ..
        } => {
            let dim = dimension_geometry(start, end, dim_line, text.as_deref());
            write_dxf_line(writer, layer_name, color, start, &dim.d1);
            write_dxf_line(writer, layer_name, color, end, &dim.d2);
            write_dxf_line(writer, layer_name, color, &dim.d1, &dim.d2);
            let dx = dim.d2.x - dim.d1.x;
            let dy = dim.d2.y - dim.d1.y;
            let length = dx.hypot(dy);
            if length > 1e-9 {
                let (ux, uy) = (dx / length, dy / length);
                let size = text_height * 0.7;
                write_solid_arrow(writer, layer_name, color, &dim.d1, (ux, uy), size);
                write_solid_arrow(writer, layer_name, color, &dim.d2, (-ux, -uy), size);
            }
            writer.raw(0, "TEXT");
            writer.raw(8, layer_name);
            write_color(writer, color);
            writer.pair(10, finite(dim.mid.x));
            writer.pair(20, finite(dim.mid.y + text_height * 0.3));
            writer.pair(30, 0.0);
            writer.pair(40, finite(text_height));
            writer.raw(1, &clean_text(&dim.label));
            writer.pair(7, "STANDARD");
            writer.pair(72, 1);
            writer.pair(73, 2);
            writer.pair(11, finite(dim.mid.x));
            writer.pair(21, finite(dim.mid.y + text_height * 0.3));
            writer.pair(31, 0.0);
        }
        Entity::Text {
            position,
            content,
            height,
            rotation,
            ..
        } => {
            writer.raw(0, "TEXT");
            writer.raw(8, layer_name);
            write_color(writer, color);
            writer.pair(10, finite(position.x));
            writer.pair(20, finite(position.y));
            writer.pair(30, 0.0);
            writer.pair(40, finite(*height).max(0.001));
            writer.raw(1, &clean_text(content));
            writer.pair(50, finite(*rotation).to_degrees().rem_euclid(360.0));
            writer.pair(7, "STANDARD");
        }
    }
}

/// Export a minimal, specification-compliant R12 (AC1009) DXF file.
/// R12 does not use subclass markers, entity handles or an OBJECTS section,
/// and stores colors as ACI rather than true color.
pub fn document_to_dxf(document: &CadDocument) -> String {
    let mut writer = DxfWriter::new();
    let layer_names = layer_name_map(&document.layers);
    let text_height = document.settings.text_height.max(0.1);

    // Header
    writer.raw(0, "SECTION");
    writer.raw(2, "HEADER");
    writer.raw(9, "$ACADVER");
    writer.raw(1, "AC1009");
    writer.raw(0, "ENDSEC");

    // Tables
    writer.raw(0, "SECTION");
    writer.raw(2, "TABLES");

    writer.raw(0, "TABLE");
    writer.raw(2, "LTYPE");
    writer.pair(70, 1);
    writer.raw(0, "LTYPE");
    writer.raw(2, "CONTINUOUS");
    writer.pair(70, 0);
    writer.raw(3, "Solid line");
    writer.pair(72, 65);
    writer.pair(73, 0);
    writer.pair(40, 0.0);
    writer.raw(0, "ENDTAB");

    writer.raw(0, "TABLE");
    writer.raw(2, "LAYER");
    writer.pair(70, document.layers.len().max(1));
    let mut written_layers = HashSet::new();
    for layer in &document.layers {
        let name = layer_names
            .get(layer.id.as_str())
            .cloned()
            .unwrap_or_else(|| "0".to_string());
        if !written_layers.insert(name.clone()) {
            continue;
        }
        let aci = aci_from_hex(&layer.color);
        writer.raw(0, "LAYER");
        writer.raw(2, &name);
        // Bit 4 = locked. Hidden layers use a negative ACI color.
        writer.pair(70, i32::from(layer.locked));
        writer.pair(62, if layer.visible { aci } else { -aci });
        writer.raw(6, "CONTINUOUS");
    }
    if !written_layers.contains("0") {
        writer.raw(0, "LAYER");
        writer.raw(2, "0");
        writer.pair(70, 0);
        writer.pair(62, 7);
        writer.raw(6, "CONTINUOUS");
    }
    writer.raw(0, "ENDTAB");

    writer.raw(0, "TABLE");
    writer.raw(2, "STYLE");
    writer.pair(70, 1);
    writer.raw(0, "STYLE");
    writer.raw(2, "STANDARD");
    writer.pair(70, 0);
    writer.pair(40, 0.0);
    writer.pair(41, 1.0);
    writer.pair(50, 0.0);
    writer.pair(71, 0);
    writer.pair(42, text_height);
    writer.raw(3, "txt");
    writer.raw(4, "");
    writer.raw(0, "ENDTAB");

    writer.raw(0, "ENDSEC");

    // Blocks (empty in R12; required section)
    writer.raw(0, "SECTION");
    writer.raw(2, "BLOCKS");
    writer.raw(0, "ENDSEC");

    // Entities
    writer.raw(0, "SECTION");
    writer.raw(2, "ENTITIES");
    for entity in &document.entities {
        let layer_name = layer_names
            .get(entity.layer_id())
            .cloned()
            .unwrap_or_else(|| "0".to_string());
        write_entity(&mut writer, entity, &layer_name, text_height);
    }
    writer.raw(0, "ENDSEC");

    writer.raw(0, "EOF");
    writer.out
}

#[cfg(test)]
pub(crate) mod tests {
    use super::*;
    use crate::model::{default_settings, DocumentSettings, FORMAT, FORMAT_VERSION};

    pub(crate) fn sample_document_for_test() -> CadDocument {
        sample_document()
    }

    pub(crate) fn sample_document() -> CadDocument {
        CadDocument {
            id: "doc_test".to_string(),
            name: "Test Drawing".to_string(),
            format: FORMAT.to_string(),
            version: FORMAT_VERSION,
            units: "mm".to_string(),
            created_at: "2026-01-01T00:00:00.000Z".to_string(),
            modified_at: "2026-01-01T00:00:00.000Z".to_string(),
            layers: vec![Layer {
                id: "layer_0".to_string(),
                name: "0".to_string(),
                color: "#dbe7f3".to_string(),
                visible: true,
                locked: false,
                description: None,
            }],
            entities: vec![
                Entity::Line {
                    id: "line_1".to_string(),
                    layer_id: "layer_0".to_string(),
                    color: None,
                    line_weight: None,
                    start: Point { x: 0.0, y: 0.0 },
                    end: Point { x: 100.0, y: 50.0 },
                },
                Entity::Circle {
                    id: "circle_1".to_string(),
                    layer_id: "layer_0".to_string(),
                    color: None,
                    line_weight: None,
                    center: Point { x: 20.0, y: 20.0 },
                    radius: 12.5,
                },
                Entity::Arc {
                    id: "arc_1".to_string(),
                    layer_id: "layer_0".to_string(),
                    color: None,
                    line_weight: None,
                    center: Point { x: 60.0, y: 60.0 },
                    radius: 15.0,
                    start_angle: 0.0,
                    sweep_angle: std::f64::consts::FRAC_PI_2,
                },
                Entity::Polyline {
                    id: "poly_1".to_string(),
                    layer_id: "layer_0".to_string(),
                    color: None,
                    line_weight: None,
                    points: vec![
                        Point { x: 0.0, y: 0.0 },
                        Point { x: 10.0, y: 0.0 },
                        Point { x: 10.0, y: 10.0 },
                    ],
                    closed: true,
                },
                Entity::Dimension {
                    id: "dim_1".to_string(),
                    layer_id: "layer_0".to_string(),
                    color: None,
                    line_weight: None,
                    start: Point { x: 0.0, y: 0.0 },
                    end: Point { x: 100.0, y: 0.0 },
                    dim_line: Point { x: 50.0, y: -20.0 },
                    text: None,
                },
            ],
            settings: DocumentSettings {
                text_height: 10.0,
                ..default_settings()
            },
            metadata: HashMap::new(),
        }
    }

    #[test]
    fn dxf_contains_required_r12_sections_and_entities() {
        let dxf = document_to_dxf(&sample_document());
        assert!(dxf.contains("1\nAC1009"));
        assert!(dxf.contains("2\nTABLES"));
        assert!(dxf.contains("2\nBLOCKS"));
        assert!(dxf.contains("2\nENTITIES"));
        assert!(dxf.contains("0\nPOLYLINE"));
        assert!(dxf.contains("0\nVERTEX"));
        assert!(dxf.contains("0\nSEQEND"));
        assert!(dxf.contains("0\nSOLID"));
        assert!(dxf.trim_end().ends_with("EOF"));
    }

    #[test]
    fn dump_sample_dxf_for_external_validation() {
        // Set OCAD_DUMP_DXF=<path> to write the sample DXF for external
        // validators (scripts/audit_dxf.py / ezdxf audit).
        if let Ok(path) = std::env::var("OCAD_DUMP_DXF") {
            if !path.is_empty() {
                std::fs::write(&path, document_to_dxf(&sample_document()))
                    .expect("write sample DXF");
            }
        }
    }

    #[test]
    fn color_conversion_maps_known_palette() {
        assert_eq!(aci_from_hex("#ff0000"), 1);
        assert_eq!(aci_from_hex("#00ff00"), 3);
        assert_eq!(aci_from_hex("#0000ff"), 5);
    }

    #[test]
    fn layer_names_are_sanitized_and_deduplicated() {
        let mut doc = sample_document();
        doc.layers.push(Layer {
            id: "layer_bad".to_string(),
            name: "A-B\n0\nSPLIT".to_string(),
            color: "#ff0000".to_string(),
            visible: true,
            locked: false,
            description: None,
        });
        doc.layers.push(Layer {
            id: "layer_dup".to_string(),
            name: "A-B".to_string(),
            color: "#00ff00".to_string(),
            visible: true,
            locked: false,
            description: None,
        });
        let dxf = document_to_dxf(&doc);
        let layer_lines = dxf
            .lines()
            .zip(dxf.lines().skip(1))
            .filter(|(code, _)| *code == "2")
            .map(|(_, value)| value.to_string())
            .collect::<Vec<_>>();
        for name in &layer_lines {
            assert!(!name.contains('\n'));
            assert!(!name.contains('\r'));
            assert!(!name
                .chars()
                .any(|c| matches!(c, '<' | '>' | '"' | '?' | '*' | '|')));
        }
        let unique_count = layer_lines.iter().collect::<HashSet<_>>().len();
        assert_eq!(unique_count, layer_lines.len());
        assert!(layer_lines.iter().any(|name| name == "A-B"));
    }
}
