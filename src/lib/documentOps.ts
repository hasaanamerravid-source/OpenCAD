import type {
  Bounds,
  CadDocument,
  DocumentSettings,
  Entity,
  Layer,
  Point,
} from "../types/cad";
import {
  combineBounds,
  createDimension,
  documentBounds,
  entityBounds,
  rotateEntity,
  transformEntity,
  uid,
} from "./geometry";

export const DEFAULT_LAYER_ID = "layer_0";
export const DEFAULT_TEXT_HEIGHT = 10;

export function defaultSettings(): DocumentSettings {
  return {
    units: "mm",
    gridEnabled: true,
    gridSpacing: 20,
    snapEnabled: false,
    snapSpacing: 5,
    objectSnapEnabled: true,
    orthoEnabled: false,
    polarEnabled: true,
    showLineWeights: true,
    textHeight: DEFAULT_TEXT_HEIGHT,
  };
}

export function createLayer(
  name: string,
  color: string,
  options: Partial<Layer> = {},
): Layer {
  return {
    id: uid("layer"),
    name,
    color,
    visible: true,
    locked: false,
    description: "",
    ...options,
  };
}

export function createDefaultDocument(name = "Untitled Drawing"): CadDocument {
  const now = new Date().toISOString();
  return {
    id: uid("doc"),
    name,
    format: "opencad-json",
    version: 1,
    units: "mm",
    createdAt: now,
    modifiedAt: now,
    layers: [
      {
        id: DEFAULT_LAYER_ID,
        name: "0",
        color: "#d7dce2",
        visible: true,
        locked: false,
        description: "Default geometry layer",
      },
      createLayer("Walls", "#6aa6d8", { description: "Architectural and structural walls" }),
      createLayer("Mechanical", "#58b3a8", { description: "Mechanical components" }),
      createLayer("Dimensions", "#d6b25e", { description: "Dimensions and annotations" }),
      createLayer("Construction", "#8b949e", { description: "Construction geometry" }),
    ],
    entities: [],
    settings: defaultSettings(),
    metadata: {
      generator: "OpenCAD 1.1.1",
    },
  };
}

/** Optional demo drawing for the help menu. New documents start blank. */
export function createStarterDocument(): CadDocument {
  const doc = createDefaultDocument("OpenCAD Starter");
  const layerWalls = doc.layers[1].id;
  const layerMech = doc.layers[2].id;
  const layerDim = doc.layers[3].id;
  const layerConstruction = doc.layers[4].id;

  const rect = (x: number, y: number, w: number, h: number, layerId: string): Entity => ({
    id: uid("ent"),
    type: "polyline",
    layerId,
    closed: true,
    points: [
      { x, y },
      { x: x + w, y },
      { x: x + w, y: y + h },
      { x, y: y + h },
    ],
  });

  doc.entities = [
    rect(40, 40, 420, 280, layerWalls),
    rect(80, 80, 150, 95, layerWalls),
    rect(270, 80, 150, 95, layerWalls),
    rect(80, 205, 340, 75, layerWalls),
    {
      id: uid("ent"),
      type: "circle",
      layerId: layerMech,
      center: { x: 155, y: 127.5 },
      radius: 28,
    },
    {
      id: uid("ent"),
      type: "circle",
      layerId: layerMech,
      center: { x: 345, y: 127.5 },
      radius: 28,
    },
    {
      id: uid("ent"),
      type: "circle",
      layerId: layerMech,
      center: { x: 250, y: 242.5 },
      radius: 24,
    },
    {
      id: uid("ent"),
      type: "circle",
      layerId: layerMech,
      center: { x: 250, y: 242.5 },
      radius: 10,
    },
    {
      id: uid("ent"),
      type: "line",
      layerId: layerConstruction,
      start: { x: 20, y: 180 },
      end: { x: 480, y: 180 },
    },
    {
      id: uid("ent"),
      type: "line",
      layerId: layerConstruction,
      start: { x: 250, y: 20 },
      end: { x: 250, y: 340 },
    },
    createDimension(
      { x: 40, y: 40 },
      { x: 460, y: 40 },
      { x: 250, y: 8 },
      layerDim,
    ),
    createDimension(
      { x: 40, y: 40 },
      { x: 40, y: 320 },
      { x: 8, y: 180 },
      layerDim,
    ),
    createDimension(
      { x: 155, y: 127.5 },
      { x: 345, y: 127.5 },
      { x: 250, y: 92 },
      layerDim,
    ),
    {
      id: uid("ent"),
      type: "text",
      layerId: layerDim,
      position: { x: 40, y: 350 },
      content: "MOUNTING BRACKET",
      height: 13,
      rotation: 0,
    },
    {
      id: uid("ent"),
      type: "text",
      layerId: layerDim,
      position: { x: 365, y: 350 },
      content: "UNITS: mm",
      height: 9,
      rotation: 0,
    },
  ];
  doc.metadata.starter = "true";
  return doc;
}

export function touchDocument(doc: CadDocument): CadDocument {
  return { ...doc, modifiedAt: new Date().toISOString() };
}

export function addEntities(doc: CadDocument, entities: Entity[]): CadDocument {
  if (!entities.length) return doc;
  return touchDocument({ ...doc, entities: [...doc.entities, ...entities] });
}

export function addEntity(doc: CadDocument, entity: Entity): CadDocument {
  return addEntities(doc, [entity]);
}

export function replaceEntity(doc: CadDocument, entity: Entity): CadDocument {
  return touchDocument({
    ...doc,
    entities: doc.entities.map((existing) => (existing.id === entity.id ? entity : existing)),
  });
}

export function replaceEntities(doc: CadDocument, entities: Entity[]): CadDocument {
  const map = new Map(entities.map((entity) => [entity.id, entity]));
  return touchDocument({
    ...doc,
    entities: doc.entities.map((existing) => map.get(existing.id) ?? existing),
  });
}

export function deleteEntities(doc: CadDocument, ids: string[]): CadDocument {
  const set = new Set(ids);
  return touchDocument({
    ...doc,
    entities: doc.entities.filter((entity) => !set.has(entity.id)),
  });
}

export function moveEntities(
  doc: CadDocument,
  ids: string[],
  dx: number,
  dy: number,
): CadDocument {
  if (!ids.length || (Math.abs(dx) < 1e-12 && Math.abs(dy) < 1e-12)) return doc;
  const set = new Set(ids);
  return touchDocument({
    ...doc,
    entities: doc.entities.map((entity) =>
      set.has(entity.id) ? transformEntity(entity, dx, dy) : entity,
    ),
  });
}

export function duplicateEntities(
  doc: CadDocument,
  ids: string[],
  offset: Point = { x: 12, y: 12 },
): { document: CadDocument; newIds: string[] } {
  const set = new Set(ids);
  const copies: Entity[] = [];
  const newIds: string[] = [];
  for (const entity of doc.entities) {
    if (!set.has(entity.id)) continue;
    const copy = transformEntity(entity, offset.x, offset.y);
    copy.id = uid("ent");
    newIds.push(copy.id);
    copies.push(copy);
  }
  return { document: addEntities(doc, copies), newIds };
}

export function rotateEntities(
  doc: CadDocument,
  ids: string[],
  angle: number,
  origin?: Point,
): CadDocument {
  const set = new Set(ids);
  return touchDocument({
    ...doc,
    entities: doc.entities.map((entity) =>
      set.has(entity.id)
        ? rotateEntity(entity, angle, origin, doc.settings.textHeight)
        : entity,
    ),
  });
}

export function isProtectedLayer(layer: Pick<Layer, "id" | "name">): boolean {
  return layer.id === DEFAULT_LAYER_ID || layer.name.trim() === "0";
}

export function layerNameExists(
  doc: CadDocument,
  name: string,
  excludeLayerId?: string,
): boolean {
  const normalized = name.trim().toLowerCase();
  return doc.layers.some(
    (layer) =>
      layer.id !== excludeLayerId && layer.name.trim().toLowerCase() === normalized,
  );
}

/** Returns a case-insensitively unique layer name, appending “ 2”, “ 3”, … when needed. */
export function uniqueLayerName(
  doc: CadDocument,
  desired: string,
  excludeLayerId?: string,
): string {
  const requested = desired.trim() || "Layer";
  if (!layerNameExists(doc, requested, excludeLayerId)) return requested;
  // Number against the existing layer's spelling so "walls" -> "Walls 2"
  // when the document already contains "Walls".
  const existing = doc.layers.find(
    (layer) =>
      layer.id !== excludeLayerId &&
      layer.name.trim().toLowerCase() === requested.toLowerCase(),
  );
  const base = existing?.name.trim() || requested;
  for (let suffix = 2; ; suffix++) {
    const candidate = `${base} ${suffix}`;
    if (!layerNameExists(doc, candidate, excludeLayerId)) return candidate;
  }
}

export function addLayer(doc: CadDocument, layer: Layer): CadDocument {
  const uniqueName = uniqueLayerName(doc, layer.name);
  return touchDocument({
    ...doc,
    layers: [...doc.layers, { ...layer, name: uniqueName }],
  });
}

export function updateLayer(doc: CadDocument, layer: Layer): CadDocument {
  const existing = doc.layers.find((candidate) => candidate.id === layer.id);
  if (!existing) return doc;
  const name = layer.name.trim();
  if (!name) return doc;
  if (isProtectedLayer(existing) && name !== existing.name) return doc;
  if (layerNameExists(doc, name, layer.id)) return doc;
  return touchDocument({
    ...doc,
    layers: doc.layers.map((candidate) =>
      candidate.id === layer.id ? { ...layer, name } : candidate,
    ),
  });
}

export function deleteLayer(doc: CadDocument, layerId: string): CadDocument {
  const layer = doc.layers.find((candidate) => candidate.id === layerId);
  if (!layer || isProtectedLayer(layer)) return doc;
  return touchDocument({
    ...doc,
    layers: doc.layers.filter((candidate) => candidate.id !== layerId),
    entities: doc.entities.filter((entity) => entity.layerId !== layerId),
  });
}

/** Combined bounds of a subset of entities, used for shared rotation origin and selection reference. */
/** Combined bounds of one or more entities, honouring the document dimension text height. */
export function combinedBounds(
  entities: Entity[],
  textHeight = DEFAULT_TEXT_HEIGHT,
): Bounds | null {
  return documentBounds(entities, textHeight);
}

export function selectionBounds(
  doc: CadDocument,
  ids: string[],
): Bounds | null {
  const set = new Set(ids);
  return combineBounds(
    doc.entities
      .filter((entity) => set.has(entity.id))
      .map((entity) => entityBounds(entity, doc.settings.textHeight)),
  );
}

/** Scales all drawing geometry (coordinates, radii, text heights) by `factor`. */
export function scaleDocumentGeometry(doc: CadDocument, factor: number): CadDocument {
  if (!Number.isFinite(factor) || Math.abs(factor - 1) < 1e-12) return doc;
  const scale = (p: Point): Point => ({ x: p.x * factor, y: p.y * factor });
  const entities = doc.entities.map((entity): Entity => {
    switch (entity.type) {
      case "line":
        return { ...entity, start: scale(entity.start), end: scale(entity.end) };
      case "polyline":
        return { ...entity, points: entity.points.map(scale) };
      case "circle":
        return { ...entity, center: scale(entity.center), radius: entity.radius * factor };
      case "arc":
        return { ...entity, center: scale(entity.center), radius: entity.radius * factor };
      case "text":
        return { ...entity, position: scale(entity.position), height: entity.height * factor };
      case "dimension":
        return {
          ...entity,
          start: scale(entity.start),
          end: scale(entity.end),
          dimLine: scale(entity.dimLine),
        };
    }
  });
  return touchDocument({
    ...doc,
    entities,
    settings: { ...doc.settings, textHeight: doc.settings.textHeight * factor },
  });
}

export function updateSettings(
  doc: CadDocument,
  patch: Partial<DocumentSettings>,
): CadDocument {
  return touchDocument({ ...doc, settings: { ...doc.settings, ...patch } });
}

export function renameDocument(doc: CadDocument, name: string): CadDocument {
  return touchDocument({ ...doc, name: name.trim() || doc.name });
}

export function layerEntityCount(doc: CadDocument, layerId: string): number {
  return doc.entities.reduce((count, entity) => count + (entity.layerId === layerId ? 1 : 0), 0);
}

export function isLayerEditable(doc: CadDocument, layerId: string): boolean {
  const layer = doc.layers.find((candidate) => candidate.id === layerId);
  return Boolean(layer?.visible && !layer.locked);
}
