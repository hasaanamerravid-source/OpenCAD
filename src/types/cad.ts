export type ID = string;

export interface Point {
  x: number;
  y: number;
}

export type EntityType = "line" | "polyline" | "circle" | "arc" | "text" | "dimension";

export interface EntityBase {
  id: ID;
  layerId: ID;
  /** Optional per-entity color. When null/undefined the layer color is used. */
  color?: string | null;
  /** Plot line weight in millimetres. Screen rendering uses a readable minimum. */
  lineWeight?: number;
}

export interface LineEntity extends EntityBase {
  type: "line";
  start: Point;
  end: Point;
}

export interface PolylineEntity extends EntityBase {
  type: "polyline";
  points: Point[];
  closed: boolean;
}

export interface CircleEntity extends EntityBase {
  type: "circle";
  center: Point;
  radius: number;
}

export interface ArcEntity extends EntityBase {
  type: "arc";
  center: Point;
  radius: number;
  /** Start angle in radians, measured counter-clockwise from +X. */
  startAngle: number;
  /** Signed sweep in radians. Positive is CCW, negative is CW. */
  sweepAngle: number;
}

export interface TextEntity extends EntityBase {
  type: "text";
  position: Point;
  content: string;
  height: number;
  rotation: number;
}

export interface DimensionEntity extends EntityBase {
  type: "dimension";
  start: Point;
  end: Point;
  /** Point indicating the offset side and distance of the dimension line. */
  dimLine: Point;
  /** Optional text override; when null the measured distance is displayed. */
  text?: string | null;
}

export type Entity =
  | LineEntity
  | PolylineEntity
  | CircleEntity
  | ArcEntity
  | TextEntity
  | DimensionEntity;

export interface Layer {
  id: ID;
  name: string;
  color: string;
  visible: boolean;
  locked: boolean;
  description?: string;
}

export interface DocumentSettings {
  units: "mm" | "cm" | "m" | "in" | "ft";
  gridEnabled: boolean;
  gridSpacing: number;
  snapEnabled: boolean;
  snapSpacing: number;
  objectSnapEnabled: boolean;
  orthoEnabled: boolean;
  polarEnabled: boolean;
  showLineWeights: boolean;
  /** World-space height used for dimension text by canvas, bounds, hit test and exports. */
  textHeight: number;
}

export interface CadDocument {
  id: ID;
  name: string;
  format: "opencad-json";
  version: 1;
  units: DocumentSettings["units"];
  createdAt: string;
  modifiedAt: string;
  layers: Layer[];
  entities: Entity[];
  settings: DocumentSettings;
  metadata: Record<string, string>;
}

export type ToolId =
  | "select"
  | "pan"
  | "line"
  | "polyline"
  | "rectangle"
  | "circle"
  | "arc"
  | "text"
  | "dimension"
  | "erase";

export interface Viewport {
  /** Screen pixels per drawing unit. */
  scale: number;
  /** World coordinate at the center of the canvas. */
  center: Point;
}

export interface Bounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export type SnapKind =
  | "grid"
  | "endpoint"
  | "midpoint"
  | "center"
  | "quadrant"
  | "intersection"
  | "none";

export interface SnapResult {
  point: Point;
  kind: SnapKind;
  entityId?: ID;
}

export interface DraftState {
  tool: ToolId;
  points: Point[];
  cursor: Point;
}

export interface ChatMessage {
  id: ID;
  kind: "info" | "success" | "error" | "command" | "warning";
  text: string;
  time: number;
}

export interface FileResult {
  path: string;
}

export interface ImportReport {
  skipped: Array<{ entityType: string; count: number }>;
  warnings: string[];
}

export interface OpenFileResult extends FileResult {
  document: CadDocument;
  importReport?: ImportReport | null;
}

export interface SaveFileResult extends FileResult {}

declare global {
  const __APP_VERSION__: string;
}
