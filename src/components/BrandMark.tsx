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
      aria-label="OpenCAD"
    >
      <defs>
        <linearGradient id="opencad-tile" x1="32" y1="2.5" x2="32" y2="61.5" gradientUnits="userSpaceOnUse">
          <stop offset="0" stop-color="#cf362f" />
          <stop offset="1" stop-color="#aa2021" />
        </linearGradient>
      </defs>
      <rect x="2.5" y="2.5" width="59" height="59" rx="11.25" fill="url(#opencad-tile)" />
      <rect
        x="3"
        y="3"
        width="58"
        height="58"
        rx="10.75"
        stroke="rgba(255, 255, 255, 0.16)"
        stroke-width="0.75"
      />
      <path
        d="M19 50 32 14l13 36"
        stroke="#ffffff"
        stroke-width="5.4"
        stroke-linecap="round"
        stroke-linejoin="round"
      />
      <path d="M24.7 38.5h14.6" stroke="#ffffff" stroke-width="4.4" stroke-linecap="round" />
    </svg>
  );
}
