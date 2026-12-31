import { createSignal, type JSX } from "solid-js";
import { cad } from "../stores/cadStore";
import type { ToolId } from "../types/cad";
import { IconButton, ToggleButton, ToolButton } from "./controls";
import type { IconName } from "./Icons";

const drawTools: Array<{ id: ToolId; name: IconName; label: string; shortcut: string }> = [
  { id: "select", name: "select", label: "Select", shortcut: "V" },
  { id: "pan", name: "pan", label: "Pan", shortcut: "H" },
  { id: "line", name: "line", label: "Line", shortcut: "L" },
  { id: "polyline", name: "polyline", label: "Pline", shortcut: "P" },
  { id: "rectangle", name: "rectangle", label: "Rect", shortcut: "R" },
  { id: "circle", name: "circle", label: "Circle", shortcut: "C" },
  { id: "arc", name: "arc", label: "Arc", shortcut: "A" },
  { id: "text", name: "text", label: "Text", shortcut: "T" },
  { id: "dimension", name: "dimension", label: "Dim", shortcut: "D" },
  { id: "erase", name: "erase", label: "Erase", shortcut: "E" },
];

type RibbonTabId = "home" | "draw" | "modify" | "annotate" | "view" | "output";

const tabs: Array<{ id: RibbonTabId; label: string }> = [
  { id: "home", label: "Home" },
  { id: "draw", label: "Draw" },
  { id: "modify", label: "Modify" },
  { id: "annotate", label: "Annotate" },
  { id: "view", label: "View" },
  { id: "output", label: "Output" },
];

function RibbonGroup(props: { label: string; children: JSX.Element; class?: string }) {
  return (
    <section class={`ribbon-group ${props.class ?? ""}`} aria-label={props.label}>
      <div class="ribbon-group-body">{props.children}</div>
      <span class="ribbon-group-label">{props.label}</span>
    </section>
  );
}

function DrawPanel() {
  return (
    <div class="ribbon-button-row">
      {drawTools.map((tool) => (
        <ToolButton
          name={tool.name}
          label={tool.label}
          shortcut={tool.shortcut}
          active={cad.activeTool() === tool.id}
          onClick={() => cad.setTool(tool.id)}
        />
      ))}
    </div>
  );
}

function ModifyPanel() {
  return (
    <div class="ribbon-icon-row">
      <IconButton name="undo" label="Undo (Ctrl+Z)" onClick={cad.undo} />
      <IconButton name="redo" label="Redo (Ctrl+Y)" onClick={cad.redo} />
      <IconButton name="copy" label="Duplicate selection (Ctrl+D)" onClick={() => cad.duplicateSelection()} />
      <IconButton name="rotate" label="Rotate selection 90 degrees" onClick={() => cad.rotateSelectionByDegrees(90)} />
      <IconButton name="trash" label="Delete selection (Del)" onClick={cad.deleteSelection} />
    </div>
  );
}

function NavigatePanel() {
  return (
    <div class="ribbon-icon-grid">
      <IconButton name="zoomIn" label="Zoom in (+)" onClick={() => cad.zoomIn()} />
      <IconButton name="zoomOut" label="Zoom out (-)" onClick={() => cad.zoomOut()} />
      <IconButton name="fit" label="Zoom extents (F)" onClick={() => cad.zoomFit()} />
      <IconButton name="pan" label="Pan (H)" active={cad.activeTool() === "pan"} onClick={() => cad.setTool("pan")} />
    </div>
  );
}

function LayerPanelControls() {
  return (
    <div class="ribbon-icon-grid">
      <IconButton
        name="layers"
        label="Toggle layers panel"
        active={cad.leftPanelOpen()}
        onClick={() => cad.setLeftPanelOpen(!cad.leftPanelOpen())}
      />
      <IconButton
        name="properties"
        label="Toggle properties panel"
        active={cad.rightPanelOpen()}
        onClick={() => cad.setRightPanelOpen(!cad.rightPanelOpen())}
      />
      <IconButton name="plus" label="New layer" onClick={() => cad.addLayer()} />
      <IconButton name="trash" label="Delete current layer" onClick={() => cad.deleteLayer(cad.activeLayerId())} />
    </div>
  );
}

function AidsPanel() {
  const settings = () => cad.doc().settings;
  return (
    <div class="ribbon-aids-row">
      <ToggleButton name="grid" label="Grid" shortcut="F7" active={settings().gridEnabled} onClick={() => cad.toggleSetting("gridEnabled")} />
      <ToggleButton name="snap" label="Snap" shortcut="F9" active={settings().snapEnabled} onClick={() => cad.toggleSetting("snapEnabled")} />
      <ToggleButton name="osnap" label="OSnap" shortcut="F3" active={settings().objectSnapEnabled} onClick={() => cad.toggleSetting("objectSnapEnabled")} />
      <ToggleButton name="ortho" label="Ortho" shortcut="F8" active={settings().orthoEnabled} onClick={() => cad.toggleSetting("orthoEnabled")} />
    </div>
  );
}

function AnnotatePanel() {
  return (
    <div class="ribbon-button-row">
      <ToolButton name="text" label="Text" shortcut="T" active={cad.activeTool() === "text"} onClick={() => cad.setTool("text")} />
      <ToolButton name="dimension" label="Dimension" shortcut="D" active={cad.activeTool() === "dimension"} onClick={() => cad.setTool("dimension")} />
    </div>
  );
}

function OutputPanel() {
  return (
    <div class="ribbon-button-row">
      <ToolButton name="dxf" label="DXF" onClick={() => cad.exportDrawing("dxf")} />
      <ToolButton name="svg" label="SVG" onClick={() => cad.exportDrawing("svg")} />
      <ToolButton name="help" label="Commands" shortcut="F1" onClick={() => cad.setShowHelp(true)} />
    </div>
  );
}

export function Toolbar() {
  const [activeTab, setActiveTab] = createSignal<RibbonTabId>("home");

  return (
    <div class="ribbon-shell">
      <div class="ribbon-tabs" role="tablist" aria-label="Ribbon tabs">
        {tabs.map((tab) => (
          <button
            type="button"
            role="tab"
            class="ribbon-tab"
            aria-selected={activeTab() === tab.id}
            onClick={() => setActiveTab(tab.id)}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <div class="ribbon" role="toolbar" aria-label="Drawing tools">
        {activeTab() === "home" && (
          <>
            <RibbonGroup label="Draw"><DrawPanel /></RibbonGroup>
            <div class="ribbon-separator" aria-hidden="true" />
            <RibbonGroup label="Modify"><ModifyPanel /></RibbonGroup>
            <div class="ribbon-separator" aria-hidden="true" />
            <RibbonGroup label="Layers"><LayerPanelControls /></RibbonGroup>
            <div class="ribbon-separator" aria-hidden="true" />
            <RibbonGroup label="Aids" class="ribbon-aids"><AidsPanel /></RibbonGroup>
            <div class="ribbon-spacer" />
            <RibbonGroup label="Annotate"><AnnotatePanel /></RibbonGroup>
          </>
        )}

        {activeTab() === "draw" && (
          <RibbonGroup label="Draw"><DrawPanel /></RibbonGroup>
        )}

        {activeTab() === "modify" && (
          <RibbonGroup label="Modify"><ModifyPanel /></RibbonGroup>
        )}

        {activeTab() === "annotate" && (
          <RibbonGroup label="Annotation"><AnnotatePanel /></RibbonGroup>
        )}

        {activeTab() === "view" && (
          <>
            <RibbonGroup label="Navigate"><NavigatePanel /></RibbonGroup>
            <div class="ribbon-separator" aria-hidden="true" />
            <RibbonGroup label="Panels"><LayerPanelControls /></RibbonGroup>
            <div class="ribbon-separator" aria-hidden="true" />
            <RibbonGroup label="Aids" class="ribbon-aids"><AidsPanel /></RibbonGroup>
          </>
        )}

        {activeTab() === "output" && (
          <RibbonGroup label="Export and help"><OutputPanel /></RibbonGroup>
        )}
      </div>
    </div>
  );
}
