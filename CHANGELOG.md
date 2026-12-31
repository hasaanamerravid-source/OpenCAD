# Changelog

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
