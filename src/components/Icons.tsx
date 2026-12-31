import type { JSX } from "solid-js";

export type IconName =
  | "new"
  | "open"
  | "save"
  | "saveAs"
  | "undo"
  | "redo"
  | "select"
  | "pan"
  | "line"
  | "polyline"
  | "rectangle"
  | "circle"
  | "arc"
  | "text"
  | "dimension"
  | "erase"
  | "zoomIn"
  | "zoomOut"
  | "fit"
  | "grid"
  | "snap"
  | "ortho"
  | "osnap"
  | "layers"
  | "properties"
  | "help"
  | "close"
  | "eye"
  | "eyeOff"
  | "lock"
  | "unlock"
  | "plus"
  | "trash"
  | "copy"
  | "rotate"
  | "check"
  | "chevronDown"
  | "menu"
  | "dxf"
  | "svg"
  | "command"
  | "cube"
  | "folder"
  | "settings"
  | "info";

const paths: Record<IconName, () => JSX.Element> = {
  new: () => (
    <>
      <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" />
      <path d="M14 3v5h5" />
      <path d="M12 11v6M9 14h6" />
    </>
  ),
  open: () => (
    <>
      <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
      <path d="M3 10h18" />
    </>
  ),
  save: () => (
    <>
      <path d="M5 3h11l3 3v15H5z" />
      <path d="M8 3v6h7V3" />
      <path d="M8 21v-8h8v8" />
    </>
  ),
  saveAs: () => (
    <>
      <path d="M5 3h11l3 3v15H5z" />
      <path d="M8 3v6h7V3" />
      <path d="M12 12v6M9 15h6" />
    </>
  ),
  undo: () => (
    <>
      <path d="M9 7 4 12l5 5" />
      <path d="M4 12h10a6 6 0 0 1 0 12" transform="translate(0 -4)" />
    </>
  ),
  redo: () => (
    <>
      <path d="m15 7 5 5-5 5" />
      <path d="M20 12H10a6 6 0 0 0 0 12" transform="translate(0 -4) scale(-1 1) translate(-24 0)" />
    </>
  ),
  select: () => (
    <>
      <path d="m5 3 14 8-6 1.5L10 19z" />
      <path d="m13 13 4 7" />
    </>
  ),
  pan: () => (
    <>
      <path d="M8 13V5.5a1.5 1.5 0 0 1 3 0V11" />
      <path d="M11 11V4.5a1.5 1.5 0 0 1 3 0V11" />
      <path d="M14 11V6.5a1.5 1.5 0 0 1 3 0V14" />
      <path d="M17 10.5a1.5 1.5 0 0 1 3 0V15a7 7 0 0 1-7 7h-1.2a7 7 0 0 1-5.4-2.5L3 16.2a1.6 1.6 0 0 1 2.4-2.1L8 16" />
    </>
  ),
  line: () => (
    <>
      <path d="M5 19 19 5" />
      <circle cx="5" cy="19" r="2" />
      <circle cx="19" cy="5" r="2" />
    </>
  ),
  polyline: () => (
    <>
      <path d="m4 18 5-8 5 4 6-10" />
      <circle cx="4" cy="18" r="2" />
      <circle cx="9" cy="10" r="2" />
      <circle cx="14" cy="14" r="2" />
      <circle cx="20" cy="4" r="2" />
    </>
  ),
  rectangle: () => <rect x="4" y="6" width="16" height="12" rx="1" />,
  circle: () => (
    <>
      <circle cx="12" cy="12" r="8" />
      <circle cx="12" cy="12" r="1.5" />
    </>
  ),
  arc: () => (
    <>
      <path d="M4 18a10 10 0 0 1 16-8" />
      <path d="m16 6 4 4-5 1" />
      <circle cx="4" cy="18" r="1.8" />
    </>
  ),
  text: () => (
    <>
      <path d="M5 6V4h14v2" />
      <path d="M12 4v16" />
      <path d="M9 20h6" />
    </>
  ),
  dimension: () => (
    <>
      <path d="M4 4v14M20 4v14M4 14h16" />
      <path d="m7 11-3 3 3 3M17 11l3 3-3 3" />
      <path d="M9 11h6" />
    </>
  ),
  erase: () => (
    <>
      <path d="m4 15 7-7 8 8-4 4H8z" />
      <path d="m10 8 6 6" />
      <path d="M9 20h12" />
    </>
  ),
  zoomIn: () => (
    <>
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-3.5-3.5M11 8v6M8 11h6" />
    </>
  ),
  zoomOut: () => (
    <>
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-3.5-3.5M8 11h6" />
    </>
  ),
  fit: () => (
    <>
      <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />
      <path d="M9 12h6M12 9v6" />
    </>
  ),
  grid: () => (
    <>
      <rect x="3" y="3" width="18" height="18" rx="1" />
      <path d="M9 3v18M15 3v18M3 9h18M3 15h18" />
    </>
  ),
  snap: () => (
    <>
      <path d="M12 3v4M12 17v4M3 12h4M17 12h4" />
      <circle cx="12" cy="12" r="4" />
      <circle cx="12" cy="12" r="1" />
    </>
  ),
  ortho: () => (
    <>
      <path d="M4 20h16" />
      <path d="M6 20V8h12" />
      <path d="m14 4 4 4-4 4" />
    </>
  ),
  osnap: () => (
    <>
      <path d="M4 12a8 8 0 1 0 2.3-5.7" />
      <path d="M4 4v5h5" />
      <circle cx="12" cy="12" r="2.5" />
    </>
  ),
  layers: () => (
    <>
      <path d="m12 3 9 5-9 5-9-5z" />
      <path d="m3 13 9 5 9-5" />
    </>
  ),
  properties: () => (
    <>
      <path d="M4 6h10M18 6h2M4 12h2M10 12h10M4 18h12M20 18h0" />
      <circle cx="16" cy="6" r="2" />
      <circle cx="8" cy="12" r="2" />
      <circle cx="18" cy="18" r="2" />
    </>
  ),
  help: () => (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M9.5 9a2.5 2.5 0 1 1 3.6 2.2c-.8.4-1.1.9-1.1 1.8" />
      <path d="M12 17h.01" />
    </>
  ),
  close: () => <path d="M6 6l12 12M18 6 6 18" />,
  eye: () => (
    <>
      <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7z" />
      <circle cx="12" cy="12" r="3" />
    </>
  ),
  eyeOff: () => (
    <>
      <path d="M10.6 5.1A10.8 10.8 0 0 1 12 5c6.5 0 10 7 10 7a17.6 17.6 0 0 1-3.2 4M6.2 6.2A17.4 17.4 0 0 0 2 12s3.5 7 10 7a10.6 10.6 0 0 0 5.1-1.3" />
      <path d="m3 3 18 18" />
      <path d="M9.9 9.9a3 3 0 0 0 4.2 4.2" />
    </>
  ),
  lock: () => (
    <>
      <rect x="5" y="10" width="14" height="10" rx="2" />
      <path d="M8 10V7a4 4 0 0 1 8 0v3" />
      <path d="M12 14v2" />
    </>
  ),
  unlock: () => (
    <>
      <rect x="5" y="10" width="14" height="10" rx="2" />
      <path d="M8 10V7a4 4 0 0 1 7.5-2" />
      <path d="M12 14v2" />
    </>
  ),
  plus: () => <path d="M12 5v14M5 12h14" />,
  trash: () => (
    <>
      <path d="M4 7h16" />
      <path d="M9 7V4h6v3M6 7l1 13h10l1-13" />
      <path d="M10 11v6M14 11v6" />
    </>
  ),
  copy: () => (
    <>
      <rect x="8" y="8" width="12" height="12" rx="2" />
      <path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2" />
    </>
  ),
  rotate: () => (
    <>
      <path d="M20 11a8 8 0 1 0-2.3 5.7" />
      <path d="M20 4v7h-7" />
    </>
  ),
  check: () => <path d="m5 12 4 4L19 6" />,
  chevronDown: () => <path d="m6 9 6 6 6-6" />,
  menu: () => <path d="M4 7h16M4 12h16M4 17h16" />,
  dxf: () => (
    <>
      <path d="M4 4h11l5 5v11H4z" />
      <path d="M15 4v5h5" />
      <path d="M8 14h2M8 17h5M14 14h2" />
    </>
  ),
  svg: () => (
    <>
      <path d="M4 4h11l5 5v11H4z" />
      <path d="M15 4v5h5" />
      <path d="m8 17 2-6 2 6M14 17l2-6 2 6" />
    </>
  ),
  command: () => (
    <>
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <path d="m7 9 3 3-3 3M13 15h4" />
    </>
  ),
  cube: () => (
    <>
      <path d="m12 3 8 4.5v9L12 21l-8-4.5v-9z" />
      <path d="m4 7.5 8 4.5 8-4.5M12 12v9" />
    </>
  ),
  folder: () => (
    <>
      <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
    </>
  ),
  settings: () => (
    <>
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.9.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.9 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.9.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.9-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.9V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" />
    </>
  ),
  info: () => (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 11v5M12 8h.01" />
    </>
  ),
};

export function Icon(props: {
  name: IconName;
  size?: number;
  class?: string;
  strokeWidth?: number;
  onClick?: () => void;
  title?: string;
}) {
  const size = () => props.size ?? 18;
  return (
    <svg
      class={props.class}
      width={size()}
      height={size()}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width={props.strokeWidth ?? 1.75}
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden={props.title ? undefined : "true"}
      role={props.title ? "img" : undefined}
      aria-label={props.title}
      onClick={props.onClick}
    >
      {props.title ? <title>{props.title}</title> : null}
      {paths[props.name]()}
    </svg>
  );
}
