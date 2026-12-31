# Product context — OpenCAD

## Product truth

OpenCAD is a local-first, open-source 2D CAD workbench for engineers, drafters, makers, and technical teams. It is built with Tauri 2, SolidJS, TypeScript, and Rust.

The product is not a marketing website. Its primary surface is an **Operate-mode** desktop application where users must create precise geometry, inspect coordinates, manage layers, recover commands quickly, and trust the document.

## Users and scene

- CAD drafters and engineers who already understand line, polyline, circle, arc, layer, snap, and command-line workflows.
- Makers and small product teams who need a lightweight local tool without a large proprietary installation.
- Users working with millimetres, centimetres, metres, inches, or feet in technical drawings.
- The real use scene is long, focused desktop work with a mouse, keyboard, large monitor, and frequent command entry.

## Current capability boundary

OpenCAD 0.1 provides 2D drawing and editing foundations: line, polyline, rectangle, circle, arc, text, selection, move, duplicate, delete, undo/redo, layers, properties, snaps, native JSON files, DXF export, and SVG export. It does not yet claim full AutoCAD parity, DWG editing, 3D, blocks, dimensions, or paper layouts.

## Visual commitment

The user selected the **AutoCAD steel** direction:

- neutral steel-gray application chrome;
- dense, familiar ribbon groups;
- flat panels with precise 1px borders;
- a dark, low-glare model space;
- restrained CAD-blue selection and active-state color;
- monospace numerals and command text;
- no marketing gradients, decorative glow, glass, or oversized rounded cards.

The interface should feel like a precision instrument and a serious desktop application, not an AI-generated dashboard.

## Product principles

1. The drawing is the product; chrome recedes.
2. Familiar CAD patterns beat invented visual flair.
3. Commands and coordinates remain visible and keyboard-accessible.
4. Density is useful when alignment and grouping are exact.
5. Every destructive or file action is explicit and recoverable where possible.
6. Files remain local, open, and owned by the user.
