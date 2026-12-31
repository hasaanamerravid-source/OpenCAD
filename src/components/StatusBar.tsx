import { cad } from "../stores/cadStore";
import { formatNumber } from "../lib/geometry";
import { formatZoom } from "../lib/viewport";
import { Icon } from "./Icons";

export function StatusBar() {
  const coordinate = () => cad.cursorWorld();
  const settings = () => cad.doc().settings;

  return (
    <footer class="status-bar" aria-label="Drawing status">
      <div class="status-group status-left">
        <span class={`status-state ${cad.busy() ? "busy" : cad.dirty() ? "dirty" : "saved"}`}>
          <span class="status-dot" />
          {cad.busy() ? "Working" : cad.dirty() ? "Unsaved" : "Saved locally"}
        </span>
        <span class="status-divider" />
        <span class="status-item">
          Layer <strong>{cad.activeLayer()?.name ?? "—"}</strong>
        </span>
        <span class="status-divider" />
        <span class="status-item units">{cad.doc().units.toUpperCase()}</span>
      </div>

      <div class="status-group coordinate-group" aria-label="Cursor coordinates">
        <span class="coord-axis x">X</span>
        <span class="coord-value">{coordinate() ? formatNumber(coordinate()!.x, 2) : "0.00"}</span>
        <span class="coord-axis y">Y</span>
        <span class="coord-value">{coordinate() ? formatNumber(coordinate()!.y, 2) : "0.00"}</span>
      </div>

      <div class="status-group status-right">
        <button
          type="button"
          class={`status-toggle ${settings().gridEnabled ? "active" : ""}`}
          title="Toggle grid (F7)"
          onClick={() => cad.toggleSetting("gridEnabled")}
        >
          GRID
        </button>
        <button
          type="button"
          class={`status-toggle ${settings().snapEnabled ? "active" : ""}`}
          title="Toggle snap (F9)"
          onClick={() => cad.toggleSetting("snapEnabled")}
        >
          SNAP
        </button>
        <button
          type="button"
          class={`status-toggle ${settings().objectSnapEnabled ? "active" : ""}`}
          title="Toggle object snap (F3)"
          onClick={() => cad.toggleSetting("objectSnapEnabled")}
        >
          OSNAP
        </button>
        <button
          type="button"
          class={`status-toggle ${settings().orthoEnabled ? "active" : ""}`}
          title="Toggle ortho (F8)"
          onClick={() => cad.toggleSetting("orthoEnabled")}
        >
          ORTHO
        </button>
        <span class="status-divider" />
        <span class="status-item zoom-value" title="Current zoom">
          {formatZoom(cad.viewport().scale)}
        </span>
        <span class="status-item object-count">{cad.doc().entities.length} OBJ</span>
        <button
          type="button"
          class={`status-icon ${cad.leftPanelOpen() ? "active" : ""}`}
          title="Toggle layers panel"
          aria-label="Toggle layers panel"
          onClick={() => cad.setLeftPanelOpen(!cad.leftPanelOpen())}
        >
          <Icon name="layers" size={15} />
        </button>
        <button
          type="button"
          class={`status-icon ${cad.rightPanelOpen() ? "active" : ""}`}
          title="Toggle properties panel"
          aria-label="Toggle properties panel"
          onClick={() => cad.setRightPanelOpen(!cad.rightPanelOpen())}
        >
          <Icon name="properties" size={15} />
        </button>
      </div>
    </footer>
  );
}
