import { createMemo, For, Show } from "solid-js";
import { cad } from "../stores/cadStore";
import { NumberField, Section, SelectField, TextField } from "./controls";
import { Icon } from "./Icons";
import {
  degreesToRadians,
  entityBounds,
  radiansToDegrees,
} from "../lib/geometry";
import type {
  ArcEntity,
  CircleEntity,
  DimensionEntity,
  LineEntity,
  PolylineEntity,
  TextEntity,
} from "../types/cad";

export function PropertiesPanel() {
  const selected = createMemo(() => {
    const ids = new Set(cad.selectedIds());
    return cad.doc().entities.filter((entity) => ids.has(entity.id));
  });

  const single = createMemo(() => (selected().length === 1 ? selected()[0] : null));
  const line = createMemo<LineEntity | null>(() =>
    single()?.type === "line" ? (single() as LineEntity) : null,
  );
  const polyline = createMemo<PolylineEntity | null>(() =>
    single()?.type === "polyline" ? (single() as PolylineEntity) : null,
  );
  const circle = createMemo<CircleEntity | null>(() =>
    single()?.type === "circle" ? (single() as CircleEntity) : null,
  );
  const arc = createMemo<ArcEntity | null>(() =>
    single()?.type === "arc" ? (single() as ArcEntity) : null,
  );
  const text = createMemo<TextEntity | null>(() =>
    single()?.type === "text" ? (single() as TextEntity) : null,
  );
  const dimension = createMemo<DimensionEntity | null>(() =>
    single()?.type === "dimension" ? (single() as DimensionEntity) : null,
  );

  const layerOptions = createMemo(() =>
    cad.doc().layers.map((layer) => ({ value: layer.id, label: layer.name })),
  );

  const commonLayer = createMemo(() => {
    const entities = selected();
    if (!entities.length) return "";
    const first = entities[0].layerId;
    return entities.every((entity) => entity.layerId === first) ? first : "__mixed";
  });

  const selectionBounds = createMemo(() => {
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    let found = false;
    for (const entity of selected()) {
      const bounds = entityBounds(entity);
      if (!bounds) continue;
      found = true;
      minX = Math.min(minX, bounds.minX);
      minY = Math.min(minY, bounds.minY);
      maxX = Math.max(maxX, bounds.maxX);
      maxY = Math.max(maxY, bounds.maxY);
    }
    return found ? { minX, minY, maxX, maxY } : null;
  });

  function layerName(id: string): string {
    return cad.doc().layers.find((layer) => layer.id === id)?.name ?? "Unknown";
  }

  function moveSelectionToLayer(layerId: string): void {
    if (layerId === "__mixed") return;
    const entities = selected().map((entity) => ({ ...entity, layerId }));
    cad.updateEntities(entities, `Moved ${entities.length} object(s) to ${layerName(layerId)}.`);
  }

  return (
    <aside class="side-panel properties-panel" aria-label="Properties">
      <header class="panel-header">
        <div class="panel-title">
          <Icon name="properties" size={17} />
          <h2>Properties</h2>
        </div>
        <Icon name="close" size={15} class="panel-header-icon" onClick={() => cad.setRightPanelOpen(false)} />
      </header>

      <div class="properties-scroll">
        <Show when={single()}>
          <Section
            title={single()!.type.charAt(0).toUpperCase() + single()!.type.slice(1)}
            icon="select"
            action={
              <span class="type-badge">{single()!.id.slice(-6).toUpperCase()}</span>
            }
          >
            <SelectField
              label="Layer"
              value={single()!.layerId}
              options={layerOptions()}
              onChange={(layerId) =>
                cad.updateEntity({ ...single()!, layerId } as any)
              }
            />

            <div class="color-row">
              <label class="checkbox-row">
                <input
                  type="checkbox"
                  checked={Boolean(single()!.color)}
                  onChange={(event) => {
                    const entity = single()!;
                    const layerColor =
                      cad.doc().layers.find((layer) => layer.id === entity.layerId)?.color ??
                      "#dbe7f3";
                    cad.updateEntity({
                      ...entity,
                      color: event.currentTarget.checked ? layerColor : null,
                    } as any);
                  }}
                />
                <span>Color override</span>
              </label>
              <input
                class="color-swatch-input"
                type="color"
                value={
                  single()!.color ??
                  cad.doc().layers.find((layer) => layer.id === single()!.layerId)?.color ??
                  "#ffffff"
                }
                disabled={!single()!.color}
                onInput={(event) =>
                  cad.updateEntity({ ...single()!, color: event.currentTarget.value } as any)
                }
              />
            </div>
          </Section>

          <Show when={line()}>
            <Section title="Line geometry" icon="line">
              <div class="property-grid two">
                <NumberField
                  label="Start X"
                  value={line()!.start.x}
                  onCommit={(x) => {
                    const entity = line()!;
                    cad.updateEntity({ ...entity, start: { ...entity.start, x } });
                  }}
                />
                <NumberField
                  label="Start Y"
                  value={line()!.start.y}
                  onCommit={(y) => {
                    const entity = line()!;
                    cad.updateEntity({ ...entity, start: { ...entity.start, y } });
                  }}
                />
                <NumberField
                  label="End X"
                  value={line()!.end.x}
                  onCommit={(x) => {
                    const entity = line()!;
                    cad.updateEntity({ ...entity, end: { ...entity.end, x } });
                  }}
                />
                <NumberField
                  label="End Y"
                  value={line()!.end.y}
                  onCommit={(y) => {
                    const entity = line()!;
                    cad.updateEntity({ ...entity, end: { ...entity.end, y } });
                  }}
                />
              </div>
              <div class="property-readout">
                Length <strong>{Math.hypot(line()!.end.x - line()!.start.x, line()!.end.y - line()!.start.y).toFixed(3)}</strong>
              </div>
            </Section>
          </Show>

          <Show when={circle()}>
            <Section title="Circle geometry" icon="circle">
              <div class="property-grid two">
                <NumberField
                  label="Center X"
                  value={circle()!.center.x}
                  onCommit={(x) => cad.updateEntity({ ...circle()!, center: { ...circle()!.center, x } })}
                />
                <NumberField
                  label="Center Y"
                  value={circle()!.center.y}
                  onCommit={(y) => cad.updateEntity({ ...circle()!, center: { ...circle()!.center, y } })}
                />
                <NumberField
                  label="Radius"
                  min={0.001}
                  value={circle()!.radius}
                  onCommit={(radius) => cad.updateEntity({ ...circle()!, radius })}
                />
                <NumberField
                  label="Diameter"
                  min={0.002}
                  value={circle()!.radius * 2}
                  onCommit={(diameter) => cad.updateEntity({ ...circle()!, radius: diameter / 2 })}
                />
              </div>
            </Section>
          </Show>

          <Show when={arc()}>
            <Section title="Arc geometry" icon="arc">
              <div class="property-grid two">
                <NumberField label="Center X" value={arc()!.center.x} onCommit={(x) => cad.updateEntity({ ...arc()!, center: { ...arc()!.center, x } })} />
                <NumberField label="Center Y" value={arc()!.center.y} onCommit={(y) => cad.updateEntity({ ...arc()!, center: { ...arc()!.center, y } })} />
                <NumberField label="Radius" min={0.001} value={arc()!.radius} onCommit={(radius) => cad.updateEntity({ ...arc()!, radius })} />
                <NumberField
                  label="Start °"
                  value={radiansToDegrees(arc()!.startAngle)}
                  onCommit={(degrees) => cad.updateEntity({ ...arc()!, startAngle: degreesToRadians(degrees) })}
                />
                <NumberField
                  label="Sweep °"
                  value={radiansToDegrees(arc()!.sweepAngle)}
                  onCommit={(degrees) => cad.updateEntity({ ...arc()!, sweepAngle: degreesToRadians(degrees) })}
                />
              </div>
            </Section>
          </Show>

          <Show when={polyline()}>
            <Section
              title="Polyline geometry"
              icon="polyline"
              action={
                <label class="checkbox-row compact">
                  <input
                    type="checkbox"
                    checked={polyline()!.closed}
                    onChange={(event) =>
                      cad.updateEntity({ ...polyline()!, closed: event.currentTarget.checked })
                    }
                  />
                  <span>Closed</span>
                </label>
              }
            >
              <div class="point-list">
                <For each={polyline()!.points}>
                  {(point, index) => (
                    <div class="point-row">
                      <span class="point-index">{index() + 1}</span>
                      <NumberField
                        value={point.x}
                        digits={2}
                        onCommit={(x) => {
                          const entity = polyline()!;
                          const points = entity.points.map((p, i) => (i === index() ? { ...p, x } : p));
                          cad.updateEntity({ ...entity, points });
                        }}
                      />
                      <NumberField
                        value={point.y}
                        digits={2}
                        onCommit={(y) => {
                          const entity = polyline()!;
                          const points = entity.points.map((p, i) => (i === index() ? { ...p, y } : p));
                          cad.updateEntity({ ...entity, points });
                        }}
                      />
                    </div>
                  )}
                </For>
              </div>
            </Section>
          </Show>

          <Show when={dimension()}>
            <Section title="Dimension" icon="dimension">
              <TextField
                label="Text override"
                value={dimension()!.text ?? ""}
                placeholder="Measured value"
                onCommit={(textValue) =>
                  cad.updateEntity({
                    ...dimension()!,
                    text: textValue.trim() ? textValue : null,
                  })
                }
              />
              <div class="property-grid two">
                <NumberField label="Start X" value={dimension()!.start.x} onCommit={(x) => cad.updateEntity({ ...dimension()!, start: { ...dimension()!.start, x } })} />
                <NumberField label="Start Y" value={dimension()!.start.y} onCommit={(y) => cad.updateEntity({ ...dimension()!, start: { ...dimension()!.start, y } })} />
                <NumberField label="End X" value={dimension()!.end.x} onCommit={(x) => cad.updateEntity({ ...dimension()!, end: { ...dimension()!.end, x } })} />
                <NumberField label="End Y" value={dimension()!.end.y} onCommit={(y) => cad.updateEntity({ ...dimension()!, end: { ...dimension()!.end, y } })} />
                <NumberField label="Line X" value={dimension()!.dimLine.x} onCommit={(x) => cad.updateEntity({ ...dimension()!, dimLine: { ...dimension()!.dimLine, x } })} />
                <NumberField label="Line Y" value={dimension()!.dimLine.y} onCommit={(y) => cad.updateEntity({ ...dimension()!, dimLine: { ...dimension()!.dimLine, y } })} />
              </div>
            </Section>
          </Show>

          <Show when={text()}>
            <Section title="Text" icon="text">
              <TextField
                label="Content"
                multiline
                value={text()!.content}
                onCommit={(content) => cad.updateEntity({ ...text()!, content })}
              />
              <div class="property-grid two">
                <NumberField label="Position X" value={text()!.position.x} onCommit={(x) => cad.updateEntity({ ...text()!, position: { ...text()!.position, x } })} />
                <NumberField label="Position Y" value={text()!.position.y} onCommit={(y) => cad.updateEntity({ ...text()!, position: { ...text()!.position, y } })} />
                <NumberField label="Height" min={0.5} value={text()!.height} onCommit={(height) => cad.updateEntity({ ...text()!, height })} />
                <NumberField label="Rotation °" value={radiansToDegrees(text()!.rotation)} onCommit={(degrees) => cad.updateEntity({ ...text()!, rotation: degreesToRadians(degrees) })} />
              </div>
            </Section>
          </Show>

          <Section title="Actions">
            <div class="property-actions">
              <button class="btn small" type="button" onClick={() => cad.duplicateSelection()}>
                <Icon name="copy" size={15} /> Duplicate
              </button>
              <button class="btn small danger" type="button" onClick={() => cad.deleteSelection()}>
                <Icon name="trash" size={15} /> Delete
              </button>
            </div>
          </Section>
        </Show>

        <Show when={selected().length > 1}>
          <Section title={`${selected().length} objects selected`} icon="select">
            <SelectField
              label="Move to layer"
              value={commonLayer()}
              options={[
                ...(commonLayer() === "__mixed"
                  ? [{ value: "__mixed", label: "Multiple layers" }]
                  : []),
                ...layerOptions(),
              ]}
              onChange={moveSelectionToLayer}
            />
            <Show when={selectionBounds()}>
              <div class="bounds-grid">
                <div><span>Width</span><strong>{(selectionBounds()!.maxX - selectionBounds()!.minX).toFixed(2)}</strong></div>
                <div><span>Height</span><strong>{(selectionBounds()!.maxY - selectionBounds()!.minY).toFixed(2)}</strong></div>
              </div>
            </Show>
            <NumberField
              label="Rotate by degrees"
              value={0}
              onCommit={(degrees) => cad.rotateSelectionByDegrees(degrees)}
            />
            <div class="property-actions">
              <button class="btn small" type="button" onClick={() => cad.duplicateSelection()}>
                <Icon name="copy" size={15} /> Duplicate
              </button>
              <button class="btn small danger" type="button" onClick={() => cad.deleteSelection()}>
                <Icon name="trash" size={15} /> Delete
              </button>
            </div>
          </Section>
        </Show>

        <Show when={selected().length === 0}>
          <Section title="Document" icon="info">
            <TextField label="Drawing name" value={cad.doc().name} onCommit={cad.renameDocument} />
            <SelectField
              label="Units"
              value={cad.doc().units}
              options={[
                { value: "mm", label: "Millimetres" },
                { value: "cm", label: "Centimetres" },
                { value: "m", label: "Metres" },
                { value: "in", label: "Inches" },
                { value: "ft", label: "Feet" },
              ]}
              onChange={(units) => cad.setUnits(units as any)}
            />
            <div class="document-path" title={cad.filePath() ?? "Not saved yet"}>
              <Icon name="folder" size={15} />
              <span>{cad.filePath() ?? "Unsaved local drawing"}</span>
            </div>
          </Section>

          <Section title="Drafting settings" icon="settings">
            <div class="property-grid two">
              <NumberField
                label="Grid spacing"
                min={0.1}
                value={cad.doc().settings.gridSpacing}
                onCommit={(gridSpacing) => cad.setSettingValue("gridSpacing", gridSpacing)}
              />
              <NumberField
                label="Snap spacing"
                min={0.1}
                value={cad.doc().settings.snapSpacing}
                onCommit={(snapSpacing) => cad.setSettingValue("snapSpacing", snapSpacing)}
              />
            </div>
            <div class="settings-toggle-list">
              <label class="setting-toggle-row">
                <span>Grid display</span>
                <input type="checkbox" checked={cad.doc().settings.gridEnabled} onChange={() => cad.toggleSetting("gridEnabled")} />
              </label>
              <label class="setting-toggle-row">
                <span>Grid snap</span>
                <input type="checkbox" checked={cad.doc().settings.snapEnabled} onChange={() => cad.toggleSetting("snapEnabled")} />
              </label>
              <label class="setting-toggle-row">
                <span>Object snap</span>
                <input type="checkbox" checked={cad.doc().settings.objectSnapEnabled} onChange={() => cad.toggleSetting("objectSnapEnabled")} />
              </label>
              <label class="setting-toggle-row">
                <span>Ortho mode</span>
                <input type="checkbox" checked={cad.doc().settings.orthoEnabled} onChange={() => cad.toggleSetting("orthoEnabled")} />
              </label>
            </div>
          </Section>

          <Section title="Drawing statistics" icon="layers">
            <div class="stats-grid">
              <div><span>Objects</span><strong>{cad.doc().entities.length}</strong></div>
              <div><span>Layers</span><strong>{cad.doc().layers.length}</strong></div>
              <div><span>Selected</span><strong>{cad.selectedIds().length}</strong></div>
              <div><span>History</span><strong>{cad.past().length + 1}</strong></div>
            </div>
            <div class="property-actions">
              <button class="btn small" type="button" onClick={() => cad.exportDrawing("dxf")}>
                <Icon name="dxf" size={15} /> DXF
              </button>
              <button class="btn small" type="button" onClick={() => cad.exportDrawing("svg")}>
                <Icon name="svg" size={15} /> SVG
              </button>
            </div>
          </Section>
        </Show>
      </div>
    </aside>
  );
}
