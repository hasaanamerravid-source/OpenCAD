import { createSignal, For, Show } from "solid-js";
import { cad } from "../stores/cadStore";
import { layerEntityCount } from "../lib/documentOps";
import { Icon } from "./Icons";
import { IconButton } from "./controls";
import type { Layer } from "../types/cad";

export function LayerPanel() {
  const [editingId, setEditingId] = createSignal<string | null>(null);
  const [nameDraft, setNameDraft] = createSignal("");

  function startRename(layer: Layer): void {
    setEditingId(layer.id);
    setNameDraft(layer.name);
  }

  function commitRename(layer: Layer): void {
    if (editingId() !== layer.id) return;
    const name = nameDraft().trim();
    setEditingId(null);
    if (name && name !== layer.name) cad.updateLayer({ ...layer, name });
  }

  function deleteCurrentLayer(): void {
    const id = cad.activeLayerId();
    cad.deleteLayer(id);
  }

  return (
    <aside class="side-panel layers-panel" aria-label="Layer Properties Manager">
      <header class="panel-header">
        <div class="panel-title">
          <Icon name="layers" size={15} />
          <h2>Layer Properties Manager</h2>
        </div>
        <IconButton name="close" label="Hide Layer Properties Manager" size={14} onClick={() => cad.setLeftPanelOpen(false)} />
      </header>

      <div class="layer-current">
        <span class="layer-current-label">Current layer</span>
        <span
          class="layer-current-swatch"
          style={{ background: cad.activeLayer()?.color ?? "#64748b" }}
        />
        <strong>{cad.activeLayer()?.name ?? "—"}</strong>
      </div>

      <div class="layer-list-header" aria-hidden="true">
        <span />
        <span />
        <span>Name</span>
        <span class="layer-list-color-head" title="Color">Color</span>
      </div>

      <div class="layer-list" role="listbox" aria-label="Drawing layers">
        <For each={cad.doc().layers}>
          {(layer) => {
            const count = () => layerEntityCount(cad.doc(), layer.id);
            const active = () => cad.activeLayerId() === layer.id;
            const editing = () => editingId() === layer.id;
            return (
              <div
                class="layer-row"
                classList={{
                  active: active(),
                  "is-hidden": !layer.visible,
                  "is-locked": layer.locked,
                }}
                role="option"
                aria-selected={active()}
              >
                <button
                  type="button"
                  class={`layer-icon ${layer.visible ? "" : "muted"}`}
                  title={layer.visible ? "Turn layer off" : "Turn layer on"}
                  aria-label={layer.visible ? `Hide ${layer.name}` : `Show ${layer.name}`}
                  onClick={() => cad.toggleLayerVisible(layer.id)}
                >
                  <Icon name={layer.visible ? "eye" : "eyeOff"} size={14} />
                </button>
                <button
                  type="button"
                  class={`layer-icon ${layer.locked ? "warning" : ""}`}
                  title={layer.locked ? "Unlock layer" : "Lock layer"}
                  aria-label={layer.locked ? `Unlock ${layer.name}` : `Lock ${layer.name}`}
                  onClick={() => cad.toggleLayerLock(layer.id)}
                >
                  <Icon name={layer.locked ? "lock" : "unlock"} size={13} />
                </button>

                <div class="layer-name-button">
                  <Show
                    when={editing()}
                    fallback={
                      <button
                        type="button"
                        class="layer-name-trigger"
                        onClick={() => cad.setActiveLayer(layer.id)}
                        onDblClick={() => startRename(layer)}
                        title="Set current layer; double-click to rename"
                      >
                        <span class="layer-name-text">{layer.name}</span>
                        <span class="layer-entity-count" title={`${count()} object(s)`}>{count()}</span>
                      </button>
                    }
                  >
                    <input
                      class="layer-rename-input"
                      value={nameDraft()}
                      ref={(element) =>
                        setTimeout(() => {
                          element.focus();
                          element.select();
                        }, 0)
                      }
                      onInput={(event) => setNameDraft(event.currentTarget.value)}
                      onBlur={() => commitRename(layer)}
                      onKeyDown={(event) => {
                        if (event.key === "Enter") {
                          event.preventDefault();
                          commitRename(layer);
                        } else if (event.key === "Escape") {
                          setEditingId(null);
                        }
                      }}
                    />
                  </Show>
                </div>

                <label class="layer-color" title="Change layer color">
                  <input
                    type="color"
                    value={layer.color}
                    aria-label={`Color for ${layer.name}`}
                    onChange={(event) =>
                      cad.updateLayer({ ...layer, color: event.currentTarget.value })
                    }
                  />
                  <span style={{ background: layer.color }} />
                </label>
              </div>
            );
          }}
        </For>
      </div>

      <footer class="panel-footer layer-footer">
        <button
          class="btn small primary"
          type="button"
          title="Create a new layer"
          onClick={() => cad.addLayer()}
        >
          <Icon name="plus" size={13} /> New Layer
        </button>
        <button
          class="btn small danger"
          type="button"
          title="Delete the current layer (only when it has no objects)"
          onClick={deleteCurrentLayer}
        >
          <Icon name="trash" size={13} /> Delete
        </button>
      </footer>
    </aside>
  );
}
