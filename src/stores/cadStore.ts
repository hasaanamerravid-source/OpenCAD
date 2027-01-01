import { createSignal } from "solid-js";
import type {
  Bounds,
  CadDocument,
  ChatMessage,
  DocumentSettings,
  DraftState,
  Entity,
  ImportReport,
  Layer,
  OpenFileResult,
  Point,
  SnapResult,
  ToolId,
  Viewport,
} from "../types/cad";
import {
  DEFAULT_LAYER_ID,
  addEntity as addEntityOp,
  addLayer as addLayerOp,
  createDefaultDocument,
  createLayer,
  createStarterDocument,
  defaultSettings,
  deleteEntities as deleteEntitiesOp,
  deleteLayer as deleteLayerOp,
  duplicateEntities as duplicateEntitiesOp,
  isProtectedLayer,
  layerNameExists,
  moveEntities as moveEntitiesOp,
  renameDocument as renameDocumentOp,
  replaceEntities as replaceEntitiesOp,
  replaceEntity as replaceEntityOp,
  rotateEntities as rotateEntitiesOp,
  scaleDocumentGeometry,
  selectionBounds,
  uniqueLayerName,
  updateLayer as updateLayerOp,
} from "../lib/documentOps";
import {
  arcFromThreePoints,
  boundsCenter,
  createArc,
  createCircle,
  createDimension,
  createLine,
  createPolyline,
  createText,
  degreesToRadians,
  distance,
  formatNumber,
  parseCoordinateInput,
  parseNumber,
  uid,
  type CoordinateParseResult,
} from "../lib/geometry";
import { applyOrthoToSnap, snapPoint } from "../lib/snap";
import {
  computeFitViewport,
  panViewportByScreen,
  zoomAroundScreenPoint,
} from "../lib/viewport";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { cadApi, isTauri, type AppInfo } from "../lib/api";

export type HelpPage = "commands" | "shortcuts" | "about";

type BooleanSetting = {
  [K in keyof DocumentSettings]: DocumentSettings[K] extends boolean ? K : never;
}[keyof DocumentSettings];

type CommandHandler = (args: string[], raw: string) => void | Promise<void>;

const UNIT_TO_MM: Record<CadDocument["units"], number> = {
  mm: 1,
  cm: 10,
  m: 1000,
  in: 25.4,
  ft: 304.8,
};

const SETTING_LABELS: Record<keyof DocumentSettings, string> = {
  units: "Units",
  gridEnabled: "Grid",
  gridSpacing: "Grid spacing",
  snapEnabled: "Snap",
  snapSpacing: "Snap spacing",
  objectSnapEnabled: "Object snap",
  orthoEnabled: "Ortho",
  polarEnabled: "Polar",
  showLineWeights: "Line weights",
  textHeight: "Text height",
};

const BOOLEAN_MESSAGES: Record<BooleanSetting, [string, string]> = {
  gridEnabled: ["Grid on", "Grid off"],
  snapEnabled: ["Snap on", "Snap off"],
  objectSnapEnabled: ["Object snap on", "Object snap off"],
  orthoEnabled: ["Ortho on", "Ortho off"],
  polarEnabled: ["Polar on", "Polar off"],
  showLineWeights: ["Line weights on", "Line weights off"],
};

type ViewSettingKey =
  | "gridEnabled"
  | "gridSpacing"
  | "snapEnabled"
  | "snapSpacing"
  | "objectSnapEnabled"
  | "orthoEnabled"
  | "polarEnabled"
  | "showLineWeights";

const VIEW_SETTING_KEYS: readonly ViewSettingKey[] = [
  "gridEnabled",
  "gridSpacing",
  "snapEnabled",
  "snapSpacing",
  "objectSnapEnabled",
  "orthoEnabled",
  "polarEnabled",
  "showLineWeights",
];

/** Restores a content snapshot while keeping the user's current view settings. */
function withCurrentViewSettings(
  restored: CadDocument,
  current: CadDocument,
): CadDocument {
  if (restored === current) return current;
  const settings: DocumentSettings = { ...restored.settings };
  for (const key of VIEW_SETTING_KEYS) {
    (settings as Record<ViewSettingKey, DocumentSettings[ViewSettingKey]>)[key] =
      current.settings[key];
  }
  return { ...restored, settings };
}

function normalizeDocument(input: CadDocument): CadDocument {
  const settings: DocumentSettings = {
    ...defaultSettings(),
    ...input.settings,
  };
  if (
    typeof input.settings?.textHeight !== "number" ||
    !Number.isFinite(input.settings.textHeight) ||
    input.settings.textHeight <= 0
  ) {
    settings.textHeight = 10;
  }
  return {
    ...input,
    units: settings.units ?? input.units,
    settings,
    metadata: input.metadata ?? {},
  };
}

const initialDocument = createDefaultDocument();

const [doc, setDoc] = createSignal<CadDocument>(initialDocument);
const [past, setPast] = createSignal<CadDocument[]>([]);
const [future, setFuture] = createSignal<CadDocument[]>([]);
const [selectedIds, setSelectedIds] = createSignal<string[]>([]);
const [activeTool, setActiveTool] = createSignal<ToolId>("select");
const [activeLayerId, setActiveLayerId] = createSignal<string>(
  initialDocument.layers[0].id,
);
const [viewport, setViewport] = createSignal<Viewport>(
  computeFitViewport(initialDocument, { width: 1280, height: 760 }),
);
const [canvasSize, setCanvasSizeSignal] = createSignal({ width: 1280, height: 760 });
const [cursorWorld, setCursorWorld] = createSignal<Point | null>(null);
const [snapResult, setSnapResult] = createSignal<SnapResult | null>(null);
const [draft, setDraft] = createSignal<DraftState | null>(null);
const [filePath, setFilePath] = createSignal<string | null>(null);
let contentRevision = 1;
let savedRevision: number | null = 1;
const pastRevisions: number[] = [];
const futureRevisions: number[] = [];
const [dirty, setDirty] = createSignal(false);
const [busy, setBusy] = createSignal(false);
const compactWorkspace = typeof window !== "undefined" && window.innerWidth < 1280;
const [showHelp, setShowHelpSignal] = createSignal(false);
const [aboutOpen, setAboutOpenSignal] = createSignal(false);
const [helpPage, setHelpPageSignal] = createSignal<HelpPage>("commands");
const [leftPanelOpen, setLeftPanelOpen] = createSignal(!compactWorkspace);
const [rightPanelOpen, setRightPanelOpen] = createSignal(!compactWorkspace);
const [appInfo, setAppInfo] = createSignal<AppInfo | null>(null);
const [commandTarget, setCommandTarget] = createSignal<HTMLInputElement | null>(null);
const [commandDraft, setCommandDraft] = createSignal("");
const [messages, setMessages] = createSignal<ChatMessage[]>([
  {
    id: uid("msg"),
    kind: "info",
    text: "Ready.",
    time: Date.now(),
  },
]);

let lastCommand: string | null = null;

function pushMessage(text: string, kind: ChatMessage["kind"] = "info"): void {
  setMessages((current) => [
    ...current.slice(-249),
    { id: uid("msg"), kind, text, time: Date.now() },
  ]);
}

function syncDirty(): void {
  setDirty(savedRevision === null || contentRevision !== savedRevision);
}

function layerMapFor(document: CadDocument): Map<string, Layer> {
  return new Map(document.layers.map((layer) => [layer.id, layer]));
}

/** Removes selections for deleted, hidden or locked entities. */
function pruneSelection(next: CadDocument): void {
  const layerById = layerMapFor(next);
  const selectable = new Set(
    next.entities
      .filter((entity) => {
        const layer = layerById.get(entity.layerId);
        return layer?.visible !== false && !layer?.locked;
      })
      .map((entity) => entity.id),
  );
  setSelectedIds((current) => {
    const kept = current.filter((id) => selectable.has(id));
    return kept.length === current.length ? current : kept;
  });
}

function repairActiveLayer(next: CadDocument): void {
  const current = activeLayerId();
  if (!next.layers.some((layer) => layer.id === current)) {
    setActiveLayerId(next.layers[0]?.id ?? DEFAULT_LAYER_ID);
  }
}

function commit(
  next: CadDocument,
  message?: string,
  kind: ChatMessage["kind"] = "success",
): void {
  const current = doc();
  if (next === current) return;
  setPast((history) => [...history, current].slice(-120));
  pastRevisions.push(contentRevision);
  if (pastRevisions.length > 120) pastRevisions.shift();
  contentRevision += 1;
  setDoc(next);
  setFuture([]);
  futureRevisions.length = 0;
  syncDirty();
  pruneSelection(next);
  if (message) pushMessage(message, kind);
}

function applyViewSettings(
  patch: Partial<DocumentSettings>,
  message?: string,
): void {
  const current = doc();
  setDoc({ ...current, settings: { ...current.settings, ...patch } });
  if (message) pushMessage(message, "info");
}

function resetWorkspace(
  next: CadDocument,
  path: string | null,
  options: { markDirty?: boolean } = {},
): void {
  const normalized = normalizeDocument(next);
  setDoc(normalized);
  setPast([]);
  setFuture([]);
  pastRevisions.length = 0;
  futureRevisions.length = 0;
  contentRevision += 1;
  savedRevision = options.markDirty ? null : contentRevision;
  setSelectedIds([]);
  setDraft(null);
  setSnapResult(null);
  setFilePath(path);
  setDirty(Boolean(options.markDirty));
  setActiveLayerId(normalized.layers[0]?.id ?? DEFAULT_LAYER_ID);
  setViewport(
    computeFitViewport(normalized, canvasSize(), 96, normalized.settings.textHeight),
  );
}

function setShowHelp(value: boolean): void {
  setShowHelpSignal(value);
  if (value) {
    setAboutOpenSignal(false);
    setHelpPageSignal("commands");
  }
}

function setAboutOpen(value: boolean): void {
  setAboutOpenSignal(value);
  if (value) setShowHelpSignal(false);
}

function setHelpPage(page: HelpPage): void {
  setHelpPageSignal(page);
  if (page === "about") {
    setAboutOpenSignal(true);
    setShowHelpSignal(false);
  } else {
    setShowHelpSignal(true);
    setAboutOpenSignal(false);
  }
}

function registerCommandTarget(element: HTMLInputElement | null): void {
  setCommandTarget(element);
}

function focusCommandLine(): void {
  commandTarget()?.focus();
}

const viewSettings = (): DocumentSettings => doc().settings;

function reportImportResult(result: OpenFileResult): void {
  const report: ImportReport | null | undefined = result.importReport;
  if (!report) return;
  let skippedTotal = 0;
  for (const item of report.skipped ?? []) {
    skippedTotal += item.count;
    pushMessage(
      `Skipped ${item.count} unsupported ${item.entityType} object${item.count === 1 ? "" : "s"}.`,
      "warning",
    );
  }
  if (skippedTotal === 0 && (report.skipped?.length ?? 0) > 0) {
    pushMessage("Skipped unsupported objects.", "warning");
  }
  for (const warning of report.warnings ?? []) {
    pushMessage(warning, "warning");
  }
}

function applyOpenResult(result: OpenFileResult): void {
  const isDxf = result.path.toLowerCase().endsWith(".dxf");
  const isRecovery = result.path.length === 0;
  // A recovered drawing has no saved file target, so it must stay dirty until
  // the user explicitly saves it. DXF imports are likewise unsaved JSON until
  // Save As; their Rust save target was cleared when the DXF was opened.
  resetWorkspace(result.document, isDxf || isRecovery ? null : result.path, {
    markDirty: isRecovery,
  });
  reportImportResult(result);
  // Any cached Rust export target belongs to the previous drawing context.
  void cadApi.clearExportPaths().catch(() => {});
  if (isRecovery) {
    void cadApi.clearSavePath().catch(() => {});
  }
  pushMessage(
    isRecovery
      ? "Recovered unsaved drawing. Save to keep your work."
      : isDxf
        ? `Imported ${result.document.entities.length} objects from DXF. Save as OpenCAD JSON to keep changes.`
        : `Opened ${result.path}`,
    "success",
  );
}

async function initializeApp(): Promise<void> {
  try {
    setAppInfo(await cadApi.appInfo());
  } catch (error) {
    pushMessage(`Application info unavailable: ${String(error)}`, "warning");
  }
  try {
    if (await cadApi.hasRecovery()) {
      const restore = await cadApi.confirm(
        "A drawing was recovered from a previous session. Restore it?",
        "Recover drawing",
      );
      if (restore) {
        const result = await cadApi.loadRecovery();
        if (result) {
          applyOpenResult(result);
        } else {
          await cadApi.discardRecovery().catch(() => {});
        }
      } else {
        await cadApi.discardRecovery().catch(() => {});
      }
    }
  } catch (error) {
    pushMessage(
      `Recovery check failed: ${error instanceof Error ? error.message : String(error)}`,
      "warning",
    );
  }

  // Timed crash-recovery autosave: only writes the recovery copy while the
  // drawing is dirty, never the user's chosen file.
  if (isTauri && typeof window !== "undefined") {
    window.setInterval(() => {
      if (dirty() && !busy()) {
        void cadApi.autosaveDocument(doc()).catch(() => {});
      }
    }, 30_000);
  }
}

function undo(): void {
  const previous = past().at(-1);
  if (!previous) {
    pushMessage("Nothing to undo.", "warning");
    return;
  }
  const previousRevision = pastRevisions.pop() ?? contentRevision;
  const current = doc();
  setPast((history) => history.slice(0, -1));
  setFuture((history) => [current, ...history].slice(0, 120));
  futureRevisions.unshift(contentRevision);
  if (futureRevisions.length > 120) futureRevisions.pop();
  contentRevision = previousRevision;
  const restored = withCurrentViewSettings(previous, current);
  setDoc(restored);
  repairActiveLayer(restored);
  syncDirty();
  pruneSelection(restored);
  pushMessage("Undo.", "info");
}

function redo(): void {
  const next = future()[0];
  if (!next) {
    pushMessage("Nothing to redo.", "warning");
    return;
  }
  const nextRevision = futureRevisions.shift() ?? contentRevision;
  const current = doc();
  setFuture((history) => history.slice(1));
  setPast((history) => [...history, current].slice(-120));
  pastRevisions.push(contentRevision);
  if (pastRevisions.length > 120) pastRevisions.shift();
  contentRevision = nextRevision;
  const restored = withCurrentViewSettings(next, current);
  setDoc(restored);
  repairActiveLayer(restored);
  syncDirty();
  pruneSelection(restored);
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
  pruneSelection(doc());
}

function selectAll(): void {
  const layerById = layerMapFor(doc());
  setSelectedIds(
    doc()
      .entities.filter((entity) => {
        const layer = layerById.get(entity.layerId);
        return layer?.visible !== false && !layer?.locked;
      })
      .map((entity) => entity.id),
  );
}

function clearSelection(): void {
  setSelectedIds([]);
}

function editableIds(ids: string[]): string[] {
  const currentDoc = doc();
  const layerById = layerMapFor(currentDoc);
  const entityById = new Map(currentDoc.entities.map((entity) => [entity.id, entity]));
  return ids.filter((id) => {
    const entity = entityById.get(id);
    const layer = entity ? layerById.get(entity.layerId) : undefined;
    return Boolean(entity && layer && !layer.locked);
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

function duplicateIds(ids: string[], offset: Point): string[] | null {
  const allowed = editableIds(ids);
  if (!allowed.length) {
    pushMessage("Objects are on locked layers.", "warning");
    return null;
  }
  reportLockedObjects(allowed, ids.length);
  const result = duplicateEntitiesOp(doc(), allowed, offset);
  commit(result.document, `Duplicated ${allowed.length} object${allowed.length === 1 ? "" : "s"}.`);
  return result.newIds;
}

function duplicateSelection(offset: Point = { x: 14, y: 14 }): void {
  if (!selectedIds().length) {
    pushMessage("Select objects to duplicate.", "warning");
    return;
  }
  const newIds = duplicateIds(selectedIds(), offset);
  if (newIds) setSelectedIds(newIds);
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

function rotateIdsByDegrees(ids: string[], degrees: number, origin?: Point): void {
  const allowed = editableIds(ids);
  if (!allowed.length) {
    pushMessage("Objects are on locked layers.", "warning");
    return;
  }
  reportLockedObjects(allowed, ids.length);
  const bounds = selectionBounds(doc(), allowed);
  const center = origin ?? (bounds ? boundsCenter(bounds) : { x: 0, y: 0 });
  commit(
    rotateEntitiesOp(doc(), allowed, degreesToRadians(degrees), center),
    `Rotated ${allowed.length} object${allowed.length === 1 ? "" : "s"} ${degrees}°.`,
  );
}

function rotateSelectionByDegrees(degrees: number, origin?: Point): void {
  const ids = selectedIds();
  if (!ids.length) {
    pushMessage("Select objects before rotating.", "warning");
    return;
  }
  rotateIdsByDegrees(ids, degrees, origin);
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
  const trimmed = name.trim();
  if (!trimmed || trimmed === doc().name) return;
  commit(renameDocumentOp(doc(), trimmed), "Document renamed.", "info");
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

const MAX_LAYERS = 1000;

function addLayer(name?: string): Layer | undefined {
  if (doc().layers.length >= MAX_LAYERS) {
    pushMessage(`Layer limit is ${MAX_LAYERS}; cannot create more layers.`, "warning");
    return undefined;
  }
  const base = name?.trim() || `Layer ${doc().layers.length}`;
  const unique = uniqueLayerName(doc(), base);
  const count = doc().layers.length;
  const palette = ["#58a6ff", "#2dd4bf", "#fbbf24", "#fb7185", "#a78bfa", "#34d399", "#f97316"];
  const layer = createLayer(unique, palette[count % palette.length]);
  commit(addLayerOp(doc(), layer), `Layer “${layer.name}” created.`);
  setActiveLayerId(layer.id);
  return layer;
}

function updateLayer(layer: Layer): void {
  const existing = doc().layers.find((candidate) => candidate.id === layer.id);
  if (!existing) return;
  const name = layer.name.trim();
  if (!name) {
    pushMessage("Layer name cannot be empty.", "error");
    return;
  }
  if (isProtectedLayer(existing) && name !== existing.name) {
    pushMessage("Layer 0 cannot be renamed.", "error");
    return;
  }
  if (layerNameExists(doc(), name, layer.id)) {
    pushMessage(`Layer “${name}” already exists.`, "error");
    return;
  }
  commit(updateLayerOp(doc(), { ...layer, name }), `Layer “${name}” updated.`, "info");
  pruneSelection(doc());
}

function deleteLayer(id: string): void {
  const layer = doc().layers.find((candidate) => candidate.id === id);
  if (!layer) return;
  if (isProtectedLayer(layer)) {
    pushMessage("Layer 0 cannot be deleted.", "error");
    return;
  }
  const count = doc().entities.filter((entity) => entity.layerId === id).length;
  if (count > 0) {
    pushMessage(`Layer “${layer.name}” contains ${count} object(s). Move or delete them first.`, "error");
    return;
  }
  commit(deleteLayerOp(doc(), id), `Layer “${layer.name}” deleted.`);
  repairActiveLayer(doc());
  pruneSelection(doc());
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
  const message = BOOLEAN_MESSAGES[key][current ? 1 : 0];
  applyViewSettings({ [key]: !current } as Partial<DocumentSettings>, message);
}

function setSettingValue<K extends keyof DocumentSettings>(
  key: K,
  value: DocumentSettings[K],
): void {
  if (key === "units") {
    void setUnits(value as CadDocument["units"]);
    return;
  }
  let message: string;
  if (typeof value === "boolean" && key in BOOLEAN_MESSAGES) {
    message = BOOLEAN_MESSAGES[key as BooleanSetting][value ? 0 : 1];
  } else if (typeof value === "number") {
    message = `${SETTING_LABELS[key]} ${formatNumber(value)}`;
  } else {
    message = `${SETTING_LABELS[key]} updated.`;
  }
  if (key === "textHeight") {
    const current = doc();
    if (current.settings.textHeight === value) return;
    commit(
      {
        ...current,
        modifiedAt: new Date().toISOString(),
        settings: { ...current.settings, textHeight: value as number },
      },
      message,
      "info",
    );
    return;
  }
  applyViewSettings({ [key]: value } as Partial<DocumentSettings>, message);
}

async function setUnits(units: CadDocument["units"]): Promise<void> {
  const current = doc();
  if (current.units === units) return;
  const shouldScale = await cadApi.confirm(
    `Scale existing geometry from ${current.units} to ${units}?`,
    "Change drawing units",
  );
  let next: CadDocument = {
    ...current,
    units,
    settings: { ...current.settings, units },
    modifiedAt: new Date().toISOString(),
  };
  if (shouldScale) {
    const factor = UNIT_TO_MM[current.units] / UNIT_TO_MM[units];
    next = scaleDocumentGeometry(next, factor);
  }
  commit(
    next,
    shouldScale
      ? `Units set to ${units}; geometry scaled.`
      : `Units set to ${units}; coordinates unchanged.`,
    "info",
  );
}

const toolPrompts: Record<ToolId, string> = {
  select: "Select objects or enter a command.",
  pan: "Drag to pan.",
  line: "LINE: specify first point.",
  polyline: "PLINE: specify first point. Enter finishes, C closes, U removes the last vertex.",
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
  if (showHelp() || aboutOpen()) {
    setShowHelp(false);
    setAboutOpen(false);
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

function snapToPointer(raw: Point) {
  const currentDoc = doc();
  const settings = currentDoc.settings;
  const aperture = 14 / Math.max(viewport().scale, 0.0001);
  return snapPoint(raw, currentDoc, {
    grid: settings.gridEnabled,
    gridSpacing: settings.gridSpacing,
    objectSnap: settings.objectSnapEnabled,
    snapSpacing: settings.snapSpacing,
    snapEnabled: settings.snapEnabled,
    aperture,
    textHeight: settings.textHeight,
  });
}

function updatePointer(raw: Point): Point {
  setCursorWorld(raw);
  if (!isDraftingTool(activeTool())) {
    setSnapResult(null);
    return raw;
  }
  const settings = doc().settings;
  const result = snapToPointer(raw);
  setSnapResult(result.kind === "none" ? null : result);

  const currentDraft = draft();
  let point = result.point;
  if (
    settings.orthoEnabled &&
    currentDraft &&
    (activeTool() === "line" || activeTool() === "polyline") &&
    currentDraft.points.length > 0
  ) {
    const reference = currentDraft.points[currentDraft.points.length - 1];
    point = applyOrthoToSnap(point, result.kind, reference, true);
  }
  if (currentDraft) setDraft({ ...currentDraft, cursor: point });
  return point;
}

/**
 * Resolves a pointer position for drag-move and grip editing: object/grid snap
 * is applied first, then Ortho constrains free or grid-snapped positions to
 * the horizontal/vertical axis through `orthoReference`.
 */
function resolveDragPoint(raw: Point, orthoReference?: Point | null): Point {
  setCursorWorld(raw);
  const settings = doc().settings;
  const result = snapToPointer(raw);
  setSnapResult(result.kind === "none" ? null : result);
  return applyOrthoToSnap(
    result.point,
    result.kind,
    orthoReference,
    settings.orthoEnabled,
  );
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
    const last = currentDraft?.points.at(-1);
    if (last && distance(last, point) < 1e-7) return;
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
    entity.height = currentDoc.settings.textHeight;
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
  setViewport(computeFitViewport(doc(), canvasSize(), 96, doc().settings.textHeight));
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

async function confirmUnsaved(action: string): Promise<boolean> {
  if (!dirty()) return true;
  const choice = await cadApi.askUnsaved(action);
  if (choice === "Cancel") return false;
  if (choice === "Discard") {
    // The user explicitly abandoned the unsaved work; do not offer the
    // crash-recovery copy of it on the next launch.
    await cadApi.discardRecovery().catch(() => {});
    return true;
  }
  return saveDrawing(false);
}

async function newDrawing(): Promise<void> {
  if (busy()) return;
  if (!(await confirmUnsaved("create a new drawing"))) return;
  resetWorkspace(createDefaultDocument(), null);
  // The Rust side remembers the last save and export targets; a new drawing
  // must not silently overwrite files from the previous drawing.
  await Promise.all([
    cadApi.clearSavePath().catch(() => {}),
    cadApi.clearExportPaths().catch(() => {}),
  ]);
  pushMessage("New blank drawing created.", "success");
}

async function loadDemo(): Promise<void> {
  if (busy()) return;
  if (!(await confirmUnsaved("load the demo drawing"))) return;
  resetWorkspace(createStarterDocument(), null);
  await Promise.all([
    cadApi.clearSavePath().catch(() => {}),
    cadApi.clearExportPaths().catch(() => {}),
  ]);
  pushMessage("Demo bracket drawing loaded. Use File ▸ New for a blank drawing.", "success");
}

async function openDrawing(): Promise<void> {
  if (busy()) return;
  if (!(await confirmUnsaved("open another drawing"))) return;
  setBusy(true);
  try {
    const result = await cadApi.openDocument();
    if (!result) return;
    applyOpenResult(result);
  } catch (error) {
    pushMessage(`Open failed: ${error instanceof Error ? error.message : String(error)}`, "error");
  } finally {
    setBusy(false);
  }
}

async function saveDrawing(saveAs = false): Promise<boolean> {
  if (busy()) return false;
  setBusy(true);
  const savedRevisionAtStart = contentRevision;
  try {
    const result = await cadApi.saveDocument(doc(), saveAs);
    if (!result) {
      pushMessage("Save cancelled.", "info");
      return false;
    }
    setFilePath(result.path);
    savedRevision = savedRevisionAtStart;
    syncDirty();
    // The explicit file is now the durable copy; the crash-recovery copy is
    // only meant for sessions that end without a successful save.
    await cadApi.discardRecovery().catch(() => {});
    pushMessage(`Saved ${result.path}`, "success");
    return true;
  } catch (error) {
    pushMessage(`Save failed: ${error instanceof Error ? error.message : String(error)}`, "error");
    return false;
  } finally {
    setBusy(false);
  }
}

async function exportDrawing(format: "dxf" | "svg"): Promise<boolean> {
  if (busy()) return false;
  setBusy(true);
  try {
    const result = await cadApi.exportDocument(doc(), format);
    if (!result) {
      pushMessage("Export cancelled.", "info");
      return false;
    }
    pushMessage(`${format.toUpperCase()} export written to ${result.path}`, "success");
    return true;
  } catch (error) {
    pushMessage(`Export failed: ${error instanceof Error ? error.message : String(error)}`, "error");
    return false;
  } finally {
    setBusy(false);
  }
}

async function closeWindow(): Promise<void> {
  if (busy()) return;
  // Confirm here and force-destroy the window: `close()` only emits another
  // close request and can be swallowed by a stale handler, leaving the app
  // impossible to close after cancelling once.
  if (!(await confirmUnsaved("close OpenCAD"))) return;
  if (isTauri) {
    try {
      await getCurrentWindow().destroy();
    } catch (error) {
      pushMessage(`Close failed: ${error instanceof Error ? error.message : String(error)}`, "error");
    }
    return;
  }
  window.close();
}

function draftingReference(): Point {
  const current = draft();
  return current?.points.at(-1) ?? current?.cursor ?? cursorWorld() ?? { x: 0, y: 0 };
}

function selectionReference(): Point {
  const bounds: Bounds | null = selectionBounds(doc(), selectedIds());
  return bounds ? boundsCenter(bounds) : cursorWorld() ?? { x: 0, y: 0 };
}

function parseCommandCoordinate(input: string): CoordinateParseResult | null {
  return parseCoordinateInput(input, draftingReference(), cursorWorld());
}

/** Parses a displacement for MOVE/COPY: `@dx,dy` uses the selection centre as reference. */
function parseDisplacement(input: string, reference: Point): Point | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith("@") || trimmed.includes("<")) {
    const parsed = parseCoordinateInput(trimmed, reference, cursorWorld());
    return parsed ? { x: parsed.point.x - reference.x, y: parsed.point.y - reference.y } : null;
  }
  const parts = trimmed.split(/[,\s]+/).filter(Boolean);
  if (parts.length === 2) {
    const x = parseNumber(parts[0]);
    const y = parseNumber(parts[1]);
    return x !== null && y !== null ? { x, y } : null;
  }
  if (parts.length === 1) {
    const x = parseNumber(parts[0]);
    return x !== null ? { x, y: 0 } : null;
  }
  return null;
}

const commandHandlers: Record<string, CommandHandler> = {
  NEW: async () => { await newDrawing(); },
  OPEN: async () => { await openDrawing(); },
  SAVE: async () => { await saveDrawing(false); },
  SAVEAS: async () => { await saveDrawing(true); },
  EXPORT: async (args) => {
    const format = (args[0] ?? "").toLowerCase();
    if (format === "dxf" || format === "svg") await exportDrawing(format);
    else pushMessage("Usage: EXPORT DXF | EXPORT SVG", "warning");
  },
  DXF: async () => { await exportDrawing("dxf"); },
  SVG: async () => { await exportDrawing("svg"); },
  UNDO: () => { undo(); },
  U: () => { undo(); },
  REDO: () => { redo(); },
  LINE: () => { setTool("line"); },
  L: () => { setTool("line"); },
  PLINE: () => { setTool("polyline"); },
  PL: () => { setTool("polyline"); },
  P: () => { setTool("polyline"); },
  RECTANGLE: () => { setTool("rectangle"); },
  RECT: () => { setTool("rectangle"); },
  REC: () => { setTool("rectangle"); },
  R: () => { setTool("rectangle"); },
  CIRCLE: () => { setTool("circle"); },
  C: () => { setTool("circle"); },
  ARC: () => { setTool("arc"); },
  A: () => { setTool("arc"); },
  TEXT: () => { setTool("text"); },
  MTEXT: () => { setTool("text"); },
  T: () => { setTool("text"); },
  DIMLINEAR: () => { setTool("dimension"); },
  DIM: () => { setTool("dimension"); },
  DLI: () => { setTool("dimension"); },
  D: () => { setTool("dimension"); },
  PAN: () => { setTool("pan"); },
  H: () => { setTool("pan"); },
  ERASE: () => { if (selectedIds().length) deleteSelection(); else setTool("erase"); },
  E: () => { if (selectedIds().length) deleteSelection(); else setTool("erase"); },
  DELETE: () => { deleteSelection(); },
  DEL: () => { deleteSelection(); },
  SELECT: () => { setTool("select"); },
  SEL: () => { setTool("select"); },
  V: () => { setTool("select"); },
  SELECTALL: () => { selectAll(); },
  ALL: () => { selectAll(); },
  MOVE: (args) => {
    const displacement = parseDisplacement(args.join(" "), selectionReference());
    if (!displacement) {
      pushMessage("Usage: MOVE @dx,dy — or drag selected objects with the mouse.", "warning");
      return;
    }
    moveSelectionBy(displacement.x, displacement.y);
  },
  M: (args) => { commandHandlers.MOVE(args, "MOVE"); },
  COPY: (args) => {
    const displacement = parseDisplacement(args.join(" "), selectionReference());
    duplicateSelection(displacement ?? undefined);
  },
  CO: (args) => { commandHandlers.COPY(args, "COPY"); },
  CP: (args) => { commandHandlers.COPY(args, "COPY"); },
  ROTATE: (args) => {
    const degrees = args[0] !== undefined ? parseNumber(args[0].replace(/°$/, "")) : null;
    if (degrees === null) {
      pushMessage("Usage: ROTATE <degrees> [base point] [COPY]", "warning");
      return;
    }
    const pointTokens: string[] = [];
    let copy = false;
    for (const token of args.slice(1)) {
      const upper = token.toUpperCase();
      if (upper === "C" || upper === "COPY") copy = true;
      else pointTokens.push(token);
    }
    const originText = pointTokens.join(" ").trim();
    let origin: Point | undefined;
    if (originText) {
      const parsed = parseCoordinateInput(
        originText,
        selectionReference(),
        cursorWorld(),
      );
      if (!parsed) {
        pushMessage("Could not read the rotation base point. Usage: ROTATE <degrees> [x,y | @dx,dy] [COPY]", "warning");
        return;
      }
      origin = parsed.point;
    }
    if (copy) {
      if (!selectedIds().length) {
        pushMessage("Select objects before rotating.", "warning");
        return;
      }
      const newIds = duplicateIds(selectedIds(), { x: 0, y: 0 });
      if (!newIds) return;
      rotateIdsByDegrees(newIds, degrees, origin);
      setSelectedIds(newIds);
      pushMessage(`Rotated copy ${degrees}°.`, "success");
    } else {
      rotateSelectionByDegrees(degrees, origin);
    }
  },
  RO: (args) => { commandHandlers.ROTATE(args, "ROTATE"); },
  ZOOM: (args) => {
    const mode = (args[0] ?? "E").toUpperCase();
    if (mode === "E" || mode === "EXTENTS" || mode === "A" || mode === "ALL") zoomFit();
    else if (mode === "I" || mode === "IN") zoomIn();
    else if (mode === "O" || mode === "OUT") zoomOut();
    else {
      const factor = parseNumber(mode);
      if (factor !== null && factor > 0) zoomBy(factor);
      else pushMessage("Usage: ZOOM E | I | O | <factor>", "warning");
    }
  },
  Z: (args) => { commandHandlers.ZOOM(args, "ZOOM"); },
  GRID: (args) => {
    const value = args[0]?.toLowerCase();
    if (!value) toggleSetting("gridEnabled");
    else if (value === "on") setSettingValue("gridEnabled", true);
    else if (value === "off") setSettingValue("gridEnabled", false);
    else {
      const spacing = parseNumber(value);
      if (spacing !== null && spacing > 0) {
        applyViewSettings({ gridSpacing: spacing, gridEnabled: true }, `Grid spacing ${formatNumber(spacing)}`);
      } else pushMessage("Usage: GRID [ON|OFF|<spacing>]", "warning");
    }
  },
  SNAP: (args) => {
    const value = args[0]?.toLowerCase();
    if (!value) toggleSetting("snapEnabled");
    else if (value === "on") setSettingValue("snapEnabled", true);
    else if (value === "off") setSettingValue("snapEnabled", false);
    else {
      const spacing = parseNumber(value);
      if (spacing !== null && spacing > 0) {
        applyViewSettings({ snapSpacing: spacing, snapEnabled: true }, `Snap spacing ${formatNumber(spacing)}`);
      } else pushMessage("Usage: SNAP [ON|OFF|<spacing>]", "warning");
    }
  },
  ORTHO: (args) => {
    if (args[0]?.toLowerCase() === "on") setSettingValue("orthoEnabled", true);
    else if (args[0]?.toLowerCase() === "off") setSettingValue("orthoEnabled", false);
    else toggleSetting("orthoEnabled");
  },
  OSNAP: (args) => {
    if (args[0]?.toLowerCase() === "on") setSettingValue("objectSnapEnabled", true);
    else if (args[0]?.toLowerCase() === "off") setSettingValue("objectSnapEnabled", false);
    else toggleSetting("objectSnapEnabled");
  },
  TEXTHEIGHT: (args) => {
    const height = args[0] !== undefined ? parseNumber(args[0]) : null;
    if (height !== null && height > 0) setSettingValue("textHeight", height);
    else pushMessage("Usage: TEXTHEIGHT <height>", "warning");
  },
  LAYER: (args) => {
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
  },
  LA: (args) => { commandHandlers.LAYER(args, "LAYER"); },
  DEMO: async () => { await loadDemo(); },
  DEMODRAWING: async () => { await loadDemo(); },
  HELP: () => { setHelpPage("commands"); },
  "?": () => { setHelpPage("commands"); },
  SHORTCUTS: () => { setHelpPage("shortcuts"); },
  ABOUT: () => { setAboutOpen(true); },
  CLEAR: () => { setMessages([]); },
  CLS: () => { setMessages([]); },
};

async function executeNamedCommand(command: string, args: string[]): Promise<void> {
  const handler = commandHandlers[command];
  if (handler) await handler(args, command);
}

async function executeCommand(rawInput: string): Promise<void> {
  const input = rawInput.trim();
  if (!input) {
    if (draft()) {
      finishActiveCommand();
      return;
    }
    if (lastCommand) {
      pushMessage(lastCommand, "command");
      await executeNamedCommand(lastCommand, []);
      return;
    }
    pushMessage("Enter a command or click the canvas.", "info");
    return;
  }
  pushMessage(input, "command");

  const currentDraft = draft();
  if (currentDraft?.tool === "polyline") {
    const option = input.toUpperCase();
    if (option === "C" || option === "CLOSE") {
      finishPolyline(true);
      return;
    }
    if (option === "U" || option === "UNDO") {
      const points = currentDraft.points.slice(0, -1);
      if (!points.length) {
        setDraft(null);
        pushMessage("Polyline draft cleared.", "info");
      } else {
        setDraft({
          ...currentDraft,
          points,
          cursor: points[points.length - 1],
        });
        pushMessage("Last polyline vertex removed.", "info");
      }
      return;
    }
  }

  // Whole-token command lookup: "PL" resolves to PLINE, never to P followed by L.
  const tokens = input.split(/\s+/);
  const command = tokens[0].toUpperCase();
  const args = tokens.slice(1);

  if (isDraftingTool(activeTool())) {
    const coordinate = parseCommandCoordinate(input);
    if (coordinate) {
      submitPoint(coordinate.point, true);
      return;
    }
  }

  const handler = commandHandlers[command];
  if (handler) {
    lastCommand = command;
    await handler(args, input);
    return;
  }

  pushMessage(`Unknown command: ${command}. Type HELP for the command list.`, "error");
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
  aboutOpen,
  setAboutOpen,
  helpPage,
  setHelpPage,
  leftPanelOpen,
  setLeftPanelOpen,
  rightPanelOpen,
  setRightPanelOpen,
  appInfo,
  messages,
  viewSettings,
  commandTarget,
  registerCommandTarget,
  focusCommandLine,
  commandDraft,
  setCommandDraft,
  // Lifecycle/history
  initializeApp,
  applyOpenResult,
  undo,
  redo,
  confirmUnsaved,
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
  resolveDragPoint,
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
  loadDemo,
  openDrawing,
  saveDrawing,
  exportDrawing,
  closeWindow,
  // Commands
  executeCommand,
  pushMessage,
};
