import { Show } from "solid-js";
import { cad } from "../stores/cadStore";
import { Icon } from "./Icons";

const shortcuts: Array<[string, string]> = [
  ["V", "Select"],
  ["H / Middle-drag", "Pan"],
  ["L", "Line"],
  ["P", "Polyline"],
  ["R", "Rectangle"],
  ["C", "Circle"],
  ["A", "Arc"],
  ["T", "Text"],
  ["E", "Erase selected / erase tool"],
  ["F", "Zoom extents"],
  ["Ctrl + Z", "Undo"],
  ["Ctrl + Y / Shift + Z", "Redo"],
  ["Ctrl + A", "Select all"],
  ["Ctrl + D", "Duplicate selection"],
  ["Delete", "Delete selection"],
  ["Ctrl + N / O / S", "New / Open / Save"],
  ["F1", "Help"],
  ["F3 / F7 / F8 / F9", "OSnap / Grid / Ortho / Snap"],
  ["Esc", "Cancel draft or command"],
  ["Enter / Double-click", "Finish polyline"],
];

const commands: Array<[string, string]> = [
  ["LINE, L", "Draw connected line segments"],
  ["PLINE, PL", "Draw an open polyline"],
  ["RECT, REC", "Draw a closed rectangular polyline"],
  ["CIRCLE, C", "Draw a center/radius circle"],
  ["ARC, A", "Draw a three-point arc"],
  ["TEXT, T", "Place text; edit content in Properties"],
  ["MOVE dx,dy", "Move selection by a relative vector"],
  ["COPY dx,dy", "Duplicate selection with optional offset"],
  ["ROTATE degrees", "Rotate selection around its bounds center"],
  ["ZOOM E / I / O", "Extents, zoom in, zoom out"],
  ["GRID [ON|OFF|spacing]", "Control the adaptive grid"],
  ["SNAP [ON|OFF|spacing]", "Control grid snapping"],
  ["ORTHO / OSNAP", "Toggle orthogonal and object snapping"],
  ["LAYER NEW|SET|OFF|LOCK", "Create and manage layers"],
  ["EXPORT DXF|SVG", "Export the current drawing"],
  ["HELP, ?", "Open this reference"],
];

export function HelpDialog() {
  return (
    <Show when={cad.showHelp()}>
      <div
        class="modal-backdrop"
        onPointerDown={(event) => {
          if (event.target === event.currentTarget) cad.setShowHelp(false);
        }}
      >
        <div class="modal help-modal" role="dialog" aria-modal="true" aria-labelledby="help-title">
          <header class="modal-header">
            <div class="modal-title">
              <div class="modal-icon">
                <Icon name="help" size={22} />
              </div>
              <div>
                <h2 id="help-title">OpenCAD Command Reference</h2>
                <p>Fast keyboard-first drafting with a local-first Rust core.</p>
              </div>
            </div>
            <button class="icon-button" type="button" aria-label="Close help" onClick={() => cad.setShowHelp(false)}>
              <Icon name="close" size={18} />
            </button>
          </header>

          <div class="help-content">
            <section class="help-section">
              <h3>Keyboard shortcuts</h3>
              <div class="shortcut-list">
                {shortcuts.map(([key, description]) => (
                  <div class="shortcut-row">
                    <kbd>{key}</kbd>
                    <span>{description}</span>
                  </div>
                ))}
              </div>
            </section>

            <section class="help-section">
              <h3>Command line</h3>
              <div class="command-help-list">
                {commands.map(([command, description]) => (
                  <div class="command-help-row">
                    <code>{command}</code>
                    <span>{description}</span>
                  </div>
                ))}
              </div>
              <div class="help-callout">
                <Icon name="command" size={17} />
                <p>
                  Coordinates accept <code>120,45</code>, relative <code>@10,20</code>, and polar{" "}
                  <code>@25&lt;45</code>. Type coordinates while a drawing command is active.
                </p>
              </div>
            </section>

            <section class="help-section help-architecture">
              <h3>Industrial foundation</h3>
              <div class="architecture-grid">
                <article>
                  <Icon name="cube" size={18} />
                  <h4>Rust document core</h4>
                  <p>Versioned JSON schema, native file dialogs, DXF writer, and SVG plot output.</p>
                </article>
                <article>
                  <Icon name="select" size={18} />
                  <h4>Precision canvas</h4>
                  <p>Device-pixel-aware rendering, adaptive grid, object snaps, window/crossing selection.</p>
                </article>
                <article>
                  <Icon name="layers" size={18} />
                  <h4>Layer workflow</h4>
                  <p>Color, visibility, locking, and per-object property overrides.</p>
                </article>
                <article>
                  <Icon name="save" size={18} />
                  <h4>Local-first files</h4>
                  <p>Drawings remain on disk. No account, telemetry, or cloud dependency is required.</p>
                </article>
              </div>
            </section>
          </div>

          <footer class="modal-footer">
            <span>OpenCAD 0.1.0 · MIT License · Tauri 2 + SolidJS + Rust</span>
            <button class="btn primary" type="button" onClick={() => cad.setShowHelp(false)}>
              Start drawing
            </button>
          </footer>
        </div>
      </div>
    </Show>
  );
}
