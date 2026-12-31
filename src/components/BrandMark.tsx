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
      <rect x="2" y="2" width="60" height="60" rx="13" fill="#c83b32" />
      <rect x="2.75" y="2.75" width="58.5" height="58.5" rx="12.25" stroke="rgba(255,255,255,0.18)" stroke-width="1.5" />
      <path
        d="M19.5 47.5 32 16.5l12.5 31"
        stroke="#fff"
        stroke-width="6.2"
        stroke-linecap="square"
        stroke-linejoin="miter"
      />
      <path
        d="M25.2 37.2h13.6"
        stroke="#fff"
        stroke-width="5.4"
        stroke-linecap="square"
      />
      <path
        d="M24.2 47.5h15.6"
        stroke="rgba(255,255,255,0.72)"
        stroke-width="2.4"
        stroke-linecap="square"
      />
    </svg>
  );
}
