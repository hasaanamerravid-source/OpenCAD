import type {
  CadDocument,
  Entity,
  Layer,
  Point,
  SnapKind,
  SnapResult,
} from "../types/cad";
import {
  DEFAULT_TEXT_HEIGHT,
  SpatialGrid,
  boundsFromPoints,
  clamp,
  dimensionGeometry,
  distance,
  entityBounds,
  entityPathPoints,
  midpoint,
  normalizeAngle,
} from "./geometry";

export type SnapMode =
  | "endpoint"
  | "midpoint"
  | "center"
  | "quadrant"
  | "intersection";

export const DEFAULT_SNAP_MODES: readonly SnapMode[] = [
  "endpoint",
  "intersection",
  "midpoint",
  "center",
  "quadrant",
];

export interface SnapOptions {
  grid: boolean;
  gridSpacing: number;
  objectSnap: boolean;
  snapSpacing: number;
  snapEnabled: boolean;
  /** World-space radius around the cursor in which object snaps are considered. */
  aperture: number;
  enabledModes?: readonly SnapMode[];
  textHeight?: number;
}

type PointCandidate = {
  type: "candidate";
  point: Point;
  kind: Exclude<SnapKind, "none" | "grid" | "intersection">;
  entityId: string;
};

type SegmentEntry = {
  type: "segment";
  a: Point;
  b: Point;
  entityId: string;
};

type SnapEntry = PointCandidate | SegmentEntry;

interface SnapIndex {
  aperture: number;
  textHeight: number;
  grid: SpatialGrid<SnapEntry>;
}

const snapIndexCache = new WeakMap<CadDocument, SnapIndex>();
const entityGridCache = new WeakMap<CadDocument, SpatialGrid<{ entity: Entity; index: number }>>();

const KIND_PRIORITY: Record<SnapKind, number> = {
  endpoint: 0,
  intersection: 1,
  midpoint: 2,
  center: 3,
  quadrant: 4,
  grid: 5,
  none: 6,
};

function gridSnap(point: Point, spacing: number): Point {
  if (!Number.isFinite(spacing) || spacing <= 0) return point;
  return {
    x: Math.round(point.x / spacing) * spacing,
    y: Math.round(point.y / spacing) * spacing,
  };
}

function segmentIntersection(a: Point, b: Point, c: Point, d: Point): Point | null {
  const r = { x: b.x - a.x, y: b.y - a.y };
  const s = { x: d.x - c.x, y: d.y - c.y };
  const denominator = r.x * s.y - r.y * s.x;
  if (Math.abs(denominator) < 1e-9) return null;
  const qp = { x: c.x - a.x, y: c.y - a.y };
  const t = (qp.x * s.y - qp.y * s.x) / denominator;
  const u = (qp.x * r.y - qp.y * r.x) / denominator;
  if (t < -1e-7 || t > 1 + 1e-7 || u < -1e-7 || u > 1 + 1e-7) return null;
  return { x: a.x + clamp(t, 0, 1) * r.x, y: a.y + clamp(t, 0, 1) * r.y };
}

function angleOnArc(angle: number, startAngle: number, sweepAngle: number): boolean {
  const span = Math.abs(sweepAngle);
  if (span >= Math.PI * 2 - 1e-6) return true;
  const relative = normalizeAngle(angle - startAngle);
  return relative <= span + 1e-6 || relative >= Math.PI * 2 - 1e-6;
}

/** Adaptive curve sampling: chord sagitta stays well below the snap aperture. */
function sampleCurvePoints(
  center: Point,
  radius: number,
  startAngle: number,
  sweepAngle: number,
  aperture: number,
): Point[] {
  const r = Math.max(Math.abs(radius), 1e-6);
  const sagitta = clamp(aperture * 0.1, 1e-4, r * 0.2);
  const maxStep = 2 * Math.acos(clamp(1 - sagitta / r, -1, 1));
  const steps = Math.round(
    clamp(Math.ceil(Math.abs(sweepAngle) / Math.max(maxStep, 0.002)), 12, 2160),
  );
  const points: Point[] = [];
  for (let i = 0; i <= steps; i++) {
    const angle = startAngle + sweepAngle * (i / steps);
    points.push({
      x: center.x + Math.cos(angle) * r,
      y: center.y + Math.sin(angle) * r,
    });
  }
  return points;
}

function pushPoint(
  grid: SpatialGrid<SnapEntry>,
  point: Point,
  kind: PointCandidate["kind"],
  entityId: string,
): void {
  const entry: PointCandidate = { type: "candidate", point, kind, entityId };
  grid.add(entry, { minX: point.x, minY: point.y, maxX: point.x, maxY: point.y });
}

function pushSegment(
  grid: SpatialGrid<SnapEntry>,
  a: Point,
  b: Point,
  entityId: string,
): void {
  const bounds = boundsFromPoints([a, b]);
  if (!bounds) return;
  const entry: SegmentEntry = { type: "segment", a, b, entityId };
  grid.add(entry, bounds);
}

function pushPolylineSegments(
  grid: SpatialGrid<SnapEntry>,
  points: Point[],
  closed: boolean,
  entityId: string,
): void {
  if (points.length < 2) return;
  for (let i = 0; i < points.length - 1; i++) {
    pushPoint(grid, midpoint(points[i], points[i + 1]), "midpoint", entityId);
    pushSegment(grid, points[i], points[i + 1], entityId);
  }
  if (closed && points.length > 2) {
    const last = points[points.length - 1];
    const first = points[0];
    pushPoint(grid, midpoint(last, first), "midpoint", entityId);
    pushSegment(grid, last, first, entityId);
  }
}

function buildSnapIndex(
  doc: CadDocument,
  aperture: number,
  textHeight: number,
): SnapIndex {
  // One layer lookup table for the entire call, never per entity.
  const layerById = new Map<string, Layer>(doc.layers.map((layer) => [layer.id, layer]));
  const grid = new SpatialGrid<SnapEntry>(Math.max(aperture, 1));
  const quadrants = [0, Math.PI / 2, Math.PI, (3 * Math.PI) / 2];

  for (const entity of doc.entities) {
    const layer = layerById.get(entity.layerId);
    // Locked layers remain snap targets; only hidden layers are excluded.
    if (layer && !layer.visible) continue;

    switch (entity.type) {
      case "line":
        pushPoint(grid, entity.start, "endpoint", entity.id);
        pushPoint(grid, entity.end, "endpoint", entity.id);
        pushSegment(grid, entity.start, entity.end, entity.id);
        break;
      case "polyline":
        for (const point of entity.points) {
          pushPoint(grid, point, "endpoint", entity.id);
        }
        pushPolylineSegments(grid, entity.points, entity.closed, entity.id);
        break;
      case "circle":
        pushPoint(grid, entity.center, "center", entity.id);
        for (const angle of quadrants) {
          pushPoint(
            grid,
            {
              x: entity.center.x + Math.cos(angle) * entity.radius,
              y: entity.center.y + Math.sin(angle) * entity.radius,
            },
            "quadrant",
            entity.id,
          );
        }
        pushCurveSegments(grid, entity.center, entity.radius, 0, Math.PI * 2, aperture, entity.id);
        break;
      case "arc": {
        const start = entity.startAngle;
        const sweep = entity.sweepAngle;
        const end = start + sweep;
        pushPoint(
          grid,
          {
            x: entity.center.x + Math.cos(start) * entity.radius,
            y: entity.center.y + Math.sin(start) * entity.radius,
          },
          "endpoint",
          entity.id,
        );
        pushPoint(
          grid,
          {
            x: entity.center.x + Math.cos(end) * entity.radius,
            y: entity.center.y + Math.sin(end) * entity.radius,
          },
          "endpoint",
          entity.id,
        );
        const midAngle = start + sweep / 2;
        pushPoint(
          grid,
          {
            x: entity.center.x + Math.cos(midAngle) * entity.radius,
            y: entity.center.y + Math.sin(midAngle) * entity.radius,
          },
          "midpoint",
          entity.id,
        );
        pushPoint(grid, entity.center, "center", entity.id);
        for (const angle of quadrants) {
          if (!angleOnArc(angle, start, sweep)) continue;
          pushPoint(
            grid,
            {
              x: entity.center.x + Math.cos(angle) * entity.radius,
              y: entity.center.y + Math.sin(angle) * entity.radius,
            },
            "quadrant",
            entity.id,
          );
        }
        pushCurveSegments(grid, entity.center, entity.radius, start, sweep, aperture, entity.id);
        break;
      }
      case "dimension": {
        const dim = dimensionGeometry(entity, textHeight);
        pushPoint(grid, entity.start, "endpoint", entity.id);
        pushPoint(grid, entity.end, "endpoint", entity.id);
        pushPoint(grid, dim.mid, "midpoint", entity.id);
        pushSegment(grid, entity.start, dim.d1, entity.id);
        pushSegment(grid, entity.end, dim.d2, entity.id);
        pushSegment(grid, dim.d1, dim.d2, entity.id);
        break;
      }
      case "text":
        pushPoint(grid, entity.position, "endpoint", entity.id);
        break;
    }
  }

  return { aperture, textHeight, grid };
}

function pushCurveSegments(
  grid: SpatialGrid<SnapEntry>,
  center: Point,
  radius: number,
  startAngle: number,
  sweepAngle: number,
  aperture: number,
  entityId: string,
): void {
  const points = sampleCurvePoints(center, radius, startAngle, sweepAngle, aperture);
  for (let i = 0; i < points.length - 1; i++) {
    pushSegment(grid, points[i], points[i + 1], entityId);
  }
}

function getSnapIndex(
  doc: CadDocument,
  aperture: number,
  textHeight: number,
): SnapIndex {
  const cached = snapIndexCache.get(doc);
  if (
    cached &&
    cached.textHeight === textHeight &&
    Math.abs(cached.aperture - aperture) < 1e-7
  ) {
    return cached;
  }
  const index = buildSnapIndex(doc, aperture, textHeight);
  snapIndexCache.set(doc, index);
  return index;
}

export function snapPoint(
  raw: Point,
  doc: CadDocument,
  options: SnapOptions,
): SnapResult {
  let best: SnapResult = { point: { ...raw }, kind: "none" };
  let bestDistance = Infinity;
  const aperture = Math.max(options.aperture, 1e-6);

  if (options.objectSnap) {
    const modes = new Set<SnapMode>(options.enabledModes ?? DEFAULT_SNAP_MODES);
    const index = getSnapIndex(doc, aperture, options.textHeight ?? DEFAULT_TEXT_HEIGHT);
    const nearby = index.grid.query(raw, aperture);
    const segments: SegmentEntry[] = [];
    const intersectionKeys = new Set<string>();
    const dedupeTolerance = Math.max(aperture * 1e-3, 1e-5);

    const consider = (point: Point, kind: SnapKind, entityId?: string) => {
      const d = distance(raw, point);
      if (d > aperture) return;
      if (
        d < bestDistance - 1e-7 ||
        (Math.abs(d - bestDistance) <= 1e-7 &&
          KIND_PRIORITY[kind] < KIND_PRIORITY[best.kind])
      ) {
        bestDistance = d;
        best = { point: { ...point }, kind, ...(entityId ? { entityId } : {}) };
      }
    };

    for (const entry of nearby) {
      if (entry.type === "candidate") {
        if (modes.has(entry.kind)) {
          consider(entry.point, entry.kind, entry.entityId);
        }
      } else if (modes.has("intersection")) {
        segments.push(entry);
      }
    }

    for (let i = 0; i < segments.length; i++) {
      for (let j = i + 1; j < segments.length; j++) {
        const first = segments[i];
        const second = segments[j];
        if (first.entityId === second.entityId) continue;
        const point = segmentIntersection(first.a, first.b, second.a, second.b);
        if (!point || distance(raw, point) > aperture) continue;
        const key = `${Math.round(point.x / dedupeTolerance)}:${Math.round(point.y / dedupeTolerance)}`;
        if (intersectionKeys.has(key)) continue;
        intersectionKeys.add(key);
        consider(point, "intersection", first.entityId);
      }
    }
  }

  if (best.kind !== "none") return best;

  if (options.snapEnabled && Number.isFinite(options.snapSpacing) && options.snapSpacing > 0) {
    return { point: gridSnap(raw, options.snapSpacing), kind: "grid" };
  }

  return best;
}

export function orthoPoint(reference: Point, current: Point, enabled: boolean): Point {
  if (!enabled) return current;
  const dx = current.x - reference.x;
  const dy = current.y - reference.y;
  if (Math.abs(dx) >= Math.abs(dy)) return { x: reference.x + dx, y: reference.y };
  return { x: reference.x, y: reference.y + dy };
}

/**
 * Applies an ortho constraint to a snapped drafting point. Object snaps keep
 * their exact target, while free and grid-snapped points are constrained to
 * the horizontal or vertical axis through the reference point.
 */
export function applyOrthoToSnap(
  point: Point,
  snapKind: SnapKind,
  reference: Point | null | undefined,
  enabled: boolean,
): Point {
  if (!enabled || !reference) return point;
  if (snapKind !== "none" && snapKind !== "grid") return point;
  return orthoPoint(reference, point, true);
}

function getEntityGrid(doc: CadDocument, textHeight: number) {
  const cached = entityGridCache.get(doc);
  if (cached) return cached;
  const grid = new SpatialGrid<{ entity: Entity; index: number }>(32);
  doc.entities.forEach((entity, index) => {
    const bounds = entityBounds(entity, textHeight);
    if (bounds) grid.add({ entity, index }, bounds);
  });
  entityGridCache.set(doc, grid);
  return grid;
}

export function nearestEntity(
  doc: CadDocument,
  world: Point,
  tolerance: number,
  hitTest: (entity: Entity, p: Point, tol: number, textHeight?: number) => boolean,
  textHeight = DEFAULT_TEXT_HEIGHT,
): string | null {
  const layerById = new Map<string, Layer>(doc.layers.map((layer) => [layer.id, layer]));
  const nearby = getEntityGrid(doc, textHeight)
    .query(world, tolerance)
    .sort((a, b) => b.index - a.index);
  for (const { entity } of nearby) {
    const layer = layerById.get(entity.layerId);
    if (layer && (!layer.visible || layer.locked)) continue;
    if (hitTest(entity, world, tolerance, textHeight)) return entity.id;
  }
  return null;
}

export function visibleEntityPaths(doc: CadDocument, textHeight = DEFAULT_TEXT_HEIGHT) {
  const layerById = new Map<string, Layer>(doc.layers.map((layer) => [layer.id, layer]));
  return doc.entities
    .filter((entity) => layerById.get(entity.layerId)?.visible !== false)
    .map((entity) => ({ entity, points: entityPathPoints(entity, textHeight) }));
}
