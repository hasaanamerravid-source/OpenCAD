import type { CadDocument, Point, SnapResult } from "../types/cad";
import { distance, entityPathPoints } from "./geometry";

export interface SnapOptions {
  grid: boolean;
  gridSpacing: number;
  objectSnap: boolean;
  snapSpacing: number;
  snapEnabled: boolean;
  /** World-space radius around the cursor in which object snaps are considered. */
  aperture: number;
}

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
  if (t < 0 || t > 1 || u < 0 || u > 1) return null;
  return { x: a.x + t * r.x, y: a.y + t * r.y };
}

function objectSnapCandidates(doc: CadDocument): Array<{ point: Point; kind: SnapResult["kind"]; entityId: string }> {
  const candidates: Array<{ point: Point; kind: SnapResult["kind"]; entityId: string }> = [];
  const segments: Array<{ a: Point; b: Point; entityId: string }> = [];
  for (const entity of doc.entities) {
    const layer = doc.layers.find((l) => l.id === entity.layerId);
    if (layer && (!layer.visible || layer.locked)) continue;

    if (entity.type === "line") {
      candidates.push({ point: entity.start, kind: "endpoint", entityId: entity.id });
      candidates.push({ point: entity.end, kind: "endpoint", entityId: entity.id });
      candidates.push({
        point: { x: (entity.start.x + entity.end.x) / 2, y: (entity.start.y + entity.end.y) / 2 },
        kind: "midpoint",
        entityId: entity.id,
      });
      segments.push({ a: entity.start, b: entity.end, entityId: entity.id });
    } else if (entity.type === "polyline") {
      for (const p of entity.points) candidates.push({ point: p, kind: "endpoint", entityId: entity.id });
      for (let i = 0; i < entity.points.length - 1; i++) {
        candidates.push({
          point: {
            x: (entity.points[i].x + entity.points[i + 1].x) / 2,
            y: (entity.points[i].y + entity.points[i + 1].y) / 2,
          },
          kind: "midpoint",
          entityId: entity.id,
        });
        segments.push({ a: entity.points[i], b: entity.points[i + 1], entityId: entity.id });
      }
      if (entity.closed && entity.points.length > 2) {
        segments.push({
          a: entity.points[entity.points.length - 1],
          b: entity.points[0],
          entityId: entity.id,
        });
      }
    } else if (entity.type === "dimension") {
      candidates.push({ point: entity.start, kind: "endpoint", entityId: entity.id });
      candidates.push({ point: entity.end, kind: "endpoint", entityId: entity.id });
      candidates.push({ point: entity.dimLine, kind: "midpoint", entityId: entity.id });
    } else if (entity.type === "circle" || entity.type === "arc") {
      candidates.push({ point: entity.center, kind: "center", entityId: entity.id });
      if (entity.type === "circle") {
        for (let i = 0; i < 4; i++) {
          const a = (i * Math.PI) / 2;
          candidates.push({
            point: {
              x: entity.center.x + Math.cos(a) * entity.radius,
              y: entity.center.y + Math.sin(a) * entity.radius,
            },
            kind: "quadrant",
            entityId: entity.id,
          });
        }
      }
    } else if (entity.type === "text") {
      candidates.push({ point: entity.position, kind: "endpoint", entityId: entity.id });
    }
  }

  // Intersection snaps are capped to keep pointer interaction responsive.
  const maxSegments = 320;
  for (let i = 0; i < Math.min(segments.length, maxSegments); i++) {
    for (let j = i + 1; j < Math.min(segments.length, maxSegments); j++) {
      if (segments[i].entityId === segments[j].entityId) continue;
      const point = segmentIntersection(segments[i].a, segments[i].b, segments[j].a, segments[j].b);
      if (point) {
        candidates.push({ point, kind: "intersection", entityId: segments[i].entityId });
      }
    }
  }
  return candidates;
}

export function snapPoint(
  raw: Point,
  doc: CadDocument,
  options: SnapOptions,
): SnapResult {
  let best: SnapResult = { point: { ...raw }, kind: "none" };
  let bestDistance = Infinity;

  if (options.objectSnap) {
    for (const candidate of objectSnapCandidates(doc)) {
      const d = distance(raw, candidate.point);
      if (d <= options.aperture && d < bestDistance) {
        bestDistance = d;
        best = { point: { ...candidate.point }, kind: candidate.kind, entityId: candidate.entityId };
      }
    }
  }

  if (best.kind === "none" && options.snapEnabled) {
    const snapped = gridSnap(raw, options.snapSpacing);
    return { point: snapped, kind: "grid" };
  }

  // Grid snap can still be applied when no object snap is close.
  if (best.kind === "none" && options.grid && options.snapEnabled) {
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

export function nearestEntity(
  doc: CadDocument,
  world: Point,
  tolerance: number,
  hitTest: (entity: CadDocument["entities"][number], p: Point, tol: number) => boolean,
): string | null {
  // Iterate in reverse so newly drawn/top entities are selected first.
  for (let i = doc.entities.length - 1; i >= 0; i--) {
    const entity = doc.entities[i];
    const layer = doc.layers.find((l) => l.id === entity.layerId);
    if (layer && (!layer.visible || layer.locked)) continue;
    if (hitTest(entity, world, tolerance)) return entity.id;
  }
  return null;
}

export function visibleEntityPaths(doc: CadDocument) {
  return doc.entities
    .filter((entity) => {
      const layer = doc.layers.find((l) => l.id === entity.layerId);
      return layer?.visible !== false;
    })
    .map((entity) => ({ entity, points: entityPathPoints(entity) }));
}
