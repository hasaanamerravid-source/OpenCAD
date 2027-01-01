import type {
  ArcEntity,
  Bounds,
  CircleEntity,
  DimensionEntity,
  Entity,
  LineEntity,
  Point,
  PolylineEntity,
  TextEntity,
} from "../types/cad";

export const EPSILON = 1e-9;

export function uid(prefix = "id"): string {
  const random =
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID()
      : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  return `${prefix}_${random}`;
}

export function point(x = 0, y = 0): Point {
  return { x, y };
}

export function clonePoint(p: Point): Point {
  return { x: p.x, y: p.y };
}

export function distance(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

export function midpoint(a: Point, b: Point): Point {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}

export function add(a: Point, b: Point): Point {
  return { x: a.x + b.x, y: a.y + b.y };
}

export function sub(a: Point, b: Point): Point {
  return { x: a.x - b.x, y: a.y - b.y };
}

export function scalePoint(p: Point, s: number): Point {
  return { x: p.x * s, y: p.y * s };
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function normalizeAngle(angle: number): number {
  const tau = Math.PI * 2;
  return ((angle % tau) + tau) % tau;
}

export function radiansToDegrees(radians: number): number {
  return (radians * 180) / Math.PI;
}

export function degreesToRadians(degrees: number): number {
  return (degrees * Math.PI) / 180;
}

export function formatNumber(value: number | null | undefined, digits = 3): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "";
  if (Math.abs(value) < 1e-10) value = 0;
  const rounded = Number(value.toFixed(digits));
  return String(rounded);
}

const DECIMAL_NUMBER = /^[-+]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][-+]?\d+)?$/;

/** Parses a single decimal number. Commas are ambiguous (thousands vs. coordinate separator) and are rejected. */
export function parseNumber(text: string): number | null {
  const normalized = text.trim();
  if (!normalized || normalized.includes(",") || !DECIMAL_NUMBER.test(normalized)) {
    return null;
  }
  const value = Number(normalized);
  return Number.isFinite(value) ? value : null;
}

export type CoordinateKind = "cartesian" | "polar" | "distance";

export interface CoordinateParseResult {
  point: Point;
  /** True for @relative coordinates and bare direct distances. */
  relative: boolean;
  kind: CoordinateKind;
}

/**
 * Parses CAD coordinate entry:
 * - `x,y` (or `x y`): absolute cartesian
 * - `@dx,dy` (or `@dx dy`): relative cartesian from `reference`
 * - `d<a`: absolute polar from the origin
 * - `@d<a`: relative polar from `reference`
 * - bare `d`: direct distance from `reference` toward `cursor` (or +X when no direction)
 */
export function parseCoordinateInput(
  input: string,
  reference: Point = { x: 0, y: 0 },
  cursor?: Point | null,
): CoordinateParseResult | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  const relative = trimmed.startsWith("@");
  const body = (relative ? trimmed.slice(1) : trimmed).trim();
  if (!body) return null;

  const polarMatch = body.match(
    /^([-+]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][-+]?\d+)?)\s*<\s*([-+]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][-+]?\d+)?)$/,
  );
  if (polarMatch) {
    const radius = Number(polarMatch[1]);
    const angle = degreesToRadians(Number(polarMatch[2]));
    const origin = relative ? reference : { x: 0, y: 0 };
    return {
      point: {
        x: origin.x + Math.cos(angle) * radius,
        y: origin.y + Math.sin(angle) * radius,
      },
      relative,
      kind: "polar",
    };
  }

  const parts = body.split(/[,\s]+/).filter(Boolean);
  if (parts.length === 2) {
    const x = parseNumber(parts[0]);
    const y = parseNumber(parts[1]);
    if (x === null || y === null) return null;
    return {
      point: relative
        ? { x: reference.x + x, y: reference.y + y }
        : { x, y },
      relative,
      kind: "cartesian",
    };
  }

  if (parts.length === 1) {
    const amount = parseNumber(parts[0]);
    if (amount === null) return null;
    let dx = 1;
    let dy = 0;
    if (cursor) {
      const vx = cursor.x - reference.x;
      const vy = cursor.y - reference.y;
      const length = Math.hypot(vx, vy);
      if (length > EPSILON) {
        dx = vx / length;
        dy = vy / length;
      }
    }
    return {
      point: { x: reference.x + dx * amount, y: reference.y + dy * amount },
      relative: true,
      kind: "distance",
    };
  }

  return null;
}

export function pointsEqual(a: Point, b: Point, tolerance = EPSILON): boolean {
  return distance(a, b) <= tolerance;
}

export function distancePointToSegment(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lengthSquared = dx * dx + dy * dy;
  if (lengthSquared < EPSILON) return distance(p, a);
  const t = clamp(((p.x - a.x) * dx + (p.y - a.y) * dy) / lengthSquared, 0, 1);
  const projection = { x: a.x + t * dx, y: a.y + t * dy };
  return distance(p, projection);
}

export function closestPointOnSegment(p: Point, a: Point, b: Point): Point {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lengthSquared = dx * dx + dy * dy;
  if (lengthSquared < EPSILON) return { ...a };
  const t = clamp(((p.x - a.x) * dx + (p.y - a.y) * dy) / lengthSquared, 0, 1);
  return { x: a.x + t * dx, y: a.y + t * dy };
}

export function arcSamplePoints(arc: ArcEntity, segments = 64): Point[] {
  const result: Point[] = [];
  const steps = Math.max(8, Math.min(256, segments));
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const angle = arc.startAngle + arc.sweepAngle * t;
    result.push({
      x: arc.center.x + Math.cos(angle) * arc.radius,
      y: arc.center.y + Math.sin(angle) * arc.radius,
    });
  }
  return result;
}

export interface DimensionGeometry {
  d1: Point;
  d2: Point;
  mid: Point;
  normal: Point;
  label: string;
  offset: number;
  textHeight: number;
}

export const DEFAULT_TEXT_HEIGHT = 10;

/** Shared dimension geometry so canvas, bounds, hit testing and exports agree on one text height. */
export function dimensionGeometry(
  entity: DimensionEntity,
  textHeight = DEFAULT_TEXT_HEIGHT,
): DimensionGeometry {
  const height = Number.isFinite(textHeight) && textHeight > 0
    ? textHeight
    : DEFAULT_TEXT_HEIGHT;
  const dx = entity.end.x - entity.start.x;
  const dy = entity.end.y - entity.start.y;
  const length = Math.hypot(dx, dy);
  const label = entity.text ?? formatNumber(length, 2);
  if (length < EPSILON) {
    return {
      d1: { ...entity.dimLine },
      d2: { ...entity.dimLine },
      mid: { ...entity.dimLine },
      normal: { x: 0, y: 1 },
      label,
      offset: 0,
      textHeight: height,
    };
  }
  const u = { x: dx / length, y: dy / length };
  const normal = { x: -u.y, y: u.x };
  const offset =
    (entity.dimLine.x - entity.start.x) * normal.x +
    (entity.dimLine.y - entity.start.y) * normal.y;
  const d1 = {
    x: entity.start.x + normal.x * offset,
    y: entity.start.y + normal.y * offset,
  };
  const d2 = {
    x: entity.end.x + normal.x * offset,
    y: entity.end.y + normal.y * offset,
  };
  return { d1, d2, mid: midpoint(d1, d2), normal, label, offset, textHeight: height };
}

export function dimensionLabelBounds(dim: DimensionGeometry): Bounds {
  const textWidth = Math.max(dim.label.length, 1) * dim.textHeight * 0.6;
  return {
    minX: dim.mid.x - textWidth / 2,
    maxX: dim.mid.x + textWidth / 2,
    minY: dim.mid.y - dim.textHeight,
    maxY: dim.mid.y + dim.textHeight,
  };
}

export function entityPathPoints(
  entity: Entity,
  textHeight = DEFAULT_TEXT_HEIGHT,
): Point[] {
  switch (entity.type) {
    case "line":
      return [entity.start, entity.end];
    case "polyline":
      return entity.points;
    case "circle": {
      const points: Point[] = [];
      for (let i = 0; i <= 72; i++) {
        const a = (i / 72) * Math.PI * 2;
        points.push({
          x: entity.center.x + Math.cos(a) * entity.radius,
          y: entity.center.y + Math.sin(a) * entity.radius,
        });
      }
      return points;
    }
    case "arc":
      return arcSamplePoints(entity);
    case "dimension": {
      const dim = dimensionGeometry(entity, textHeight);
      return [entity.start, entity.end, dim.d1, dim.d2];
    }
    case "text":
      return [entity.position];
  }
}

const entityBoundsCache = new WeakMap<
  Entity,
  { textHeight: number; bounds: Bounds | null }
>();

export function entityBounds(
  entity: Entity,
  textHeight = DEFAULT_TEXT_HEIGHT,
): Bounds | null {
  const height = Number.isFinite(textHeight) && textHeight > 0
    ? textHeight
    : DEFAULT_TEXT_HEIGHT;
  const cached = entityBoundsCache.get(entity);
  if (cached && cached.textHeight === height) return cached.bounds;
  const bounds = computeEntityBounds(entity, height);
  entityBoundsCache.set(entity, { textHeight: height, bounds });
  return bounds;
}

function computeEntityBounds(
  entity: Entity,
  textHeight: number,
): Bounds | null {
  if (entity.type === "dimension") {
    const dim = dimensionGeometry(entity, textHeight);
    const label = dimensionLabelBounds(dim);
    const corners = [
      entity.start,
      entity.end,
      dim.d1,
      dim.d2,
      { x: label.minX, y: label.minY },
      { x: label.maxX, y: label.maxY },
    ];
    return boundsFromPoints(corners);
  }
  if (entity.type === "text") {
    const approximateWidth = Math.max(entity.content.length, 1) * entity.height * 0.58;
    const height = entity.height * 1.25;
    const c = Math.cos(entity.rotation);
    const s = Math.sin(entity.rotation);
    const corners = [
      { x: 0, y: 0 },
      { x: approximateWidth, y: 0 },
      { x: approximateWidth, y: height },
      { x: 0, y: height },
    ].map((p) => ({
      x: entity.position.x + p.x * c - p.y * s,
      y: entity.position.y + p.x * s + p.y * c,
    }));
    return boundsFromPoints(corners);
  }
  const points = entityPathPoints(entity, textHeight);
  if (!points.length) return null;
  return boundsFromPoints(points);
}

export function boundsFromPoints(points: Point[]): Bounds | null {
  if (!points.length) return null;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of points) {
    minX = Math.min(minX, p.x);
    minY = Math.min(minY, p.y);
    maxX = Math.max(maxX, p.x);
    maxY = Math.max(maxY, p.y);
  }
  if (![minX, minY, maxX, maxY].every(Number.isFinite)) return null;
  return { minX, minY, maxX, maxY };
}

export function documentBounds(
  entities: Entity[],
  textHeight = DEFAULT_TEXT_HEIGHT,
): Bounds | null {
  const bounds: Bounds = {
    minX: Infinity,
    minY: Infinity,
    maxX: -Infinity,
    maxY: -Infinity,
  };
  let found = false;
  for (const entity of entities) {
    const b = entityBounds(entity, textHeight);
    if (!b) continue;
    found = true;
    bounds.minX = Math.min(bounds.minX, b.minX);
    bounds.minY = Math.min(bounds.minY, b.minY);
    bounds.maxX = Math.max(bounds.maxX, b.maxX);
    bounds.maxY = Math.max(bounds.maxY, b.maxY);
  }
  return found ? bounds : null;
}

export function combineBounds(list: Array<Bounds | null | undefined>): Bounds | null {
  const result: Bounds = {
    minX: Infinity,
    minY: Infinity,
    maxX: -Infinity,
    maxY: -Infinity,
  };
  let found = false;
  for (const b of list) {
    if (!b) continue;
    found = true;
    result.minX = Math.min(result.minX, b.minX);
    result.minY = Math.min(result.minY, b.minY);
    result.maxX = Math.max(result.maxX, b.maxX);
    result.maxY = Math.max(result.maxY, b.maxY);
  }
  return found ? result : null;
}

export function boundsCenter(bounds: Bounds): Point {
  return {
    x: (bounds.minX + bounds.maxX) / 2,
    y: (bounds.minY + bounds.maxY) / 2,
  };
}

export function boundsIntersect(a: Bounds, b: Bounds): boolean {
  return !(a.maxX < b.minX || a.minX > b.maxX || a.maxY < b.minY || a.minY > b.maxY);
}

export function pointInBounds(p: Point, b: Bounds): boolean {
  return p.x >= b.minX && p.x <= b.maxX && p.y >= b.minY && p.y <= b.maxY;
}

/** Uniform grid buckets for fast spatial queries (snap, hit testing, intersections). */
export class SpatialGrid<T> {
  private readonly cellSize: number;
  private readonly cells = new Map<string, T[]>();
  private readonly oversized: T[] = [];

  constructor(cellSize: number) {
    this.cellSize = Math.max(cellSize, 1e-6);
  }

  private key(cx: number, cy: number): string {
    return `${cx}:${cy}`;
  }

  add(item: T, bounds: Bounds): void {
    if (
      !Number.isFinite(bounds.minX) ||
      !Number.isFinite(bounds.minY) ||
      !Number.isFinite(bounds.maxX) ||
      !Number.isFinite(bounds.maxY)
    ) {
      return;
    }
    const x0 = Math.floor(bounds.minX / this.cellSize);
    const x1 = Math.floor(bounds.maxX / this.cellSize);
    const y0 = Math.floor(bounds.minY / this.cellSize);
    const y1 = Math.floor(bounds.maxY / this.cellSize);
    if ((x1 - x0 + 1) * (y1 - y0 + 1) > 512) {
      this.oversized.push(item);
      return;
    }
    for (let cx = x0; cx <= x1; cx++) {
      for (let cy = y0; cy <= y1; cy++) {
        const key = this.key(cx, cy);
        let bucket = this.cells.get(key);
        if (!bucket) {
          bucket = [];
          this.cells.set(key, bucket);
        }
        bucket.push(item);
      }
    }
  }

  query(point: Point, radius = 0): T[] {
    const bounds: Bounds = {
      minX: point.x - radius,
      minY: point.y - radius,
      maxX: point.x + radius,
      maxY: point.y + radius,
    };
    return this.queryBounds(bounds);
  }

  queryBounds(bounds: Bounds): T[] {
    const x0 = Math.floor(bounds.minX / this.cellSize);
    const x1 = Math.floor(bounds.maxX / this.cellSize);
    const y0 = Math.floor(bounds.minY / this.cellSize);
    const y1 = Math.floor(bounds.maxY / this.cellSize);
    const result: T[] = [...this.oversized];
    const seen = new Set<T>(this.oversized);
    if ((x1 - x0 + 1) * (y1 - y0 + 1) > 4096) {
      for (const bucket of this.cells.values()) {
        for (const item of bucket) {
          if (!seen.has(item)) {
            seen.add(item);
            result.push(item);
          }
        }
      }
      return result;
    }
    for (let cx = x0; cx <= x1; cx++) {
      for (let cy = y0; cy <= y1; cy++) {
        const bucket = this.cells.get(this.key(cx, cy));
        if (!bucket) continue;
        for (const item of bucket) {
          if (!seen.has(item)) {
            seen.add(item);
            result.push(item);
          }
        }
      }
    }
    return result;
  }
}

export function hitTestEntity(
  entity: Entity,
  world: Point,
  tolerance: number,
  textHeight = DEFAULT_TEXT_HEIGHT,
): boolean {
  switch (entity.type) {
    case "line":
      return distancePointToSegment(world, entity.start, entity.end) <= tolerance;
    case "polyline": {
      const pts = entity.points;
      if (pts.length === 1) return distance(world, pts[0]) <= tolerance;
      for (let i = 0; i < pts.length - 1; i++) {
        if (distancePointToSegment(world, pts[i], pts[i + 1]) <= tolerance) return true;
      }
      if (entity.closed && pts.length > 2) {
        return distancePointToSegment(world, pts[pts.length - 1], pts[0]) <= tolerance;
      }
      return false;
    }
    case "circle":
      return Math.abs(distance(world, entity.center) - entity.radius) <= tolerance;
    case "arc": {
      // Sampled hit test keeps arc direction and thickness behavior consistent.
      const pts = arcSamplePoints(entity, 72);
      for (let i = 0; i < pts.length - 1; i++) {
        if (distancePointToSegment(world, pts[i], pts[i + 1]) <= tolerance) return true;
      }
      return false;
    }
    case "dimension": {
      const dim = dimensionGeometry(entity, textHeight);
      if (
        distancePointToSegment(world, dim.d1, dim.d2) <= tolerance ||
        distancePointToSegment(world, entity.start, dim.d1) <= tolerance ||
        distancePointToSegment(world, entity.end, dim.d2) <= tolerance
      ) {
        return true;
      }
      const textBox = dimensionLabelBounds(dim);
      return pointInBounds(world, {
        minX: textBox.minX - tolerance,
        maxX: textBox.maxX + tolerance,
        minY: textBox.minY - tolerance,
        maxY: textBox.maxY + tolerance,
      });
    }
    case "text": {
      const b = entityBounds(entity, textHeight);
      return b ? pointInBounds(world, b) : false;
    }
  }
}

export function transformEntity(entity: Entity, dx: number, dy: number): Entity {
  const move = (p: Point): Point => ({ x: p.x + dx, y: p.y + dy });
  switch (entity.type) {
    case "line":
      return { ...entity, start: move(entity.start), end: move(entity.end) };
    case "polyline":
      return { ...entity, points: entity.points.map(move) };
    case "circle":
      return { ...entity, center: move(entity.center) };
    case "arc":
      return { ...entity, center: move(entity.center) };
    case "dimension":
      return {
        ...entity,
        start: move(entity.start),
        end: move(entity.end),
        dimLine: move(entity.dimLine),
      };
    case "text":
      return { ...entity, position: move(entity.position) };
  }
}

export function rotateEntity(
  entity: Entity,
  angle: number,
  origin?: Point,
  textHeight = DEFAULT_TEXT_HEIGHT,
): Entity {
  const b = entityBounds(entity, textHeight);
  const center =
    origin ??
    (b
      ? { x: (b.minX + b.maxX) / 2, y: (b.minY + b.maxY) / 2 }
      : { x: 0, y: 0 });
  const rotatePoint = (p: Point): Point => {
    const dx = p.x - center.x;
    const dy = p.y - center.y;
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    return {
      x: center.x + dx * c - dy * s,
      y: center.y + dx * s + dy * c,
    };
  };
  switch (entity.type) {
    case "line":
      return { ...entity, start: rotatePoint(entity.start), end: rotatePoint(entity.end) };
    case "polyline":
      return { ...entity, points: entity.points.map(rotatePoint) };
    case "circle":
      return { ...entity, center: rotatePoint(entity.center) };
    case "arc":
      return {
        ...entity,
        center: rotatePoint(entity.center),
        startAngle: entity.startAngle + angle,
      };
    case "dimension":
      return {
        ...entity,
        start: rotatePoint(entity.start),
        end: rotatePoint(entity.end),
        dimLine: rotatePoint(entity.dimLine),
      };
    case "text":
      return {
        ...entity,
        position: rotatePoint(entity.position),
        rotation: entity.rotation + angle,
      };
  }
}

export function createLine(start: Point, end: Point, layerId: string): LineEntity {
  return { id: uid("ent"), type: "line", layerId, start: { ...start }, end: { ...end } };
}

export function createPolyline(
  points: Point[],
  layerId: string,
  closed = false,
): PolylineEntity {
  return {
    id: uid("ent"),
    type: "polyline",
    layerId,
    points: points.map(clonePoint),
    closed,
  };
}

export function createCircle(center: Point, radius: number, layerId: string): CircleEntity {
  return { id: uid("ent"), type: "circle", layerId, center: { ...center }, radius };
}

export function createArc(
  center: Point,
  radius: number,
  startAngle: number,
  sweepAngle: number,
  layerId: string,
): ArcEntity {
  return {
    id: uid("ent"),
    type: "arc",
    layerId,
    center: { ...center },
    radius,
    startAngle,
    sweepAngle,
  };
}

export function createText(position: Point, content: string, layerId: string): TextEntity {
  return {
    id: uid("ent"),
    type: "text",
    layerId,
    position: { ...position },
    content,
    height: 12,
    rotation: 0,
  };
}

export function createDimension(
  start: Point,
  end: Point,
  dimLine: Point,
  layerId: string,
  text?: string | null,
): DimensionEntity {
  return {
    id: uid("ent"),
    type: "dimension",
    layerId,
    start: { ...start },
    end: { ...end },
    dimLine: { ...dimLine },
    text: text ?? null,
  };
}

export interface ThreePointCircle {
  center: Point;
  radius: number;
}

export function circleFromThreePoints(a: Point, b: Point, c: Point): ThreePointCircle | null {
  const ax = a.x;
  const ay = a.y;
  const bx = b.x;
  const by = b.y;
  const cx = c.x;
  const cy = c.y;
  const d = 2 * (ax * (by - cy) + bx * (cy - ay) + cx * (ay - by));
  if (Math.abs(d) < EPSILON) return null;
  const ux =
    ((ax * ax + ay * ay) * (by - cy) +
      (bx * bx + by * by) * (cy - ay) +
      (cx * cx + cy * cy) * (ay - by)) /
    d;
  const uy =
    ((ax * ax + ay * ay) * (cx - bx) +
      (bx * bx + by * by) * (ax - cx) +
      (cx * cx + cy * cy) * (bx - ax)) /
    d;
  const center = { x: ux, y: uy };
  return { center, radius: distance(center, a) };
}

export function arcFromThreePoints(
  start: Point,
  through: Point,
  end: Point,
): { center: Point; radius: number; startAngle: number; sweepAngle: number } | null {
  const circle = circleFromThreePoints(start, through, end);
  if (!circle || circle.radius < EPSILON) return null;
  const startAngle = Math.atan2(start.y - circle.center.y, start.x - circle.center.x);
  const endAngle = Math.atan2(end.y - circle.center.y, end.x - circle.center.x);
  const throughAngle = Math.atan2(
    through.y - circle.center.y,
    through.x - circle.center.x,
  );
  const ccwToEnd = normalizeAngle(endAngle - startAngle);
  const ccwToThrough = normalizeAngle(throughAngle - startAngle);
  // If the through point is encountered before the end on the CCW arc, use CCW.
  // Otherwise the requested arc is the opposite (clockwise) side.
  const sweep =
    ccwToThrough <= ccwToEnd + 1e-7 ? ccwToEnd : ccwToEnd - Math.PI * 2;
  if (Math.abs(sweep) < EPSILON) return null;
  return { ...circle, startAngle, sweepAngle: sweep };
}

export function describeEntity(entity: Entity): string {
  switch (entity.type) {
    case "line":
      return `Line ${formatNumber(distance(entity.start, entity.end))}`;
    case "polyline":
      return `${entity.closed ? "Closed polyline" : "Polyline"} · ${entity.points.length} pts`;
    case "circle":
      return `Circle R${formatNumber(entity.radius)}`;
    case "arc":
      return `Arc R${formatNumber(entity.radius)}`;
    case "dimension":
      return `Dimension ${dimensionGeometry(entity).label}`;
    case "text":
      return `Text “${entity.content.slice(0, 24)}${entity.content.length > 24 ? "…" : ""}”`;
  }
}
