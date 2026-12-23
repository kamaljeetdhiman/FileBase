export function BrandMark({ size = 28 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 100 100"
      fill="none"
      aria-hidden="true"
      className="shrink-0"
    >
      {/* Left vertical rounded pill stem — adapts cleanly for light & dark mode */}
      <rect
        x="16"
        y="16"
        width="18"
        height="68"
        rx="9"
        className="fill-[#1A2639] dark:fill-[#E7ECEB]"
      />
      {/* Top shorter emerald bar (flat left, pill right) */}
      <path
        d="M38 16H64C71.1797 16 77 21.8203 77 29C77 36.1797 71.1797 42 64 42H38V16Z"
        fill="#009464"
      />
      {/* Bottom longer vibrant emerald bar (flat left, pill right) */}
      <path
        d="M38 58H71C78.1797 58 84 63.8203 84 71C84 78.1797 78.1797 84 71 84H38V58Z"
        fill="#05BA78"
      />
    </svg>
  );
}
