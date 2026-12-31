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

export function parseNumber(text: string): number | null {
  const normalized = text.trim().replace(/,/g, "");
  if (!normalized) return null;
  const value = Number(normalized);
  return Number.isFinite(value) ? value : null;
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
}

export function dimensionGeometry(entity: DimensionEntity): DimensionGeometry {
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
  return { d1, d2, mid: midpoint(d1, d2), normal, label, offset };
}

export function entityPathPoints(entity: Entity): Point[] {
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
      const dim = dimensionGeometry(entity);
      return [entity.start, entity.end, dim.d1, dim.d2];
    }
    case "text":
      return [entity.position];
  }
}

export function entityBounds(entity: Entity): Bounds | null {
  if (entity.type === "dimension") {
    const dim = dimensionGeometry(entity);
    const textWidth = Math.max(dim.label.length, 1) * 6;
    const textHeight = 10;
    const corners = [
      entity.start,
      entity.end,
      dim.d1,
      dim.d2,
      { x: dim.mid.x - textWidth / 2, y: dim.mid.y - textHeight },
      { x: dim.mid.x + textWidth / 2, y: dim.mid.y + textHeight },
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
  const points = entityPathPoints(entity);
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

export function documentBounds(entities: Entity[]): Bounds | null {
  const bounds: Bounds = {
    minX: Infinity,
    minY: Infinity,
    maxX: -Infinity,
    maxY: -Infinity,
  };
  let found = false;
  for (const entity of entities) {
    const b = entityBounds(entity);
    if (!b) continue;
    found = true;
    bounds.minX = Math.min(bounds.minX, b.minX);
    bounds.minY = Math.min(bounds.minY, b.minY);
    bounds.maxX = Math.max(bounds.maxX, b.maxX);
    bounds.maxY = Math.max(bounds.maxY, b.maxY);
  }
  return found ? bounds : null;
}

export function boundsIntersect(a: Bounds, b: Bounds): boolean {
  return !(a.maxX < b.minX || a.minX > b.maxX || a.maxY < b.minY || a.minY > b.maxY);
}

export function pointInBounds(p: Point, b: Bounds): boolean {
  return p.x >= b.minX && p.x <= b.maxX && p.y >= b.minY && p.y <= b.maxY;
}

export function hitTestEntity(
  entity: Entity,
  world: Point,
  tolerance: number,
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
      const dim = dimensionGeometry(entity);
      if (
        distancePointToSegment(world, dim.d1, dim.d2) <= tolerance ||
        distancePointToSegment(world, entity.start, dim.d1) <= tolerance ||
        distancePointToSegment(world, entity.end, dim.d2) <= tolerance
      ) {
        return true;
      }
      const textWidth = Math.max(dim.label.length, 1) * 6;
      const textBox: Bounds = {
        minX: dim.mid.x - textWidth / 2 - tolerance,
        maxX: dim.mid.x + textWidth / 2 + tolerance,
        minY: dim.mid.y - 10 - tolerance,
        maxY: dim.mid.y + 10 + tolerance,
      };
      return pointInBounds(world, textBox);
    }
    case "text": {
      const b = entityBounds(entity);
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

export function rotateEntity(entity: Entity, angle: number, origin?: Point): Entity {
  const b = entityBounds(entity);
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
