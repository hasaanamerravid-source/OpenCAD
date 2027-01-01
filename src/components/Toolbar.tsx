import { createSignal, For, type JSX } from "solid-js";
import { cad } from "../stores/cadStore";
import type { ToolId } from "../types/cad";
import { IconButton, NumberField, ToolButton } from "./controls";
import { Icon, type IconName } from "./Icons";

const drawTools: Array<{ id: ToolId; name: IconName; label: string }> = [
  { id: "line", name: "line", label: "Line" },
  { id: "polyline", name: "polyline", label: "Polyline" },
  { id: "rectangle", name: "rectangle", label: "Rectangle" },
  { id: "circle", name: "circle", label: "Circle" },
  { id: "arc", name: "arc", label: "Arc" },
];

const annotationTools: Array<{ id: ToolId; name: IconName; label: string }> = [
  { id: "text", name: "text", label: "Text" },
  { id: "dimension", name: "dimension", label: "Dimension" },
];

const utilityTools: Array<{ id: ToolId; name: IconName; label: string }> = [
  { id: "select", name: "select", label: "Select" },
  { id: "pan", name: "pan", label: "Pan" },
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

function ToolRow(props: { tools: Array<{ id: ToolId; name: IconName; label: string }> }) {
  return (
    <div class="ribbon-button-row">
      <For each={props.tools}>
        {(tool) => (
          <ToolButton
            name={tool.name}
            label={tool.label}
            active={cad.activeTool() === tool.id}
            onClick={() => cad.setTool(tool.id)}
          />
        )}
      </For>
    </div>
  );
}

function ModifyPanel() {
  return (
    <div class="ribbon-icon-row">
      <IconButton name="undo" label="Undo (Ctrl+Z)" onClick={cad.undo} />
      <IconButton name="redo" label="Redo (Ctrl+Y)" onClick={cad.redo} />
      <IconButton name="copy" label="Copy Selection (Ctrl+D)" onClick={() => cad.duplicateSelection()} />
      <IconButton name="rotate" label="Rotate Selection 90°" onClick={() => cad.rotateSelectionByDegrees(90)} />
      <IconButton name="trash" label="Erase Selection (Del)" onClick={cad.deleteSelection} />
    </div>
  );
}

function NavigatePanel() {
  return (
    <div class="ribbon-icon-row">
      <IconButton name="select" label="Select" active={cad.activeTool() === "select"} onClick={() => cad.setTool("select")} />
      <IconButton name="pan" label="Pan" active={cad.activeTool() === "pan"} onClick={() => cad.setTool("pan")} />
      <IconButton name="erase" label="Erase" active={cad.activeTool() === "erase"} onClick={() => cad.setTool("erase")} />
      <IconButton name="zoomIn" label="Zoom In (+)" onClick={() => cad.zoomIn()} />
      <IconButton name="zoomOut" label="Zoom Out (-)" onClick={() => cad.zoomOut()} />
      <IconButton name="fit" label="Zoom Extents" onClick={() => cad.zoomFit()} />
    </div>
  );
}

function LayerPanelTools() {
  return (
    <div class="ribbon-layer-tools">
      <label class="ribbon-select-field">
        <span>Layer</span>
        <span class="ribbon-select-wrap">
          <select
            value={cad.activeLayerId()}
            aria-label="Current layer"
            onChange={(event) => cad.setActiveLayer(event.currentTarget.value)}
          >
            <For each={cad.doc().layers}>
              {(layer) => <option value={layer.id}>{layer.name}</option>}
            </For>
          </select>
          <Icon name="chevronDown" size={13} />
        </span>
      </label>
      <div class="ribbon-icon-row">
        <IconButton
          name="layers"
          label="Layer Properties Manager"
          active={cad.leftPanelOpen()}
          onClick={() => cad.setLeftPanelOpen(!cad.leftPanelOpen())}
        />
        <IconButton name="plus" label="New Layer" onClick={() => cad.addLayer()} />
        <IconButton
          name="trash"
          label="Delete Current Layer"
          onClick={() => cad.deleteLayer(cad.activeLayerId())}
        />
      </div>
    </div>
  );
}

function AnnotatePanel() {
  return (
    <div class="ribbon-annotate">
      <ToolRow tools={annotationTools} />
      <div class="ribbon-field">
        <NumberField
          label="Text height"
          min={0.5}
          value={cad.doc().settings.textHeight}
          digits={2}
          onCommit={(value) => cad.setSettingValue("textHeight", value)}
        />
      </div>
    </div>
  );
}

function PanelToggles() {
  return (
    <div class="ribbon-control-row">
      <button
        class={`btn small ${cad.leftPanelOpen() ? "primary" : ""}`}
        type="button"
        title="Show or hide the Layer Properties Manager"
        aria-pressed={cad.leftPanelOpen()}
        onClick={() => cad.setLeftPanelOpen(!cad.leftPanelOpen())}
      >
        <Icon name="layers" size={14} /> Layer Properties
      </button>
      <button
        class={`btn small ${cad.rightPanelOpen() ? "primary" : ""}`}
        type="button"
        title="Show or hide the Properties inspector"
        aria-pressed={cad.rightPanelOpen()}
        onClick={() => cad.setRightPanelOpen(!cad.rightPanelOpen())}
      >
        <Icon name="properties" size={14} /> Properties
      </button>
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
            <RibbonGroup label="Draw"><ToolRow tools={drawTools} /></RibbonGroup>
            <RibbonGroup label="Annotate"><AnnotatePanel /></RibbonGroup>
            <RibbonGroup label="Modify"><ModifyPanel /></RibbonGroup>
            <RibbonGroup label="Layers"><LayerPanelTools /></RibbonGroup>
            <RibbonGroup label="View"><NavigatePanel /></RibbonGroup>
          </>
        )}

        {activeTab() === "draw" && (
          <>
            <RibbonGroup label="Draw"><ToolRow tools={drawTools} /></RibbonGroup>
            <RibbonGroup label="Tools"><ToolRow tools={utilityTools} /></RibbonGroup>
          </>
        )}

        {activeTab() === "modify" && (
          <>
            <RibbonGroup label="Modify"><ModifyPanel /></RibbonGroup>
            <RibbonGroup label="Selection"><ToolRow tools={utilityTools} /></RibbonGroup>
          </>
        )}

        {activeTab() === "annotate" && (
          <RibbonGroup label="Text and Dimensions"><AnnotatePanel /></RibbonGroup>
        )}

        {activeTab() === "view" && (
          <>
            <RibbonGroup label="Navigate"><NavigatePanel /></RibbonGroup>
            <RibbonGroup label="Palettes"><PanelToggles /></RibbonGroup>
          </>
        )}

        {activeTab() === "output" && (
          <RibbonGroup label="Export and Help"><OutputPanel /></RibbonGroup>
        )}
      </div>
    </div>
  );
}
