import { createEffect, createSignal, onCleanup, onMount } from "solid-js";
import { cad } from "../stores/cadStore";
import {
  arcFromThreePoints,
  arcSamplePoints,
  boundsFromPoints,
  boundsIntersect,
  dimensionGeometry,
  distance,
  entityBounds,
  hitTestEntity,
} from "../lib/geometry";
import { nearestEntity } from "../lib/snap";
import { screenToWorld, worldToScreen, type Size } from "../lib/viewport";
import type {
  Bounds,
  CadDocument,
  DimensionEntity,
  Entity,
  Layer,
  Point,
  Viewport,
} from "../types/cad";
import { Icon } from "./Icons";

type GripKind = "point" | "center" | "radius" | "arcStart" | "arcEnd";

interface HandleDescriptor {
  point: Point;
  kind: GripKind;
}

type DragState =
  | { kind: "pan"; pointerId: number }
  | {
      kind: "marquee";
      pointerId: number;
      startWorld: Point;
      currentWorld: Point;
      additive: boolean;
      moved: boolean;
    }
  | {
      kind: "move";
      pointerId: number;
      startPointer: Point;
      startWorld: Point;
      currentWorld: Point;
      ids: string[];
      moved: boolean;
    }
  | {
      kind: "grip";
      pointerId: number;
      entityId: string;
      handleIndex: number;
      startPointer: Point;
      startWorld: Point;
      currentWorld: Point;
      moved: boolean;
      preview: Entity | null;
    };

const TAU = Math.PI * 2;
const DEFAULT_TEXT_HEIGHT = 10;

// AutoCAD dark-theme model space palette.
const VIEWPORT_BG = "#212830";
const SELECTION_COLOR = "#4fa8ff";
const HOVER_COLOR = "#a9d4ff";
const GRIP_FILL = "#1f7ae0";
const GRIP_STROKE = "#d7eaff";
const DRAFT_COLOR = "#8fc7ff";
const SNAP_COLOR = "#63d47f";
const CROSSHAIR_COLOR = "rgba(236, 242, 248, 0.58)";
const DIMENSION_TEXT_FONT = '"Segoe UI", Arial, sans-serif';
const TEXT_FONT = '"Segoe UI", Arial, sans-serif';

// Geometry helpers accept an optional world-space text height in v1.1.1;
// calling through these wrappers stays compatible with either signature.
const dimensionGeometryWithHeight = dimensionGeometry as (
  entity: DimensionEntity,
  textHeight?: number,
) => ReturnType<typeof dimensionGeometry>;
const entityBoundsWithHeight = entityBounds as (
  entity: Entity,
  textHeight?: number,
) => Bounds | null;
const hitTestEntityWithHeight = hitTestEntity as (
  entity: Entity,
  world: Point,
  tolerance: number,
  textHeight?: number,
) => boolean;

function textHeightOf(document: CadDocument): number {
  const value = (document.settings as { textHeight?: number }).textHeight;
  return typeof value === "number" && Number.isFinite(value) && value > 0
    ? value
    : DEFAULT_TEXT_HEIGHT;
}

function layerMapOf(document: CadDocument): Map<string, Layer> {
  return new Map(document.layers.map((layer) => [layer.id, layer]));
}

function offsetBounds(bounds: Bounds, offset: Point): Bounds {
  return {
    minX: bounds.minX + offset.x,
    minY: bounds.minY + offset.y,
    maxX: bounds.maxX + offset.x,
    maxY: bounds.maxY + offset.y,
  };
}

function traceEntityPath(
  ctx: CanvasRenderingContext2D,
  entity: Entity,
  project: (point: Point) => Point,
): void {
  ctx.beginPath();
  switch (entity.type) {
    case "line": {
      const a = project(entity.start);
      const b = project(entity.end);
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      break;
    }
    case "polyline": {
      if (!entity.points.length) return;
      const first = project(entity.points[0]);
      ctx.moveTo(first.x, first.y);
      for (let i = 1; i < entity.points.length; i++) {
        const p = project(entity.points[i]);
        ctx.lineTo(p.x, p.y);
      }
      if (entity.closed) ctx.closePath();
      break;
    }
    case "circle": {
      const c = project(entity.center);
      ctx.arc(c.x, c.y, Math.max(0.4, entity.radius * 1), 0, TAU);
      break;
    }
    case "arc": {
      const points = arcSamplePoints(entity, 72);
      if (!points.length) return;
      const first = project(points[0]);
      ctx.moveTo(first.x, first.y);
      for (let i = 1; i < points.length; i++) {
        const p = project(points[i]);
        ctx.lineTo(p.x, p.y);
      }
      break;
    }
    case "text":
      break;
    case "dimension":
      break;
  }
}

function drawEntityShape(
  ctx: CanvasRenderingContext2D,
  entity: Entity,
  viewport: Viewport,
  size: Size,
  layerColor: string,
  selected: boolean,
  hovered: boolean,
  textHeight: number,
  offset: Point = { x: 0, y: 0 },
): void {
  const project = (point: Point): Point =>
    worldToScreen({ x: point.x + offset.x, y: point.y + offset.y }, viewport, size);

  ctx.save();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  const color = selected ? SELECTION_COLOR : hovered ? HOVER_COLOR : layerColor;
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = selected ? 2.1 : hovered ? 1.8 : 1.25;

  if (entity.type === "circle") {
    const c = project(entity.center);
    ctx.beginPath();
    ctx.arc(c.x, c.y, Math.max(0.5, entity.radius * viewport.scale), 0, TAU);
    ctx.stroke();
  } else if (entity.type === "dimension") {
    const dim = dimensionGeometryWithHeight(entity, textHeight);
    const a = project(entity.start);
    const b = project(entity.end);
    const d1 = project(dim.d1);
    const d2 = project(dim.d2);
    const mid = { x: (d1.x + d2.x) / 2, y: (d1.y + d2.y) / 2 };

    ctx.lineWidth = selected ? 1.7 : 1.05;
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(d1.x, d1.y);
    ctx.moveTo(b.x, b.y);
    ctx.lineTo(d2.x, d2.y);
    ctx.moveTo(d1.x, d1.y);
    ctx.lineTo(d2.x, d2.y);
    ctx.stroke();

    const dx = d2.x - d1.x;
    const dy = d2.y - d1.y;
    const length = Math.hypot(dx, dy) || 1;
    const ux = dx / length;
    const uy = dy / length;
    const px = -uy;
    const py = ux;
    const arrowLength = 8;
    const arrowWidth = 3.2;
    const arrow = (tip: Point, direction: number) => {
      const base = {
        x: tip.x + ux * arrowLength * direction,
        y: tip.y + uy * arrowLength * direction,
      };
      ctx.beginPath();
      ctx.moveTo(tip.x, tip.y);
      ctx.lineTo(base.x + px * arrowWidth, base.y + py * arrowWidth);
      ctx.lineTo(base.x - px * arrowWidth, base.y - py * arrowWidth);
      ctx.closePath();
      ctx.fill();
    };
    arrow(d1, 1);
    arrow(d2, -1);

    // One world-space text height drives the dimension text and its label box.
    const fontSize = Math.max(7, textHeight * viewport.scale);
    const label = dim.label;
    ctx.font = `500 ${fontSize}px ${DIMENSION_TEXT_FONT}`;
    const metrics = ctx.measureText(label);
    const boxWidth = metrics.width + fontSize * 0.6;
    const boxHeight = fontSize * 1.45;
    ctx.fillStyle = "rgba(33, 40, 48, 0.94)";
    ctx.strokeStyle = selected ? "rgba(79, 168, 255, 0.55)" : "rgba(150, 162, 176, 0.35)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.rect(mid.x - boxWidth / 2, mid.y - boxHeight / 2, boxWidth, boxHeight);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = color;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(label, mid.x, mid.y + 0.5);
  } else if (entity.type === "text") {
    const p = project(entity.position);
    const fontSize = Math.max(7, entity.height * viewport.scale);
    ctx.font = `400 ${fontSize}px ${TEXT_FONT}`;
    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";
    ctx.translate(p.x, p.y);
    ctx.rotate(-entity.rotation);
    ctx.fillText(entity.content || " ", 0, 0);
  } else {
    traceEntityPath(ctx, entity, project);
    ctx.stroke();
  }
  ctx.restore();
}

function entityHandles(entity: Entity): HandleDescriptor[] {
  switch (entity.type) {
    case "line":
      return [
        { point: entity.start, kind: "point" },
        { point: entity.end, kind: "point" },
      ];
    case "polyline":
      return entity.points.map((point) => ({ point, kind: "point" as const }));
    case "circle": {
      const handles: HandleDescriptor[] = [{ point: entity.center, kind: "center" }];
      for (let i = 0; i < 4; i++) {
        const a = (i * Math.PI) / 2;
        handles.push({
          point: {
            x: entity.center.x + Math.cos(a) * entity.radius,
            y: entity.center.y + Math.sin(a) * entity.radius,
          },
          kind: "radius",
        });
      }
      return handles;
    }
    case "arc": {
      const endAngle = entity.startAngle + entity.sweepAngle;
      return [
        { point: entity.center, kind: "center" },
        {
          point: {
            x: entity.center.x + Math.cos(entity.startAngle) * entity.radius,
            y: entity.center.y + Math.sin(entity.startAngle) * entity.radius,
          },
          kind: "arcStart",
        },
        {
          point: {
            x: entity.center.x + Math.cos(endAngle) * entity.radius,
            y: entity.center.y + Math.sin(endAngle) * entity.radius,
          },
          kind: "arcEnd",
        },
      ];
    }
    case "dimension":
      return [
        { point: entity.start, kind: "point" },
        { point: entity.end, kind: "point" },
        { point: entity.dimLine, kind: "point" },
      ];
    case "text":
      return [{ point: entity.position, kind: "point" }];
  }
}

function normalizedSignedSweep(sweep: number, sign: number): number {
  const direction = sign < 0 ? -1 : 1;
  let value = sweep;
  while (value * direction < 0) value += direction * TAU;
  while (value * direction > TAU) value -= direction * TAU;
  return value;
}

function gripOrthoReference(entity: Entity, handleIndex: number, fallback: Point): Point {
  switch (entity.type) {
    case "line":
      return handleIndex === 0 ? entity.end : entity.start;
    case "polyline":
      if (handleIndex > 0 && entity.points[handleIndex - 1]) {
        return entity.points[handleIndex - 1];
      }
      if (entity.points[handleIndex + 1]) return entity.points[handleIndex + 1];
      return fallback;
    case "circle":
    case "arc":
      return entity.center;
    case "dimension":
      return handleIndex === 0 ? entity.end : entity.start;
    case "text":
      return fallback;
  }
}

function applyGrip(entity: Entity, handleIndex: number, target: Point): Entity | null {
  switch (entity.type) {
    case "line":
      if (handleIndex === 0) return { ...entity, start: { ...target } };
      if (handleIndex === 1) return { ...entity, end: { ...target } };
      return null;
    case "polyline": {
      if (handleIndex < 0 || handleIndex >= entity.points.length) return null;
      const points = entity.points.map((point, index) =>
        index === handleIndex ? { ...target } : point,
      );
      return { ...entity, points };
    }
    case "circle": {
      if (handleIndex === 0) return { ...entity, center: { ...target } };
      const radius = Math.max(1e-4, distance(target, entity.center));
      return { ...entity, radius };
    }
    case "arc": {
      if (handleIndex === 0) return { ...entity, center: { ...target } };
      const angle = Math.atan2(target.y - entity.center.y, target.x - entity.center.x);
      const sign = Math.sign(entity.sweepAngle) || 1;
      if (handleIndex === 1) {
        const endAngle = entity.startAngle + entity.sweepAngle;
        return {
          ...entity,
          startAngle: angle,
          sweepAngle: normalizedSignedSweep(endAngle - angle, sign),
        };
      }
      if (handleIndex === 2) {
        return {
          ...entity,
          sweepAngle: normalizedSignedSweep(angle - entity.startAngle, sign),
        };
      }
      return null;
    }
    case "dimension":
      if (handleIndex === 0) return { ...entity, start: { ...target } };
      if (handleIndex === 1) return { ...entity, end: { ...target } };
      if (handleIndex === 2) return { ...entity, dimLine: { ...target } };
      return null;
    case "text":
      if (handleIndex === 0) return { ...entity, position: { ...target } };
      return null;
  }
}

function drawHandles(
  ctx: CanvasRenderingContext2D,
  entity: Entity,
  viewport: Viewport,
  size: Size,
  offset: Point = { x: 0, y: 0 },
): void {
  const points = entityHandles(entity);
  ctx.save();
  ctx.lineWidth = 1;
  ctx.strokeStyle = GRIP_STROKE;
  ctx.fillStyle = GRIP_FILL;
  for (const { point: world } of points) {
    const p = worldToScreen({ x: world.x + offset.x, y: world.y + offset.y }, viewport, size);
    ctx.beginPath();
    ctx.rect(Math.round(p.x) - 4, Math.round(p.y) - 4, 8, 8);
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
}

function drawGrid(
  ctx: CanvasRenderingContext2D,
  viewport: Viewport,
  size: Size,
  spacing: number,
): void {
  if (size.width <= 0 || size.height <= 0) return;
  let step = Math.max(spacing, 1e-6);
  while (step * viewport.scale < 26) step *= 10;
  while (step * viewport.scale > 220) step /= 10;

  const topLeft = screenToWorld({ x: 0, y: 0 }, viewport, size);
  const bottomRight = screenToWorld({ x: size.width, y: size.height }, viewport, size);
  const minX = Math.min(topLeft.x, bottomRight.x);
  const maxX = Math.max(topLeft.x, bottomRight.x);
  const minY = Math.min(topLeft.y, bottomRight.y);
  const maxY = Math.max(topLeft.y, bottomRight.y);

  const startX = Math.floor(minX / step);
  const endX = Math.ceil(maxX / step);
  const startY = Math.floor(minY / step);
  const endY = Math.ceil(maxY / step);

  ctx.save();
  ctx.lineWidth = 1;

  const trace = (major: boolean) => {
    ctx.beginPath();
    for (let i = startX; i <= endX; i++) {
      if ((i % 5 === 0) !== major) continue;
      const s = worldToScreen({ x: i * step, y: 0 }, viewport, size);
      ctx.moveTo(Math.round(s.x) + 0.5, 0);
      ctx.lineTo(Math.round(s.x) + 0.5, size.height);
    }
    for (let i = startY; i <= endY; i++) {
      if ((i % 5 === 0) !== major) continue;
      const s = worldToScreen({ x: 0, y: i * step }, viewport, size);
      ctx.moveTo(0, Math.round(s.y) + 0.5);
      ctx.lineTo(size.width, Math.round(s.y) + 0.5);
    }
    ctx.stroke();
  };

  ctx.strokeStyle = "rgba(150, 166, 182, 0.13)";
  trace(false);
  ctx.strokeStyle = "rgba(165, 182, 198, 0.24)";
  trace(true);

  const origin = worldToScreen({ x: 0, y: 0 }, viewport, size);
  ctx.strokeStyle = "rgba(190, 204, 218, 0.32)";
  if (origin.x >= 0 && origin.x <= size.width) {
    ctx.beginPath();
    ctx.moveTo(Math.round(origin.x) + 0.5, 0);
    ctx.lineTo(Math.round(origin.x) + 0.5, size.height);
    ctx.stroke();
  }
  if (origin.y >= 0 && origin.y <= size.height) {
    ctx.beginPath();
    ctx.moveTo(0, Math.round(origin.y) + 0.5);
    ctx.lineTo(size.width, Math.round(origin.y) + 0.5);
    ctx.stroke();
  }
  ctx.restore();
}

function drawUcsIcon(ctx: CanvasRenderingContext2D, size: Size): void {
  const x = 26;
  const y = size.height - 28;
  const length = 34;
  ctx.save();
  ctx.strokeStyle = "rgba(222, 231, 240, 0.82)";
  ctx.fillStyle = "rgba(222, 231, 240, 0.82)";
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.rect(x - 3.5, y - 3.5, 7, 7);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x + length, y);
  ctx.moveTo(x, y);
  ctx.lineTo(x, y - length);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(x + length, y);
  ctx.lineTo(x + length - 6, y - 3.5);
  ctx.lineTo(x + length - 6, y + 3.5);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(x, y - length);
  ctx.lineTo(x - 3.5, y - length + 6);
  ctx.lineTo(x + 3.5, y - length + 6);
  ctx.closePath();
  ctx.fill();
  ctx.font = `600 10px ${TEXT_FONT}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("X", x + length + 9, y);
  ctx.fillText("Y", x, y - length - 9);
  ctx.restore();
}
function visibleWorldBounds(viewport: Viewport, size: Size, padScreen = 48): Bounds {
  const topLeft = screenToWorld({ x: 0, y: 0 }, viewport, size);
  const bottomRight = screenToWorld({ x: size.width, y: size.height }, viewport, size);
  const pad = padScreen / Math.max(viewport.scale, 0.0001);
  return {
    minX: Math.min(topLeft.x, bottomRight.x) - pad,
    maxX: Math.max(topLeft.x, bottomRight.x) + pad,
    minY: Math.min(topLeft.y, bottomRight.y) - pad,
    maxY: Math.max(topLeft.y, bottomRight.y) + pad,
  };
}

/**
 * Renders the non-interactive model scene to a cached backing canvas.
 * Selection, hover, drag previews, drafts and HUD elements are painted by
 * the caller on top so pointer movement does not re-tessellate the model.
 */
function drawBaseScene(
  ctx: CanvasRenderingContext2D,
  document: CadDocument,
  viewport: Viewport,
  size: Size,
  textHeight: number,
  excluded: ReadonlySet<string>,
): void {
  ctx.fillStyle = VIEWPORT_BG;
  ctx.fillRect(0, 0, size.width, size.height);

  if (document.settings.gridEnabled) {
    drawGrid(ctx, viewport, size, document.settings.gridSpacing);
  }

  const layerMap = layerMapOf(document);
  const viewBounds = visibleWorldBounds(viewport, size);

  for (const entity of document.entities) {
    if (excluded.has(entity.id)) continue;
    const layer = layerMap.get(entity.layerId);
    if (!layer?.visible) continue;
    const bounds = entityBoundsWithHeight(entity, textHeight);
    if (bounds && !boundsIntersect(bounds, viewBounds)) continue;
    drawEntityShape(
      ctx,
      entity,
      viewport,
      size,
      entity.color || layer.color,
      false,
      false,
      textHeight,
    );
  }
}

function drawDraft(
  ctx: CanvasRenderingContext2D,
  viewport: Viewport,
  size: Size,
): void {
  const draftState = cad.draft();
  if (!draftState) return;
  const cursor = draftState.cursor;
  const project = (p: Point) => worldToScreen(p, viewport, size);
  const textHeight = textHeightOf(cad.doc());

  ctx.save();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.strokeStyle = DRAFT_COLOR;
  ctx.fillStyle = DRAFT_COLOR;
  ctx.lineWidth = 1.5;
  ctx.setLineDash([7, 5]);

  if (draftState.tool === "line" && draftState.points[0]) {
    const a = project(draftState.points[0]);
    const b = project(cursor);
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
  }

  if (draftState.tool === "polyline") {
    ctx.beginPath();
    draftState.points.forEach((point, index) => {
      const p = project(point);
      if (index === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    });
    const c = project(cursor);
    if (draftState.points.length) ctx.lineTo(c.x, c.y);
    ctx.stroke();
  }

  if (draftState.tool === "rectangle" && draftState.points[0]) {
    const first = draftState.points[0];
    const x1 = Math.min(first.x, cursor.x);
    const x2 = Math.max(first.x, cursor.x);
    const y1 = Math.min(first.y, cursor.y);
    const y2 = Math.max(first.y, cursor.y);
    const corners = [
      project({ x: x1, y: y1 }),
      project({ x: x2, y: y1 }),
      project({ x: x2, y: y2 }),
      project({ x: x1, y: y2 }),
    ];
    ctx.beginPath();
    corners.forEach((p, index) => (index === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
    ctx.closePath();
    ctx.stroke();
  }

  if (draftState.tool === "circle" && draftState.points[0]) {
    const center = draftState.points[0];
    const c = project(center);
    const radius = distance(center, cursor) * viewport.scale;
    ctx.beginPath();
    ctx.arc(c.x, c.y, Math.max(1, radius), 0, TAU);
    ctx.stroke();
  }

  if (draftState.tool === "arc" && draftState.points[0]) {
    if (draftState.points.length === 1) {
      const a = project(draftState.points[0]);
      const b = project(cursor);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    } else if (draftState.points[1]) {
      const arc = arcFromThreePoints(draftState.points[0], draftState.points[1], cursor);
      if (arc) {
        const points = arcSamplePoints(
          {
            id: "preview",
            type: "arc",
            layerId: "preview",
            center: arc.center,
            radius: arc.radius,
            startAngle: arc.startAngle,
            sweepAngle: arc.sweepAngle,
          },
          72,
        );
        ctx.beginPath();
        points.forEach((point, index) => {
          const p = project(point);
          if (index === 0) ctx.moveTo(p.x, p.y);
          else ctx.lineTo(p.x, p.y);
        });
        ctx.stroke();
      }
    }
  }

  if (draftState.tool === "dimension" && draftState.points[0]) {
    if (draftState.points.length === 1) {
      const a = project(draftState.points[0]);
      const b = project(cursor);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    } else if (draftState.points[1]) {
      drawEntityShape(
        ctx,
        {
          id: "preview-dimension",
          type: "dimension",
          layerId: "preview",
          start: draftState.points[0],
          end: draftState.points[1],
          dimLine: cursor,
        },
        viewport,
        size,
        DRAFT_COLOR,
        false,
        false,
        textHeight,
      );
    }
  }

  ctx.setLineDash([]);
  for (const point of draftState.points) {
    const p = project(point);
    ctx.beginPath();
    ctx.rect(p.x - 4, p.y - 4, 8, 8);
    ctx.fillStyle = VIEWPORT_BG;
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
}

function drawSnapMarker(
  ctx: CanvasRenderingContext2D,
  viewport: Viewport,
  size: Size,
): void {
  const snap = cad.snapResult();
  if (!snap || snap.kind === "none") return;
  const p = worldToScreen(snap.point, viewport, size);
  ctx.save();
  ctx.strokeStyle = SNAP_COLOR;
  ctx.fillStyle = "rgba(99, 212, 127, 0.16)";
  ctx.lineWidth = 1.5;
  const r = 7;
  ctx.beginPath();
  if (snap.kind === "endpoint") {
    ctx.rect(p.x - r, p.y - r, r * 2, r * 2);
  } else if (snap.kind === "midpoint") {
    ctx.moveTo(p.x, p.y - r);
    ctx.lineTo(p.x + r, p.y + r);
    ctx.lineTo(p.x - r, p.y + r);
    ctx.closePath();
  } else if (snap.kind === "center") {
    ctx.arc(p.x, p.y, r, 0, TAU);
  } else if (snap.kind === "intersection") {
    ctx.moveTo(p.x, p.y - r);
    ctx.lineTo(p.x + r, p.y);
    ctx.lineTo(p.x, p.y + r);
    ctx.lineTo(p.x - r, p.y);
    ctx.closePath();
  } else {
    ctx.moveTo(p.x - r, p.y);
    ctx.lineTo(p.x + r, p.y);
    ctx.moveTo(p.x, p.y - r);
    ctx.lineTo(p.x, p.y + r);
  }
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

/**
 * Pointer capture keeps drags alive outside the canvas. It is an
 * optimization, not a requirement: some environments (and synthetic test
 * events) have no active pointer, in which case the call throws and the
 * drag would otherwise never start.
 */
function capturePointer(element: Element, pointerId: number): void {
  try {
    element.setPointerCapture(pointerId);
  } catch {
    // Ignore: window-level pointermove/up listeners still drive the drag.
  }
}

export function Canvas2D() {
  let canvasRef: HTMLCanvasElement | undefined;
  let containerRef: HTMLDivElement | undefined;
  let resizeObserver: ResizeObserver | undefined;
  let wheelListener: ((event: WheelEvent) => void) | undefined;
  let keyDownListener: ((event: KeyboardEvent) => void) | undefined;
  let keyUpListener: ((event: KeyboardEvent) => void) | undefined;
  let blurListener: (() => void) | undefined;
  let rafId = 0;
  let spacePressed = false;
  let baseSceneCache: {
    canvas: HTMLCanvasElement;
    document: CadDocument;
    viewport: Viewport;
    width: number;
    height: number;
    dpr: number;
    exclusionKey: string;
  } | null = null;

  const [drag, setDrag] = createSignal<DragState | null>(null);
  const [hoverId, setHoverId] = createSignal<string | null>(null);
  const [pointerInside, setPointerInside] = createSignal(false);
  const [resizeTick, setResizeTick] = createSignal(0);

  function canvasPoint(event: PointerEvent | WheelEvent): Point {
    const rect = canvasRef!.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  }

  function worldPoint(event: PointerEvent | WheelEvent): Point {
    return screenToWorld(canvasPoint(event), cad.viewport(), cad.canvasSize());
  }

  function entityAt(world: Point): string | null {
    const tolerance = 9 / Math.max(cad.viewport().scale, 0.0001);
    const document = cad.doc();
    return nearestEntity(
      document,
      world,
      tolerance,
      hitTestEntityWithHeight,
      textHeightOf(document),
    );
  }

  function gripAt(world: Point): { entityId: string; handleIndex: number } | null {
    const selected = new Set(cad.selectedIds());
    if (!selected.size) return null;
    const document = cad.doc();
    const layerMap = layerMapOf(document);
    const tolerance = 8 / Math.max(cad.viewport().scale, 0.0001);
    for (let i = document.entities.length - 1; i >= 0; i--) {
      const entity = document.entities[i];
      if (!selected.has(entity.id)) continue;
      const layer = layerMap.get(entity.layerId);
      if (!layer?.visible || layer.locked) continue;
      const handles = entityHandles(entity);
      for (let index = 0; index < handles.length; index++) {
        if (distance(handles[index].point, world) <= tolerance) {
          return { entityId: entity.id, handleIndex: index };
        }
      }
    }
    return null;
  }

  function draw(): void {
    const canvas = canvasRef;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const size = cad.canvasSize();
    if (size.width <= 1 || size.height <= 1) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const viewport = cad.viewport();
    const document = cad.doc();
    const selected = new Set(cad.selectedIds());
    const currentDrag = drag();
    const textHeight = textHeightOf(document);
    const layerMap = layerMapOf(document);
    const moveDrag = currentDrag?.kind === "move" ? currentDrag : null;
    const moveOffset = moveDrag
      ? {
          x: moveDrag.currentWorld.x - moveDrag.startWorld.x,
          y: moveDrag.currentWorld.y - moveDrag.startWorld.y,
        }
      : { x: 0, y: 0 };
    const gripDrag = currentDrag?.kind === "grip" ? currentDrag : null;
    const gripPreview = gripDrag?.moved ? gripDrag.preview : null;

    // Entities currently being transformed are omitted from the cached base
    // scene so their original positions do not remain as ghost geometry.
    const excluded = new Set<string>();
    if (moveDrag?.moved) {
      for (const id of moveDrag.ids) excluded.add(id);
    }
    if (gripDrag?.moved) excluded.add(gripDrag.entityId);
    const exclusionKey = [...excluded].sort().join("|");

    if (
      !baseSceneCache ||
      baseSceneCache.document !== document ||
      baseSceneCache.viewport !== viewport ||
      baseSceneCache.width !== size.width ||
      baseSceneCache.height !== size.height ||
      baseSceneCache.dpr !== dpr ||
      baseSceneCache.exclusionKey !== exclusionKey
    ) {
      const base = baseSceneCache?.canvas ?? window.document.createElement("canvas");
      base.width = Math.max(1, Math.round(size.width * dpr));
      base.height = Math.max(1, Math.round(size.height * dpr));
      const baseCtx = base.getContext("2d");
      if (baseCtx) {
        baseCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
        drawBaseScene(baseCtx, document, viewport, size, textHeight, excluded);
      }
      baseSceneCache = {
        canvas: base,
        document,
        viewport,
        width: size.width,
        height: size.height,
        dpr,
        exclusionKey,
      };
    }

    ctx.drawImage(baseSceneCache.canvas, 0, 0, size.width, size.height);

    const viewBounds = visibleWorldBounds(viewport, size);

    // Interactive overlay: selection/hover highlights, drag offsets and grips.
    for (const entity of document.entities) {
      const layer = layerMap.get(entity.layerId);
      if (!layer?.visible) continue;
      if (gripPreview && gripDrag && entity.id === gripDrag.entityId) continue;
      const isSelected = selected.has(entity.id);
      const isHovered = hoverId() === entity.id;
      const isMoving = Boolean(moveDrag?.moved && moveDrag.ids.includes(entity.id));
      if (!isSelected && !isHovered && !isMoving) continue;

      const offset = isMoving ? moveOffset : { x: 0, y: 0 };
      const bounds = entityBoundsWithHeight(entity, textHeight);
      if (bounds && !boundsIntersect(offsetBounds(bounds, offset), viewBounds)) continue;
      drawEntityShape(
        ctx,
        entity,
        viewport,
        size,
        entity.color || layer.color,
        isSelected,
        isHovered,
        textHeight,
        isMoving ? moveOffset : undefined,
      );
      if (isSelected) {
        drawHandles(ctx, entity, viewport, size, isMoving ? moveOffset : undefined);
      }
    }

    if (gripPreview) {
      const layer = layerMap.get(gripPreview.layerId);
      drawEntityShape(
        ctx,
        gripPreview,
        viewport,
        size,
        gripPreview.color || layer?.color || "#dbe7f3",
        true,
        false,
        textHeight,
      );
      drawHandles(ctx, gripPreview, viewport, size);
    }

    drawDraft(ctx, viewport, size);
    drawSnapMarker(ctx, viewport, size);
    drawUcsIcon(ctx, size);

    if (pointerInside() && cad.cursorWorld() && currentDrag?.kind !== "pan") {
      const cursor = worldToScreen(cad.cursorWorld()!, viewport, size);
      ctx.save();
      // AutoCAD-style full-width crosshair with a small center pickbox.
      ctx.strokeStyle = CROSSHAIR_COLOR;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, Math.round(cursor.y) + 0.5);
      ctx.lineTo(size.width, Math.round(cursor.y) + 0.5);
      ctx.moveTo(Math.round(cursor.x) + 0.5, 0);
      ctx.lineTo(Math.round(cursor.x) + 0.5, size.height);
      ctx.stroke();
      ctx.strokeStyle = "rgba(245, 249, 252, 0.82)";
      ctx.lineWidth = 1.1;
      ctx.strokeRect(Math.round(cursor.x) - 5.5, Math.round(cursor.y) - 5.5, 11, 11);
      ctx.restore();
    }

    if (currentDrag?.kind === "marquee") {
      const a = worldToScreen(currentDrag.startWorld, viewport, size);
      const b = worldToScreen(currentDrag.currentWorld, viewport, size);
      const x = Math.min(a.x, b.x);
      const y = Math.min(a.y, b.y);
      const w = Math.abs(b.x - a.x);
      const h = Math.abs(b.y - a.y);
      const windowMode = b.x >= a.x;
      ctx.save();
      ctx.fillStyle = windowMode ? "rgba(79, 168, 255, 0.12)" : "rgba(99, 212, 127, 0.10)";
      ctx.strokeStyle = windowMode ? "rgba(116, 188, 255, 0.95)" : "rgba(111, 220, 143, 0.95)";
      ctx.lineWidth = 1.1;
      ctx.setLineDash(windowMode ? [] : [6, 4]);
      ctx.fillRect(x, y, w, h);
      ctx.strokeRect(x + 0.5, y + 0.5, w, h);
      ctx.restore();
    }
  }

  function requestDraw(): void {
    if (rafId) return;
    rafId = requestAnimationFrame(() => {
      rafId = 0;
      draw();
    });
  }

  createEffect(() => {
    cad.doc();
    cad.viewport();
    cad.selectedIds();
    cad.draft();
    cad.snapResult();
    cad.cursorWorld();
    cad.canvasSize();
    cad.activeTool();
    resizeTick();
    drag();
    hoverId();
    pointerInside();
    requestDraw();
  });

  onMount(() => {
    const canvas = canvasRef;
    const container = containerRef;
    if (!canvas || !container) return;

    const resize = () => {
      const rect = container.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const pixelWidth = Math.max(1, Math.round(rect.width * dpr));
      const pixelHeight = Math.max(1, Math.round(rect.height * dpr));
      // Assigning canvas dimensions clears the bitmap, so only do it when the
      // backing store actually changes. The tick still requests a redraw.
      if (canvas.width !== pixelWidth) canvas.width = pixelWidth;
      if (canvas.height !== pixelHeight) canvas.height = pixelHeight;
      canvas.style.width = `${Math.max(1, rect.width)}px`;
      canvas.style.height = `${Math.max(1, rect.height)}px`;
      cad.setCanvasSize({ width: rect.width, height: rect.height });
      setResizeTick((tick) => tick + 1);
    };

    resizeObserver = new ResizeObserver(resize);
    resizeObserver.observe(container);
    resize();
    requestAnimationFrame(() => cad.zoomFit());

    wheelListener = (event: WheelEvent) => {
      event.preventDefault();
      const point = canvasPoint(event);
      const factor = Math.exp(-event.deltaY * 0.0014);
      cad.zoomBy(factor, point);
    };
    canvas.addEventListener("wheel", wheelListener, { passive: false });

    keyDownListener = (event: KeyboardEvent) => {
      const target = event.target;
      const isFormControl =
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target instanceof HTMLSelectElement ||
        target instanceof HTMLButtonElement;
      if (event.code === "Space" && !isFormControl) {
        spacePressed = true;
        event.preventDefault();
      }
    };
    keyUpListener = (event: KeyboardEvent) => {
      if (event.code === "Space") spacePressed = false;
    };
    blurListener = () => {
      spacePressed = false;
    };
    window.addEventListener("keydown", keyDownListener);
    window.addEventListener("keyup", keyUpListener);
    window.addEventListener("blur", blurListener);
  });

  onCleanup(() => {
    if (rafId) cancelAnimationFrame(rafId);
    resizeObserver?.disconnect();
    if (wheelListener && canvasRef) canvasRef.removeEventListener("wheel", wheelListener);
    if (keyDownListener) window.removeEventListener("keydown", keyDownListener);
    if (keyUpListener) window.removeEventListener("keyup", keyUpListener);
    if (blurListener) window.removeEventListener("blur", blurListener);
  });

  function handlePointerDown(event: PointerEvent): void {
    const canvas = canvasRef;
    if (!canvas) return;
    // Keep keyboard focus on the drawing surface after a click so Delete,
    // Space-pan and Enter act on the canvas rather than a previously
    // focused ribbon button.
    try {
      canvas.focus({ preventScroll: true });
    } catch {
      canvas.focus();
    }
    const raw = worldPoint(event);

    if (event.button === 1 || event.button === 2 || (event.button === 0 && spacePressed)) {
      event.preventDefault();
      capturePointer(canvas, event.pointerId);
      setDrag({ kind: "pan", pointerId: event.pointerId });
      return;
    }

    if (event.button !== 0) return;
    const tool = cad.activeTool();

    if (tool === "select") {
      cad.updatePointer(raw);
      const grip = event.shiftKey ? null : gripAt(raw);
      if (grip) {
        const startWorld = cad.resolveDragPoint(raw);
        capturePointer(canvas, event.pointerId);
        setDrag({
          kind: "grip",
          pointerId: event.pointerId,
          entityId: grip.entityId,
          handleIndex: grip.handleIndex,
          startPointer: raw,
          startWorld,
          currentWorld: startWorld,
          moved: false,
          preview: null,
        });
        return;
      }
      const hit = entityAt(raw);
      if (event.shiftKey && hit) {
        cad.toggleSelection(hit);
        return;
      }
      if (hit) {
        let ids = cad.selectedIds();
        if (!ids.includes(hit)) {
          cad.selectOnly(hit);
          ids = [hit];
        }
        const startWorld = cad.resolveDragPoint(raw);
        capturePointer(canvas, event.pointerId);
        setDrag({
          kind: "move",
          pointerId: event.pointerId,
          startPointer: raw,
          startWorld,
          currentWorld: startWorld,
          ids,
          moved: false,
        });
      } else {
        if (!event.shiftKey) cad.clearSelection();
        capturePointer(canvas, event.pointerId);
        setDrag({
          kind: "marquee",
          pointerId: event.pointerId,
          startWorld: raw,
          currentWorld: raw,
          additive: event.shiftKey,
          moved: false,
        });
      }
      return;
    }

    if (tool === "erase") {
      cad.updatePointer(raw);
      const hit = entityAt(raw);
      if (hit) cad.deleteEntitiesByIds([hit]);
      return;
    }

    cad.submitPoint(raw);
    capturePointer(canvas, event.pointerId);
  }

  function handlePointerMove(event: PointerEvent): void {
    const raw = worldPoint(event);
    const currentDrag = drag();

    if (currentDrag?.kind === "pan") {
      cad.panByScreen({ x: event.movementX || 0, y: event.movementY || 0 });
      return;
    }

    if (currentDrag?.kind === "marquee") {
      const moved =
        currentDrag.moved ||
        distance(raw, currentDrag.startWorld) * cad.viewport().scale > 3;
      setDrag({ ...currentDrag, currentWorld: raw, moved });
      return;
    }

    if (currentDrag?.kind === "move") {
      const target = cad.resolveDragPoint(raw, currentDrag.startWorld);
      const moved =
        currentDrag.moved ||
        distance(raw, currentDrag.startPointer) * cad.viewport().scale > 3;
      setDrag({ ...currentDrag, currentWorld: target, moved });
      return;
    }

    if (currentDrag?.kind === "grip") {
      const entity = cad.doc().entities.find((candidate) => candidate.id === currentDrag.entityId);
      const reference = entity
        ? gripOrthoReference(entity, currentDrag.handleIndex, currentDrag.startWorld)
        : currentDrag.startWorld;
      const target = cad.resolveDragPoint(raw, reference);
      const moved =
        currentDrag.moved ||
        distance(raw, currentDrag.startPointer) * cad.viewport().scale > 3;
      const preview = moved && entity ? applyGrip(entity, currentDrag.handleIndex, target) : null;
      setDrag({ ...currentDrag, currentWorld: target, moved, preview });
      return;
    }

    cad.updatePointer(raw);
    setHoverId(entityAt(raw));
  }

  function handlePointerUp(event: PointerEvent): void {
    const currentDrag = drag();
    const canvas = canvasRef;

    if (currentDrag?.kind === "marquee") {
      const viewport = cad.viewport();
      const size = cad.canvasSize();
      const bounds = boundsFromPoints([currentDrag.startWorld, currentDrag.currentWorld]);
      if (bounds && currentDrag.moved) {
        const startScreen = worldToScreen(currentDrag.startWorld, viewport, size);
        const currentScreen = worldToScreen(currentDrag.currentWorld, viewport, size);
        const windowMode = currentScreen.x >= startScreen.x;
        const document = cad.doc();
        const layerMap = layerMapOf(document);
        const textHeight = textHeightOf(document);
        const ids: string[] = [];
        for (const entity of document.entities) {
          const layer = layerMap.get(entity.layerId);
          if (!layer?.visible) continue;
          const entityBoundsValue = entityBoundsWithHeight(entity, textHeight);
          if (!entityBoundsValue) continue;
          if (windowMode) {
            const contained =
              entityBoundsValue.minX >= bounds.minX - 1e-7 &&
              entityBoundsValue.maxX <= bounds.maxX + 1e-7 &&
              entityBoundsValue.minY >= bounds.minY - 1e-7 &&
              entityBoundsValue.maxY <= bounds.maxY + 1e-7;
            if (contained) ids.push(entity.id);
          } else if (boundsIntersect(entityBoundsValue, bounds)) {
            ids.push(entity.id);
          }
        }
        if (currentDrag.additive) {
          cad.setSelection([...new Set([...cad.selectedIds(), ...ids])]);
        } else {
          cad.setSelection(ids);
        }
      } else if (!currentDrag.additive) {
        cad.clearSelection();
      }
    }

    if (currentDrag?.kind === "move" && currentDrag.moved) {
      const dx = currentDrag.currentWorld.x - currentDrag.startWorld.x;
      const dy = currentDrag.currentWorld.y - currentDrag.startWorld.y;
      cad.moveIdsBy(currentDrag.ids, dx, dy);
    }

    if (currentDrag?.kind === "grip" && currentDrag.moved && currentDrag.preview) {
      cad.updateEntity(currentDrag.preview);
    }

    if (canvas) {
      try {
        if (canvas.hasPointerCapture(event.pointerId)) canvas.releasePointerCapture(event.pointerId);
      } catch {
        // Ignore release errors.
      }
    }
    setDrag(null);
  }

  function handleDoubleClick(): void {
    if (cad.activeTool() === "polyline") cad.finishPolyline(false);
  }

  return (
    <div class="canvas-stage" ref={containerRef}>
      <canvas
        ref={canvasRef}
        class="cad-canvas"
        tabIndex={-1}
        data-tool={cad.activeTool()}
        data-dragging={drag()?.kind ?? "none"}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onDblClick={handleDoubleClick}
        onPointerEnter={() => setPointerInside(true)}
        onPointerLeave={() => setPointerInside(false)}
        onContextMenu={(event) => event.preventDefault()}
      />

      <div class="viewport-controls" aria-hidden="true">
        <span class="viewport-control">[-]</span>
        <span class="viewport-control">Top</span>
        <span class="viewport-control">2D Wireframe</span>
      </div>

      <div class="viewcube" aria-hidden="true">
        <span class="viewcube-face">TOP</span>
      </div>

      <div class="canvas-nav" aria-label="View navigation">
        <button class="icon-button" type="button" title="Zoom in" aria-label="Zoom in" onClick={() => cad.zoomIn()}>
          <Icon name="zoomIn" size={16} />
        </button>
        <button class="icon-button" type="button" title="Zoom out" aria-label="Zoom out" onClick={() => cad.zoomOut()}>
          <Icon name="zoomOut" size={16} />
        </button>
        <button class="icon-button" type="button" title="Zoom to extents" aria-label="Zoom to extents" onClick={() => cad.zoomFit()}>
          <Icon name="fit" size={16} />
        </button>
      </div>
    </div>
  );
}
