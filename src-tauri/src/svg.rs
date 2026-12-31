use crate::geometry::{arc_points, dimension_geometry, Bounds};
use crate::model::{parse_hex_color, CadDocument, Entity};
use std::collections::{HashMap, HashSet};

fn fmt(value: f64) -> String {
    if !value.is_finite() || value.abs() < 0.0000005 {
        "0".to_string()
    } else {
        format!("{value:.3}")
    }
}

fn xml_escape(value: &str) -> String {
    let mut out = String::with_capacity(value.len());
    for character in value.chars() {
        let code = character as u32;
        if !(code == 0x9
            || code == 0xA
            || code == 0xD
            || (0x20..=0xD7FF).contains(&code)
            || (0xE000..=0xFFFD).contains(&code)
            || (0x10000..=0x10FFFF).contains(&code))
        {
            continue;
        }
        match character {
            '&' => out.push_str("&amp;"),
            '<' => out.push_str("&lt;"),
            '>' => out.push_str("&gt;"),
            '"' => out.push_str("&quot;"),
            '\'' => out.push_str("&apos;"),
            _ => out.push(character),
        }
    }
    out
}

/// The UI uses dark-theme layer colors. For paper/SVG output, light colors are
/// darkened so the drawing remains legible on a white background.
fn plot_color(hex: &str) -> String {
    let (r, g, b) = parse_hex_color(hex).unwrap_or((120, 140, 160));
    let luminance = 0.2126 * r as f64 + 0.7152 * g as f64 + 0.0722 * b as f64;
    let factor = if luminance > 185.0 {
        0.24
    } else if luminance > 140.0 {
        0.58
    } else {
        1.0
    };
    if factor >= 1.0 {
        format!("#{r:02x}{g:02x}{b:02x}")
    } else {
        let darken = |channel: u8| ((channel as f64 * factor).round() as u8).min(90);
        format!("#{:02x}{:02x}{:02x}", darken(r), darken(g), darken(b))
    }
}

fn entity_color(entity: &Entity, layer_colors: &HashMap<&str, &str>) -> String {
    if let Some(color) = entity.color() {
        return plot_color(color);
    }
    let color = layer_colors
        .get(entity.layer_id())
        .copied()
        .unwrap_or("#1f2937");
    plot_color(color)
}

fn draw_arrow(svg: &mut String, tip: (f64, f64), direction: (f64, f64), size: f64, color: &str) {
    let (tx, ty) = tip;
    let (ux, uy) = direction;
    let (px, py) = (-uy, ux);
    let bx = tx + ux * size;
    let by = ty + uy * size;
    let width = size * 0.32;
    let p1 = (tx, ty);
    let p2 = (bx + px * width, by + py * width);
    let p3 = (bx - px * width, by - py * width);
    svg.push_str(&format!(
        r#"<polygon points="{},{} {},{} {},{}" fill="{color}" stroke="none"/>"#,
        fmt(p1.0),
        fmt(p1.1),
        fmt(p2.0),
        fmt(p2.1),
        fmt(p3.0),
        fmt(p3.1),
    ));
}

pub fn document_to_svg(document: &CadDocument) -> String {
    let layer_colors: HashMap<&str, &str> = document
        .layers
        .iter()
        .map(|layer| (layer.id.as_str(), layer.color.as_str()))
        .collect();
    let visible_ids: HashSet<&str> = document
        .layers
        .iter()
        .filter(|layer| layer.visible)
        .map(|layer| layer.id.as_str())
        .collect();
    let visible_entities: Vec<&Entity> = document
        .entities
        .iter()
        .filter(|entity| visible_ids.contains(entity.layer_id()))
        .collect();

    let text_height = document.settings.text_height.max(0.1);
    let mut bounds: Option<Bounds> = None;
    for entity in &visible_entities {
        if let Some(entity_bounds) =
            crate::geometry::entity_bounds_with_text_height(entity, text_height)
        {
            match bounds.as_mut() {
                Some(existing) => {
                    existing.min_x = existing.min_x.min(entity_bounds.min_x);
                    existing.min_y = existing.min_y.min(entity_bounds.min_y);
                    existing.max_x = existing.max_x.max(entity_bounds.max_x);
                    existing.max_y = existing.max_y.max(entity_bounds.max_y);
                }
                None => bounds = Some(entity_bounds),
            }
        }
    }
    let bounds = bounds.unwrap_or(Bounds {
        min_x: 0.0,
        min_y: 0.0,
        max_x: 420.0,
        max_y: 297.0,
    });
    let margin = 24.0_f64.max(text_height);
    let view_x = bounds.min_x - margin;
    let view_y = bounds.min_y - margin;
    let view_width = (bounds.width() + margin * 2.0).max(1.0);
    let view_height = (bounds.height() + margin * 2.0).max(1.0);
    // CAD Y-up -> SVG Y-down: world y maps to (min_y + max_y - y).
    let baseline = bounds.min_y + bounds.max_y;
    let stroke_width = (view_width.max(view_height) * 0.0017).clamp(0.22, 2.2);

    let mut svg = String::with_capacity(32 * 1024);
    svg.push_str(r#"<?xml version="1.0" encoding="UTF-8" standalone="no"?>"#);
    svg.push('\n');
    svg.push_str(&format!(
        r#"<svg xmlns="http://www.w3.org/2000/svg" viewBox="{} {} {} {}" width="100%" height="100%" role="img" aria-label="OpenCAD drawing">"#,
        fmt(view_x),
        fmt(view_y),
        fmt(view_width),
        fmt(view_height)
    ));
    svg.push_str("<title>");
    svg.push_str(&xml_escape(&document.name));
    svg.push_str("</title>");
    svg.push_str(&format!(
        r#"<rect x="{}" y="{}" width="{}" height="{}" fill="white"/>"#,
        fmt(view_x),
        fmt(view_y),
        fmt(view_width),
        fmt(view_height)
    ));

    // Model-space geometry. The group flips CAD's Y-up coordinates to SVG Y-down.
    svg.push_str(&format!(
        r#"<g transform="translate(0 {}) scale(1 -1)" fill="none" stroke-linecap="round" stroke-linejoin="round" stroke-width="{}">"#,
        fmt(baseline),
        fmt(stroke_width)
    ));

    for entity in &visible_entities {
        let color = entity_color(entity, &layer_colors);
        match entity {
            Entity::Line { start, end, .. } => {
                svg.push_str(&format!(
                    r#"<line x1="{}" y1="{}" x2="{}" y2="{}" stroke="{}"/>"#,
                    fmt(start.x),
                    fmt(start.y),
                    fmt(end.x),
                    fmt(end.y),
                    color
                ));
            }
            Entity::Polyline { points, closed, .. } => {
                if points.len() < 2 {
                    continue;
                }
                let points_value = points
                    .iter()
                    .map(|point| format!("{},{}", fmt(point.x), fmt(point.y)))
                    .collect::<Vec<_>>()
                    .join(" ");
                let tag = if *closed { "polygon" } else { "polyline" };
                svg.push_str(&format!(
                    r#"<{tag} points="{points_value}" stroke="{color}"/>"#
                ));
            }
            Entity::Circle { center, radius, .. } => {
                svg.push_str(&format!(
                    r#"<circle cx="{}" cy="{}" r="{}" stroke="{}"/>"#,
                    fmt(center.x),
                    fmt(center.y),
                    fmt(*radius),
                    color
                ));
            }
            Entity::Arc {
                center,
                radius,
                start_angle,
                sweep_angle,
                ..
            } => {
                let points = arc_points(center, *radius, *start_angle, *sweep_angle, 96);
                let points_value = points
                    .iter()
                    .map(|point| format!("{},{}", fmt(point.x), fmt(point.y)))
                    .collect::<Vec<_>>()
                    .join(" ");
                svg.push_str(&format!(
                    r#"<polyline points="{points_value}" stroke="{color}"/>"#
                ));
            }
            Entity::Dimension {
                start,
                end,
                dim_line,
                text,
                ..
            } => {
                let dim = dimension_geometry(start, end, dim_line, text.as_deref());
                for (a, b) in [(start, &dim.d1), (end, &dim.d2), (&dim.d1, &dim.d2)] {
                    svg.push_str(&format!(
                        r#"<line x1="{}" y1="{}" x2="{}" y2="{}" stroke="{}"/>"#,
                        fmt(a.x),
                        fmt(a.y),
                        fmt(b.x),
                        fmt(b.y),
                        color
                    ));
                }
                let dx = dim.d2.x - dim.d1.x;
                let dy = dim.d2.y - dim.d1.y;
                let length = dx.hypot(dy);
                if length > 1e-9 {
                    let (ux, uy) = (dx / length, dy / length);
                    let size = text_height * 0.7;
                    draw_arrow(&mut svg, (dim.d1.x, dim.d1.y), (ux, uy), size, &color);
                    draw_arrow(&mut svg, (dim.d2.x, dim.d2.y), (-ux, -uy), size, &color);
                }
            }
            Entity::Text { .. } => {
                // Text is emitted outside the Y-flip group so glyphs are not mirrored.
            }
        }
    }
    svg.push_str("</g>");

    for entity in &visible_entities {
        if let Entity::Text {
            position,
            content,
            height,
            rotation,
            ..
        } = entity
        {
            let color = entity_color(entity, &layer_colors);
            let screen_y = baseline - position.y;
            let rotation_degrees = -rotation.to_degrees();
            svg.push_str(&format!(
                r#"<text x="{}" y="{}" font-family="Segoe UI, Inter, Arial, sans-serif" font-size="{}" fill="{}" transform="rotate({} {} {})">{}</text>"#,
                fmt(position.x),
                fmt(screen_y),
                fmt(*height),
                color,
                fmt(rotation_degrees),
                fmt(position.x),
                fmt(screen_y),
                xml_escape(content)
            ));
        }
    }

    for entity in &visible_entities {
        if let Entity::Dimension {
            start,
            end,
            dim_line,
            text,
            ..
        } = entity
        {
            let dim = dimension_geometry(start, end, dim_line, text.as_deref());
            let color = entity_color(entity, &layer_colors);
            let screen_x = dim.mid.x;
            let screen_y = baseline - (dim.mid.y + text_height * 0.3);
            let angle = (dim.d2.y - dim.d1.y)
                .atan2(dim.d2.x - dim.d1.x)
                .to_degrees();
            let mut rotation = -angle;
            if rotation > 90.0 {
                rotation -= 180.0;
            } else if rotation < -90.0 {
                rotation += 180.0;
            }
            svg.push_str(&format!(
                r#"<text x="{}" y="{}" font-family="Segoe UI, Inter, Arial, sans-serif" font-size="{}" fill="{}" text-anchor="middle" transform="rotate({} {} {})">{}</text>"#,
                fmt(screen_x),
                fmt(screen_y),
                fmt(text_height),
                color,
                fmt(rotation),
                fmt(screen_x),
                fmt(screen_y),
                xml_escape(&dim.label)
            ));
        }
    }

    svg.push_str("</svg>");
    svg
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::model::{
        default_settings, DocumentSettings, Layer, Point, DEFAULT_COLOR, FORMAT, FORMAT_VERSION,
    };
    use std::collections::HashMap;

    fn test_document(entities: Vec<Entity>, layers: Vec<Layer>) -> CadDocument {
        CadDocument {
            id: "doc_test".to_string(),
            name: "Test <Drawing>".to_string(),
            format: FORMAT.to_string(),
            version: FORMAT_VERSION,
            units: "mm".to_string(),
            created_at: "2026-01-01T00:00:00.000Z".to_string(),
            modified_at: "2026-01-01T00:00:00.000Z".to_string(),
            layers,
            entities,
            settings: DocumentSettings {
                text_height: 10.0,
                ..default_settings()
            },
            metadata: HashMap::new(),
        }
    }

    fn layer(id: &str, name: &str, color: &str, visible: bool) -> Layer {
        Layer {
            id: id.to_string(),
            name: name.to_string(),
            color: color.to_string(),
            visible,
            locked: false,
            description: None,
        }
    }

    #[test]
    fn far_from_origin_and_negative_coordinates_fall_inside_viewbox() {
        let doc = test_document(
            vec![
                Entity::Line {
                    id: "l1".to_string(),
                    layer_id: "layer_0".to_string(),
                    color: None,
                    line_weight: None,
                    start: Point {
                        x: 1000.0,
                        y: 1000.0,
                    },
                    end: Point {
                        x: 1100.0,
                        y: 1120.0,
                    },
                },
                Entity::Text {
                    id: "t1".to_string(),
                    layer_id: "layer_0".to_string(),
                    color: None,
                    line_weight: None,
                    position: Point {
                        x: -5000.0,
                        y: -3200.0,
                    },
                    content: "negative".to_string(),
                    height: 18.0,
                    rotation: 0.0,
                },
            ],
            vec![layer("layer_0", "0", DEFAULT_COLOR, true)],
        );
        let svg = document_to_svg(&doc);
        let view: Vec<f64> = svg
            .split("viewBox=\"")
            .nth(1)
            .unwrap()
            .split('"')
            .next()
            .unwrap()
            .split_whitespace()
            .map(|v| v.parse().unwrap())
            .collect();
        let (vx, vy, vw, vh) = (view[0], view[1], view[2], view[3]);
        assert!(vx < -5000.0 && vy < -3200.0);
        assert!(vx + vw > 1100.0 && vy + vh > 1120.0);
        // Geometry group uses baseline = min_y + max_y, not view_y + view_height.
        assert!(svg.contains("transform=\"translate(0 "));
    }

    #[test]
    fn hidden_layers_are_excluded_from_output_and_bounds() {
        let doc = test_document(
            vec![
                Entity::Line {
                    id: "visible".to_string(),
                    layer_id: "layer_0".to_string(),
                    color: None,
                    line_weight: None,
                    start: Point { x: 0.0, y: 0.0 },
                    end: Point { x: 100.0, y: 100.0 },
                },
                Entity::Line {
                    id: "hidden".to_string(),
                    layer_id: "hidden_layer".to_string(),
                    color: None,
                    line_weight: None,
                    start: Point {
                        x: 9000.0,
                        y: 9000.0,
                    },
                    end: Point {
                        x: 9100.0,
                        y: 9100.0,
                    },
                },
            ],
            vec![
                layer("layer_0", "0", DEFAULT_COLOR, true),
                layer("hidden_layer", "Hidden", DEFAULT_COLOR, false),
            ],
        );
        let svg = document_to_svg(&doc);
        assert!(!svg.contains("9000"));
        let view: Vec<f64> = svg
            .split("viewBox=\"")
            .nth(1)
            .unwrap()
            .split('"')
            .next()
            .unwrap()
            .split_whitespace()
            .map(|v| v.parse().unwrap())
            .collect();
        assert!((view[0] + 24.0).abs() < 1e-6, "min_x {}", view[0]);
        assert!((view[1] + 24.0).abs() < 1e-6, "min_y {}", view[1]);
        assert!((view[2] - 148.0).abs() < 1e-6, "width {}", view[2]);
        assert!((view[3] - 148.0).abs() < 1e-6, "height {}", view[3]);
    }

    #[test]
    fn malicious_color_and_text_cannot_break_svg() {
        let doc = test_document(
            vec![Entity::Text {
                id: "t1".to_string(),
                layer_id: "layer_0".to_string(),
                color: Some("#fff\" onload=\"alert(1)".to_string()),
                line_weight: None,
                position: Point { x: 0.0, y: 0.0 },
                content: "<script>alert(1)</script>".to_string(),
                height: 10.0,
                rotation: 0.0,
            }],
            vec![layer("layer_0", "0", "#000\" onclick=\"evil()", true)],
        );
        let svg = document_to_svg(&doc);
        assert!(!svg.contains("<script>"));
        assert!(!svg.contains("onload="));
        assert!(!svg.contains("onclick="));
        assert!(svg.contains("&lt;script&gt;"));
    }
}
