import { createSignal, For, onCleanup, onMount } from "solid-js";
import { cad } from "../stores/cadStore";
import { Icon, type IconName } from "./Icons";
import { BrandMark } from "./BrandMark";
import { IconButton } from "./controls";

interface MenuItem {
  label?: string;
  shortcut?: string;
  icon?: IconName;
  action?: () => void;
  separator?: boolean;
  checked?: boolean;
  disabled?: boolean;
}

interface MenuDefinition {
  id: string;
  label: string;
  items: MenuItem[];
}

type CadHelpApi = {
  setAboutOpen?: (open: boolean) => void;
  setHelpPage?: (page: "commands" | "shortcuts" | "about") => void;
  closeWindow?: () => void | Promise<void>;
};

const helpApi = cad as unknown as CadHelpApi;

export function TitleBar() {
  const [openMenu, setOpenMenu] = createSignal<string | null>(null);
  let rootRef: HTMLDivElement | undefined;

  onMount(() => {
    const onPointerDown = (event: PointerEvent) => {
      if (rootRef && !rootRef.contains(event.target as Node)) setOpenMenu(null);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpenMenu(null);
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    onCleanup(() => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    });
  });

  function run(item: MenuItem): void {
    if (item.disabled || !item.action) return;
    item.action();
    setOpenMenu(null);
  }

  function openHelpPage(page: "commands" | "shortcuts" | "about"): void {
    // The store action switches the page AND opens the right dialog
    // (help vs. about) atomically. Do not call setShowHelp(true) afterwards:
    // that setter resets the help page back to "commands".
    cad.setHelpPage(page);
  }

  const menus = (): MenuDefinition[] => [
    {
      id: "file",
      label: "File",
      items: [
        { label: "New", shortcut: "Ctrl+N", icon: "new", action: () => void cad.newDrawing() },
        { label: "Open…", shortcut: "Ctrl+O", icon: "open", action: () => void cad.openDrawing() },
        { label: "Save", shortcut: "Ctrl+S", icon: "save", action: () => void cad.saveDrawing(false) },
        { label: "Save As…", shortcut: "Ctrl+Shift+S", icon: "saveAs", action: () => void cad.saveDrawing(true) },
        { separator: true },
        { label: "Export DXF", icon: "dxf", action: () => void cad.exportDrawing("dxf") },
        { label: "Export SVG", icon: "svg", action: () => void cad.exportDrawing("svg") },
        { separator: true },
        { label: "Close", icon: "close", action: () => void helpApi.closeWindow?.() },
      ],
    },
    {
      id: "edit",
      label: "Edit",
      items: [
        { label: "Undo", shortcut: "Ctrl+Z", icon: "undo", action: cad.undo },
        { label: "Redo", shortcut: "Ctrl+Y", icon: "redo", action: cad.redo },
        { separator: true },
        { label: "Select All", shortcut: "Ctrl+A", icon: "select", action: cad.selectAll },
        { label: "Copy Selection", shortcut: "Ctrl+D", icon: "copy", action: () => cad.duplicateSelection() },
        { label: "Erase", shortcut: "Del", icon: "trash", action: cad.deleteSelection },
      ],
    },
    {
      id: "draw",
      label: "Draw",
      items: [
        { label: "Line", icon: "line", action: () => cad.setTool("line") },
        { label: "Polyline", icon: "polyline", action: () => cad.setTool("polyline") },
        { label: "Rectangle", icon: "rectangle", action: () => cad.setTool("rectangle") },
        { label: "Circle", icon: "circle", action: () => cad.setTool("circle") },
        { label: "Arc", icon: "arc", action: () => cad.setTool("arc") },
        { label: "Text", icon: "text", action: () => cad.setTool("text") },
        { label: "Linear Dimension", icon: "dimension", action: () => cad.setTool("dimension") },
        { separator: true },
        { label: "Erase", icon: "erase", action: () => cad.setTool("erase") },
      ],
    },
    {
      id: "view",
      label: "View",
      items: [
        { label: "Zoom In", shortcut: "+", icon: "zoomIn", action: () => cad.zoomIn() },
        { label: "Zoom Out", shortcut: "-", icon: "zoomOut", action: () => cad.zoomOut() },
        { label: "Zoom Extents", icon: "fit", action: () => cad.zoomFit() },
        { separator: true },
        { label: "Grid", shortcut: "F7", icon: "grid", checked: cad.doc().settings.gridEnabled, action: () => cad.toggleSetting("gridEnabled") },
        { label: "Snap", shortcut: "F9", icon: "snap", checked: cad.doc().settings.snapEnabled, action: () => cad.toggleSetting("snapEnabled") },
        { label: "Object Snap", shortcut: "F3", icon: "osnap", checked: cad.doc().settings.objectSnapEnabled, action: () => cad.toggleSetting("objectSnapEnabled") },
        { label: "Ortho", shortcut: "F8", icon: "ortho", checked: cad.doc().settings.orthoEnabled, action: () => cad.toggleSetting("orthoEnabled") },
        { separator: true },
        { label: "Layer Properties Manager", checked: cad.leftPanelOpen(), action: () => cad.setLeftPanelOpen(!cad.leftPanelOpen()) },
        { label: "Properties", checked: cad.rightPanelOpen(), action: () => cad.setRightPanelOpen(!cad.rightPanelOpen()) },
      ],
    },
    {
      id: "help",
      label: "Help",
      items: [
        { label: "Command Reference", shortcut: "F1", icon: "help", action: () => openHelpPage("commands") },
        { label: "Keyboard Shortcuts", icon: "command", action: () => openHelpPage("shortcuts") },
        { label: "Load Demo Drawing", icon: "open", action: () => void cad.loadDemo() },
        { separator: true },
        { label: "About OpenCAD", icon: "info", action: () => openHelpPage("about") },
      ],
    },
  ];

  return (
    <div class="title-stack" ref={rootRef}>
      <header class="title-bar">
        <div class="brand">
          <BrandMark size={22} class="brand-mark-svg" />
          <div class="brand-text">
            <strong>OpenCAD</strong>
          </div>
        </div>

        <div class="quick-access" aria-label="Quick access toolbar">
          <IconButton name="new" label="New (Ctrl+N)" size={16} onClick={() => void cad.newDrawing()} />
          <IconButton name="open" label="Open (Ctrl+O)" size={16} onClick={() => void cad.openDrawing()} />
          <IconButton name="save" label="Save (Ctrl+S)" size={16} onClick={() => void cad.saveDrawing(false)} />
          <IconButton name="undo" label="Undo (Ctrl+Z)" size={16} onClick={cad.undo} />
          <IconButton name="redo" label="Redo (Ctrl+Y)" size={16} onClick={cad.redo} />
        </div>

        <div class="document-title" title={cad.filePath() ?? cad.doc().name}>
          <span class="document-name">{cad.doc().name}</span>
          <span
            class={`dirty-mark ${cad.dirty() ? "visible" : ""}`}
            role="img"
            aria-label={cad.dirty() ? "Unsaved changes" : "Saved"}
          >
            *
          </span>
        </div>

        <div class="title-actions">
          <IconButton name="help" label="Command Reference (F1)" size={16} onClick={() => openHelpPage("commands")} />
        </div>
      </header>

      <nav class="menu-bar" aria-label="Application menu">
        <For each={menus()}>
          {(menu) => (
            <div class="menu-root">
              <button
                type="button"
                class={`menu-trigger ${openMenu() === menu.id ? "open" : ""}`}
                aria-expanded={openMenu() === menu.id}
                onClick={() => setOpenMenu(openMenu() === menu.id ? null : menu.id)}
                onPointerEnter={() => {
                  if (openMenu() && openMenu() !== menu.id) setOpenMenu(menu.id);
                }}
              >
                {menu.label}
              </button>
              {openMenu() === menu.id && (
                <div class="menu-popover" role="menu">
                  <For each={menu.items}>
                    {(item) =>
                      item.separator ? (
                        <div class="menu-separator" />
                      ) : (
                        <button
                          type="button"
                          class="menu-item"
                          role="menuitem"
                          onClick={() => run(item)}
                        >
                          <span class="menu-item-icon">
                            {item.checked !== undefined ? (
                              <Icon name={item.checked ? "check" : "plus"} size={14} class={item.checked ? "" : "invisible"} />
                            ) : item.icon ? (
                              <Icon name={item.icon} size={15} />
                            ) : null}
                          </span>
                          <span class="menu-item-label">{item.label}</span>
                          {item.shortcut && <span class="menu-shortcut">{item.shortcut}</span>}
                        </button>
                      )
                    }
                  </For>
                </div>
              )}
            </div>
          )}
        </For>
      </nav>
    </div>
  );
}
