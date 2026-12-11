export function Mark({ size = 18 }: { size?: number }) {
  return (
    <svg className="mark" width={size} height={size} viewBox="0 0 20 20" aria-hidden="true">
      <rect x="0.75" y="0.75" width="18.5" height="18.5" fill="none" stroke="currentColor" strokeWidth="1" />
      <path d="M3 13 L7 13 L9 7 L11 13 L13 9 L17 9" fill="none" stroke="var(--signal)" strokeWidth="1.6" />
      <path d="M13 9 L17 9" stroke="var(--verified)" strokeWidth="1.6" />
    </svg>
  );
}

export function Wordmark() {
  return (
    <span className="brand">
      <Mark />
      <span className="wordmark">Groundtruth</span>
      <span className="tagline">the bug, proven</span>
    </span>
  );
}
