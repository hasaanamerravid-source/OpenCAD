use crate::model::{Entity, Point};

#[derive(Debug, Clone, Copy)]
pub struct Bounds {
    pub min_x: f64,
    pub min_y: f64,
    pub max_x: f64,
    pub max_y: f64,
}

impl Bounds {
    pub fn new(x: f64, y: f64) -> Self {
        Self {
            min_x: x,
            min_y: y,
            max_x: x,
            max_y: y,
        }
    }

    pub fn include_point(&mut self, p: &Point) {
        self.min_x = self.min_x.min(p.x);
        self.min_y = self.min_y.min(p.y);
        self.max_x = self.max_x.max(p.x);
        self.max_y = self.max_y.max(p.y);
    }

    pub fn width(&self) -> f64 {
        (self.max_x - self.min_x).abs().max(1.0)
    }

    pub fn height(&self) -> f64 {
        (self.max_y - self.min_y).abs().max(1.0)
    }
}

pub fn arc_points(
    center: &Point,
    radius: f64,
    start_angle: f64,
    sweep_angle: f64,
    segments: usize,
) -> Vec<Point> {
    let steps = segments.clamp(8, 256);
    let mut points = Vec::with_capacity(steps + 1);
    for i in 0..=steps {
        let t = i as f64 / steps as f64;
        let angle = start_angle + sweep_angle * t;
        points.push(Point {
            x: center.x + angle.cos() * radius,
            y: center.y + angle.sin() * radius,
        });
    }
    points
}

pub fn entity_bounds(entity: &Entity) -> Option<Bounds> {
    let mut bounds: Option<Bounds> = None;
    let include = |bounds: &mut Option<Bounds>, p: &Point| match bounds.as_mut() {
        Some(existing) => existing.include_point(p),
        None => *bounds = Some(Bounds::new(p.x, p.y)),
    };

    match entity {
        Entity::Line { start, end, .. } => {
            include(&mut bounds, start);
            include(&mut bounds, end);
        }
        Entity::Polyline { points, .. } => {
            for point in points {
                include(&mut bounds, point);
            }
        }
        Entity::Circle { center, radius, .. } => {
            return Some(Bounds {
                min_x: center.x - radius,
                min_y: center.y - radius,
                max_x: center.x + radius,
                max_y: center.y + radius,
            });
        }
        Entity::Arc {
            center,
            radius,
            start_angle,
            sweep_angle,
            ..
        } => {
            for point in arc_points(center, *radius, *start_angle, *sweep_angle, 72) {
                include(&mut bounds, &point);
            }
        }
        Entity::Text {
            position,
            content,
            height,
            rotation,
            ..
        } => {
            let width = content.chars().count().max(1) as f64 * height * 0.58;
            let text_height = height * 1.25;
            let cos = rotation.cos();
            let sin = rotation.sin();
            for (lx, ly) in [
                (0.0, 0.0),
                (width, 0.0),
                (width, text_height),
                (0.0, text_height),
            ] {
                let point = Point {
                    x: position.x + lx * cos - ly * sin,
                    y: position.y + lx * sin + ly * cos,
                };
                include(&mut bounds, &point);
            }
        }
    }

    bounds
}

pub fn document_bounds(entities: &[Entity]) -> Option<Bounds> {
    let mut result: Option<Bounds> = None;
    for entity in entities {
        let Some(entity_bounds) = entity_bounds(entity) else {
            continue;
        };
        match result.as_mut() {
            Some(existing) => {
                existing.min_x = existing.min_x.min(entity_bounds.min_x);
                existing.min_y = existing.min_y.min(entity_bounds.min_y);
                existing.max_x = existing.max_x.max(entity_bounds.max_x);
                existing.max_y = existing.max_y.max(entity_bounds.max_y);
            }
            None => result = Some(entity_bounds),
        }
    }
    result
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn circle_bounds_include_radius() {
        let circle = Entity::Circle {
            id: "c".to_string(),
            layer_id: "0".to_string(),
            color: None,
            line_weight: None,
            center: Point { x: 10.0, y: 20.0 },
            radius: 5.0,
        };
        let bounds = entity_bounds(&circle).expect("circle bounds");
        assert_eq!(bounds.min_x, 5.0);
        assert_eq!(bounds.max_x, 15.0);
        assert_eq!(bounds.min_y, 15.0);
        assert_eq!(bounds.max_y, 25.0);
    }

    #[test]
    fn arc_sampling_respects_sweep_direction() {
        let points = arc_points(
            &Point { x: 0.0, y: 0.0 },
            10.0,
            0.0,
            std::f64::consts::FRAC_PI_2,
            16,
        );
        assert_eq!(points.len(), 17);
        let last = points.last().expect("last arc point");
        assert!((last.x - 0.0).abs() < 1e-9);
        assert!((last.y - 10.0).abs() < 1e-9);
    }
}
