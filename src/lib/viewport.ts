import type { Bounds, Point, Viewport } from "../types/cad";
import { clamp, documentBounds } from "./geometry";
import type { CadDocument } from "../types/cad";

export interface Size {
  width: number;
  height: number;
}

export function worldToScreen(world: Point, viewport: Viewport, size: Size): Point {
  return {
    x: size.width / 2 + (world.x - viewport.center.x) * viewport.scale,
    y: size.height / 2 - (world.y - viewport.center.y) * viewport.scale,
  };
}

export function screenToWorld(screen: Point, viewport: Viewport, size: Size): Point {
  return {
    x: viewport.center.x + (screen.x - size.width / 2) / viewport.scale,
    y: viewport.center.y - (screen.y - size.height / 2) / viewport.scale,
  };
}

export function computeFitViewport(
  document: CadDocument,
  size: Size,
  padding = 96,
  textHeight?: number,
): Viewport {
  const visibleLayerIds = new Set(
    document.layers.filter((layer) => layer.visible).map((layer) => layer.id),
  );
  const visibleEntities = document.entities.filter((entity) =>
    visibleLayerIds.has(entity.layerId),
  );
  const bounds: Bounds | null = documentBounds(visibleEntities, textHeight);
  if (!bounds || visibleEntities.length === 0) {
    return { scale: 1, center: { x: 160, y: 110 } };
  }

  const width = Math.max(bounds.maxX - bounds.minX, 1);
  const height = Math.max(bounds.maxY - bounds.minY, 1);
  const availableWidth = Math.max(size.width - padding * 2, 100);
  const availableHeight = Math.max(size.height - padding * 2, 100);
  const scale = clamp(
    Math.min(availableWidth / width, availableHeight / height),
    0.005,
    100000,
  );

  return {
    scale,
    center: {
      x: (bounds.minX + bounds.maxX) / 2,
      y: (bounds.minY + bounds.maxY) / 2,
    },
  };
}

export function zoomAroundScreenPoint(
  viewport: Viewport,
  size: Size,
  screen: Point,
  factor: number,
): Viewport {
  const world = screenToWorld(screen, viewport, size);
  const scale = clamp(viewport.scale * factor, 0.005, 250000);
  return {
    scale,
    center: {
      x: world.x - (screen.x - size.width / 2) / scale,
      y: world.y + (screen.y - size.height / 2) / scale,
    },
  };
}

export function panViewportByScreen(
  viewport: Viewport,
  screenDelta: Point,
): Viewport {
  return {
    ...viewport,
    center: {
      x: viewport.center.x - screenDelta.x / viewport.scale,
      y: viewport.center.y + screenDelta.y / viewport.scale,
    },
  };
}

export function formatZoom(scale: number): string {
  if (scale >= 10) return `${Math.round(scale * 100)}%`;
  if (scale >= 1) return `${Math.round(scale * 100)}%`;
  return `${(scale * 100).toFixed(1)}%`;
}
