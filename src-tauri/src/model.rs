use serde::{Deserialize, Serialize};
use std::collections::HashMap;

pub const FORMAT: &str = "opencad-json";
pub const FORMAT_VERSION: u32 = 1;

#[derive(Debug, Clone, Serialize, Deserialize)]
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
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AppInfo {
    pub name: String,
    pub version: String,
    pub platform: String,
    pub arch: String,
}
