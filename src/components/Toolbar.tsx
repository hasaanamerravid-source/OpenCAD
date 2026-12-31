import { createSignal, type JSX } from "solid-js";
import { cad } from "../stores/cadStore";
import type { ToolId } from "../types/cad";
import { IconButton, ToolButton } from "./controls";
import { Icon, type IconName } from "./Icons";

const drawTools: Array<{ id: ToolId; name: IconName; label: string }> = [
  { id: "select", name: "select", label: "Select" },
  { id: "pan", name: "pan", label: "Pan" },
  { id: "line", name: "line", label: "Line" },
  { id: "polyline", name: "polyline", label: "Pline" },
  { id: "rectangle", name: "rectangle", label: "Rect" },
  { id: "circle", name: "circle", label: "Circle" },
  { id: "arc", name: "arc", label: "Arc" },
  { id: "text", name: "text", label: "Text" },
  { id: "dimension", name: "dimension", label: "Dim" },
  { id: "erase", name: "erase", label: "Erase" },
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
      <IconButton name="fit" label="Zoom extents" onClick={() => cad.zoomFit()} />
      <IconButton name="pan" label="Pan" active={cad.activeTool() === "pan"} onClick={() => cad.setTool("pan")} />
    </div>
  );
}

function LayerActionsPanel() {
  return (
    <div class="ribbon-control-row">
      <button
        class="btn small"
        type="button"
        title="Create a new layer"
        onClick={() => cad.addLayer()}
      >
        <Icon name="plus" size={14} /> New layer
      </button>
      <button
        class="btn small danger"
        type="button"
        title="Delete the current layer (only when it has no objects)"
        onClick={() => cad.deleteLayer(cad.activeLayerId())}
      >
        <Icon name="trash" size={14} /> Delete current layer
      </button>
    </div>
  );
}

function PanelToggles() {
  return (
    <div class="ribbon-control-row">
      <button
        class={`btn small ${cad.leftPanelOpen() ? "primary" : ""}`}
        type="button"
        title="Show or hide the layers panel"
        aria-pressed={cad.leftPanelOpen()}
        onClick={() => cad.setLeftPanelOpen(!cad.leftPanelOpen())}
      >
        <Icon name="layers" size={14} /> Layers panel
      </button>
      <button
        class={`btn small ${cad.rightPanelOpen() ? "primary" : ""}`}
        type="button"
        title="Show or hide the properties panel"
        aria-pressed={cad.rightPanelOpen()}
        onClick={() => cad.setRightPanelOpen(!cad.rightPanelOpen())}
      >
        <Icon name="properties" size={14} /> Properties panel
      </button>
    </div>
  );
}

function AnnotatePanel() {
  return (
    <div class="ribbon-button-row">
      <ToolButton name="text" label="Text" active={cad.activeTool() === "text"} onClick={() => cad.setTool("text")} />
      <ToolButton name="dimension" label="Dimension" active={cad.activeTool() === "dimension"} onClick={() => cad.setTool("dimension")} />
    </div>
  );
}

function OutputPanel() {
  return (
    <div class="ribbon-button-row">
      <ToolButton name="dxf" label="DXF" onClick={() => cad.exportDrawing("dxf")} />
      <ToolButton name="svg" label="SVG" onClick={() => cad.exportDrawing("svg")} />
      <ToolButton
        name="help"
        label="Commands"
        shortcut="F1"
        onClick={() => cad.setHelpPage("commands")}
      />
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
            <RibbonGroup label="Layers"><LayerActionsPanel /></RibbonGroup>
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
            <RibbonGroup label="Panels"><PanelToggles /></RibbonGroup>
          </>
        )}

        {activeTab() === "output" && (
          <RibbonGroup label="Export and help"><OutputPanel /></RibbonGroup>
        )}
      </div>
    </div>
  );
}
