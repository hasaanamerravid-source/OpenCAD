use crate::model::{CadDocument, DocumentSettings, Entity, Layer, Point, FORMAT, FORMAT_VERSION};
use std::collections::HashMap;
use std::time::{SystemTime, UNIX_EPOCH};

#[derive(Debug, Clone)]
pub struct Pair {
    pub code: i32,
    pub value: String,
}

fn parse_pairs(content: &str) -> Vec<Pair> {
    let mut pairs = Vec::new();
    let mut lines = content.lines();
    while let Some(code_line) = lines.next() {
        let Ok(code) = code_line.trim().parse::<i32>() else {
            continue;
        };
        let value = lines.next().unwrap_or("").trim_end().to_string();
        pairs.push(Pair { code, value });
    }
    pairs
}

fn parse_f64(value: &str) -> Option<f64> {
    value.trim().parse::<f64>().ok().filter(|v| v.is_finite())
}

fn parse_i32(value: &str) -> Option<i32> {
    value.trim().parse::<i32>().ok()
}

fn find_text(block: &[Pair], code: i32) -> Option<String> {
    block
        .iter()
        .find(|pair| pair.code == code)
        .map(|pair| pair.value.trim().to_string())
        .filter(|value| !value.is_empty())
}

fn find_f64(block: &[Pair], code: i32) -> Option<f64> {
    block
        .iter()
        .find(|pair| pair.code == code)
        .and_then(|pair| parse_f64(&pair.value))
}

fn find_i32(block: &[Pair], code: i32) -> Option<i32> {
    block
        .iter()
        .find(|pair| pair.code == code)
        .and_then(|pair| parse_i32(&pair.value))
}

/// Returns the block after the leading `0 <TYPE>` pair and the index of the next `0` pair.
fn collect_block<'a>(pairs: &'a [Pair], start: usize) -> (&'a [Pair], usize) {
    let mut next = start + 1;
    while next < pairs.len() && pairs[next].code != 0 {
        next += 1;
    }
    (&pairs[start + 1..next], next)
}

fn section_ranges(pairs: &[Pair]) -> HashMap<String, (usize, usize)> {
    let mut sections = HashMap::new();
    let mut i = 0;
    while i + 1 < pairs.len() {
        if pairs[i].code == 0
            && pairs[i].value.trim().eq_ignore_ascii_case("SECTION")
            && pairs[i + 1].code == 2
        {
            let name = pairs[i + 1].value.trim().to_ascii_uppercase();
            let start = i + 2;
            let mut j = start;
            while j < pairs.len() {
                if pairs[j].code == 0 && pairs[j].value.trim().eq_ignore_ascii_case("ENDSEC") {
                    sections.insert(name, (start, j));
                    i = j;
                    break;
                }
                j += 1;
            }
        }
        i += 1;
    }
    sections
}

fn aci_to_hex(aci: i32) -> String {
    match aci.abs() {
        1 => "#d9777f",
        2 => "#d6b25e",
        3 => "#7fbf8e",
        4 => "#5cc8c8",
        5 => "#6aa6d8",
        6 => "#c58fd8",
        7 => "#d7dce2",
        8 => "#8b949e",
        9 => "#b8c0cc",
        30 => "#d98f4e",
        _ => "#d7dce2",
    }
    .to_string()
}

fn truecolor_to_hex(value: i32) -> String {
    let r = ((value >> 16) & 0xff) as u8;
    let g = ((value >> 8) & 0xff) as u8;
    let b = (value & 0xff) as u8;
    format!("#{r:02x}{g:02x}{b:02x}")
}

fn layer_id_for(name: &str) -> String {
    let mut result = String::from("layer_");
    for character in name.chars() {
        if character.is_ascii_alphanumeric() {
            result.push(character.to_ascii_lowercase());
        } else {
            result.push('_');
        }
    }
    result
}

fn units_from_insunits(code: i32) -> String {
    match code {
        1 => "in",
        2 => "ft",
        5 => "cm",
        6 => "m",
        _ => "mm",
    }
    .to_string()
}

fn clean_dxf_text(value: &str) -> String {
    value
        .replace("\\P", " ")
        .replace("\\p", " ")
        .replace(['{', '}'], "")
        .trim()
        .to_string()
}

fn parse_layer_table(pairs: &[Pair]) -> Vec<Layer> {
    let mut layers = Vec::new();
    let mut seen = HashMap::new();
    let mut i = 0;
    while i < pairs.len() {
        if pairs[i].code == 0 && pairs[i].value.trim().eq_ignore_ascii_case("LAYER") {
            let (block, next) = collect_block(pairs, i);
            let name = find_text(block, 2).unwrap_or_else(|| "0".to_string());
            let aci = find_i32(block, 62).unwrap_or(7);
            let flags = find_i32(block, 70).unwrap_or(0);
            let color = find_i32(block, 420)
                .map(truecolor_to_hex)
                .unwrap_or_else(|| aci_to_hex(aci));
            let mut id = layer_id_for(&name);
            if seen.contains_key(&id) {
                id = format!("{id}_{}", seen.len());
            }
            seen.insert(id.clone(), true);
            layers.push(Layer {
                id,
                name,
                color,
                visible: aci >= 0,
                locked: (flags & 4) != 0,
                description: None,
            });
            i = next;
            continue;
        }
        i += 1;
    }
    layers
}

fn ensure_layer(
    layers: &mut Vec<Layer>,
    by_name: &mut HashMap<String, String>,
    name: &str,
) -> String {
    let name = if name.trim().is_empty() {
        "0"
    } else {
        name.trim()
    };
    if let Some(id) = by_name.get(name) {
        return id.clone();
    }
    let id = layer_id_for(name);
    layers.push(Layer {
        id: id.clone(),
        name: name.to_string(),
        color: "#d7dce2".to_string(),
        visible: true,
        locked: false,
        description: None,
    });
    by_name.insert(name.to_string(), id.clone());
    id
}

struct PolylineAccumulator {
    layer_id: String,
    points: Vec<Point>,
    closed: bool,
}

fn flush_polyline(
    accumulator: Option<PolylineAccumulator>,
    layers: &mut Vec<Layer>,
    by_name: &mut HashMap<String, String>,
    entities: &mut Vec<Entity>,
    counter: &mut usize,
) {
    let Some(poly) = accumulator else {
        return;
    };
    if poly.points.len() < 2 {
        return;
    }
    *counter += 1;
    entities.push(Entity::Polyline {
        id: format!("dxf_ent_{counter}"),
        layer_id: ensure_layer(layers, by_name, &poly.layer_id),
        color: None,
        line_weight: None,
        points: poly.points,
        closed: poly.closed,
    });
}

fn parse_lwpolyline(
    block: &[Pair],
    layers: &mut Vec<Layer>,
    by_name: &mut HashMap<String, String>,
    entities: &mut Vec<Entity>,
    counter: &mut usize,
) {
    let mut points = Vec::new();
    let mut pending_x: Option<f64> = None;
    for pair in block {
        match pair.code {
            10 => pending_x = parse_f64(&pair.value),
            20 => {
                if let (Some(x), Some(y)) = (pending_x.take(), parse_f64(&pair.value)) {
                    points.push(Point { x, y });
                }
            }
            _ => {}
        }
    }
    if points.len() < 2 {
        return;
    }
    *counter += 1;
    entities.push(Entity::Polyline {
        id: format!("dxf_ent_{counter}"),
        layer_id: ensure_layer(
            layers,
            by_name,
            &find_text(block, 8).unwrap_or_else(|| "0".into()),
        ),
        color: None,
        line_weight: None,
        points,
        closed: (find_i32(block, 70).unwrap_or(0) & 1) != 0,
    });
}

fn parse_text_content(block: &[Pair]) -> String {
    let content: String = block
        .iter()
        .filter(|pair| pair.code == 1 || pair.code == 3)
        .map(|pair| pair.value.as_str())
        .collect();
    clean_dxf_text(&content)
}

fn parse_entities(
    pairs: &[Pair],
    layers: &mut Vec<Layer>,
    by_name: &mut HashMap<String, String>,
) -> Vec<Entity> {
    let mut entities = Vec::new();
    let mut pending_polyline: Option<PolylineAccumulator> = None;
    let mut counter = 0usize;
    let mut i = 0;

    while i < pairs.len() {
        if pairs[i].code != 0 {
            i += 1;
            continue;
        }
        let kind = pairs[i].value.trim().to_ascii_uppercase();
        if kind == "ENDSEC" || kind == "EOF" {
            break;
        }
        let (block, next) = collect_block(pairs, i);

        match kind.as_str() {
            "POLYLINE" => {
                flush_polyline(
                    pending_polyline.take(),
                    layers,
                    by_name,
                    &mut entities,
                    &mut counter,
                );
                pending_polyline = Some(PolylineAccumulator {
                    layer_id: find_text(block, 8).unwrap_or_else(|| "0".to_string()),
                    points: Vec::new(),
                    closed: (find_i32(block, 70).unwrap_or(0) & 1) != 0,
                });
            }
            "VERTEX" => {
                if let Some(poly) = pending_polyline.as_mut() {
                    if let (Some(x), Some(y)) = (find_f64(block, 10), find_f64(block, 20)) {
                        poly.points.push(Point { x, y });
                    }
                }
            }
            "SEQEND" => {
                flush_polyline(
                    pending_polyline.take(),
                    layers,
                    by_name,
                    &mut entities,
                    &mut counter,
                );
            }
            "LWPOLYLINE" => parse_lwpolyline(block, layers, by_name, &mut entities, &mut counter),
            "LINE" => {
                if let (Some(x1), Some(y1), Some(x2), Some(y2)) = (
                    find_f64(block, 10),
                    find_f64(block, 20),
                    find_f64(block, 11),
                    find_f64(block, 21),
                ) {
                    counter += 1;
                    entities.push(Entity::Line {
                        id: format!("dxf_ent_{counter}"),
                        layer_id: ensure_layer(
                            layers,
                            by_name,
                            &find_text(block, 8).unwrap_or_else(|| "0".into()),
                        ),
                        color: None,
                        line_weight: None,
                        start: Point { x: x1, y: y1 },
                        end: Point { x: x2, y: y2 },
                    });
                }
            }
            "CIRCLE" => {
                if let (Some(x), Some(y), Some(radius)) = (
                    find_f64(block, 10),
                    find_f64(block, 20),
                    find_f64(block, 40),
                ) {
                    if radius > 0.0 {
                        counter += 1;
                        entities.push(Entity::Circle {
                            id: format!("dxf_ent_{counter}"),
                            layer_id: ensure_layer(
                                layers,
                                by_name,
                                &find_text(block, 8).unwrap_or_else(|| "0".into()),
                            ),
                            color: None,
                            line_weight: None,
                            center: Point { x, y },
                            radius,
                        });
                    }
                }
            }
            "ARC" => {
                if let (Some(x), Some(y), Some(radius), Some(start_deg)) = (
                    find_f64(block, 10),
                    find_f64(block, 20),
                    find_f64(block, 40),
                    find_f64(block, 50),
                ) {
                    let end_deg = find_f64(block, 51).unwrap_or(start_deg + 360.0);
                    if radius > 0.0 {
                        counter += 1;
                        let layer_id = ensure_layer(
                            layers,
                            by_name,
                            &find_text(block, 8).unwrap_or_else(|| "0".into()),
                        );
                        let start_angle = start_deg.to_radians();
                        let tau = std::f64::consts::TAU;
                        let mut sweep = ((end_deg - start_deg).to_radians() % tau + tau) % tau;
                        if sweep < 1e-6 {
                            entities.push(Entity::Circle {
                                id: format!("dxf_ent_{counter}"),
                                layer_id,
                                color: None,
                                line_weight: None,
                                center: Point { x, y },
                                radius,
                            });
                        } else {
                            if (sweep - tau).abs() < 1e-6 {
                                sweep = tau;
                            }
                            entities.push(Entity::Arc {
                                id: format!("dxf_ent_{counter}"),
                                layer_id,
                                color: None,
                                line_weight: None,
                                center: Point { x, y },
                                radius,
                                start_angle,
                                sweep_angle: sweep,
                            });
                        }
                    }
                }
            }
            "TEXT" | "MTEXT" => {
                if let (Some(x), Some(y)) = (find_f64(block, 10), find_f64(block, 20)) {
                    let content = parse_text_content(block);
                    if !content.is_empty() {
                        counter += 1;
                        entities.push(Entity::Text {
                            id: format!("dxf_ent_{counter}"),
                            layer_id: ensure_layer(
                                layers,
                                by_name,
                                &find_text(block, 8).unwrap_or_else(|| "0".into()),
                            ),
                            color: None,
                            line_weight: None,
                            position: Point { x, y },
                            content,
                            height: find_f64(block, 40).unwrap_or(8.0).max(0.5),
                            rotation: find_f64(block, 50).unwrap_or(0.0).to_radians(),
                        });
                    }
                }
            }
            _ => {}
        }
        i = next;
    }
    flush_polyline(
        pending_polyline.take(),
        layers,
        by_name,
        &mut entities,
        &mut counter,
    );
    entities
}

pub fn import_dxf(content: &str, name: &str) -> CadDocument {
    let pairs = parse_pairs(content);
    let sections = section_ranges(&pairs);
    let now = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_secs()
        .to_string();

    let mut units = "mm".to_string();
    if let Some((start, end)) = sections.get("HEADER") {
        let header = &pairs[*start..*end];
        let mut i = 0;
        while i + 1 < header.len() {
            if header[i].code == 9 && header[i].value.trim().eq_ignore_ascii_case("$INSUNITS") {
                if header[i + 1].code == 70 {
                    units = units_from_insunits(parse_i32(&header[i + 1].value).unwrap_or(4));
                }
                break;
            }
            i += 1;
        }
    }

    let mut layers = Vec::new();
    if let Some((start, end)) = sections.get("TABLES") {
        layers = parse_layer_table(&pairs[*start..*end]);
    }
    if !layers.iter().any(|layer| layer.name == "0") {
        layers.insert(
            0,
            Layer {
                id: "layer_0".to_string(),
                name: "0".to_string(),
                color: "#d7dce2".to_string(),
                visible: true,
                locked: false,
                description: None,
            },
        );
    }
    let mut layer_by_name: HashMap<String, String> = layers
        .iter()
        .map(|layer| (layer.name.clone(), layer.id.clone()))
        .collect();

    let entities = if let Some((start, end)) = sections.get("ENTITIES") {
        parse_entities(&pairs[*start..*end], &mut layers, &mut layer_by_name)
    } else {
        Vec::new()
    };

    CadDocument {
        id: format!("doc_dxf_{now}"),
        name: name.to_string(),
        format: FORMAT.to_string(),
        version: FORMAT_VERSION,
        units: units.clone(),
        created_at: now.clone(),
        modified_at: now,
        layers,
        entities,
        settings: DocumentSettings {
            units,
            grid_enabled: true,
            grid_spacing: 20.0,
            snap_enabled: false,
            snap_spacing: 5.0,
            object_snap_enabled: true,
            ortho_enabled: false,
            polar_enabled: true,
            show_line_weights: true,
        },
        metadata: HashMap::from([("imported_from".to_string(), "dxf".to_string())]),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::dxf::document_to_dxf;

    #[test]
    fn imports_exported_dxf_entities_and_layers() {
        let doc = crate::dxf::tests::sample_document_for_test();
        let dxf = document_to_dxf(&doc);
        let imported = import_dxf(&dxf, "Roundtrip");
        assert_eq!(imported.layers.len(), 1);
        assert_eq!(imported.entities.len(), 3);
        assert!(imported
            .entities
            .iter()
            .any(|entity| matches!(entity, Entity::Line { .. })));
        assert!(imported
            .entities
            .iter()
            .any(|entity| matches!(entity, Entity::Circle { .. })));
        assert!(imported
            .entities
            .iter()
            .any(|entity| matches!(entity, Entity::Polyline { closed: true, .. })));
    }
}
