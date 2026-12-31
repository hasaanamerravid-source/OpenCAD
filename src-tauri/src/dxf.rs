use crate::geometry::dimension_geometry;
use crate::model::{CadDocument, Entity, Layer, Point};
use std::collections::HashMap;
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
        self.out.push_str(&format!("{code}\n{value}\n"));
    }

    fn raw(&mut self, code: i32, value: &str) {
        self.pair(code, value);
    }
}

fn clean_text(value: &str) -> String {
    value
        .chars()
        .map(|character| match character {
            '\r' | '\n' | '\t' => ' ',
            _ => character,
        })
        .collect()
}

fn hex_to_rgb(hex: &str) -> (u8, u8, u8) {
    let trimmed = hex.trim_start_matches('#');
    let expanded = if trimmed.len() == 3 {
        trimmed
            .chars()
            .flat_map(|c| std::iter::repeat(c).take(2))
            .collect::<String>()
    } else {
        trimmed.to_string()
    };
    let parse = |start: usize| u8::from_str_radix(&expanded[start..start + 2], 16).unwrap_or(180);
    if expanded.len() >= 6 {
        (parse(0), parse(2), parse(4))
    } else {
        (180, 195, 210)
    }
}

fn aci_from_hex(hex: &str) -> i32 {
    let (r, g, b) = hex_to_rgb(hex);
    let palette: [(i32, u8, u8, u8); 10] = [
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

fn ins_units(units: &str) -> i32 {
    match units.to_ascii_lowercase().as_str() {
        "in" | "inch" | "inches" => 1,
        "ft" | "foot" | "feet" => 2,
        "mi" => 3,
        "mm" | "millimeter" | "millimeters" => 4,
        "cm" | "centimeter" | "centimeters" => 5,
        "m" | "meter" | "meters" => 6,
        "km" => 7,
        _ => 4,
    }
}

fn write_layer_table(writer: &mut DxfWriter, layers: &[Layer]) {
    writer.raw(0, "TABLE");
    writer.raw(2, "LAYER");
    writer.pair(70, layers.len());

    for layer in layers {
        writer.raw(0, "LAYER");
        writer.raw(2, &clean_text(&layer.name));
        // Bit 4 = locked. Hidden layers use a negative ACI color.
        writer.pair(70, if layer.locked { 4 } else { 0 });
        let aci = aci_from_hex(&layer.color);
        writer.pair(62, if layer.visible { aci } else { -aci });
        writer.raw(6, "CONTINUOUS");
    }

    writer.raw(0, "ENDTAB");
}

fn write_dxf_line(writer: &mut DxfWriter, layer_name: &str, a: &Point, b: &Point) {
    writer.raw(0, "LINE");
    writer.raw(8, layer_name);
    writer.pair(10, a.x);
    writer.pair(20, a.y);
    writer.pair(30, 0.0);
    writer.pair(11, b.x);
    writer.pair(21, b.y);
    writer.pair(31, 0.0);
}

fn write_entity(writer: &mut DxfWriter, entity: &Entity, layer_name: &str) {
    match entity {
        Entity::Line { start, end, .. } => {
            writer.raw(0, "LINE");
            writer.raw(8, layer_name);
            writer.pair(10, start.x);
            writer.pair(20, start.y);
            writer.pair(30, 0.0);
            writer.pair(11, end.x);
            writer.pair(21, end.y);
            writer.pair(31, 0.0);
        }
        Entity::Polyline { points, closed, .. } => {
            writer.raw(0, "LWPOLYLINE");
            writer.raw(8, layer_name);
            writer.pair(90, points.len());
            writer.pair(70, i32::from(*closed));
            for point in points {
                writer.pair(10, point.x);
                writer.pair(20, point.y);
            }
        }
        Entity::Circle { center, radius, .. } => {
            writer.raw(0, "CIRCLE");
            writer.raw(8, layer_name);
            writer.pair(10, center.x);
            writer.pair(20, center.y);
            writer.pair(30, 0.0);
            writer.pair(40, radius);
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
            writer.pair(10, center.x);
            writer.pair(20, center.y);
            writer.pair(30, 0.0);
            writer.pair(40, radius);
            writer.pair(50, dxf_start.to_degrees().rem_euclid(360.0));
            writer.pair(51, dxf_end.to_degrees().rem_euclid(360.0));
        }
        Entity::Dimension {
            start,
            end,
            dim_line,
            text,
            ..
        } => {
            let dim = dimension_geometry(start, end, dim_line, text.as_deref());
            write_dxf_line(writer, layer_name, start, &dim.d1);
            write_dxf_line(writer, layer_name, end, &dim.d2);
            write_dxf_line(writer, layer_name, &dim.d1, &dim.d2);
            writer.raw(0, "TEXT");
            writer.raw(8, layer_name);
            writer.pair(10, dim.mid.x);
            writer.pair(20, dim.mid.y + 3.0);
            writer.pair(30, 0.0);
            writer.pair(40, 8.0);
            writer.raw(1, &clean_text(&dim.label));
            writer.pair(7, "STANDARD");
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
            writer.pair(10, position.x);
            writer.pair(20, position.y);
            writer.pair(30, 0.0);
            writer.pair(40, height.max(0.001));
            writer.raw(1, &clean_text(content));
            writer.pair(50, rotation.to_degrees().rem_euclid(360.0));
            writer.pair(7, "STANDARD");
        }
    }
}

pub fn document_to_dxf(document: &CadDocument) -> String {
    let mut writer = DxfWriter::new();
    let layer_names: HashMap<&str, &str> = document
        .layers
        .iter()
        .map(|layer| (layer.id.as_str(), layer.name.as_str()))
        .collect();

    // Header
    writer.raw(0, "SECTION");
    writer.raw(2, "HEADER");
    writer.raw(9, "$ACADVER");
    writer.raw(1, "AC1027");
    writer.raw(9, "$DWGCODEPAGE");
    writer.raw(3, "UTF-8");
    writer.raw(9, "$INSUNITS");
    writer.pair(70, ins_units(&document.units));
    writer.raw(9, "$LUNITS");
    writer.pair(70, 2);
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
    writer.raw(2, "STYLE");
    writer.pair(70, 1);
    writer.raw(0, "STYLE");
    writer.raw(2, "STANDARD");
    writer.pair(70, 0);
    writer.pair(40, 0.0);
    writer.pair(41, 1.0);
    writer.pair(50, 0.0);
    writer.pair(71, 0);
    writer.pair(42, 2.5);
    writer.raw(3, "txt");
    writer.raw(4, "");
    writer.raw(0, "ENDTAB");

    write_layer_table(&mut writer, &document.layers);
    writer.raw(0, "ENDSEC");

    // Entities
    writer.raw(0, "SECTION");
    writer.raw(2, "ENTITIES");
    for entity in &document.entities {
        let layer_name = layer_names.get(entity.layer_id()).copied().unwrap_or("0");
        write_entity(&mut writer, entity, layer_name);
    }
    writer.raw(0, "ENDSEC");

    writer.raw(0, "EOF");
    writer.out
}

#[cfg(test)]
pub(crate) mod tests {
    use super::*;
    use crate::model::{DocumentSettings, Point};

    pub(crate) fn sample_document_for_test() -> CadDocument {
        sample_document()
    }

    fn sample_document() -> CadDocument {
        CadDocument {
            id: "doc_test".to_string(),
            name: "Test Drawing".to_string(),
            format: crate::model::FORMAT.to_string(),
            version: crate::model::FORMAT_VERSION,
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
            ],
            settings: DocumentSettings {
                units: "mm".to_string(),
                grid_enabled: true,
                grid_spacing: 10.0,
                snap_enabled: false,
                snap_spacing: 5.0,
                object_snap_enabled: true,
                ortho_enabled: false,
                polar_enabled: true,
                show_line_weights: true,
            },
            metadata: HashMap::new(),
        }
    }

    #[test]
    fn dxf_contains_required_sections_and_entities() {
        let dxf = document_to_dxf(&sample_document());
        assert!(dxf.contains("0\nSECTION"));
        assert!(dxf.contains("2\nENTITIES"));
        assert!(dxf.contains("LINE"));
        assert!(dxf.contains("CIRCLE"));
        assert!(dxf.contains("LWPOLYLINE"));
        assert!(dxf.trim_end().ends_with("EOF"));
    }

    #[test]
    fn color_conversion_maps_known_palette() {
        assert_eq!(aci_from_hex("#ff0000"), 1);
        assert_eq!(aci_from_hex("#00ff00"), 3);
        assert_eq!(aci_from_hex("#0000ff"), 5);
    }
}
