import type {
  CadDocument,
  DocumentSettings,
  Entity,
  Layer,
  Point,
} from "../types/cad";
import { createDimension, transformEntity, uid } from "./geometry";

export const DEFAULT_LAYER_ID = "layer_0";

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
      generator: "OpenCAD 1.1.0",
      profile: "professional-2d",
    },
  };
}

/** A small, editable starter drawing shown on first launch. New documents remain blank. */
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
      set.has(entity.id) ? transformRotate(entity, angle, origin) : entity,
    ),
  });
}

// Local import avoids a circular-looking public API while keeping geometry pure.
import { rotateEntity } from "./geometry";
function transformRotate(entity: Entity, angle: number, origin?: Point): Entity {
  return rotateEntity(entity, angle, origin);
}

export function addLayer(doc: CadDocument, layer: Layer): CadDocument {
  return touchDocument({ ...doc, layers: [...doc.layers, layer] });
}

export function updateLayer(doc: CadDocument, layer: Layer): CadDocument {
  return touchDocument({
    ...doc,
    layers: doc.layers.map((existing) => (existing.id === layer.id ? layer : existing)),
  });
}

export function deleteLayer(doc: CadDocument, layerId: string): CadDocument {
  return touchDocument({
    ...doc,
    layers: doc.layers.filter((layer) => layer.id !== layerId),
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
