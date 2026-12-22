export function BrandMark({ size = 28 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 36 36"
      fill="none"
      aria-hidden="true"
      className="shrink-0"
    >
      <rect width="36" height="36" rx="8.5" fill="var(--fb-accent)" />
      <rect x="8.5" y="7.5" width="19" height="21" rx="3" fill="var(--fb-text-inverse)" />
      <path
        d="M8.5 10.5C8.5 8.84315 9.84315 7.5 11.5 7.5H24.5C26.1569 7.5 27.5 8.84315 27.5 10.5V13.5H8.5V10.5Z"
        fill="var(--fb-accent-soft)"
      />
      <line x1="8.5" y1="13.5" x2="27.5" y2="13.5" stroke="var(--fb-accent)" strokeWidth="1.2" strokeOpacity="0.45" />
      <line x1="8.5" y1="18.7" x2="27.5" y2="18.7" stroke="var(--fb-accent)" strokeWidth="1" strokeOpacity="0.35" />
      <line x1="8.5" y1="23.6" x2="27.5" y2="23.6" stroke="var(--fb-accent)" strokeWidth="1" strokeOpacity="0.35" />
      <line x1="20.2" y1="13.5" x2="20.2" y2="28.5" stroke="var(--fb-accent)" strokeWidth="1" strokeOpacity="0.35" />
      <rect x="11" y="9.7" width="6.5" height="1.8" rx="0.9" fill="var(--fb-accent)" />
      <rect x="22" y="9.7" width="3.2" height="1.8" rx="0.9" fill="var(--fb-accent)" fillOpacity="0.7" />
      <rect x="21.9" y="25.2" width="3.7" height="1.9" rx="0.9" fill="var(--fb-accent)" />
    </svg>
  );
}
