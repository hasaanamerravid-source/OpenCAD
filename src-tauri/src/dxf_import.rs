use crate::aci::aci_to_hex;
use crate::model::{
    default_settings, sanitize_name, sanitize_text, CadDocument, DocumentSettings, Entity,
    ImportReport, Layer, Point, DEFAULT_COLOR, FORMAT, FORMAT_VERSION, MAX_DXF_PAIRS, MAX_ENTITIES,
    MAX_STRING_LEN,
};
use std::collections::{HashMap, HashSet};
use std::time::{SystemTime, UNIX_EPOCH};

const TAU: f64 = std::f64::consts::TAU;
const MAX_INSERT_DEPTH: usize = 4;

#[derive(Debug, Clone)]
pub struct Pair {
    pub code: i32,
    pub value: String,
}

#[derive(Debug, Clone)]
pub struct ImportResult {
    pub document: CadDocument,
    pub report: ImportReport,
}

/// Decode UTF-8 DXF text, or fall back to Windows-1252 for legacy ANSI DXF files.
pub fn decode_dxf_bytes(bytes: &[u8]) -> Result<(String, Option<String>), String> {
    match std::str::from_utf8(bytes) {
        Ok(text) => Ok((text.to_string(), None)),
        Err(_) => {
            static CP1252_SPECIAL: [char; 32] = [
                '\u{20AC}', '\u{0081}', '\u{201A}', '\u{0192}', '\u{201E}', '\u{2026}', '\u{2020}',
                '\u{2021}', '\u{02C6}', '\u{2030}', '\u{0160}', '\u{2039}', '\u{0152}', '\u{008D}',
                '\u{017D}', '\u{008F}', '\u{0090}', '\u{2018}', '\u{2019}', '\u{201C}', '\u{201D}',
                '\u{2022}', '\u{2013}', '\u{2014}', '\u{02DC}', '\u{2122}', '\u{0161}', '\u{203A}',
                '\u{0153}', '\u{009D}', '\u{017E}', '\u{0178}',
            ];
            let mut text = String::with_capacity(bytes.len());
            for byte in bytes {
                if *byte < 0x80 {
                    text.push(*byte as char);
                } else if *byte < 0xA0 {
                    text.push(CP1252_SPECIAL[(*byte - 0x80) as usize]);
                } else {
                    text.push(*byte as char);
                }
            }
            Ok((
                text,
                Some("File was not UTF-8; decoded using Windows-1252.".to_string()),
            ))
        }
    }
}

/// Validate that text looks like an ASCII DXF file and parse its group codes.
pub fn validate_dxf_text(content: &str) -> Result<Vec<Pair>, String> {
    if content.trim().is_empty() {
        return Err("This file is empty and is not a DXF drawing.".to_string());
    }
    if content.contains('\0') {
        return Err("Binary DXF files are not supported; save as ASCII DXF.".to_string());
    }

    let mut pairs = Vec::new();
    let mut lines = content.lines();
    while let Some(code_line) = lines.next() {
        if pairs.len() >= MAX_DXF_PAIRS {
            return Err("DXF file has too many group codes.".to_string());
        }
        let trimmed = code_line.trim();
        if trimmed.is_empty() {
            continue;
        }
        let Ok(code) = trimmed.parse::<i32>() else {
            return Err(
                "This does not look like an ASCII DXF file (invalid group code).".to_string(),
            );
        };
        let value = lines
            .next()
            .unwrap_or("")
            .trim_end_matches(['\r', '\n'])
            .to_string();
        if value.len() > MAX_STRING_LEN * 4 {
            return Err("DXF file contains an excessively long value.".to_string());
        }
        pairs.push(Pair { code, value });
    }

    let has_section = pairs
        .windows(2)
        .any(|w| w[0].code == 0 && w[0].value.trim() == "SECTION" && w[1].code == 2);
    let has_eof = pairs
        .iter()
        .rev()
        .take(8)
        .any(|p| p.code == 0 && p.value.trim() == "EOF");
    if !has_section || !has_eof {
        return Err("This is not a valid ASCII DXF file (missing SECTION or EOF).".to_string());
    }
    Ok(pairs)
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

fn all_f64(block: &[Pair], code: i32) -> Vec<f64> {
    block
        .iter()
        .filter(|pair| pair.code == code)
        .filter_map(|pair| parse_f64(&pair.value))
        .collect()
}

/// Returns the block after the leading `0 <TYPE>` pair and the index of the next `0` pair.
fn collect_block(pairs: &[Pair], start: usize) -> (&[Pair], usize) {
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

fn truecolor_to_hex(value: i32) -> String {
    let r = ((value >> 16) & 0xff) as u8;
    let g = ((value >> 8) & 0xff) as u8;
    let b = (value & 0xff) as u8;
    format!("#{r:02x}{g:02x}{b:02x}")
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

/// Convert DXF text controls, MTEXT formatting and %% codes to readable text.
fn clean_dxf_text(value: &str) -> String {
    let mut out = String::with_capacity(value.len());
    let mut chars = value.chars().peekable();
    while let Some(character) = chars.next() {
        if character == '\\' {
            match chars.next() {
                Some('P') | Some('p') => out.push(' '),
                Some('~') => out.push(' '),
                Some('%') => out.push('%'),
                Some('\\') => out.push('\\'),
                Some('{') => out.push('{'),
                Some('}') => out.push('}'),
                Some('f' | 'F' | 'H' | 'W' | 'A' | 'C' | 'Q' | 'T' | 'L' | 'O' | 'K') => {
                    // Skip formatting sequence up to ';' (bounded to stay safe).
                    for _ in 0..MAX_STRING_LEN {
                        match chars.next() {
                            Some(';') | None => break,
                            _ => {}
                        }
                    }
                }
                Some(other) => out.push(other),
                None => break,
            }
            continue;
        }
        if character == '%' && chars.peek() == Some(&'%') {
            chars.next();
            match chars.next() {
                Some('c' | 'C') => out.push('Ø'),
                Some('d' | 'D') => out.push('°'),
                Some('p' | 'P') => out.push('±'),
                Some('%') => out.push('%'),
                Some('u' | 'U' | 'o' | 'O') => {}
                Some(other) => {
                    out.push('%');
                    out.push('%');
                    out.push(other);
                }
                None => out.push('%'),
            }
            continue;
        }
        out.push(character);
    }
    out.trim().to_string()
}

fn parse_layer_table(pairs: &[Pair]) -> Vec<Layer> {
    let mut layers = Vec::new();
    let mut used_ids = HashSet::new();
    let mut used_names = HashSet::new();
    let mut counter = 0usize;
    let mut i = 0;
    while i < pairs.len() {
        if pairs[i].code == 0 && pairs[i].value.trim().eq_ignore_ascii_case("LAYER") {
            let (block, next) = collect_block(pairs, i);
            let raw_name = find_text(block, 2).unwrap_or_else(|| "0".to_string());
            let name = sanitize_name(&raw_name, 256);
            let name = if name.is_empty() {
                format!("Layer {counter}")
            } else {
                name
            };
            let aci = find_i32(block, 62).unwrap_or(7);
            let flags = find_i32(block, 70).unwrap_or(0);
            let color = find_i32(block, 420)
                .map(truecolor_to_hex)
                .unwrap_or_else(|| {
                    let index = aci.abs();
                    if index == 0 || index == 256 {
                        DEFAULT_COLOR.to_string()
                    } else {
                        aci_to_hex(index)
                    }
                });
            // Bit 1 = frozen; negative ACI = layer off. Both hide the layer.
            let visible = aci >= 0 && (flags & 1) == 0;
            let unique_name = unique_layer_name(&name, &mut used_names);
            let id = unique_layer_id(&mut used_ids, &mut counter);
            layers.push(Layer {
                id,
                name: unique_name,
                color,
                visible,
                locked: (flags & 4) != 0,
                description: None,
            });
            i = next;
            continue;
        }
        i += 1;
    }
    if !layers.iter().any(|layer| layer.name == "0") {
        let id = unique_layer_id(&mut used_ids, &mut counter);
        layers.insert(
            0,
            Layer {
                id,
                name: "0".to_string(),
                color: DEFAULT_COLOR.to_string(),
                visible: true,
                locked: false,
                description: None,
            },
        );
    }
    layers
}

fn unique_layer_name(name: &str, used: &mut HashSet<String>) -> String {
    let lower = name.to_lowercase();
    if used.insert(lower.clone()) {
        return name.to_string();
    }
    let mut suffix = 2usize;
    let mut candidate = format!("{name} ({suffix})");
    while !used.insert(candidate.to_lowercase()) {
        suffix += 1;
        candidate = format!("{name} ({suffix})");
    }
    candidate
}

fn unique_layer_id(used: &mut HashSet<String>, counter: &mut usize) -> String {
    loop {
        *counter += 1;
        let id = format!("layer_{counter}");
        if used.insert(id.clone()) {
            return id;
        }
    }
}

fn ensure_layer(
    layers: &mut Vec<Layer>,
    by_name: &mut HashMap<String, String>,
    used_ids: &mut HashSet<String>,
    counter: &mut usize,
    name: &str,
) -> String {
    let cleaned = sanitize_name(name, 256);
    let key = if cleaned.is_empty() {
        "0".to_string()
    } else {
        cleaned
    };
    if let Some(id) = by_name.get(&key.to_lowercase()) {
        return id.clone();
    }
    let mut names: HashSet<String> = layers.iter().map(|l| l.name.to_lowercase()).collect();
    let final_name = unique_layer_name(&key, &mut names);
    let id = unique_layer_id(used_ids, counter);
    layers.push(Layer {
        id: id.clone(),
        name: final_name,
        color: DEFAULT_COLOR.to_string(),
        visible: true,
        locked: false,
        description: None,
    });
    by_name.insert(key.to_lowercase(), id.clone());
    id
}

#[derive(Debug, Clone)]
struct BlockDef {
    base: Point,
    pairs: Vec<Pair>,
}

#[derive(Debug, Clone)]
struct EntityStyle {
    layer_name: String,
    color: Option<String>,
    line_weight: Option<f64>,
    extrusion: (f64, f64, f64),
    paper_space: bool,
    off: bool,
}

impl EntityStyle {
    fn from_block(block: &[Pair]) -> Self {
        let off = find_i32(block, 62).is_some_and(|value| value < 0);
        // ACI 256 (ByLayer) and 0 (ByBlock) must remain unset on the entity
        // so the layer color continues to drive rendering and round-trips.
        let color = find_i32(block, 420).map(truecolor_to_hex).or_else(|| {
            find_i32(block, 62).and_then(|aci| {
                let index = aci.abs();
                if index == 0 || index == 256 {
                    None
                } else {
                    Some(aci_to_hex(index))
                }
            })
        });
        let line_weight = find_i32(block, 370)
            .filter(|value| *value >= 0)
            .map(|value| value as f64 / 100.0);
        let extrusion = (
            find_f64(block, 210).unwrap_or(0.0),
            find_f64(block, 220).unwrap_or(0.0),
            find_f64(block, 230).unwrap_or(1.0),
        );
        Self {
            layer_name: find_text(block, 8).unwrap_or_else(|| "0".to_string()),
            color,
            line_weight,
            extrusion,
            paper_space: find_i32(block, 67).unwrap_or(0) == 1,
            off,
        }
    }
}

/// A 3D vector.
type Vec3 = (f64, f64, f64);

fn ocs_axes(extrusion: Vec3) -> Option<(Vec3, Vec3)> {
    let length = extrusion.0.hypot(extrusion.1).hypot(extrusion.2);
    if length < 1e-9 {
        return None;
    }
    let z = (
        extrusion.0 / length,
        extrusion.1 / length,
        extrusion.2 / length,
    );
    let a = if z.0.abs() < 1.0 / 64.0 && z.1.abs() < 1.0 / 64.0 {
        (0.0, 1.0, 0.0)
    } else {
        (1.0, 0.0, 0.0)
    };
    // x = normalize(a × z)
    let cx = a.1 * z.2 - a.2 * z.1;
    let cy = a.2 * z.0 - a.0 * z.2;
    let cz = a.0 * z.1 - a.1 * z.0;
    let clen = cx.hypot(cy).hypot(cz);
    if clen < 1e-9 {
        return None;
    }
    let x = (cx / clen, cy / clen, cz / clen);
    let y = (
        z.1 * x.2 - z.2 * x.1,
        z.2 * x.0 - z.0 * x.2,
        z.0 * x.1 - z.1 * x.0,
    );
    Some((x, y))
}

fn ocs_point(p: Point, axes: ((f64, f64, f64), (f64, f64, f64))) -> Point {
    let (x, y) = axes;
    Point {
        x: p.x * x.0 + p.y * y.0,
        y: p.x * x.1 + p.y * y.1,
    }
}

fn is_default_extrusion(e: (f64, f64, f64)) -> bool {
    (e.0.abs() < 1e-9) && (e.1.abs() < 1e-9) && (e.2 - 1.0).abs() < 1e-9
}

/// Convert a signed polyline bulge into line/arc geometry.
fn bulge_geometry(
    a: Point,
    b: Point,
    bulge: f64,
    layer_id: &str,
    style: &EntityStyle,
    counter: &mut usize,
) -> Option<Entity> {
    let chord = (b.x - a.x).hypot(b.y - a.y);
    if !bulge.is_finite() || bulge.abs() < 1e-7 || chord < 1e-9 {
        *counter += 1;
        return Some(Entity::Line {
            id: format!("dxf_ent_{counter}"),
            layer_id: layer_id.to_string(),
            color: style.color.clone(),
            line_weight: style.line_weight,
            start: a,
            end: b,
        });
    }
    let theta = 4.0 * bulge.atan();
    let radius = chord / (2.0 * (theta.abs() / 2.0).sin()).abs();
    let half_tan = (theta / 2.0).tan();
    if !radius.is_finite() || half_tan.abs() < 1e-9 {
        *counter += 1;
        return Some(Entity::Line {
            id: format!("dxf_ent_{counter}"),
            layer_id: layer_id.to_string(),
            color: style.color.clone(),
            line_weight: style.line_weight,
            start: a,
            end: b,
        });
    }
    if (theta.abs() - TAU).abs() < 1e-6 {
        *counter += 1;
        return Some(Entity::Circle {
            id: format!("dxf_ent_{counter}"),
            layer_id: layer_id.to_string(),
            color: style.color.clone(),
            line_weight: style.line_weight,
            center: Point {
                x: (a.x + b.x) / 2.0,
                y: (a.y + b.y) / 2.0,
            },
            radius: chord / 2.0,
        });
    }
    let ux = (b.x - a.x) / chord;
    let uy = (b.y - a.y) / chord;
    let offset = chord / (2.0 * half_tan);
    let center = Point {
        x: (a.x + b.x) / 2.0 - (-uy) * offset,
        y: (a.y + b.y) / 2.0 - ux * offset,
    };
    let start_angle = (a.y - center.y).atan2(a.x - center.x);
    *counter += 1;
    Some(Entity::Arc {
        id: format!("dxf_ent_{counter}"),
        layer_id: layer_id.to_string(),
        color: style.color.clone(),
        line_weight: style.line_weight,
        center,
        radius,
        start_angle,
        sweep_angle: theta,
    })
}

fn push_entity(entities: &mut Vec<Entity>, entity: Entity) {
    if entities.len() < MAX_ENTITIES {
        entities.push(entity);
    }
}

struct Context<'a> {
    layers: &'a mut Vec<Layer>,
    by_name: &'a mut HashMap<String, String>,
    used_ids: &'a mut HashSet<String>,
    counter: &'a mut usize,
    blocks: &'a HashMap<String, BlockDef>,
    report: &'a mut ImportReport,
}

impl Context<'_> {
    fn layer_id(&mut self, style: &EntityStyle) -> String {
        ensure_layer(
            self.layers,
            self.by_name,
            self.used_ids,
            self.counter,
            &style.layer_name,
        )
    }

    fn next_id(&mut self) -> String {
        *self.counter += 1;
        format!("dxf_ent_{}", self.counter)
    }
}

fn transform_point_affine(
    p: Point,
    sx: f64,
    sy: f64,
    cos: f64,
    sin: f64,
    tx: f64,
    ty: f64,
) -> Point {
    let x = p.x * sx;
    let y = p.y * sy;
    Point {
        x: x * cos - y * sin + tx,
        y: x * sin + y * cos + ty,
    }
}

fn transform_entity_affine(
    entity: Entity,
    sx: f64,
    sy: f64,
    rotation: f64,
    tx: f64,
    ty: f64,
) -> Entity {
    let cos = rotation.cos();
    let sin = rotation.sin();
    let scale = ((sx.abs() + sy.abs()) / 2.0).max(1e-9);
    let map = |p: Point| transform_point_affine(p, sx, sy, cos, sin, tx, ty);
    match entity {
        Entity::Line {
            id,
            layer_id,
            color,
            line_weight,
            start,
            end,
        } => Entity::Line {
            id,
            layer_id,
            color,
            line_weight,
            start: map(start),
            end: map(end),
        },
        Entity::Polyline {
            id,
            layer_id,
            color,
            line_weight,
            points,
            closed,
        } => Entity::Polyline {
            id,
            layer_id,
            color,
            line_weight,
            points: points.into_iter().map(map).collect(),
            closed,
        },
        Entity::Circle {
            id,
            layer_id,
            color,
            line_weight,
            center,
            radius,
        } => Entity::Circle {
            id,
            layer_id,
            color,
            line_weight,
            center: map(center),
            radius: (radius * scale).max(1e-6),
        },
        Entity::Arc {
            id,
            layer_id,
            color,
            line_weight,
            center,
            radius,
            start_angle,
            sweep_angle,
        } => {
            // Transform the arc's start direction through the full affine
            // matrix. A reflection (negative scale) mirrors both the start
            // angle and reverses the sweep; simply adding the rotation and
            // negating the sweep leaves mirrored arcs pointing the wrong way.
            let direction_angle = (sy * start_angle.sin()).atan2(sx * start_angle.cos()) + rotation;
            Entity::Arc {
                id,
                layer_id,
                color,
                line_weight,
                center: map(center),
                radius: (radius * scale).max(1e-6),
                start_angle: direction_angle,
                sweep_angle: if sx * sy < 0.0 {
                    -sweep_angle
                } else {
                    sweep_angle
                },
            }
        }
        Entity::Text {
            id,
            layer_id,
            color,
            line_weight,
            position,
            content,
            height,
            rotation: text_rot,
        } => Entity::Text {
            id,
            layer_id,
            color,
            line_weight,
            position: map(position),
            content,
            height: (height * scale).max(0.1),
            rotation: text_rot + rotation,
        },
        Entity::Dimension {
            id,
            layer_id,
            color,
            line_weight,
            start,
            end,
            dim_line,
            text,
        } => Entity::Dimension {
            id,
            layer_id,
            color,
            line_weight,
            start: map(start),
            end: map(end),
            dim_line: map(dim_line),
            text,
        },
    }
}

fn bspline_point(ctrl: &[Point], degree: usize, knots: &[f64], t: f64) -> Point {
    let n = ctrl.len();
    let k = degree.min(n.saturating_sub(1));
    let mut span = k;
    if knots.len() > n + k {
        for i in k..n {
            if t >= knots[i] && t < knots[i + 1] {
                span = i;
                break;
            }
        }
    }
    let mut basis = vec![0.0_f64; k + 1];
    basis[0] = 1.0;
    for r in 1..=k {
        let mut saved = 0.0;
        for i in 0..r {
            let left = knots[span + 1 + i - r];
            let right = knots[span + 1 + i];
            let denom = right - left;
            let temp = if denom.abs() > 1e-12 {
                basis[i] / denom
            } else {
                0.0
            };
            basis[i] = saved + (right - t) * temp;
            saved = (t - left) * temp;
        }
        basis[r] = saved;
    }
    let mut result = Point { x: 0.0, y: 0.0 };
    for (i, basis_value) in basis.iter().enumerate() {
        let index = span - k + i;
        if index < n {
            result.x += ctrl[index].x * basis_value;
            result.y += ctrl[index].y * basis_value;
        }
    }
    result
}

fn parse_polyline_vertices(
    block: &[Pair],
    style: &EntityStyle,
    ctx: &mut Context<'_>,
    entities: &mut Vec<Entity>,
) {
    let mut points: Vec<(Point, f64)> = Vec::new();
    let mut pending_x: Option<f64> = None;
    let mut pending_y: Option<f64> = None;
    let mut pending_bulge = 0.0;
    let axes = if is_default_extrusion(style.extrusion) {
        None
    } else {
        ocs_axes(style.extrusion)
    };
    let push_pending =
        |x: Option<f64>, y: Option<f64>, bulge: f64, points: &mut Vec<(Point, f64)>| {
            if let (Some(x), Some(y)) = (x, y) {
                let point = axes.map_or(Point { x, y }, |a| ocs_point(Point { x, y }, a));
                points.push((point, bulge));
            }
        };
    for pair in block {
        match pair.code {
            10 => {
                push_pending(
                    pending_x.take(),
                    pending_y.take(),
                    pending_bulge,
                    &mut points,
                );
                pending_x = parse_f64(&pair.value);
                pending_y = None;
                pending_bulge = 0.0;
            }
            20 => pending_y = parse_f64(&pair.value),
            42 => pending_bulge = parse_f64(&pair.value).unwrap_or(0.0),
            _ => {}
        }
    }
    push_pending(
        pending_x.take(),
        pending_y.take(),
        pending_bulge,
        &mut points,
    );
    let closed = (find_i32(block, 70).unwrap_or(0) & 1) != 0;
    if points.len() < 2 {
        return;
    }
    let has_bulges = points.iter().any(|(_, bulge)| bulge.abs() > 1e-7);
    let layer_id = ctx.layer_id(style);
    if !has_bulges {
        push_entity(
            entities,
            Entity::Polyline {
                id: ctx.next_id(),
                layer_id,
                color: style.color.clone(),
                line_weight: style.line_weight,
                points: points.into_iter().map(|(point, _)| point).collect(),
                closed,
            },
        );
        return;
    }
    ctx.report
        .warn("Polyline bulge segments were converted to line and arc geometry.".to_string());
    let segment_count = points.len() - 1 + usize::from(closed);
    for index in 0..segment_count {
        let (a, bulge) = points[index];
        let (b, _) = points[(index + 1) % points.len()];
        if let Some(entity) = bulge_geometry(a, b, bulge, &layer_id, style, ctx.counter) {
            push_entity(entities, entity);
        }
    }
}

fn parse_entity(
    kind: &str,
    block: &[Pair],
    ctx: &mut Context<'_>,
    entities: &mut Vec<Entity>,
    depth: usize,
    stack: &[String],
) {
    let style = EntityStyle::from_block(block);
    if style.paper_space {
        ctx.report.skip("PAPER_SPACE_ENTITY");
        return;
    }
    if style.off {
        ctx.report.skip("OFF_ENTITY");
        return;
    }
    if !is_default_extrusion(style.extrusion) {
        ctx.report.warn(
            "Entities with a non-default extrusion were projected to model space.".to_string(),
        );
    }
    let axes = if is_default_extrusion(style.extrusion) {
        None
    } else {
        ocs_axes(style.extrusion)
    };
    let map_point = |p: Point| axes.map_or(p, |a| ocs_point(p, a));

    match kind {
        "LINE" => {
            if let (Some(x1), Some(y1), Some(x2), Some(y2)) = (
                find_f64(block, 10),
                find_f64(block, 20),
                find_f64(block, 11),
                find_f64(block, 21),
            ) {
                let layer_id = ctx.layer_id(&style);
                push_entity(
                    entities,
                    Entity::Line {
                        id: ctx.next_id(),
                        layer_id,
                        color: style.color.clone(),
                        line_weight: style.line_weight,
                        start: map_point(Point { x: x1, y: y1 }),
                        end: map_point(Point { x: x2, y: y2 }),
                    },
                );
            } else {
                ctx.report.skip("LINE");
            }
        }
        "LWPOLYLINE" => parse_polyline_vertices(block, &style, ctx, entities),
        "CIRCLE" => {
            if let (Some(x), Some(y), Some(radius)) = (
                find_f64(block, 10),
                find_f64(block, 20),
                find_f64(block, 40),
            ) {
                if radius > 0.0 {
                    let layer_id = ctx.layer_id(&style);
                    push_entity(
                        entities,
                        Entity::Circle {
                            id: ctx.next_id(),
                            layer_id,
                            color: style.color.clone(),
                            line_weight: style.line_weight,
                            center: map_point(Point { x, y }),
                            radius,
                        },
                    );
                } else {
                    ctx.report.skip("CIRCLE");
                }
            } else {
                ctx.report.skip("CIRCLE");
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
                    let layer_id = ctx.layer_id(&style);
                    let center = map_point(Point { x, y });
                    let tau = TAU;
                    let mut sweep = ((end_deg - start_deg).to_radians() % tau + tau) % tau;
                    let start_angle = if axes.is_some() {
                        let start_world = map_point(Point {
                            x: x + radius * start_deg.to_radians().cos(),
                            y: y + radius * start_deg.to_radians().sin(),
                        });
                        (start_world.y - center.y).atan2(start_world.x - center.x)
                    } else {
                        start_deg.to_radians()
                    };
                    if sweep < 1e-6 {
                        push_entity(
                            entities,
                            Entity::Circle {
                                id: ctx.next_id(),
                                layer_id,
                                color: style.color.clone(),
                                line_weight: style.line_weight,
                                center,
                                radius,
                            },
                        );
                    } else {
                        if (sweep - tau).abs() < 1e-6 {
                            sweep = tau;
                        }
                        if style.extrusion.2 < 0.0 {
                            sweep = -sweep;
                        }
                        push_entity(
                            entities,
                            Entity::Arc {
                                id: ctx.next_id(),
                                layer_id,
                                color: style.color.clone(),
                                line_weight: style.line_weight,
                                center,
                                radius,
                                start_angle,
                                sweep_angle: sweep,
                            },
                        );
                    }
                } else {
                    ctx.report.skip("ARC");
                }
            } else {
                ctx.report.skip("ARC");
            }
        }
        "TEXT" | "MTEXT" => {
            if let (Some(x), Some(y)) = (find_f64(block, 10), find_f64(block, 20)) {
                let content = clean_dxf_text(&parse_text_content(block));
                if !content.is_empty() {
                    let layer_id = ctx.layer_id(&style);
                    let height = find_f64(block, 40).unwrap_or(10.0).max(0.1);
                    // DXF TEXT angle (50) is degrees; MTEXT angle (50) is radians.
                    let rotation = if kind == "MTEXT" {
                        find_f64(block, 50).unwrap_or(0.0)
                    } else {
                        find_f64(block, 50).unwrap_or(0.0).to_radians()
                    };
                    let mut position = map_point(Point { x, y });
                    let align = find_i32(block, 72).unwrap_or(0);
                    let valign = find_i32(block, 73).unwrap_or(0);
                    let (ax, ay) = match (find_f64(block, 11), find_f64(block, 21)) {
                        (Some(ax), Some(ay)) => (ax, ay),
                        _ => (x, y),
                    };
                    if align != 0 || valign != 0 {
                        position = map_point(Point { x: ax, y: ay });
                        let width = content.chars().count().max(1) as f64 * height * 0.62;
                        if align == 1 || align == 4 {
                            position.x -= width / 2.0;
                        } else if align == 2 || align == 5 {
                            position.x -= width;
                        }
                        if valign == 2 || valign == 4 {
                            position.y -= height * 0.5;
                        }
                    }
                    push_entity(
                        entities,
                        Entity::Text {
                            id: ctx.next_id(),
                            layer_id,
                            color: style.color.clone(),
                            line_weight: style.line_weight,
                            position,
                            content: sanitize_text(&content, MAX_STRING_LEN),
                            height,
                            rotation,
                        },
                    );
                }
            } else {
                ctx.report.skip(kind);
            }
        }
        "ELLIPSE" => {
            if let (Some(cx), Some(cy), Some(mx), Some(my), Some(ratio)) = (
                find_f64(block, 10),
                find_f64(block, 20),
                find_f64(block, 11),
                find_f64(block, 21),
                find_f64(block, 40),
            ) {
                if ratio > 0.0 && ratio.is_finite() {
                    let start = find_f64(block, 41).unwrap_or(0.0);
                    let end = find_f64(block, 42).unwrap_or(TAU);
                    let closed = (end - start).abs() >= TAU - 1e-6;
                    let steps = 64;
                    let mut points = Vec::with_capacity(steps + 1);
                    for i in 0..=steps {
                        let t = start + (end - start) * (i as f64 / steps as f64);
                        let point = Point {
                            x: cx + mx * t.cos() - my * ratio * t.sin(),
                            y: cy + my * t.cos() + mx * ratio * t.sin(),
                        };
                        points.push(map_point(point));
                    }
                    let layer_id = ctx.layer_id(&style);
                    ctx.report
                        .warn("ELLIPSE entities were approximated with polylines.".to_string());
                    push_entity(
                        entities,
                        Entity::Polyline {
                            id: ctx.next_id(),
                            layer_id,
                            color: style.color.clone(),
                            line_weight: style.line_weight,
                            points,
                            closed,
                        },
                    );
                } else {
                    ctx.report.skip("ELLIPSE");
                }
            } else {
                ctx.report.skip("ELLIPSE");
            }
        }
        "SPLINE" => {
            let ctrl: Vec<Point> = block
                .iter()
                .filter(|p| p.code == 10)
                .filter_map(|p| parse_f64(&p.value))
                .zip(
                    block
                        .iter()
                        .filter(|p| p.code == 20)
                        .filter_map(|p| parse_f64(&p.value)),
                )
                .map(|(x, y)| map_point(Point { x, y }))
                .collect();
            let fit: Vec<Point> = block
                .iter()
                .filter(|p| p.code == 11)
                .filter_map(|p| parse_f64(&p.value))
                .zip(
                    block
                        .iter()
                        .filter(|p| p.code == 21)
                        .filter_map(|p| parse_f64(&p.value)),
                )
                .map(|(x, y)| map_point(Point { x, y }))
                .collect();
            let degree = find_i32(block, 71).unwrap_or(3).clamp(1, 9) as usize;
            let closed = (find_i32(block, 70).unwrap_or(0) & 1) != 0;
            let points = if ctrl.len() > degree {
                let n = ctrl.len();
                let mut knots = all_f64(block, 40);
                if knots.len() != n + degree + 1 {
                    knots.clear();
                    knots.extend(std::iter::repeat_n(0.0, degree + 1));
                    for i in 1..=(n - degree - 1) {
                        knots.push(i as f64 / (n - degree) as f64);
                    }
                    knots.extend(std::iter::repeat_n(1.0, degree + 1));
                }
                let steps = 64;
                let t0 = knots[degree];
                let t1 = knots[n];
                (0..=steps)
                    .map(|i| {
                        let t = t0 + (t1 - t0) * (i as f64 / steps as f64);
                        bspline_point(&ctrl, degree, &knots, t.min(t1 - 1e-12))
                    })
                    .collect()
            } else if fit.len() >= 2 {
                fit
            } else {
                ctx.report.skip("SPLINE");
                return;
            };
            ctx.report
                .warn("SPLINE entities were approximated with polylines.".to_string());
            push_entity(
                entities,
                Entity::Polyline {
                    id: ctx.next_id(),
                    layer_id: ctx.layer_id(&style),
                    color: style.color.clone(),
                    line_weight: style.line_weight,
                    points,
                    closed,
                },
            );
        }
        "SOLID" | "TRACE" => {
            let corners = [
                (find_f64(block, 10), find_f64(block, 20)),
                (find_f64(block, 11), find_f64(block, 21)),
                (find_f64(block, 12), find_f64(block, 22)),
                (find_f64(block, 13), find_f64(block, 23)),
            ];
            let mut points: Vec<Point> = Vec::new();
            for (x, y) in corners {
                if let (Some(x), Some(y)) = (x, y) {
                    let point = map_point(Point { x, y });
                    if points.last().is_none_or(|last| {
                        (last.x - point.x).abs() > 1e-9 || (last.y - point.y).abs() > 1e-9
                    }) {
                        points.push(point);
                    }
                }
            }
            if points.len() >= 3 {
                push_entity(
                    entities,
                    Entity::Polyline {
                        id: ctx.next_id(),
                        layer_id: ctx.layer_id(&style),
                        color: style.color.clone(),
                        line_weight: style.line_weight,
                        points,
                        closed: true,
                    },
                );
            } else {
                ctx.report.skip(kind);
            }
        }
        "INSERT" => {
            let block_name = find_text(block, 2).unwrap_or_default().to_ascii_uppercase();
            let def = match ctx.blocks.get(&block_name) {
                Some(def) => def.clone(),
                None => {
                    ctx.report.skip("INSERT");
                    ctx.report.warn(format!(
                        "Block “{block_name}” was not found in the DXF BLOCKS section."
                    ));
                    return;
                }
            };
            if depth >= MAX_INSERT_DEPTH || stack.contains(&block_name) {
                ctx.report.skip("INSERT");
                ctx.report.warn(format!(
                    "Recursive or deeply nested block insert “{block_name}” was skipped."
                ));
                return;
            }
            let x = find_f64(block, 10).unwrap_or(0.0);
            let y = find_f64(block, 20).unwrap_or(0.0);
            let sx = find_f64(block, 41).unwrap_or(1.0);
            let sy = find_f64(block, 42).unwrap_or(1.0);
            if sx.abs() < 1e-9 || sy.abs() < 1e-9 {
                ctx.report.skip("INSERT");
                return;
            }
            let rotation = find_f64(block, 50).unwrap_or(0.0).to_radians();
            let cols = find_i32(block, 70).unwrap_or(1).clamp(1, 32);
            let rows = find_i32(block, 71).unwrap_or(1).clamp(1, 32);
            let col_spacing = find_f64(block, 44).unwrap_or(0.0);
            let row_spacing = find_f64(block, 45).unwrap_or(0.0);
            let cos = rotation.cos();
            let sin = rotation.sin();
            let base_x = def.base.x * sx;
            let base_y = def.base.y * sy;
            let mut next_stack = stack.to_vec();
            next_stack.push(block_name);
            for col in 0..cols {
                for row in 0..rows {
                    let ox = (col as f64 * col_spacing * sx) * cos
                        - (row as f64 * row_spacing * sy) * sin;
                    let oy = (col as f64 * col_spacing * sx) * sin
                        + (row as f64 * row_spacing * sy) * cos;
                    let tx = x + ox - (base_x * cos - base_y * sin);
                    let ty = y + oy - (base_x * sin + base_y * cos);
                    let mut i = 0;
                    while i + 1 < def.pairs.len() {
                        if def.pairs[i].code == 0 {
                            let inner_kind = def.pairs[i].value.trim().to_ascii_uppercase();
                            let (inner_block, next) = collect_block(&def.pairs, i);
                            if inner_kind != "ENDBLK" {
                                let before = entities.len();
                                parse_entity(
                                    &inner_kind,
                                    inner_block,
                                    ctx,
                                    entities,
                                    depth + 1,
                                    &next_stack,
                                );
                                for entity in &mut entities[before..] {
                                    *entity = transform_entity_affine(
                                        entity.clone(),
                                        sx,
                                        sy,
                                        rotation,
                                        tx,
                                        ty,
                                    );
                                }
                            }
                            i = next;
                        } else {
                            i += 1;
                        }
                    }
                }
            }
        }
        _ => {
            ctx.report.skip(kind);
        }
    }
}

fn parse_text_content(block: &[Pair]) -> String {
    let mut content = String::new();
    for pair in block {
        if pair.code == 1 || pair.code == 3 {
            content.push_str(&pair.value);
        }
    }
    content
}

fn parse_blocks(pairs: &[Pair]) -> HashMap<String, BlockDef> {
    let mut blocks = HashMap::new();
    let mut i = 0;
    while i + 1 < pairs.len() {
        if pairs[i].code == 0 && pairs[i].value.trim().eq_ignore_ascii_case("BLOCK") {
            let (block, next) = collect_block(pairs, i);
            let name = find_text(block, 2).unwrap_or_default().to_ascii_uppercase();
            let base = Point {
                x: find_f64(block, 10).unwrap_or(0.0),
                y: find_f64(block, 20).unwrap_or(0.0),
            };
            let mut end = next;
            while end + 1 < pairs.len() {
                if pairs[end].code == 0 && pairs[end].value.trim().eq_ignore_ascii_case("ENDBLK") {
                    break;
                }
                end += 1;
            }
            if !name.is_empty() {
                blocks.insert(
                    name,
                    BlockDef {
                        base,
                        pairs: pairs[next..end].to_vec(),
                    },
                );
            }
            i = end;
            continue;
        }
        i += 1;
    }
    blocks
}

fn parse_entities(
    pairs: &[Pair],
    layers: &mut Vec<Layer>,
    by_name: &mut HashMap<String, String>,
    used_ids: &mut HashSet<String>,
    counter: &mut usize,
    blocks: &HashMap<String, BlockDef>,
    report: &mut ImportReport,
) -> Vec<Entity> {
    let mut entities = Vec::new();
    let mut pending_polyline: Option<PolylineAccumulator> = None;
    let mut context = Context {
        layers,
        by_name,
        used_ids,
        counter,
        blocks,
        report,
    };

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
                flush_polyline(pending_polyline.take(), &mut context, &mut entities);
                pending_polyline = Some(PolylineAccumulator {
                    style: EntityStyle::from_block(block),
                    points: Vec::new(),
                    closed: (find_i32(block, 70).unwrap_or(0) & 1) != 0,
                });
            }
            "VERTEX" => {
                if let Some(poly) = pending_polyline.as_mut() {
                    if let (Some(x), Some(y)) = (find_f64(block, 10), find_f64(block, 20)) {
                        poly.points
                            .push((Point { x, y }, find_f64(block, 42).unwrap_or(0.0)));
                    }
                }
            }
            "SEQEND" => flush_polyline(pending_polyline.take(), &mut context, &mut entities),
            _ => parse_entity(&kind, block, &mut context, &mut entities, 0, &[]),
        }
        i = next;
    }
    flush_polyline(pending_polyline.take(), &mut context, &mut entities);
    entities
}

struct PolylineAccumulator {
    style: EntityStyle,
    points: Vec<(Point, f64)>,
    closed: bool,
}

fn flush_polyline(
    accumulator: Option<PolylineAccumulator>,
    ctx: &mut Context<'_>,
    entities: &mut Vec<Entity>,
) {
    let Some(poly) = accumulator else {
        return;
    };
    if poly.points.len() < 2 {
        ctx.report.skip("POLYLINE");
        return;
    }
    let has_bulges = poly.points.iter().any(|(_, bulge)| bulge.abs() > 1e-7);
    let layer_id = ctx.layer_id(&poly.style);
    let axes = if is_default_extrusion(poly.style.extrusion) {
        None
    } else {
        ocs_axes(poly.style.extrusion)
    };
    let points: Vec<(Point, f64)> = poly
        .points
        .into_iter()
        .map(|(p, b)| (axes.map_or(p, |a| ocs_point(p, a)), b))
        .collect();
    if !has_bulges {
        push_entity(
            entities,
            Entity::Polyline {
                id: ctx.next_id(),
                layer_id,
                color: poly.style.color.clone(),
                line_weight: poly.style.line_weight,
                points: points.into_iter().map(|(point, _)| point).collect(),
                closed: poly.closed,
            },
        );
        return;
    }
    ctx.report
        .warn("Polyline bulge segments were converted to line and arc geometry.".to_string());
    let segment_count = points.len() - 1 + usize::from(poly.closed);
    for index in 0..segment_count {
        let (a, bulge) = points[index];
        let (b, _) = points[(index + 1) % points.len()];
        if let Some(entity) = bulge_geometry(a, b, bulge, &layer_id, &poly.style, ctx.counter) {
            push_entity(entities, entity);
        }
    }
}

pub fn import_dxf(content: &str, name: &str, encoding_note: Option<String>) -> ImportResult {
    let pairs = validate_dxf_text(content).unwrap_or_default();
    let sections = section_ranges(&pairs);
    let mut report = ImportReport::default();
    if let Some(note) = encoding_note {
        report.warn(note);
    }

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
    if layers.is_empty() {
        layers.push(Layer {
            id: "layer_1".to_string(),
            name: "0".to_string(),
            color: DEFAULT_COLOR.to_string(),
            visible: true,
            locked: false,
            description: None,
        });
    }
    let mut by_name: HashMap<String, String> = layers
        .iter()
        .map(|layer| (layer.name.to_lowercase(), layer.id.clone()))
        .collect();
    let mut used_ids: HashSet<String> = layers.iter().map(|layer| layer.id.clone()).collect();
    let mut counter = layers.len();
    let blocks = sections
        .get("BLOCKS")
        .map(|(start, end)| parse_blocks(&pairs[*start..*end]))
        .unwrap_or_default();

    let entities = if let Some((start, end)) = sections.get("ENTITIES") {
        parse_entities(
            &pairs[*start..*end],
            &mut layers,
            &mut by_name,
            &mut used_ids,
            &mut counter,
            &blocks,
            &mut report,
        )
    } else {
        Vec::new()
    };

    let now = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_secs()
        .to_string();
    let document = CadDocument {
        id: format!("doc_dxf_{now}"),
        name: sanitize_name(name, 512),
        format: FORMAT.to_string(),
        version: FORMAT_VERSION,
        units: units.clone(),
        created_at: now.clone(),
        modified_at: now,
        layers,
        entities,
        settings: DocumentSettings {
            units,
            ..default_settings()
        },
        metadata: HashMap::from([("imported_from".to_string(), "dxf".to_string())]),
    };
    ImportResult { document, report }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::dxf::document_to_dxf;
    use std::f64::consts::FRAC_PI_2;

    #[test]
    fn imports_exported_r12_dxf_entities_and_layers() {
        let doc = crate::dxf::tests::sample_document_for_test();
        let dxf = document_to_dxf(&doc);
        let result = import_dxf(&dxf, "Roundtrip", None);
        assert_eq!(result.document.layers.len(), 1);
        assert!(result.document.entities.len() >= 7);
        assert!(result
            .document
            .entities
            .iter()
            .any(|e| matches!(e, Entity::Line { .. })));
        assert!(result
            .document
            .entities
            .iter()
            .any(|e| matches!(e, Entity::Circle { .. })));
        assert!(result
            .document
            .entities
            .iter()
            .any(|e| matches!(e, Entity::Arc { .. })));
    }

    #[test]
    fn validation_rejects_garbage_and_binary_dxf() {
        assert!(validate_dxf_text("not a dxf file at all").is_err());
        assert!(validate_dxf_text("0\nSECTION\n2\nENTITIES\n0\nEOF\0").is_err());
        assert!(validate_dxf_text("0\nSECTION\n2\nENTITIES\n0\nENDSEC\n0\nEOF\n").is_ok());
    }

    #[test]
    fn layer_ids_do_not_collide_for_similar_or_non_latin_names() {
        let dxf = "0\nSECTION\n2\nTABLES\n0\nTABLE\n2\nLAYER\n70\n4\n0\nLAYER\n2\nA-B\n62\n7\n0\nLAYER\n2\nA_B\n62\n7\n0\nLAYER\n2\nДеталь\n62\n7\n0\nENDTAB\n0\nENDSEC\n0\nSECTION\n2\nENTITIES\n0\nENDSEC\n0\nEOF\n";
        let result = import_dxf(dxf, "Layers", None);
        let ids: HashSet<&str> = result
            .document
            .layers
            .iter()
            .map(|l| l.id.as_str())
            .collect();
        assert_eq!(ids.len(), result.document.layers.len());
        let names: HashSet<&str> = result
            .document
            .layers
            .iter()
            .map(|l| l.name.as_str())
            .collect();
        assert_eq!(names.len(), result.document.layers.len());
    }

    #[test]
    fn polyline_bulges_become_arc_or_line_geometry() {
        let dxf = "0\nSECTION\n2\nENTITIES\n0\nLWPOLYLINE\n8\n0\n90\n2\n70\n0\n10\n0\n20\n0\n42\n1.0\n10\n100\n20\n0\n42\n0.0\n0\nENDSEC\n0\nEOF\n";
        let result = import_dxf(dxf, "Bulge", None);
        assert!(result
            .document
            .entities
            .iter()
            .any(|e| matches!(e, Entity::Arc { radius, .. } if (*radius - 50.0).abs() < 0.01)));
        assert!(!result.report.warnings.is_empty());
    }

    #[test]
    fn insert_expands_block_definitions_with_scale_and_rotation() {
        let dxf = "0\nSECTION\n2\nBLOCKS\n0\nBLOCK\n2\nMYBLOCK\n10\n0\n20\n0\n30\n0\n0\nLINE\n8\n0\n10\n0\n20\n0\n11\n10\n21\n0\n0\nENDBLK\n0\nENDSEC\n0\nSECTION\n2\nENTITIES\n0\nINSERT\n2\nMYBLOCK\n10\n100\n20\n0\n41\n2.0\n42\n2.0\n50\n0\n0\nENDSEC\n0\nEOF\n";
        let result = import_dxf(dxf, "Insert", None);
        let lines: Vec<&Entity> = result
            .document
            .entities
            .iter()
            .filter(|e| matches!(e, Entity::Line { .. }))
            .collect();
        assert_eq!(lines.len(), 1);
        if let Entity::Line { start, end, .. } = lines[0] {
            assert!((start.x - 100.0).abs() < 1e-6);
            assert!((end.x - 120.0).abs() < 1e-6);
        }
    }

    #[test]
    fn mtext_rotation_is_radians_and_percent_codes_are_decoded() {
        let dxf = "0\nSECTION\n2\nENTITIES\n0\nMTEXT\n8\n0\n10\n0\n20\n0\n40\n10\n50\n1.5707963267948966\n1\n80%%d and %%c50\\Pnext\n0\nENDSEC\n0\nEOF\n";
        let result = import_dxf(dxf, "MText", None);
        let text = result
            .document
            .entities
            .iter()
            .find_map(|e| match e {
                Entity::Text {
                    content, rotation, ..
                } => Some((content.as_str(), *rotation)),
                _ => None,
            })
            .expect("text entity");
        assert_eq!(text.0, "80° and Ø50 next");
        assert!((text.1 - FRAC_PI_2).abs() < 1e-6);
    }

    #[test]
    fn unsupported_entities_are_reported_not_silently_dropped() {
        let dxf = "0\nSECTION\n2\nENTITIES\n0\nHATCH\n8\n0\n0\nDIMENSION\n8\n0\n0\n3DFACE\n8\n0\n0\nENDSEC\n0\nEOF\n";
        let result = import_dxf(dxf, "Unsupported", None);
        let skipped: HashMap<&str, usize> = result
            .report
            .skipped
            .iter()
            .map(|s| (s.entity_type.as_str(), s.count))
            .collect();
        assert_eq!(skipped.get("HATCH"), Some(&1));
        assert_eq!(skipped.get("DIMENSION"), Some(&1));
        assert_eq!(skipped.get("3DFACE"), Some(&1));
    }

    #[test]
    fn ellipse_and_spline_are_approximated_with_polylines() {
        let dxf = "0\nSECTION\n2\nENTITIES\n0\nELLIPSE\n8\n0\n10\n0\n20\n0\n11\n100\n21\n0\n40\n0.5\n0\nSPLINE\n8\n0\n71\n3\n10\n0\n20\n0\n10\n50\n20\n100\n10\n100\n20\n0\n10\n150\n20\n60\n0\nENDSEC\n0\nEOF\n";
        let result = import_dxf(dxf, "Curves", None);
        assert_eq!(result.document.entities.len(), 2);
        assert!(result
            .document
            .entities
            .iter()
            .all(|e| matches!(e, Entity::Polyline { points, .. } if points.len() > 2)));
    }

    #[test]
    fn lwpolyline_without_bulges_roundtrips_as_one_polyline_without_warning() {
        let mut doc = crate::dxf::tests::sample_document_for_test();
        doc.entities = vec![Entity::Polyline {
            id: "poly_round".to_string(),
            layer_id: doc.layers[0].id.clone(),
            color: None,
            line_weight: None,
            points: vec![
                Point { x: 0.0, y: 0.0 },
                Point { x: 12.0, y: 0.0 },
                Point { x: 12.0, y: 8.0 },
            ],
            closed: true,
        }];
        let dxf = document_to_dxf(&doc);
        let result = import_dxf(&dxf, "Polyline", None);
        assert!(result.report.warnings.is_empty());
        assert_eq!(result.document.entities.len(), 1);
        match &result.document.entities[0] {
            Entity::Polyline { points, closed, .. } => {
                assert_eq!(points.len(), 3);
                assert!(*closed);
            }
            other => panic!("expected polyline, got {other:?}"),
        }

        let lwpoly = "0\nSECTION\n2\nENTITIES\n0\nLWPOLYLINE\n8\n0\n90\n2\n70\n0\n10\n0\n20\n0\n10\n100\n20\n0\n0\nENDSEC\n0\nEOF\n";
        let result = import_dxf(lwpoly, "LwPolyline", None);
        assert!(result.report.warnings.is_empty());
        assert!(matches!(
            result.document.entities.as_slice(),
            [Entity::Polyline { .. }]
        ));
    }

    #[test]
    fn by_layer_aci_256_is_preserved_as_no_override() {
        let dxf = "0\nSECTION\n2\nENTITIES\n0\nLINE\n8\n0\n62\n256\n10\n0\n20\n0\n11\n10\n21\n0\n0\nLINE\n8\n0\n62\n10\n10\n0\n20\n0\n11\n10\n21\n0\n0\nENDSEC\n0\nEOF\n";
        let result = import_dxf(dxf, "Colors", None);
        assert_eq!(result.document.entities.len(), 2);
        match &result.document.entities[0] {
            Entity::Line { color, .. } => assert!(color.is_none()),
            other => panic!("expected line, got {other:?}"),
        }
        match &result.document.entities[1] {
            Entity::Line { color, .. } => assert_eq!(color.as_deref(), Some("#ff0000")),
            other => panic!("expected line, got {other:?}"),
        }
    }

    #[test]
    fn full_aci_palette_and_text_braces_and_layer_case_roundtrip() {
        let mut doc = crate::dxf::tests::sample_document_for_test();
        doc.layers.push(Layer {
            id: "layer_case".to_string(),
            name: "Walls-Case".to_string(),
            color: "#a50000".to_string(),
            visible: true,
            locked: true,
            description: None,
        });
        doc.entities = vec![
            Entity::Line {
                id: "line_color".to_string(),
                layer_id: "layer_case".to_string(),
                color: Some("#008000".to_string()),
                line_weight: None,
                start: Point { x: 0.0, y: 0.0 },
                end: Point { x: 10.0, y: 0.0 },
            },
            Entity::Text {
                id: "text_braces".to_string(),
                layer_id: "layer_case".to_string(),
                color: None,
                line_weight: None,
                position: Point { x: 0.0, y: 5.0 },
                content: "Keep {braces} text".to_string(),
                height: 10.0,
                rotation: 0.0,
            },
        ];
        let dxf = document_to_dxf(&doc);
        assert!(dxf.contains("2\nWalls-Case"));
        assert!(!dxf.contains("WALLS-CASE"));
        assert!(dxf.contains("Keep {braces} text"));
        let result = import_dxf(&dxf, "Roundtrip", None);
        assert!(result
            .document
            .layers
            .iter()
            .any(|l| l.name == "Walls-Case"));
        let imported_layer = result
            .document
            .layers
            .iter()
            .find(|l| l.name == "Walls-Case")
            .unwrap();
        assert!(imported_layer.locked);
        assert!(result.document.entities.iter().any(|entity| matches!(
            entity,
            Entity::Text { content, .. } if content == "Keep {braces} text"
        )));
    }

    #[test]
    fn mirrored_block_arc_flips_start_angle_and_sweep() {
        let dxf = "0\nSECTION\n2\nBLOCKS\n0\nBLOCK\n2\nMIRRORED\n10\n0\n20\n0\n30\n0\n0\nARC\n8\n0\n10\n10\n20\n0\n40\n5\n50\n0\n51\n90\n0\nENDBLK\n0\nENDSEC\n0\nSECTION\n2\nENTITIES\n0\nINSERT\n2\nMIRRORED\n10\n0\n20\n0\n41\n-1.0\n42\n1.0\n50\n0\n0\nENDSEC\n0\nEOF\n";
        let result = import_dxf(dxf, "Mirror", None);
        let arc = result
            .document
            .entities
            .iter()
            .find_map(|entity| match entity {
                Entity::Arc {
                    center,
                    start_angle,
                    sweep_angle,
                    ..
                } => Some((*center, *start_angle, *sweep_angle)),
                _ => None,
            })
            .expect("arc");
        // Mirror across local X: center (10,0) -> (-10,0), start 0deg -> 180deg,
        // CCW quarter sweep becomes a clockwise quarter sweep.
        assert!((arc.0.x + 10.0).abs() < 1e-6);
        assert!((arc.0.y).abs() < 1e-6);
        assert!((arc.1 - std::f64::consts::PI).abs() < 1e-6);
        assert!((arc.2 + std::f64::consts::FRAC_PI_2).abs() < 1e-6);
    }

    #[test]
    fn units_roundtrip_through_insunits() {
        for (unit, code) in [("in", 1), ("ft", 2), ("mm", 4), ("cm", 5), ("m", 6)] {
            let mut doc = crate::dxf::tests::sample_document_for_test();
            doc.units = unit.to_string();
            doc.settings.units = unit.to_string();
            let dxf = document_to_dxf(&doc);
            assert!(dxf.contains(&format!("9\n$INSUNITS\n70\n{code}\n")));
            let result = import_dxf(&dxf, "Units", None);
            assert_eq!(result.document.units, unit);
            assert_eq!(result.document.settings.units, unit);
        }
    }

    #[test]
    fn locked_layer_exports_flag_four_not_frozen() {
        let mut doc = crate::dxf::tests::sample_document_for_test();
        doc.layers[0].locked = true;
        let dxf = document_to_dxf(&doc);
        let pairs: Vec<&str> = dxf.lines().collect();
        let layer_index = pairs
            .windows(2)
            .position(|w| w[0] == "0" && w[1] == "LAYER")
            .expect("layer record");
        let tail = &pairs[layer_index..layer_index + 20];
        let pos = tail.windows(2).position(|w| w[0] == "70").expect("flag");
        assert_eq!(tail[pos + 1], "4");
    }

    #[test]
    fn whole_document_roundtrip_preserves_supported_content() {
        use crate::model::DocumentSettings;
        use std::collections::HashMap;

        let layer0 = "layer_0".to_string();
        let layer_case = "layer_case".to_string();
        let layer_off = "layer_off".to_string();
        let doc = CadDocument {
            id: "doc_roundtrip".to_string(),
            name: "Roundtrip".to_string(),
            format: crate::model::FORMAT.to_string(),
            version: crate::model::FORMAT_VERSION,
            units: "cm".to_string(),
            created_at: "2026-01-01T00:00:00.000Z".to_string(),
            modified_at: "2026-01-01T00:00:00.000Z".to_string(),
            layers: vec![
                Layer {
                    id: layer0.clone(),
                    name: "0".to_string(),
                    color: "#ffffff".to_string(),
                    visible: true,
                    locked: false,
                    description: None,
                },
                Layer {
                    id: layer_case.clone(),
                    name: "Walls-Case".to_string(),
                    color: "#a50000".to_string(),
                    visible: true,
                    locked: true,
                    description: None,
                },
                Layer {
                    id: layer_off.clone(),
                    name: "Mechanical".to_string(),
                    color: "#00ff00".to_string(),
                    visible: false,
                    locked: false,
                    description: None,
                },
            ],
            entities: vec![
                Entity::Line {
                    id: "line_1".to_string(),
                    layer_id: layer_case.clone(),
                    color: Some("#ff0000".to_string()),
                    line_weight: None,
                    start: Point { x: -5.0, y: 2.5 },
                    end: Point { x: 42.0, y: 17.25 },
                },
                Entity::Polyline {
                    id: "poly_1".to_string(),
                    layer_id: layer0.clone(),
                    color: None,
                    line_weight: None,
                    points: vec![
                        Point { x: 0.0, y: 0.0 },
                        Point { x: 10.0, y: 0.0 },
                        Point { x: 10.0, y: 8.0 },
                    ],
                    closed: false,
                },
                Entity::Circle {
                    id: "circle_1".to_string(),
                    layer_id: layer_off.clone(),
                    color: Some("#0000ff".to_string()),
                    line_weight: None,
                    center: Point { x: 12.0, y: -4.0 },
                    radius: 7.5,
                },
                Entity::Arc {
                    id: "arc_1".to_string(),
                    layer_id: layer_case.clone(),
                    color: None,
                    line_weight: None,
                    center: Point { x: 20.0, y: 30.0 },
                    radius: 9.0,
                    start_angle: 0.5,
                    sweep_angle: 1.25,
                },
                Entity::Text {
                    id: "text_1".to_string(),
                    layer_id: layer_case.clone(),
                    color: None,
                    line_weight: None,
                    position: Point { x: 3.0, y: 4.0 },
                    content: "Keep {braces} and Case".to_string(),
                    height: 12.5,
                    rotation: 0.5,
                },
            ],
            settings: DocumentSettings {
                units: "cm".to_string(),
                text_height: 12.5,
                ..default_settings()
            },
            metadata: HashMap::new(),
        };

        let dxf = document_to_dxf(&doc);
        let result = import_dxf(&dxf, "Roundtrip", None);
        assert!(
            result.report.warnings.is_empty(),
            "{:?}",
            result.report.warnings
        );
        let imported = result.document;

        assert_eq!(imported.units, "cm");
        assert_eq!(imported.settings.units, "cm");
        assert_eq!(imported.layers.len(), 3);
        let walls = imported
            .layers
            .iter()
            .find(|layer| layer.name == "Walls-Case")
            .expect("case-preserved layer");
        assert!(walls.locked);
        assert!(walls.visible);
        assert_eq!(walls.color.to_lowercase(), "#a50000");
        let mechanical = imported
            .layers
            .iter()
            .find(|layer| layer.name == "Mechanical")
            .expect("hidden layer");
        assert!(!mechanical.visible);
        assert_eq!(mechanical.color.to_lowercase(), "#00ff00");

        assert_eq!(imported.entities.len(), 5);
        let line = imported
            .entities
            .iter()
            .find_map(|entity| match entity {
                Entity::Line {
                    start, end, color, ..
                } => Some((*start, *end, color.clone())),
                _ => None,
            })
            .expect("line");
        assert_eq!(line.2.as_deref(), Some("#ff0000"));
        assert!((line.0.x + 5.0).abs() < 1e-6 && (line.1.y - 17.25).abs() < 1e-6);

        let poly = imported
            .entities
            .iter()
            .find_map(|entity| match entity {
                Entity::Polyline {
                    points,
                    closed,
                    color,
                    ..
                } => Some((points.clone(), *closed, color.clone())),
                _ => None,
            })
            .expect("polyline");
        assert!(!poly.1);
        assert!(poly.2.is_none(), "by-layer color must round-trip as None");
        assert_eq!(poly.0.len(), 3);
        assert!((poly.0[2].x - 10.0).abs() < 1e-6 && (poly.0[2].y - 8.0).abs() < 1e-6);

        let circle = imported
            .entities
            .iter()
            .find_map(|entity| match entity {
                Entity::Circle {
                    center,
                    radius,
                    color,
                    ..
                } => Some((*center, *radius, color.clone())),
                _ => None,
            })
            .expect("circle");
        assert_eq!(circle.2.as_deref(), Some("#0000ff"));
        assert!((circle.0.x - 12.0).abs() < 1e-6 && (circle.1 - 7.5).abs() < 1e-6);

        let arc = imported
            .entities
            .iter()
            .find_map(|entity| match entity {
                Entity::Arc {
                    center,
                    radius,
                    start_angle,
                    sweep_angle,
                    ..
                } => Some((*center, *radius, *start_angle, *sweep_angle)),
                _ => None,
            })
            .expect("arc");
        assert!((arc.0.x - 20.0).abs() < 1e-6 && (arc.1 - 9.0).abs() < 1e-6);
        assert!((arc.2 - 0.5).abs() < 1e-6);
        assert!((arc.3 - 1.25).abs() < 1e-6);

        let text = imported
            .entities
            .iter()
            .find_map(|entity| match entity {
                Entity::Text {
                    content,
                    height,
                    rotation,
                    ..
                } => Some((content.clone(), *height, *rotation)),
                _ => None,
            })
            .expect("text");
        assert_eq!(text.0, "Keep {braces} and Case");
        assert!((text.1 - 12.5).abs() < 1e-6);
        assert!((text.2 - 0.5).abs() < 1e-6);
    }
}
