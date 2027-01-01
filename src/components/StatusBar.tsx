import { cad } from "../stores/cadStore";
import { formatNumber } from "../lib/geometry";
import { formatZoom } from "../lib/viewport";
import { Icon } from "./Icons";

export function StatusBar() {
  const coordinate = () => cad.cursorWorld();
  const settings = () => cad.doc().settings;
  const saveState = () =>
    cad.busy()
      ? "busy"
      : !cad.filePath() || cad.dirty()
        ? "dirty"
        : "saved";
  const saveLabel = () =>
    cad.busy()
      ? "Working"
      : !cad.filePath()
        ? "Not saved yet"
        : cad.dirty()
          ? "Unsaved changes"
          : "Saved";

  return (
    <footer class="status-bar" aria-label="Drawing status">
      <div class="status-group status-left">
        <span class={`status-state ${saveState()}`} title={cad.filePath() ?? "Drawing has not been saved yet"}>
          <span class="status-dot" />
          {saveLabel()}
        </span>
        <span class="status-divider" />
        <span
          class="coordinate-group"
          aria-label={`Cursor coordinates: ${coordinate() ? coordinate()!.x.toFixed(2) : "0.00"}, ${coordinate() ? coordinate()!.y.toFixed(2) : "0.00"}`}
        >
          <span class="coord-value">{coordinate() ? formatNumber(coordinate()!.x, 2) : "0.00"}</span>
          <span class="coord-sep">,</span>
          <span class="coord-value">{coordinate() ? formatNumber(coordinate()!.y, 2) : "0.00"}</span>
          <span class="coord-sep coord-extra">,</span>
          <span class="coord-value coord-extra">0.00</span>
        </span>
        <span class="status-divider" />
        <span class="status-item units" title="Drawing units">{cad.doc().units.toUpperCase()}</span>
        <span class="status-item layer-status" title="Current layer">
          Layer: <strong>{cad.activeLayer()?.name ?? "—"}</strong>
        </span>
      </div>

      <div class="status-group status-right">
        <span class="status-mode" title="Model space">MODEL</span>
        <span class="status-divider" />
        <button
          type="button"
          class={`status-toggle ${settings().gridEnabled ? "active" : ""}`}
          title="Grid (F7)"
          aria-label="Toggle grid (F7)"
          aria-pressed={settings().gridEnabled}
          onClick={() => cad.toggleSetting("gridEnabled")}
        >
          <Icon name="grid" size={15} />
        </button>
        <button
          type="button"
          class={`status-toggle ${settings().snapEnabled ? "active" : ""}`}
          title="Snap (F9)"
          aria-label="Toggle snap (F9)"
          aria-pressed={settings().snapEnabled}
          onClick={() => cad.toggleSetting("snapEnabled")}
        >
          <Icon name="snap" size={15} />
        </button>
        <button
          type="button"
          class={`status-toggle ${settings().objectSnapEnabled ? "active" : ""}`}
          title="Object Snap (F3)"
          aria-label="Toggle object snap (F3)"
          aria-pressed={settings().objectSnapEnabled}
          onClick={() => cad.toggleSetting("objectSnapEnabled")}
        >
          <Icon name="osnap" size={15} />
        </button>
        <button
          type="button"
          class={`status-toggle ${settings().orthoEnabled ? "active" : ""}`}
          title="Ortho (F8)"
          aria-label="Toggle ortho (F8)"
          aria-pressed={settings().orthoEnabled}
          onClick={() => cad.toggleSetting("orthoEnabled")}
        >
          <Icon name="ortho" size={15} />
        </button>
        <span class="status-divider" />
        <span class="status-item scale-label" title="Annotation scale">1:1</span>
        <span class="status-item zoom-value" title="Current zoom">
          {formatZoom(cad.viewport().scale)}
        </span>
        <span class="status-divider" />
        <button
          type="button"
          class={`status-icon ${cad.leftPanelOpen() ? "active" : ""}`}
          title="Layer Properties Manager"
          aria-label="Toggle Layer Properties Manager"
          onClick={() => cad.setLeftPanelOpen(!cad.leftPanelOpen())}
        >
          <Icon name="layers" size={15} />
        </button>
        <button
          type="button"
          class={`status-icon ${cad.rightPanelOpen() ? "active" : ""}`}
          title="Properties"
          aria-label="Toggle Properties panel"
          onClick={() => cad.setRightPanelOpen(!cad.rightPanelOpen())}
        >
          <Icon name="properties" size={15} />
        </button>
      </div>
    </footer>
  );
}
