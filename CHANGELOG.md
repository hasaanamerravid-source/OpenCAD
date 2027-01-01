# Changelog

## 1.1.2 — 2027-01-01

This release completes the audit correctness fixes, replaces the temporary visual identity, and tightens the desktop CAD workflow.

### Changed

- Rebuilt the workspace around an AutoCAD-inspired dark desktop layout: title/menu bar, quick-access toolbar, ribbon tabs and groups, docked Layer Properties Manager and Properties palette, Model tab, command line, compact status bar, UCS icon, viewport controls, and full-width crosshair with pickbox.
- Replaced the neutral/teal placeholder mark with a consistent crimson drafting-“A” identity across the in-app brand mark, SVG favicon, generated PNG master, and all Tauri platform icons.
- Command prompts now use AutoCAD-style wording (`Specify first point:`, `Specify next point or [Close/Undo]:`, etc.), and the status bar uses compact icon toggles with coordinate, `MODEL`, scale, and palette controls.

### Fixed

- The native window close flow now runs the Save / Discard / Cancel guard once and force-destroys the window, preventing the close-request loop that could leave the app unable to close; the Tauri capability now grants `core:window:allow-destroy`.
- Opening a DXF clears the remembered JSON save path, and New/Open clear cached export targets so Ctrl+S or export cannot overwrite a previous drawing's files.
- Recovered drawings open without a file path and remain dirty until explicitly saved.
- Ortho now constrains grid-snapped drafting points as well as free points, and move/grip drag previews and commits pass through object/grid snap and Ortho.
- Undo/redo restores geometry while preserving the current grid, snap, Ortho, and panel view settings; changing `TEXTHEIGHT` is a document edit, marks the drawing dirty, and participates in undo.
- DXF fidelity fixes: `$INSUNITS` import/export round-trip; locked layers write group 70 flag 4; zero-bulge `LWPOLYLINE`/`POLYLINE` imports as one polyline without false bulge warnings; full ACI colors and ByLayer/ACI 256 are preserved; `{`/`}` text and layer-name case survive import/export; mirrored block references transform arc start/sweep correctly.
- Explicit saves copy the previous target to `.bak` before replacing it, avoiding the old rename-first backup race; timed recovery autosave runs its blocking file work on a worker thread.
- Removed the unimplemented `POLAR` and `LINEWEIGHTS` command handlers until those features have tests and user-facing behavior.

### Performance

- Dirty tracking uses monotonic content revisions instead of serializing and comparing the whole document.
- Entity bounds are cached per immutable entity, hit testing uses the persistent spatial index, and the canvas paints a cached static model layer beneath selection, grip, draft, and cursor overlays.

### Tests and CI

- Added whole-document DXF round-trip coverage plus frontend tests for recovery/open state, save/close workflows, Ortho/grid/drag constraints, view-setting-preserving undo, and `TEXTHEIGHT` dirty tracking.
- CI now runs `cargo fmt --check` and `cargo clippy --all-targets -D warnings`.

## 1.1.1 — 2026-12-31

This release focuses on correctness, data safety, file-format validation, security hardening, and honest release/CI metadata.

### Fixed

- Guard against losing unsaved work on window close and on new/open operations, with Save / Discard / Cancel choices.
- Replace blocking native dialogs with non-blocking async dialogs so the UI remains responsive.
- Escape SVG text and clamp/guard SVG bounds to avoid malformed output and invalid geometry.
- Round numeric property fields only when their value actually changes, preventing unintended edits and extra undo entries.
- Rotate multi-selection around a single shared base point (bounding-box center by default, or a specified origin).
- Validate imported DXF files and report skipped entity types and warnings instead of failing silently.
- Toggling view settings (Grid, Snap, Ortho, Object Snap) no longer marks the document dirty or creates undo entries.
- Honour the grid-enabled setting, reset space-to-pan on window blur, and exclude hidden layers from zoom extents.
- Keep keyboard shortcuts suppressed while help or About dialogs are open, and focus the command line when typing anywhere.
- Clarify status text ("Not saved yet") and remove duplicate controls, tutorial footers, drawing-statistics cards, and misleading slogans from the UI; use a plain "OpenCAD" window title.
- Replace the red icon mark with a neutral geometric brand mark in the icon generator and icons.

### Added

- Native DXF R12 export (ASCII AC1009, ACI colors, layers, common 2D entities, and dimensions decomposed into line/arrow geometry).
- Atomic document save (temporary file plus fsync, `.bak` backup, then rename) and startup recovery copy with load/discard options.
- Command aliases as whole tokens, empty-Enter step/repeat behavior, `C` (Close) and `U` (Undo vertex) during polyline drafting, and coordinate rules including `x,y`, `@dx,dy`, `d<a`, `@d<a`, and direct distance.
- Object snapping including endpoint, midpoint, center, quadrant, intersection, and grid snaps.
- Input limits and sanitization for file loading, strict color/name validation, and finite-geometry checks.
- Strict Content Security Policy in `tauri.conf.json` and exact Rust toolchain pinning (`rust-toolchain.toml`).
- CI checks for frontend build/tests/audit, Rust tests/check/audit, and version consistency; release workflow gated on CI with generated release notes and SHA-256 checksums.

## Known limitations

- **DXF export is R12 (AC1009) only:** colors use the AutoCAD Color Index (ACI), not RGB/truecolor; dimensions are exported as exploded geometry with arrowheads rather than associative DIMENSION entities.
- **No DWG support:** reading or writing DWG files is not implemented.
- **No blocks or paper-space layouts:** named blocks, attributes, hatch, associative dimensions, and layout/viewport workflows are not supported.
- **Browser preview cannot export DXF or SVG:** native DXF/SVG export requires the Tauri desktop application.
- **Platform verification:** only the Linux desktop build has been verified locally; Windows and macOS bundle builds and signing are not verified locally, and Windows/macOS bundles are unsigned.
