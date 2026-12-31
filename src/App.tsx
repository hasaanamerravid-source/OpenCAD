import { onCleanup, onMount, Show } from "solid-js";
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

export default function App() {
  function handleKeyDown(event: KeyboardEvent): void {
    const modifier = event.ctrlKey || event.metaKey;
    const key = event.key.toLowerCase();
    const editable = isEditableTarget(event.target);

    // Text fields own typing, undo/redo, select-all, and copy. Only global
    // file shortcuts are allowed to pass through from a focused field.
    if (editable) {
      if (modifier && key === "s") {
        event.preventDefault();
        void cad.saveDrawing(event.shiftKey);
      } else if (event.key === "F1") {
        event.preventDefault();
        cad.setShowHelp(true);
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
      cad.setShowHelp(true);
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
      cad.escapeCommand();
      return;
    }
    if (event.key === "Delete" || event.key === "Backspace") {
      event.preventDefault();
      cad.deleteSelection();
      return;
    }
    if (event.key === "Enter") {
      const target = event.target;
      if (
        cad.draft()?.tool === "polyline" &&
        !(target instanceof HTMLButtonElement) &&
        !(target instanceof HTMLInputElement) &&
        !(target instanceof HTMLTextAreaElement)
      ) {
        event.preventDefault();
        cad.finishPolyline(false);
      }
      return;
    }

    if (event.repeat) return;
    switch (key) {
      case "v":
        cad.setTool("select");
        break;
      case "h":
        cad.setTool("pan");
        break;
      case "l":
        cad.setTool("line");
        break;
      case "p":
        cad.setTool("polyline");
        break;
      case "r":
        cad.setTool("rectangle");
        break;
      case "c":
        cad.setTool("circle");
        break;
      case "a":
        cad.setTool("arc");
        break;
      case "t":
        cad.setTool("text");
        break;
      case "d":
        cad.setTool("dimension");
        break;
      case "e":
        cad.setTool("erase");
        break;
      case "f":
        cad.zoomFit();
        break;
      case "=":
      case "+":
        cad.zoomIn();
        break;
      case "-":
      case "_":
        cad.zoomOut();
        break;
      case "?":
        cad.setShowHelp(true);
        break;
    }
  }

  onMount(() => {
    void cad.initializeApp();
    window.addEventListener("keydown", handleKeyDown);
  });

  onCleanup(() => {
    window.removeEventListener("keydown", handleKeyDown);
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
