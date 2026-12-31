import { createSignal } from "solid-js";
import type {
  CadDocument,
  ChatMessage,
  DocumentSettings,
  DraftState,
  Entity,
  Layer,
  Point,
  SnapResult,
  ToolId,
  Viewport,
} from "../types/cad";
import {
  addEntity as addEntityOp,
  addLayer as addLayerOp,
  createDefaultDocument,
  createLayer,
  createStarterDocument,
  deleteLayer as deleteLayerOp,
  deleteEntities as deleteEntitiesOp,
  duplicateEntities as duplicateEntitiesOp,
  moveEntities as moveEntitiesOp,
  renameDocument as renameDocumentOp,
  replaceEntities as replaceEntitiesOp,
  replaceEntity as replaceEntityOp,
  rotateEntities as rotateEntitiesOp,
  updateLayer as updateLayerOp,
  updateSettings as updateSettingsOp,
} from "../lib/documentOps";
import {
  arcFromThreePoints,
  createArc,
  createCircle,
  createDimension,
  createLine,
  createPolyline,
  createText,
  distance,
  uid,
} from "../lib/geometry";
import { orthoPoint, snapPoint } from "../lib/snap";
import {
  computeFitViewport,
  panViewportByScreen,
  zoomAroundScreenPoint,
} from "../lib/viewport";
import { cadApi, type AppInfo } from "../lib/api";

type BooleanSetting = {
  [K in keyof DocumentSettings]: DocumentSettings[K] extends boolean ? K : never;
}[keyof DocumentSettings];

const initialDocument = createStarterDocument();

const [doc, setDoc] = createSignal<CadDocument>(initialDocument);
const [past, setPast] = createSignal<CadDocument[]>([]);
const [future, setFuture] = createSignal<CadDocument[]>([]);
const [selectedIds, setSelectedIds] = createSignal<string[]>([]);
const [activeTool, setActiveTool] = createSignal<ToolId>("select");
const [activeLayerId, setActiveLayerId] = createSignal<string>(initialDocument.layers[0].id);
const [viewport, setViewport] = createSignal<Viewport>(
  computeFitViewport(initialDocument, { width: 1280, height: 760 }),
);
const [canvasSize, setCanvasSizeSignal] = createSignal({ width: 1280, height: 760 });
const [cursorWorld, setCursorWorld] = createSignal<Point | null>(null);
const [snapResult, setSnapResult] = createSignal<SnapResult | null>(null);
const [draft, setDraft] = createSignal<DraftState | null>(null);
const [filePath, setFilePath] = createSignal<string | null>(null);
const [dirty, setDirty] = createSignal(false);
const [busy, setBusy] = createSignal(false);
const compactWorkspace = typeof window !== "undefined" && window.innerWidth < 1280;
const [showHelp, setShowHelp] = createSignal(false);
const [leftPanelOpen, setLeftPanelOpen] = createSignal(!compactWorkspace);
const [rightPanelOpen, setRightPanelOpen] = createSignal(!compactWorkspace);
const [appInfo, setAppInfo] = createSignal<AppInfo | null>(null);
const [messages, setMessages] = createSignal<ChatMessage[]>([
  {
    id: uid("msg"),
    kind: "info",
    text: "Ready.",
    time: Date.now(),
  },
]);

function pushMessage(text: string, kind: ChatMessage["kind"] = "info"): void {
  setMessages((current) => [
    ...current.slice(-249),
    { id: uid("msg"), kind, text, time: Date.now() },
  ]);
}

function pruneSelection(next: CadDocument): void {
  const valid = new Set(next.entities.map((entity) => entity.id));
  setSelectedIds((current) => current.filter((id) => valid.has(id)));
}

function commit(next: CadDocument, message?: string, kind: ChatMessage["kind"] = "success"): void {
  const current = doc();
  if (next === current) return;
  setPast((history) => [...history, current].slice(-120));
  setDoc(next);
  setFuture([]);
  setDirty(true);
  pruneSelection(next);
  if (message) pushMessage(message, kind);
}

function resetWorkspace(next: CadDocument, path: string | null): void {
  setDoc(next);
  setPast([]);
  setFuture([]);
  setSelectedIds([]);
  setDraft(null);
  setSnapResult(null);
  setFilePath(path);
  setDirty(false);
  setActiveLayerId(next.layers[0]?.id ?? "layer_0");
  setViewport(computeFitViewport(next, canvasSize()));
}

async function initializeApp(): Promise<void> {
  try {
    setAppInfo(await cadApi.appInfo());
  } catch (error) {
    pushMessage(`Application info unavailable: ${String(error)}`, "warning");
  }
}

function undo(): void {
  const previous = past().at(-1);
  if (!previous) {
    pushMessage("Nothing to undo.", "warning");
    return;
  }
  setPast((history) => history.slice(0, -1));
  setFuture((history) => [doc(), ...history].slice(0, 120));
  setDoc(previous);
  setDirty(true);
  pruneSelection(previous);
  pushMessage("Undo.", "info");
}

function redo(): void {
  const next = future()[0];
  if (!next) {
    pushMessage("Nothing to redo.", "warning");
    return;
  }
  setFuture((history) => history.slice(1));
  setPast((history) => [...history, doc()].slice(-120));
  setDoc(next);
  setDirty(true);
  pruneSelection(next);
  pushMessage("Redo.", "info");
}

function selectOnly(id: string): void {
  setSelectedIds([id]);
}

function toggleSelection(id: string): void {
  setSelectedIds((current) =>
    current.includes(id) ? current.filter((value) => value !== id) : [...current, id],
  );
}

function setSelection(ids: string[]): void {
  setSelectedIds([...new Set(ids)]);
}

function selectAll(): void {
  const layerById = new Map(doc().layers.map((layer) => [layer.id, layer]));
  setSelectedIds(
    doc()
      .entities.filter((entity) => layerById.get(entity.layerId)?.visible !== false)
      .map((entity) => entity.id),
  );
}

function clearSelection(): void {
  setSelectedIds([]);
}

function editableIds(ids: string[]): string[] {
  const currentDoc = doc();
  const lockedLayerIds = new Set(
    currentDoc.layers.filter((layer) => layer.locked).map((layer) => layer.id),
  );
  return ids.filter((id) => {
    const entity = currentDoc.entities.find((candidate) => candidate.id === id);
    return Boolean(entity && !lockedLayerIds.has(entity.layerId));
  });
}

function reportLockedObjects(editable: string[], total: number): void {
  if (editable.length < total) {
    pushMessage(`${total - editable.length} object(s) on locked layers were left unchanged.`, "warning");
  }
}

function deleteEntitiesByIds(ids: string[]): void {
  if (!ids.length) return;
  const allowed = editableIds(ids);
  if (!allowed.length) {
    pushMessage("Objects are on locked layers.", "warning");
    return;
  }
  reportLockedObjects(allowed, ids.length);
  commit(
    deleteEntitiesOp(doc(), allowed),
    `Deleted ${allowed.length} object${allowed.length === 1 ? "" : "s"}.`,
  );
  setSelectedIds([]);
}

function deleteSelection(): void {
  const ids = selectedIds();
  if (!ids.length) {
    pushMessage("No objects selected.", "warning");
    return;
  }
  deleteEntitiesByIds(ids);
}

function duplicateSelection(offset: Point = { x: 14, y: 14 }): void {
  const ids = selectedIds();
  if (!ids.length) {
    pushMessage("Select objects to duplicate.", "warning");
    return;
  }
  const allowed = editableIds(ids);
  if (!allowed.length) {
    pushMessage("Objects are on locked layers.", "warning");
    return;
  }
  reportLockedObjects(allowed, ids.length);
  const result = duplicateEntitiesOp(doc(), allowed, offset);
  commit(result.document, `Duplicated ${allowed.length} object${allowed.length === 1 ? "" : "s"}.`);
  setSelectedIds(result.newIds);
}

function moveSelectionBy(dx: number, dy: number): void {
  const ids = selectedIds();
  if (!ids.length) {
    pushMessage("Select objects before moving.", "warning");
    return;
  }
  moveIdsBy(ids, dx, dy);
}

function moveIdsBy(ids: string[], dx: number, dy: number): void {
  if (!ids.length || (Math.abs(dx) < 1e-12 && Math.abs(dy) < 1e-12)) return;
  const movable = editableIds(ids);
  if (!movable.length) {
    pushMessage("Selected object(s) are on locked layers.", "warning");
    return;
  }
  reportLockedObjects(movable, ids.length);
  commit(
    moveEntitiesOp(doc(), movable, dx, dy),
    `Moved ${movable.length} object${movable.length === 1 ? "" : "s"}.`,
  );
}

function rotateSelectionByDegrees(degrees: number): void {
  const ids = selectedIds();
  if (!ids.length) {
    pushMessage("Select objects before rotating.", "warning");
    return;
  }
  const allowed = editableIds(ids);
  if (!allowed.length) {
    pushMessage("Objects are on locked layers.", "warning");
    return;
  }
  reportLockedObjects(allowed, ids.length);
  const radians = (degrees * Math.PI) / 180;
  commit(rotateEntitiesOp(doc(), allowed, radians), `Rotated selection ${degrees}°.`);
}

function updateEntity(entity: Entity): void {
  if (!editableIds([entity.id]).length) {
    pushMessage("Object is on a locked layer.", "warning");
    return;
  }
  commit(replaceEntityOp(doc(), entity), `${entity.type} properties updated.`, "info");
}

function updateEntities(entities: Entity[], message = "Selection properties updated."): void {
  if (!entities.length) return;
  const allowed = editableIds(entities.map((entity) => entity.id));
  if (!allowed.length) {
    pushMessage("Objects are on locked layers.", "warning");
    return;
  }
  reportLockedObjects(allowed, entities.length);
  const allowedSet = new Set(allowed);
  commit(
    replaceEntitiesOp(doc(), entities.filter((entity) => allowedSet.has(entity.id))),
    message,
    "info",
  );
}

function renameDocument(name: string): void {
  commit(renameDocumentOp(doc(), name), "Document renamed.", "info");
}

function activeLayer(): Layer | undefined {
  return doc().layers.find((layer) => layer.id === activeLayerId());
}

function setActiveLayer(id: string): void {
  setActiveLayerId(id);
  const layer = doc().layers.find((candidate) => candidate.id === id);
  if (layer?.locked) pushMessage(`Layer “${layer.name}” is locked. New objects cannot be added until it is unlocked.`, "warning");
  else if (layer && !layer.visible) pushMessage(`Layer “${layer.name}” is hidden.`, "warning");
  else if (layer) pushMessage(`Current layer: ${layer.name}`, "info");
}

function addLayer(name?: string): Layer {
  const count = doc().layers.length;
  const palette = ["#58a6ff", "#2dd4bf", "#fbbf24", "#fb7185", "#a78bfa", "#34d399", "#f97316"];
  const layer = createLayer(name?.trim() || `Layer ${count}`, palette[count % palette.length]);
  commit(addLayerOp(doc(), layer), `Layer “${layer.name}” created.`);
  setActiveLayerId(layer.id);
  return layer;
}

function updateLayer(layer: Layer): void {
  commit(updateLayerOp(doc(), layer), `Layer “${layer.name}” updated.`, "info");
}

function deleteLayer(id: string): void {
  const layer = doc().layers.find((candidate) => candidate.id === id);
  if (!layer) return;
  if (id === "layer_0" || layer.name === "0") {
    pushMessage("Layer 0 cannot be deleted.", "error");
    return;
  }
  const count = doc().entities.filter((entity) => entity.layerId === id).length;
  if (count > 0) {
    pushMessage(`Layer “${layer.name}” contains ${count} object(s). Move or delete them first.`, "error");
    return;
  }
  commit(deleteLayerOp(doc(), id), `Layer “${layer.name}” deleted.`);
  if (activeLayerId() === id) setActiveLayerId(doc().layers[0]?.id ?? "layer_0");
}

function toggleLayerVisible(id: string): void {
  const layer = doc().layers.find((candidate) => candidate.id === id);
  if (layer) updateLayer({ ...layer, visible: !layer.visible });
}

function toggleLayerLock(id: string): void {
  const layer = doc().layers.find((candidate) => candidate.id === id);
  if (layer) updateLayer({ ...layer, locked: !layer.locked });
}

function toggleSetting(key: BooleanSetting): void {
  const current = doc().settings[key];
  commit(
    updateSettingsOp(doc(), { [key]: !current } as Partial<DocumentSettings>),
    `${key} ${!current ? "enabled" : "disabled"}.`,
    "info",
  );
}

function setSettingValue<K extends keyof DocumentSettings>(
  key: K,
  value: DocumentSettings[K],
): void {
  commit(updateSettingsOp(doc(), { [key]: value }), `${key} updated.`, "info");
}

function setUnits(units: CadDocument["units"]): void {
  const current = doc();
  commit(
    {
      ...current,
      units,
      settings: { ...current.settings, units },
    },
    `Units set to ${units}.`,
    "info",
  );
}

const toolPrompts: Record<ToolId, string> = {
  select: "Select objects or enter a command.",
  pan: "Drag to pan.",
  line: "LINE: specify first point.",
  polyline: "PLINE: specify first point. Enter finishes.",
  rectangle: "RECTANG: specify first corner.",
  circle: "CIRCLE: specify center.",
  arc: "ARC: specify start, through point, end.",
  text: "TEXT: specify insertion point.",
  dimension: "DIMLINEAR: specify first extension origin.",
  erase: "ERASE: click objects to remove.",
};

function setTool(tool: ToolId): void {
  setActiveTool(tool);
  setDraft(null);
  setSnapResult(null);
  pushMessage(toolPrompts[tool], "info");
}

function escapeCommand(): void {
  if (showHelp()) {
    setShowHelp(false);
    return;
  }
  if (draft()) {
    setDraft(null);
    pushMessage("Draft cancelled.", "warning");
    return;
  }
  if (activeTool() !== "select") {
    setActiveTool("select");
    pushMessage("Command ended.", "info");
    return;
  }
  if (selectedIds().length) clearSelection();
}

function isDraftingTool(tool: ToolId): boolean {
  return (
    tool === "line" ||
    tool === "polyline" ||
    tool === "rectangle" ||
    tool === "circle" ||
    tool === "arc" ||
    tool === "text" ||
    tool === "dimension"
  );
}

function updatePointer(raw: Point): Point {
  setCursorWorld(raw);
  if (!isDraftingTool(activeTool())) {
    setSnapResult(null);
    return raw;
  }
  const currentDoc = doc();
  const settings = currentDoc.settings;
  const aperture = 14 / Math.max(viewport().scale, 0.0001);
  const result = snapPoint(raw, currentDoc, {
    grid: settings.gridEnabled,
    gridSpacing: settings.gridSpacing,
    objectSnap: settings.objectSnapEnabled,
    snapSpacing: settings.snapSpacing,
    snapEnabled: settings.snapEnabled,
    aperture,
  });
  setSnapResult(result.kind === "none" ? null : result);

  let point = result.point;
  const currentDraft = draft();
  if (
    settings.orthoEnabled &&
    currentDraft &&
    (activeTool() === "line" || activeTool() === "polyline") &&
    currentDraft.points.length > 0
  ) {
    const reference = currentDraft.points[currentDraft.points.length - 1];
    point = orthoPoint(reference, point, true);
  }
  if (currentDraft) setDraft({ ...currentDraft, cursor: point });
  return point;
}

function submitPoint(inputPoint: Point, exact = false): void {
  const tool = activeTool();
  if (tool === "select" || tool === "pan" || tool === "erase") return;

  const currentDoc = doc();
  const layerId = activeLayerId();
  const layer = currentDoc.layers.find((candidate) => candidate.id === layerId);
  if (!layer) {
    pushMessage("No active layer.", "error");
    return;
  }
  if (!layer.visible || layer.locked) {
    pushMessage(`Cannot draw on “${layer.name}”: layer is hidden or locked.`, "error");
    return;
  }

  const point = exact ? inputPoint : updatePointer(inputPoint);
  const currentDraft = draft();

  if (tool === "line") {
    if (!currentDraft || currentDraft.tool !== "line" || currentDraft.points.length === 0) {
      setDraft({ tool: "line", points: [{ ...point }], cursor: { ...point } });
      pushMessage("LINE: specify the next point.", "info");
      return;
    }
    const start = currentDraft.points[currentDraft.points.length - 1];
    if (distance(start, point) < 1e-7) return;
    const entity = createLine(start, point, layerId);
    commit(addEntityOp(currentDoc, entity), `Line added on ${layer.name}.`);
    setDraft({ tool: "line", points: [{ ...point }], cursor: { ...point } });
    return;
  }

  if (tool === "polyline") {
    if (!currentDraft || currentDraft.tool !== "polyline") {
      setDraft({ tool: "polyline", points: [{ ...point }], cursor: { ...point } });
    } else {
      setDraft({
        ...currentDraft,
        points: [...currentDraft.points, { ...point }],
        cursor: { ...point },
      });
    }
    return;
  }

  if (tool === "rectangle") {
    if (!currentDraft || currentDraft.tool !== "rectangle") {
      setDraft({ tool: "rectangle", points: [{ ...point }], cursor: { ...point } });
      return;
    }
    const first = currentDraft.points[0];
    if (distance(first, point) < 1e-6) return;
    const x1 = Math.min(first.x, point.x);
    const x2 = Math.max(first.x, point.x);
    const y1 = Math.min(first.y, point.y);
    const y2 = Math.max(first.y, point.y);
    const entity = createPolyline(
      [
        { x: x1, y: y1 },
        { x: x2, y: y1 },
        { x: x2, y: y2 },
        { x: x1, y: y2 },
      ],
      layerId,
      true,
    );
    commit(addEntityOp(currentDoc, entity), "Rectangle added.");
    setDraft(null);
    return;
  }

  if (tool === "circle") {
    if (!currentDraft || currentDraft.tool !== "circle") {
      setDraft({ tool: "circle", points: [{ ...point }], cursor: { ...point } });
      return;
    }
    const center = currentDraft.points[0];
    const radius = distance(center, point);
    if (radius < 1e-6) return;
    const entity = createCircle(center, radius, layerId);
    commit(addEntityOp(currentDoc, entity), `Circle R${radius.toFixed(3)} added.`);
    setDraft(null);
    return;
  }

  if (tool === "arc") {
    if (!currentDraft || currentDraft.tool !== "arc") {
      setDraft({ tool: "arc", points: [{ ...point }], cursor: { ...point } });
      return;
    }
    if (currentDraft.points.length === 1) {
      setDraft({ ...currentDraft, points: [...currentDraft.points, { ...point }], cursor: { ...point } });
      return;
    }
    const [start, through] = currentDraft.points;
    const arc = arcFromThreePoints(start, through, point);
    if (!arc) {
      pushMessage("The three points are collinear; no arc can be created.", "error");
      return;
    }
    const entity = createArc(arc.center, arc.radius, arc.startAngle, arc.sweepAngle, layerId);
    commit(addEntityOp(currentDoc, entity), "Arc added.");
    setDraft(null);
    return;
  }

  if (tool === "dimension") {
    if (!currentDraft || currentDraft.tool !== "dimension") {
      setDraft({ tool: "dimension", points: [{ ...point }], cursor: { ...point } });
      pushMessage("DIM: specify second extension origin.", "info");
      return;
    }
    if (currentDraft.points.length === 1) {
      setDraft({
        ...currentDraft,
        points: [...currentDraft.points, { ...point }],
        cursor: { ...point },
      });
      pushMessage("DIM: specify dimension line location.", "info");
      return;
    }
    const [start, end] = currentDraft.points;
    if (distance(start, end) < 1e-6) {
      pushMessage("Dimension extension origins must be distinct.", "warning");
      return;
    }
    const entity = createDimension(start, end, point, layerId);
    commit(addEntityOp(currentDoc, entity), "Dimension added.");
    setDraft(null);
    return;
  }

  if (tool === "text") {
    const entity = createText(point, "TEXT", layerId);
    commit(addEntityOp(currentDoc, entity), "Text added.");
    setSelectedIds([entity.id]);
    setDraft(null);
  }
}

function finishPolyline(close = false): void {
  const current = draft();
  if (!current || current.tool !== "polyline") return;
  const cleaned: Point[] = [];
  for (const point of current.points) {
    const previous = cleaned[cleaned.length - 1];
    if (!previous || distance(previous, point) > 1e-6) cleaned.push(point);
  }
  if (cleaned.length < 2) {
    pushMessage("A polyline needs at least two distinct points.", "warning");
    return;
  }
  if (close && cleaned.length < 3) {
    pushMessage("A closed polyline needs at least three points.", "warning");
    return;
  }
  const entity = createPolyline(cleaned, activeLayerId(), close);
  commit(addEntityOp(doc(), entity), close ? "Closed polyline added." : "Polyline added.");
  setDraft(null);
}

function finishActiveCommand(): void {
  const current = draft();
  if (current?.tool === "polyline") {
    finishPolyline(false);
    return;
  }
  if (current) {
    setDraft(null);
    pushMessage("Draft finished.", "info");
  }
}

function zoomBy(factor: number, screenPoint?: Point): void {
  setViewport((current) =>
    zoomAroundScreenPoint(current, canvasSize(), screenPoint ?? {
      x: canvasSize().width / 2,
      y: canvasSize().height / 2,
    }, factor),
  );
}

function zoomIn(): void {
  zoomBy(1.25);
}

function zoomOut(): void {
  zoomBy(0.8);
}

function zoomFit(): void {
  setViewport(computeFitViewport(doc(), canvasSize()));
  pushMessage("Zoom extents.", "info");
}

function panByScreen(delta: Point): void {
  setViewport((current) => panViewportByScreen(current, delta));
}

function setCanvasSize(size: { width: number; height: number }): void {
  setCanvasSizeSignal((current) =>
    Math.abs(current.width - size.width) < 0.5 && Math.abs(current.height - size.height) < 0.5
      ? current
      : size,
  );
}

async function newDrawing(): Promise<void> {
  if (dirty() && !window.confirm("Create a new drawing? Unsaved changes will be lost.")) return;
  resetWorkspace(createDefaultDocument(), null);
  pushMessage("New blank drawing created.", "success");
}

async function openDrawing(): Promise<void> {
  if (dirty() && !window.confirm("Open another drawing? Unsaved changes will be lost.")) return;
  setBusy(true);
  try {
    const result = await cadApi.openDocument();
    if (!result) return;
    const isDxf = result.path.toLowerCase().endsWith(".dxf");
    resetWorkspace(result.document, isDxf ? null : result.path);
    pushMessage(
      isDxf
        ? `Imported ${result.document.entities.length} objects from DXF. Save as OpenCAD JSON to keep changes.`
        : `Opened ${result.path}`,
      "success",
    );
  } catch (error) {
    pushMessage(`Open failed: ${error instanceof Error ? error.message : String(error)}`, "error");
  } finally {
    setBusy(false);
  }
}

async function saveDrawing(saveAs = false): Promise<void> {
  if (busy()) return;
  setBusy(true);
  try {
    const result = await cadApi.saveDocument(doc(), saveAs ? null : filePath());
    if (!result) {
      pushMessage("Save cancelled.", "info");
      return;
    }
    setFilePath(result.path);
    setDirty(false);
    pushMessage(`Saved ${result.path}`, "success");
  } catch (error) {
    pushMessage(`Save failed: ${error instanceof Error ? error.message : String(error)}`, "error");
  } finally {
    setBusy(false);
  }
}

async function exportDrawing(format: "dxf" | "svg"): Promise<void> {
  if (busy()) return;
  setBusy(true);
  try {
    const result = await cadApi.exportDocument(doc(), format);
    if (!result) {
      pushMessage("Export cancelled.", "info");
      return;
    }
    pushMessage(`${format.toUpperCase()} export written to ${result.path}`, "success");
  } catch (error) {
    pushMessage(`Export failed: ${error instanceof Error ? error.message : String(error)}`, "error");
  } finally {
    setBusy(false);
  }
}

function parseCoordinate(input: string): Point | null {
  const trimmed = input.trim();
  const relative = trimmed.startsWith("@");
  let body = relative ? trimmed.slice(1) : trimmed;

  const polar = body.match(/^([-+]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][-+]?\d+)?)\s*<\s*([-+]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][-+]?\d+)?)$/);
  if (polar) {
    const distanceValue = Number(polar[1]);
    const angle = (Number(polar[2]) * Math.PI) / 180;
    const reference =
      draft()?.points.at(-1) ?? draft()?.cursor ?? cursorWorld() ?? { x: 0, y: 0 };
    return {
      x: reference.x + Math.cos(angle) * distanceValue,
      y: reference.y + Math.sin(angle) * distanceValue,
    };
  }

  if (!body.includes(",")) return null;
  body = body.replace(/,/g, " ");
  const parts = body.split(/\s+/).filter(Boolean);
  if (parts.length !== 2) return null;
  const x = Number(parts[0]);
  const y = Number(parts[1]);
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
  if (!relative) return { x, y };
  const reference =
    draft()?.points.at(-1) ?? draft()?.cursor ?? cursorWorld() ?? { x: 0, y: 0 };
  return { x: reference.x + x, y: reference.y + y };
}

function parseNumberArgs(args: string[]): number[] {
  return args
    .flatMap((arg) => arg.split(","))
    .map((value) => Number(value))
    .filter((value) => Number.isFinite(value));
}

async function executeCommand(rawInput: string): Promise<void> {
  const input = rawInput.trim();
  if (!input) return;
  pushMessage(input, "command");

  const coordinate = parseCoordinate(input);
  if (coordinate && activeTool() !== "select" && activeTool() !== "pan" && activeTool() !== "erase") {
    submitPoint(coordinate, true);
    return;
  }

  const tokens = input.replace(/,/g, " ").trim().split(/\s+/);
  const command = tokens[0].toUpperCase();
  const args = tokens.slice(1);

  switch (command) {
    case "NEW":
      await newDrawing();
      return;
    case "OPEN":
      await openDrawing();
      return;
    case "SAVE":
      await saveDrawing(false);
      return;
    case "SAVEAS":
      await saveDrawing(true);
      return;
    case "EXPORT": {
      const format = (args[0] ?? "").toLowerCase();
      if (format === "dxf" || format === "svg") await exportDrawing(format);
      else pushMessage("Usage: EXPORT DXF | EXPORT SVG", "warning");
      return;
    }
    case "DXF":
      await exportDrawing("dxf");
      return;
    case "SVG":
      await exportDrawing("svg");
      return;
    case "UNDO":
    case "U":
      undo();
      return;
    case "REDO":
      redo();
      return;
    case "LINE":
    case "L":
      setTool("line");
      return;
    case "PLINE":
    case "PL":
      setTool("polyline");
      return;
    case "RECTANGLE":
    case "RECT":
    case "REC":
      setTool("rectangle");
      return;
    case "CIRCLE":
    case "C":
      setTool("circle");
      return;
    case "ARC":
    case "A":
      setTool("arc");
      return;
    case "TEXT":
    case "MTEXT":
    case "T":
      setTool("text");
      return;
    case "DIMLINEAR":
    case "DIM":
    case "DLI":
    case "D":
      setTool("dimension");
      return;
    case "PAN":
      setTool("pan");
      return;
    case "ERASE":
    case "E":
      if (selectedIds().length) deleteSelection();
      else setTool("erase");
      return;
    case "DELETE":
    case "DEL":
      deleteSelection();
      return;
    case "SELECT":
    case "SEL":
    case "V":
      setTool("select");
      return;
    case "SELECTALL":
    case "ALL":
      selectAll();
      return;
    case "MOVE":
    case "M": {
      const values = parseNumberArgs(args);
      if (values.length >= 2) moveSelectionBy(values[0], values[1]);
      else pushMessage("Usage: MOVE <dx>,<dy> — or drag selected objects with the mouse.", "warning");
      return;
    }
    case "COPY":
    case "CO":
    case "CP": {
      const values = parseNumberArgs(args);
      duplicateSelection(values.length >= 2 ? { x: values[0], y: values[1] } : undefined);
      return;
    }
    case "ROTATE":
    case "RO": {
      const values = parseNumberArgs(args);
      if (values.length >= 1) rotateSelectionByDegrees(values[0]);
      else pushMessage("Usage: ROTATE <degrees>", "warning");
      return;
    }
    case "ZOOM":
    case "Z": {
      const mode = (args[0] ?? "E").toUpperCase();
      if (mode === "E" || mode === "EXTENTS" || mode === "A" || mode === "ALL") zoomFit();
      else if (mode === "I" || mode === "IN") zoomIn();
      else if (mode === "O" || mode === "OUT") zoomOut();
      else {
        const factor = Number(mode);
        if (Number.isFinite(factor) && factor > 0) zoomBy(factor);
        else pushMessage("Usage: ZOOM E | I | O | <factor>", "warning");
      }
      return;
    }
    case "GRID": {
      const value = args[0]?.toLowerCase();
      if (!value) toggleSetting("gridEnabled");
      else if (value === "on") setSettingValue("gridEnabled", true);
      else if (value === "off") setSettingValue("gridEnabled", false);
      else {
        const spacing = Number(value);
        if (Number.isFinite(spacing) && spacing > 0) {
          setSettingValue("gridSpacing", spacing);
          setSettingValue("gridEnabled", true);
        } else pushMessage("Usage: GRID [ON|OFF|<spacing>]", "warning");
      }
      return;
    }
    case "SNAP": {
      const value = args[0]?.toLowerCase();
      if (!value) toggleSetting("snapEnabled");
      else if (value === "on") setSettingValue("snapEnabled", true);
      else if (value === "off") setSettingValue("snapEnabled", false);
      else {
        const spacing = Number(value);
        if (Number.isFinite(spacing) && spacing > 0) {
          setSettingValue("snapSpacing", spacing);
          setSettingValue("snapEnabled", true);
        } else pushMessage("Usage: SNAP [ON|OFF|<spacing>]", "warning");
      }
      return;
    }
    case "ORTHO":
      if (args[0]?.toLowerCase() === "on") setSettingValue("orthoEnabled", true);
      else if (args[0]?.toLowerCase() === "off") setSettingValue("orthoEnabled", false);
      else toggleSetting("orthoEnabled");
      return;
    case "OSNAP":
      toggleSetting("objectSnapEnabled");
      return;
    case "LAYER": {
      const sub = args[0]?.toUpperCase();
      const name = args.slice(1).join(" ").trim();
      const findLayer = () =>
        doc().layers.find((candidate) => candidate.name.toLowerCase() === name.toLowerCase());
      if (!sub) {
        setLeftPanelOpen(true);
        pushMessage("Layer manager opened.", "info");
      } else if (sub === "NEW" || sub === "ADD") {
        addLayer(name || undefined);
      } else if (sub === "SET" || sub === "CURRENT") {
        const layer = findLayer();
        if (layer) setActiveLayer(layer.id);
        else pushMessage(`Layer '${name}' not found.`, "error");
      } else if (sub === "ON" || sub === "OFF") {
        const layer = findLayer();
        if (!layer) pushMessage(`Layer '${name}' not found.`, "error");
        else {
          const visible = sub === "ON";
          if (layer.visible !== visible) updateLayer({ ...layer, visible });
        }
      } else if (sub === "LOCK" || sub === "UNLOCK") {
        const layer = findLayer();
        if (!layer) pushMessage(`Layer '${name}' not found.`, "error");
        else {
          const locked = sub === "LOCK";
          if (layer.locked !== locked) updateLayer({ ...layer, locked });
        }
      } else {
        pushMessage("Usage: LAYER NEW <name> | SET <name> | ON/OFF <name> | LOCK/UNLOCK <name>", "warning");
      }
      return;
    }
    case "HELP":
    case "?":
      setShowHelp(true);
      return;
    case "CLEAR":
    case "CLS":
      setMessages([]);
      return;
    default:
      pushMessage(`Unknown command: ${command}. Type HELP for the command list.`, "error");
  }
}

export const cad = {
  // State
  doc,
  past,
  future,
  selectedIds,
  activeTool,
  activeLayerId,
  viewport,
  canvasSize,
  cursorWorld,
  snapResult,
  draft,
  filePath,
  dirty,
  busy,
  showHelp,
  setShowHelp,
  leftPanelOpen,
  setLeftPanelOpen,
  rightPanelOpen,
  setRightPanelOpen,
  appInfo,
  messages,
  // Lifecycle/history
  initializeApp,
  undo,
  redo,
  // Selection
  selectOnly,
  toggleSelection,
  setSelection,
  selectAll,
  clearSelection,
  deleteSelection,
  deleteEntitiesByIds,
  duplicateSelection,
  moveSelectionBy,
  moveIdsBy,
  rotateSelectionByDegrees,
  updateEntity,
  updateEntities,
  renameDocument,
  // Layers/settings
  activeLayer,
  setActiveLayer,
  addLayer,
  updateLayer,
  deleteLayer,
  toggleLayerVisible,
  toggleLayerLock,
  toggleSetting,
  setSettingValue,
  setUnits,
  // Tools/drafting
  setTool,
  escapeCommand,
  updatePointer,
  submitPoint,
  finishPolyline,
  finishActiveCommand,
  // Viewport
  setCanvasSize,
  zoomBy,
  zoomIn,
  zoomOut,
  zoomFit,
  panByScreen,
  // Files
  newDrawing,
  openDrawing,
  saveDrawing,
  exportDrawing,
  // Commands
  executeCommand,
  pushMessage,
};
