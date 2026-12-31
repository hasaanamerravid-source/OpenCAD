import type { JSX } from "solid-js";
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
  { id: "erase", name: "erase", label: "Erase", shortcut: "E" },
];

function RibbonGroup(props: { label: string; children: JSX.Element; class?: string }) {
  return (
    <section class={`ribbon-group ${props.class ?? ""}`} aria-label={props.label}>
      <div class="ribbon-group-body">{props.children}</div>
      <span class="ribbon-group-label">{props.label}</span>
    </section>
  );
}

export function Toolbar() {
  const settings = () => cad.doc().settings;

  return (
    <div class="ribbon" role="toolbar" aria-label="Drawing tools">
      <RibbonGroup label="Draw">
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
      </RibbonGroup>

      <div class="ribbon-separator" aria-hidden="true" />

      <RibbonGroup label="Modify">
        <div class="ribbon-icon-grid">
          <IconButton name="undo" label="Undo (Ctrl+Z)" onClick={cad.undo} />
          <IconButton name="redo" label="Redo (Ctrl+Y)" onClick={cad.redo} />
          <IconButton name="copy" label="Duplicate selection (Ctrl+D)" onClick={() => cad.duplicateSelection()} />
          <IconButton name="trash" label="Delete selection (Del)" onClick={cad.deleteSelection} />
        </div>
      </RibbonGroup>

      <div class="ribbon-separator" aria-hidden="true" />

      <RibbonGroup label="Navigate">
        <div class="ribbon-icon-grid">
          <IconButton name="zoomIn" label="Zoom in (+)" onClick={() => cad.zoomIn()} />
          <IconButton name="zoomOut" label="Zoom out (-)" onClick={() => cad.zoomOut()} />
          <IconButton name="fit" label="Zoom extents (F)" onClick={() => cad.zoomFit()} />
          <IconButton name="pan" label="Pan (H)" active={cad.activeTool() === "pan"} onClick={() => cad.setTool("pan")} />
        </div>
      </RibbonGroup>

      <div class="ribbon-separator" aria-hidden="true" />

      <RibbonGroup label="Drafting aids" class="ribbon-aids">
        <div class="ribbon-aids-row">
          <ToggleButton
            name="grid"
            label="Grid"
            shortcut="F7"
            active={settings().gridEnabled}
            onClick={() => cad.toggleSetting("gridEnabled")}
          />
          <ToggleButton
            name="snap"
            label="Snap"
            shortcut="F9"
            active={settings().snapEnabled}
            onClick={() => cad.toggleSetting("snapEnabled")}
          />
          <ToggleButton
            name="osnap"
            label="OSnap"
            shortcut="F3"
            active={settings().objectSnapEnabled}
            onClick={() => cad.toggleSetting("objectSnapEnabled")}
          />
          <ToggleButton
            name="ortho"
            label="Ortho"
            shortcut="F8"
            active={settings().orthoEnabled}
            onClick={() => cad.toggleSetting("orthoEnabled")}
          />
        </div>
      </RibbonGroup>

      <div class="ribbon-spacer" />

      <RibbonGroup label="Output">
        <div class="ribbon-button-row output-row">
          <ToolButton name="dxf" label="DXF" onClick={() => cad.exportDrawing("dxf")} />
          <ToolButton name="svg" label="SVG" onClick={() => cad.exportDrawing("svg")} />
          <ToolButton name="help" label="Help" shortcut="F1" onClick={() => cad.setShowHelp(true)} />
        </div>
      </RibbonGroup>
    </div>
  );
}
