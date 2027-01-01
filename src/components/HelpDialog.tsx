import { Show } from "solid-js";
import { cad } from "../stores/cadStore";
import { BrandMark } from "./BrandMark";
import { Icon } from "./Icons";

type HelpPage = "commands" | "shortcuts" | "about";

type CadHelpApi = {
  aboutOpen?: () => boolean;
  helpPage?: () => HelpPage;
  setAboutOpen?: (open: boolean) => void;
  setHelpPage?: (page: HelpPage) => void;
};

const helpApi = cad as unknown as CadHelpApi;

const shortcuts: Array<[string, string]> = [
  ["Ctrl + Z", "Undo"],
  ["Ctrl + Y / Ctrl + Shift + Z", "Redo"],
  ["Ctrl + A", "Select all"],
  ["Ctrl + D", "Duplicate selection"],
  ["Ctrl + N", "New drawing"],
  ["Ctrl + O", "Open drawing"],
  ["Ctrl + S", "Save"],
  ["Ctrl + Shift + S", "Save as"],
  ["Delete", "Delete selection"],
  ["F1", "Command reference"],
  ["F3", "Toggle object snap"],
  ["F7", "Toggle grid"],
  ["F8", "Toggle ortho"],
  ["F9", "Toggle snap"],
  ["+ / -", "Zoom in / out"],
  ["Enter", "Submit command; on an empty line finish or repeat"],
  ["Space (empty line)", "Finish polyline or repeat last command"],
  ["Hold Space + drag", "Pan the canvas"],
  ["Esc", "Cancel draft or command"],
  ["Middle-drag / right-drag", "Pan"],
];

const commands: Array<[string, string]> = [
  ["LINE, L", "Draw connected line segments"],
  ["PLINE, PL", "Draw an open polyline; Close, Undo, Enter while active"],
  ["RECT, REC", "Draw a closed rectangular polyline"],
  ["CIRCLE, C", "Draw a center/radius circle"],
  ["ARC, A", "Draw a three-point arc"],
  ["TEXT, T", "Place text; edit content in Properties"],
  ["DIM, DLI, D", "Create a linear dimension"],
  ["MOVE dx,dy", "Move selection by a relative vector"],
  ["COPY dx,dy", "Duplicate selection with optional offset"],
  ["ROTATE degrees", "Rotate selection; specify the base point when prompted"],
  ["ZOOM E / I / O", "Extents, zoom in, zoom out"],
  ["GRID [ON|OFF|spacing]", "Control the adaptive grid"],
  ["SNAP [ON|OFF|spacing]", "Control grid snapping"],
  ["ORTHO / OSNAP", "Toggle orthogonal and object snapping"],
  ["TEXTHEIGHT value", "Set the default text and dimension height"],
  ["LAYER NEW|SET|OFF|LOCK", "Create and manage layers"],
  ["EXPORT DXF|SVG", "Export the current drawing (desktop app)"],
  ["DEMO", "Load the sample bracket drawing"],
  ["HELP, ?", "Open this reference"],
];

export function HelpDialog() {
  const page = (): HelpPage => {
    const selected = helpApi.helpPage?.();
    if (selected === "commands" || selected === "shortcuts") return selected;
    if (helpApi.aboutOpen?.() || selected === "about") return "about";
    return "commands";
  };

  const title = (): string => {
    switch (page()) {
      case "shortcuts":
        return "Keyboard Shortcuts";
      case "about":
        return "About OpenCAD";
      default:
        return "Command Reference";
    }
  };

  const version = (): string =>
    cad.appInfo?.()?.version ??
    (globalThis as { __APP_VERSION__?: string }).__APP_VERSION__ ??
    "1.1.1";

  function close(): void {
    helpApi.setAboutOpen?.(false);
    cad.setShowHelp(false);
  }

  return (
    <Show when={cad.showHelp() || Boolean(helpApi.aboutOpen?.())}>
      <div
        class="modal-backdrop"
        onPointerDown={(event) => {
          if (event.target === event.currentTarget) close();
        }}
      >
        <div
          class={`modal ${page() === "about" ? "about-modal" : "help-modal"}`}
          role="dialog"
          aria-modal="true"
          aria-labelledby="help-title"
        >
          <header class="modal-header">
            <div class="modal-title">
              <div class="modal-icon">
                <Icon name={page() === "about" ? "info" : page() === "shortcuts" ? "command" : "help"} size={22} />
              </div>
              <h2 id="help-title">{title()}</h2>
            </div>
            <button class="icon-button" type="button" aria-label="Close dialog" onClick={close}>
              <Icon name="close" size={18} />
            </button>
          </header>

          <Show when={page() === "commands"}>
            <div class="help-content commands-only">
              <section class="help-section">
                <h3>Commands</h3>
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
            </div>
          </Show>

          <Show when={page() === "shortcuts"}>
            <div class="help-content commands-only">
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
            </div>
          </Show>

          <Show when={page() === "about"}>
            <div class="about-content">
              <BrandMark size={48} />
              <h3>OpenCAD</h3>
              <p class="about-version">Version {version()}</p>
              <p>MIT License — free and open-source software.</p>
            </div>
          </Show>

          <footer class="modal-footer">
            <button class="btn" type="button" onClick={close}>
              Close
            </button>
          </footer>
        </div>
      </div>
    </Show>
  );
}
