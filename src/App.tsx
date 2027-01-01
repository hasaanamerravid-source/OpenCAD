import { onCleanup, onMount, Show } from "solid-js";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { TitleBar } from "./components/TitleBar";
import { Toolbar } from "./components/Toolbar";
import { LayerPanel } from "./components/LayerPanel";
import { Canvas2D } from "./components/Canvas2D";
import { PropertiesPanel } from "./components/PropertiesPanel";
import { CommandLine } from "./components/CommandLine";
import { StatusBar } from "./components/StatusBar";
import { HelpDialog } from "./components/HelpDialog";
import { cad } from "./stores/cadStore";
import { isEditableTarget } from "./lib/keyboard";
import { isTauri } from "./lib/api";

export default function App() {
  let unlistenClose: (() => void) | undefined;
  let beforeUnloadHandler: ((event: BeforeUnloadEvent) => void) | undefined;

  function isInteractiveControl(target: EventTarget | null): boolean {
    return (
      target instanceof HTMLButtonElement ||
      target instanceof HTMLAnchorElement ||
      (target instanceof HTMLElement && target.getAttribute("role") === "button")
    );
  }

  function handleKeyDown(event: KeyboardEvent): void {
    const modifier = event.ctrlKey || event.metaKey;
    const key = event.key.toLowerCase();
    const editable = isEditableTarget(event.target);
    const dialogOpen = cad.showHelp() || cad.aboutOpen();

    // Modal dialogs own the keyboard. Only Escape/F1 close them; every other
    // shortcut (including single-key tool aliases) is suppressed.
    if (dialogOpen) {
      if (event.key === "Escape" || event.key === "F1") {
        event.preventDefault();
        cad.setShowHelp(false);
        cad.setAboutOpen(false);
      }
      return;
    }

    // Text fields and the command line handle their own typing. Only global
    // file shortcuts pass through from a focused field.
    if (editable) {
      if (modifier && key === "s") {
        event.preventDefault();
        void cad.saveDrawing(event.shiftKey);
      } else if (event.key === "F1") {
        event.preventDefault();
        cad.setHelpPage("commands");
      }
      return;
    }

    if (modifier) {
      if (key === "z") {
        event.preventDefault();
        if (event.shiftKey) cad.redo();
        else cad.undo();
        return;
      }
      if (key === "y") {
        event.preventDefault();
        cad.redo();
        return;
      }
      if (key === "s") {
        event.preventDefault();
        void cad.saveDrawing(event.shiftKey);
        return;
      }
      if (key === "o") {
        event.preventDefault();
        void cad.openDrawing();
        return;
      }
      if (key === "n") {
        event.preventDefault();
        void cad.newDrawing();
        return;
      }
      if (key === "d") {
        event.preventDefault();
        cad.duplicateSelection();
        return;
      }
      if (key === "a") {
        event.preventDefault();
        cad.selectAll();
        return;
      }
      return;
    }

    if (event.key === "F1") {
      event.preventDefault();
      cad.setHelpPage("commands");
      return;
    }
    if (event.key === "F3") {
      event.preventDefault();
      cad.toggleSetting("objectSnapEnabled");
      return;
    }
    if (event.key === "F7") {
      event.preventDefault();
      cad.toggleSetting("gridEnabled");
      return;
    }
    if (event.key === "F8") {
      event.preventDefault();
      cad.toggleSetting("orthoEnabled");
      return;
    }
    if (event.key === "F9") {
      event.preventDefault();
      cad.toggleSetting("snapEnabled");
      return;
    }
    if (event.key === "Escape") {
      event.preventDefault();
      cad.escapeCommand();
      return;
    }
    if (event.key === "Delete" || event.key === "Backspace") {
      event.preventDefault();
      cad.deleteSelection();
      return;
    }

    // Let a focused button handle Enter/Space natively (avoids double actions).
    if (event.key === "Enter" && !isInteractiveControl(event.target)) {
      event.preventDefault();
      // If a command was typed but focus moved to the canvas, submit that
      // text; otherwise empty Enter finishes the active step or repeats.
      const draft = cad.commandDraft();
      if (draft.trim()) {
        cad.setCommandDraft("");
        void cad.executeCommand(draft);
      } else {
        void cad.executeCommand("");
      }
      return;
    }

    if (event.key === "+" || event.key === "=") {
      event.preventDefault();
      cad.zoomIn();
      return;
    }
    if (event.key === "-" || event.key === "_") {
      event.preventDefault();
      cad.zoomOut();
      return;
    }

    // Space is reserved: the canvas uses hold-Space-drag to pan, a focused
    // button activates natively, and the command input handles empty-Space
    // as submit. It must never be appended to the draft or steal focus here.
    if (event.key === " " || event.code === "Space") {
      return;
    }

    // Every other printable key is typing intended for the command line.
    // Whole tokens (PL, REC, …) are resolved by the command engine, so the
    // old single-key switch can no longer split aliases into two commands.
    if (!event.altKey && event.key.length === 1) {
      event.preventDefault();
      cad.setCommandDraft(cad.commandDraft() + event.key);
      cad.focusCommandLine();
      requestAnimationFrame(() => {
        const input = cad.commandTarget();
        if (input) {
          input.focus();
          const end = input.value.length;
          try {
            input.setSelectionRange(end, end);
          } catch {
            // Some input types do not support selection ranges.
          }
        }
      });
    }
  }

  onMount(() => {
    void cad.initializeApp();
    window.addEventListener("keydown", handleKeyDown);

    // Browser tab close / reload guard. Browsers only allow a generic prompt.
    beforeUnloadHandler = (event: BeforeUnloadEvent) => {
      if (cad.dirty()) {
        event.preventDefault();
        event.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", beforeUnloadHandler);

    // Native window close: intercept, run the Save/Discard/Cancel guard once,
    // then force-destroy the window so the close request cannot loop.
    if (isTauri) {
      let confirmingClose = false;
      void getCurrentWindow()
        .onCloseRequested((event) => {
          event.preventDefault();
          if (confirmingClose) return;
          confirmingClose = true;
          void (async () => {
            try {
              const canClose = await cad.confirmUnsaved("close OpenCAD");
              if (canClose) {
                // Force-destroy instead of calling close() again: close() only
                // re-emits closeRequested and a stale flag can block it forever.
                await getCurrentWindow().destroy();
              }
            } catch {
              // Leave the window open so the user can retry or save manually.
            } finally {
              confirmingClose = false;
            }
          })();
        })
        .then((unlisten) => {
          unlistenClose = unlisten;
        })
        .catch(() => {
          // Window API unavailable (e.g. browser preview); beforeunload covers it.
        });
    }
  });

  onCleanup(() => {
    window.removeEventListener("keydown", handleKeyDown);
    if (beforeUnloadHandler) window.removeEventListener("beforeunload", beforeUnloadHandler);
    unlistenClose?.();
  });

  return (
    <div class="app-shell">
      <TitleBar />
      <Toolbar />
      <div class="workspace">
        <Show when={cad.leftPanelOpen()}>
          <LayerPanel />
        </Show>

        <main class="center-column">
          <Canvas2D />
          <div class="layout-strip" role="tablist" aria-label="Model and layout tabs">
            <button type="button" class="layout-tab active" role="tab" aria-selected="true">
              Model
            </button>
          </div>
          <CommandLine />
        </main>

        <Show when={cad.rightPanelOpen()}>
          <PropertiesPanel />
        </Show>
      </div>
      <StatusBar />
      <HelpDialog />
    </div>
  );
}
