# OpenCAD

**A lightweight, local-first, professional open-source CAD workbench.**

OpenCAD is an AutoCAD-inspired 2D drafting application built with **Tauri 2**, **SolidJS**, **TypeScript**, and **Rust**. It is designed to be fast to start, small to distribute, keyboard-first, and easy to extend—without bundling a full Chromium/Electron runtime.

> **Current status:** OpenCAD 1.1 is a working professional **2D drafting workbench**, not yet a complete AutoCAD/BricsCAD replacement. It includes tabbed CAD ribbon panels, drawing and dimension tools, layers, properties, snapping, selection, undo/redo, native save/open, DXF import/export, and SVG plotting. The architecture remains structured for the larger CAD feature set to come.

---

## Why OpenCAD?

- **Lighter by design** — Tauri uses the operating system WebView and a Rust backend; the initial SolidJS bundle is about **35 KB gzipped**.
- **Simpler, not less capable** — a dense but understandable ribbon, command line, layer manager, and inspector.
- **Keyboard-first** — familiar aliases such as `L`, `PL`, `REC`, `C`, `A`, `T`, `D`, `E`, `Z`, and `F`.
- **CAD-workspace layout** — BricsCAD/AutoCAD-style ribbon tabs, labeled panels, docked command line, layer manager, properties inspector, and dense status bar.
- **Local-first** — drawings are plain versioned JSON files. No account, telemetry, or cloud service is required.
- **Open format path** — native `.ocad.json`, DXF import/export for CAD interoperability, and SVG export for plotting/review.
- **Rust document services** — serialization, native dialogs, file I/O, DXF parsing/generation, and SVG plotting live in the desktop core.

---

## Features in this build

### Drawing and editing

- Select, pan, line, polyline, rectangle, circle, three-point arc, text, linear dimension, and erase tools
- Connected line segments with live rubber-band preview
- Open and closed polylines; finish with **Enter** or double-click
- Window selection (left-to-right, fully contained) and crossing selection (right-to-left)
- Shift-click multi-selection and additive marquee selection
- Drag-to-move selected objects
- Duplicate and delete selection
- Undo/redo history
- Rotate selection from the Properties panel or command line

### Precision

- Adaptive grid that remains readable while zooming
- Grid snap and object snap
- Endpoint, midpoint, center, quadrant, intersection, and grid snap markers
- Ortho constraint for line and polyline drafting
- World-coordinate readout in the status bar
- Coordinate entry in the command line:
  - Absolute: `120,45`
  - Relative: `@10,20`
  - Polar relative: `@25<45`

### Layers and properties

- Unlimited layers
- Layer color, visibility, and lock state
- Active/current layer workflow
- Per-object layer assignment and color override
- Context-sensitive property editor for:
  - Line endpoints and length
  - Polyline vertices and closed state
  - Circle center, radius, and diameter
  - Arc center, radius, start angle, and sweep
  - Text content, position, height, and rotation
  - Dimension origins, dimension-line location, measured value, and text override
- Multi-selection layer assignment, bounds, rotation, duplicate, and delete

### Files and output

- New/open/save/save-as through native desktop dialogs
- Versioned `.ocad.json` document format
- **DXF import** for layers, LINE, LWPOLYLINE/POLYLINE, CIRCLE, ARC, TEXT/MTEXT, and header units
- **DXF export** with layers, LINE, LWPOLYLINE, CIRCLE, ARC, TEXT, and decomposed DIMENSION geometry
- **SVG export** with model-space coordinate transform, dimensions, and print-friendly color mapping
- Browser preview mode can save/open JSON downloads when Tauri APIs are unavailable

### Workspace

- Neutral steel/dark CAD theme with tabbed ribbon and compact panels
- DPI-aware canvas rendering
- Zoom around cursor, zoom buttons, and zoom extents
- Command history with ArrowUp/ArrowDown recall
- Searchable command reference with **F1**
- Collapsible layer and properties panels
- Responsive fallback for narrower desktop windows

---

## Quick start

### Requirements

- Node.js 20 or newer
- npm 10 or newer
- Rust stable 1.77 or newer
- Tauri 2 system dependencies for your operating system

On Debian/Ubuntu, the Tauri/Linux dependencies are typically:

```bash
sudo apt update
sudo apt install -y \
  libwebkit2gtk-4.1-dev \
  build-essential \
  curl \
  wget \
  file \
  libxdo-dev \
  libssl-dev \
  libayatana-appindicator3-dev \
  librsvg2-dev \
  libgtk-3-dev
```

### Install and run

```bash
npm install

# Full desktop development mode
npm run tauri:dev

# Frontend-only browser development mode
npm run dev

# Type-check and build the frontend
npm run build

# Check the Rust core
cargo check --manifest-path src-tauri/Cargo.toml

# Production desktop bundles
npm run tauri:build
```

The first Rust build can take several minutes because Tauri and its dependencies are compiled.

---

## Basic workflow

1. Launch OpenCAD. A small starter drawing demonstrates the available entity types.
2. Press **L** and click two points to draw a line.
3. Press **C**, click a center, then click a radius point.
4. Press **P**, click several points, and press **Enter** to finish a polyline.
5. Press **D**, click two extension origins, then click the dimension-line location.
6. Press **V**, click objects, or drag a selection window.
7. Edit exact coordinates in the **Properties** panel.
8. Open the **Layers** panel to create, color, hide, lock, or rename layers.
9. Save with **Ctrl+S**, or export with:
   - `EXPORT DXF`
   - `EXPORT SVG`

Press **F1** or type `HELP` for the built-in command reference.

---

## Command line examples

| Command | Action |
| --- | --- |
| `L` / `LINE` | Start the line tool |
| `PL` / `PLINE` | Start a polyline |
| `REC` / `RECT` | Draw a rectangle |
| `C` / `CIRCLE` | Draw a circle |
| `A` / `ARC` | Draw a three-point arc |
| `T` / `TEXT` | Place text |
| `D` / `DIM` / `DLI` | Create a linear dimension |
| `E` / `ERASE` | Activate erase |
| `Z E` | Zoom to extents |
| `Z I` / `Z O` | Zoom in/out |
| `GRID 25` | Set grid spacing to 25 and enable grid |
| `SNAP 5` | Set snap spacing to 5 and enable snap |
| `ORTHO ON` | Enable ortho mode |
| `LAYER NEW Walls` | Create a layer named Walls |
| `LAYER SET Walls` | Make Walls current |
| `MOVE 10,5` | Move selection by 10 X and 5 Y |
| `COPY 12,0` | Duplicate selection with an offset |
| `ROTATE 45` | Rotate selection by 45 degrees |
| `EXPORT DXF` | Export a DXF file |
| `EXPORT SVG` | Export an SVG file |

---

## Keyboard shortcuts

| Shortcut | Action |
| --- | --- |
| `V` | Select tool |
| `H` | Pan tool |
| `L` | Line |
| `P` | Polyline |
| `R` | Rectangle |
| `C` | Circle |
| `A` | Arc |
| `T` | Text |
| `E` | Erase |
| `F` | Zoom extents |
| `Ctrl+Z` | Undo |
| `Ctrl+Y` / `Ctrl+Shift+Z` | Redo |
| `Ctrl+A` | Select all |
| `Ctrl+D` | Duplicate |
| `Delete` | Delete selection |
| `Ctrl+N/O/S` | New/Open/Save |
| `F1` | Help |
| `F3` | Object snap |
| `F7` | Grid |
| `F8` | Ortho |
| `F9` | Snap |
| `Esc` | Cancel draft/command |
| `Enter` / double-click | Finish polyline |

Middle-mouse or right-mouse drag pans from any tool. The mouse wheel zooms around the cursor.

---

## Architecture

```text
OpenCAD/
├─ src/                         SolidJS frontend
│  ├─ components/               Canvas, ribbon, panels, command line, dialogs
│  ├─ lib/                      Geometry, snapping, viewport, API, document operations
│  ├─ stores/cadStore.ts        Reactive application state and command interpreter
│  ├─ types/cad.ts              Shared document/entity/tool types
│  └─ styles/global.css         Complete desktop CAD theme
├─ src-tauri/                   Rust desktop core
│  ├─ src/model.rs              Versioned serde document schema
│  ├─ src/geometry.rs           Bounds and arc sampling
│  ├─ src/files.rs              Native open/save/export commands
│  ├─ src/dxf.rs                DXF writer
│  ├─ src/dxf_import.rs         ASCII DXF reader
│  ├─ src/svg.rs                SVG plot exporter
│  └─ tauri.conf.json           Tauri configuration
└─ scripts/generate-icon.mjs    Dependency-free icon master generator
```

### Data flow

1. Pointer and keyboard events enter the Solid canvas/command layer.
2. The store performs pure document operations and records history snapshots.
3. The canvas reactively renders the document, selection, draft geometry, and snaps.
4. Native file operations invoke Rust commands.
5. Rust validates/deserializes the document and writes JSON, DXF, or SVG.

The frontend and Rust use the same camelCase JSON schema. The document format includes `format: "opencad-json"` and `version: 1` so future migrations can be explicit.

---

## File format

OpenCAD drawings are JSON with this high-level shape:

```json
{
  "format": "opencad-json",
  "version": 1,
  "name": "Example",
  "units": "mm",
  "layers": [],
  "entities": [],
  "settings": {}
}
```

Supported entity discriminators are:

- `line`
- `polyline`
- `circle`
- `arc`
- `text`
- `dimension`

---

## Roadmap toward production CAD parity

The 1.1 architecture is intended to support these next milestones:

1. **Editing depth**
   - Grip editing
   - Trim, extend, offset, fillet, chamfer
   - Move/copy/rotate with interactive base-point prompts
   - Mirror, scale, stretch, array
2. **Annotation**
   - Dimension styles, radial/diameter/angular dimensions
   - Leaders, blocks, attributes, and hatch
   - Text styles and SHX/TTF font handling
3. **Interoperability**
   - Richer DXF dimension/block/paper-space import
   - DWG read support through a permissive native library or external converter
   - PDF plotting and print layouts
4. **Drawing organization**
   - Named blocks and reusable symbols
   - Layer filters and layer states
   - Paper/layout spaces and viewports
5. **Performance**
   - Spatial index for large drawings
   - Incremental canvas rendering
   - Compact history patches instead of document snapshots
   - Web Workers for geometry and file parsing
6. **Platform**
   - Windows/macOS signed installers
   - Auto-update channel
   - File associations and recent documents
   - Plugin/extension API

---

## Development notes

- The UI intentionally uses **no component framework or CSS framework** beyond SolidJS. This keeps the application small and the design system under direct control.
- The canvas is a retained document rendered in immediate mode. This is appropriate for the current entity count and makes custom CAD interaction straightforward.
- History currently stores document snapshots capped at 120 states. This is simple and reliable; large-drawing patch history is a planned optimization.
- The Rust DXF reader/writer targets common 2D entities and layers. Complex blocks, associative dimensions, and paper-space layouts remain roadmap work.

---

## Contributing

OpenCAD is open to contributions in geometry, file formats, accessibility, UI/UX, testing, and platform packaging. A good first contribution is one of the roadmap commands with:

1. a pure geometry/document operation,
2. a command-line alias,
3. a toolbar/menu entry where appropriate,
4. keyboard/accessibility behavior,
5. a small test or example drawing.

---

## License

OpenCAD is released under the **MIT License**. See [LICENSE](./LICENSE).

OpenCAD is an independent open-source project and is not affiliated with or endorsed by Autodesk, Inc. AutoCAD is a registered trademark of Autodesk, Inc.
