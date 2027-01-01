# OpenCAD

OpenCAD is an AutoCAD-inspired 2D drafting application built with **Tauri 2**, **SolidJS**, **TypeScript**, and **Rust**, using the operating system WebView rather than bundling Chromium/Electron.

> **Current status:** OpenCAD 1.1.2 is a local-first 2D drafting workbench. It supports layered geometry, dimensions, snapping, undo/redo, native save/open with recovery, ASCII DXF import and R12 DXF export, and SVG export in the desktop app. It is not a complete AutoCAD/BricsCAD replacement; see [Known limitations](#known-limitations).

---

## Design notes

- **Tauri backend** — the operating system WebView hosts the UI; file I/O, dialogs, and format conversion live in Rust.
- **Keyboard-first** — command-line aliases such as `L`, `PL`, `REC`, `C`, `A`, `T`, `D`, `E`, `Z`, and `F`.
- **CAD-workspace layout** — an AutoCAD-inspired dark shell with title/menu bar, ribbon tabs, docked Layer Properties Manager and Properties palette, model tab, command line, coordinate/status bar, UCS icon, and full-screen crosshair.
- **Local-first** — drawings are plain versioned JSON files. No account, telemetry, or cloud service is required.
- **Interchange formats** — native `.ocad.json`, ASCII DXF import/export, and SVG export.

---

## Features in this build

### Drawing and editing

- Select, pan, line, polyline, rectangle, circle, three-point arc, text, linear dimension, and erase tools
- Connected line segments with live rubber-band preview
- Open and closed polylines; finish with **Enter** or double-click
- Window selection (left-to-right, fully contained) and crossing selection (right-to-left)
- Shift-click multi-selection and additive marquee selection
- Drag-to-move selected objects with snap/Ortho constraints
- Grip editing for endpoints, vertices, radius/arc handles, dimension points, and text position
- Duplicate and delete selection
- Undo/redo restores geometry while preserving the current view settings
- Rotate selection around a shared base point from the Properties panel or command line

### Precision

- Adaptive grid that remains readable while zooming
- Grid snap and object snap
- Endpoint, midpoint, center, quadrant, intersection, and grid snap markers
- Ortho constraint for line/polyline drafting, grid-snapped points, and move/grip drags
- World-coordinate readout in the status bar
- Coordinate entry in the command line:
  - Absolute: `120,45`
  - Relative: `@10,20`
  - Absolute polar: `25<45`
  - Relative polar: `@25<45`
  - Direct distance: `25`

### Layers and properties

- Up to 1,000 layers per drawing (enforced by document validation)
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

- New/open/save/save-as through non-blocking native desktop dialogs
- Versioned `.ocad.json` document format with atomic temp-file replacement, a copied `.bak` backup, and startup recovery
- **DXF import** for layers, LINE, LWPOLYLINE/POLYLINE, CIRCLE, ARC, TEXT/MTEXT, and `$INSUNITS`; zero-bulge polylines stay one polyline while bulged segments are decomposed, with a report of skipped entities and warnings
- **DXF R12 (AC1009) export** with layers, LINE, POLYLINE/VERTEX, CIRCLE, ARC, TEXT, and dimensions decomposed into geometry with arrowheads; colors use the full ACI palette and ByLayer/ACI 256 is preserved
- **SVG export** with model-space coordinate transform and escaped text
- Browser preview mode can save/open JSON downloads only; **DXF and SVG export require the desktop app**

### Workspace

- AutoCAD-inspired dark CAD theme with tabbed ribbon, compact docked palettes, model tab, command line, and status toggles
- DPI-aware canvas rendering with cached entity bounds, spatial snap/hit indexes, and a cached static geometry layer
- Zoom around cursor, zoom buttons, and zoom extents
- Command history with ArrowUp/ArrowDown recall
- Searchable command reference with **F1**
- Collapsible layer and properties panels
- Responsive fallback for narrower desktop windows

---

## Quick start

### Requirements

- Node.js **22 or newer**
- npm 10 or newer
- Rust **1.97 or newer** (the minimum required by the locked dependencies); [`rust-toolchain.toml`](./rust-toolchain.toml) pins **1.100.0** with `rustfmt` and `clippy`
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

# Run frontend unit tests
npm test

# Check and test the Rust core
cargo check --manifest-path src-tauri/Cargo.toml
cargo test --manifest-path src-tauri/Cargo.toml

# Production desktop bundles
npm run tauri:build
```

The first Rust build can take several minutes because Tauri and its dependencies are compiled. A strict Content Security Policy is set in [`src-tauri/tauri.conf.json`](./src-tauri/tauri.conf.json).

---

## Basic workflow

1. Launch OpenCAD. It opens a blank drawing (the bracket demo is available from the **Help** menu).
2. Type **`L`** (or `LINE`) and press **Enter** or **Space**, then click two points to draw a line.
3. Type **`C`** + Enter, click a center, then click a radius point for a circle.
4. Type **`PL`** + Enter, click several points, and press **Enter** to finish; while drawing, type **`C`** to close or **`U`** to undo the last vertex.
5. Type **`D`** + Enter, click two extension origins, then click the dimension-line location.
6. Use the **Select** tool (or `V` + Enter), click objects, or drag a selection window.
7. Edit exact coordinates in the **Properties** panel; fields only commit when you actually change them.
8. Open the **Layers** panel to create, color, hide, lock, or rename layers.
9. Save with **Ctrl+S**, or export with `EXPORT DXF` / `EXPORT SVG` (desktop app only).

Typing anywhere outside a text field focuses the command line; whole aliases such as `PL` and `REC` resolve to a single command. Press **F1** or type `HELP` for the built-in command reference.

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
| `TEXTHEIGHT 12` | Set default text/dimension height and mark the drawing dirty |
| `LAYER NEW Walls` | Create a layer named Walls |
| `LAYER SET Walls` | Make Walls current |
| `MOVE 10,5` | Move selection by 10 X and 5 Y |
| `COPY 12,0` | Duplicate selection with an offset |
| `ROTATE 45` | Rotate selection by 45 degrees around the selection center |
| `ROTATE 45 0,0` | Rotate selection by 45 degrees around a specified base point |
| `EXPORT DXF` | Export an R12 DXF file (desktop app only) |
| `EXPORT SVG` | Export an SVG file (desktop app only) |

Point entry accepts `x,y` (absolute), `@dx,dy` (relative), `d<a` (absolute polar), `@d<a` (relative polar), and a bare distance `d`. While drawing a polyline, press `Enter` to finish, `C` to close, or `U` to undo the last vertex; pressing `Enter` on an empty command line repeats the last command.

---

## Keyboard shortcuts

Letters are **command aliases**: type them and press **Enter** (for example `L` Enter for Line, `PL` Enter for Polyline). While typing a command, **Space** separates arguments; on an *empty* command line, **Space** acts like Enter (finish the active step or repeat the last command), and holding **Space** while dragging pans the canvas. The following keys work globally without Enter:

| Shortcut | Action |
| --- | --- |
| `Ctrl+Z` | Undo |
| `Ctrl+Y` / `Ctrl+Shift+Z` | Redo |
| `Ctrl+A` | Select all |
| `Ctrl+D` | Duplicate |
| `Delete` / `Backspace` | Delete selection |
| `Ctrl+N / O / S` | New / Open / Save (`Ctrl+Shift+S` Save as) |
| `F1` | Command reference |
| `F3` | Toggle object snap |
| `F7` | Toggle grid |
| `F8` | Toggle ortho |
| `F9` | Toggle grid snap |
| `+` / `-` | Zoom in / out |
| `Esc` | Cancel draft/command or close dialog |
| `Enter` | Submit command; on empty line finish polyline or repeat last command |
| `Space` | Empty line: same as Enter; otherwise types an argument separator |
| Hold `Space` + drag | Pan the canvas |
| Double-click / `Enter` | Finish a polyline |

While a command is active, `C` closes a polyline and `U` removes its last vertex. Middle-mouse or right-mouse drag pans from any tool; hold `Space` and drag to pan. The mouse wheel zooms around the cursor.

### DXF validation

Exported DXF is checked with [ezdxf](https://ezdxf.mozman.at/) in CI (`scripts/audit_dxf.py`) and must report **0 errors and 0 fixes**. You can run the same check locally:

```bash
OCAD_DUMP_DXF=/tmp/opencad-r12.dxf \
  cargo test --manifest-path src-tauri/Cargo.toml \
  dump_sample_dxf_for_external_validation -- --nocapture
pip install ezdxf
python scripts/audit_dxf.py /tmp/opencad-r12.dxf
```

A manual open test in AutoCAD or the free ODA File Converter is still recommended before exchanging production drawings.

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

## Known limitations

- **DXF export is R12 only (AC1009):** colors use AutoCAD Color Index (ACI), not RGB; dimensions are exported as exploded line/arrow geometry rather than associative `DIMENSION` entities.
- **Polyline bulges:** imported polylines with bulge values are converted into line and arc segments; only zero-bulge polylines remain a single polyline entity. Exported polylines use R12 `POLYLINE`/`VERTEX` records rather than `LWPOLYLINE`.
- **No DWG support:** DWG files cannot be read or written.
- **No blocks or layouts:** named blocks, attributes, hatch, paper-space layouts, and plot/viewport workflows are not implemented.
- **Browser preview:** `npm run dev` can open and save JSON drawings only; DXF and SVG export require the Tauri desktop app.
- **Platforms:** only the Linux desktop build has been verified locally. Windows and macOS bundles produced by the release workflow are unsigned.

See [CHANGELOG.md](./CHANGELOG.md) for release notes and [SECURITY.md](./SECURITY.md) for supported versions and vulnerability reporting.

## Roadmap (not yet implemented)

Possible next milestones:

1. **Editing depth**
   - Trim, extend, offset, fillet, chamfer
   - Interactive base-point prompts for move/copy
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
   - Finer static-layer invalidation and incremental canvas rendering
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
- History currently stores geometry snapshots capped at 120 states, while view toggles are preserved across undo/redo. Dirty tracking uses a revision counter instead of serializing the whole document; compact patch history remains a planned optimization.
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
