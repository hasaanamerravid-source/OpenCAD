export function BrandMark(props: { size?: number; class?: string }) {
  const size = () => props.size ?? 28;
  return (
    <svg
      class={props.class}
      width={size()}
      height={size()}
      viewBox="0 0 64 64"
      fill="none"
      role="img"
      aria-label="OpenCAD mark"
    >
      <defs>
        <linearGradient id="opencad-mark-tile" x1="2" y1="2" x2="62" y2="62" gradientUnits="userSpaceOnUse">
          <stop offset="0" stop-color="#0d3b47" />
          <stop offset="1" stop-color="#0c2434" />
        </linearGradient>
        <linearGradient id="opencad-mark-ink" x1="14" y1="15" x2="50" y2="49" gradientUnits="userSpaceOnUse">
          <stop offset="0" stop-color="#5eead4" />
          <stop offset="1" stop-color="#38bdf8" />
        </linearGradient>
      </defs>
      <rect x="2" y="2" width="60" height="60" rx="13" fill="url(#opencad-mark-tile)" />
      <rect
        x="2.75"
        y="2.75"
        width="58.5"
        height="58.5"
        rx="12.25"
        stroke="rgba(94, 234, 212, 0.26)"
        stroke-width="1.5"
      />
      {/* Try-square corner with compass arc: an original drafting mark. */}
      <path
        d="M15 48V16h33"
        stroke="url(#opencad-mark-ink)"
        stroke-width="4.6"
        stroke-linecap="round"
        stroke-linejoin="round"
      />
      <path
        d="M21 42a21 21 0 0 1 21-21"
        stroke="rgba(125, 211, 252, 0.85)"
        stroke-width="2.4"
        stroke-linecap="round"
        stroke-dasharray="3.5 3.5"
      />
      <path d="M21 42h16M21 42v-16" stroke="rgba(94, 234, 212, 0.55)" stroke-width="1.4" />
      <circle cx="21" cy="42" r="3.1" fill="#5eead4" />
      <circle cx="42" cy="21" r="3.1" fill="#38bdf8" />
    </svg>
  );
}
