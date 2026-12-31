# Design system — OpenCAD Steel

## World

**Steel drafting workstation.** OpenCAD should sit comfortably beside established CAD and engineering software: AutoCAD, Inventor, SolidWorks, Revit, and mature technical tools. The visual reference is not a futuristic dashboard; it is a precision workstation with neutral metal/polymer surfaces, crisp borders, compact controls, and a dark drawing viewport.

This world replaced the earlier blue-glow AI-dashboard treatment.

## Tokens

### Surfaces

- `--title`: `#202327`
- `--ribbon`: `#2b2e33`
- `--panel`: `#292c31`
- `--panel-2`: `#24272b`
- `--inset`: `#17191c`
- `--viewport`: `#181a1d`
- `--hover`: `#353a41`
- `--selected-surface`: `#344252`

### Lines

- `--line`: `#454b54`
- `--line-strong`: `#5a626e`
- `--line-soft`: `#353a41`

### Text

- `--text`: `#e8eaed`
- `--text-strong`: `#f5f7fa`
- `--muted`: `#aab1bc`
- `--faint`: `#78818e`

### Accent and state

- `--accent`: `#5aa9ff`
- `--accent-strong`: `#2f81f7`
- `--accent-soft`: `rgba(90, 169, 255, 0.15)`
- `--accent-line`: `rgba(90, 169, 255, 0.45)`
- `--success`: `#7fbf8e`
- `--warning`: `#d6b25e`
- `--danger`: `#d9777f`

Layer colors are muted drafting colors rather than neon UI colors. The brand mark uses a flat CAD-red tile (`#c83b32`) with a white geometric A monogram as the single warm brand accent in the chrome.

### Typography

- UI: `"Segoe UI", "Inter", system-ui, sans-serif`
- Data/command: `"Cascadia Mono", "JetBrains Mono", Consolas, monospace`
- Base size: `12px`
- Functional minimum: `11px` (including dense data, ribbon labels, status strip, badges, and field labels)
- Panel titles: `11px`, uppercase, `0.1em` tracking
- Command/console text: `11px` monospace

### Shape and depth

- Control radius: `3px`
- Panel/menu radius: `4px`
- Dialog radius: `6px`
- Borders do the separation; shadows are reserved for menus and modal overlays.
- No colored glow shadows. Focus rings are a 1px blue border plus a subtle 2px neutral/blue outline.

### Density

- Title bar: `40px`
- Ribbon: `64px` including group labels
- Status bar: `26px`
- Command line: `154px`
- Side panels: `264px` layers, `306px` properties on wide screens

## Component grammar

- Buttons are compact rectangles with 1px borders and flat/very subtle gradient surfaces.
- Active tools use a blue-tinted inset surface and a clear border, not a glowing pill.
- Ribbon controls are grouped by task with a small group label at the bottom.
- Layer rows are dense lists with square color swatches and icon buttons.
- Property fields are compact inset inputs; numeric values use monospace and tabular alignment.
- The command line is a docked technical console, not a chat box.
- The status bar is a dense read-only instrument strip with small rectangular toggles.
- Menus are native-desktop-like: compact rows, icons, shortcuts, and 4px popover corners.

## Canvas grammar

- Model space background: `#181a1d`
- Grid: low-contrast neutral lines; adaptive spacing remains.
- Axes: slightly stronger neutral lines.
- Geometry uses layer colors.
- Selection uses CAD blue and square grips.
- Preview geometry uses a restrained blue dashed line.
- Snap markers use muted amber.
- Window selection is blue; crossing selection is muted green.

## Motion

Motion is state feedback only: hover/press transitions around 90–140ms, menu appearance 100ms, modal 140ms. No entrance choreography, glow pulses, or decorative animation.

## Bans

- No large gradient brand tile.
- No cyan/blue outer glow on selected geometry or panels.
- No 14–18px rounded cards in the desktop chrome.
- No glass/blur-heavy surfaces.
- No marketing-style hero spacing inside the workbench.
- No emoji as iconography.
