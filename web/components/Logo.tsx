/** The Terreno mark: a T standing on its ground point. */
export function Mark({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" focusable="false">
      <rect width="32" height="32" rx="8" fill="var(--mark-bg)" />
      <path d="M7 8.5h14.5v4.6h-5v11.4h-4.6V13.1H7z" fill="var(--mark-ink)" />
      <circle cx="22.6" cy="22.1" r="2.6" fill="var(--clay)" />
    </svg>
  );
}

export function Logo({ size = 28 }: { size?: number }) {
  return (
    <span className="logo">
      <Mark size={size} />
      <span className="wordmark">terreno</span>
    </span>
  );
}

/** Contour lines, the brand's background motif. Decorative only. */
export function Contours({ className = "" }: { className?: string }) {
  const rings = [60, 120, 185, 255, 330, 410, 495, 585];
  return (
    <svg className={`contours ${className}`} viewBox="0 0 800 600" preserveAspectRatio="xMaxYMin slice" aria-hidden="true" focusable="false">
      <g fill="none" stroke="currentColor" strokeWidth="1.2">
        {rings.map((r, i) => (
          <path
            key={r}
            d={`M ${640 - r} ${150 + i * 6} C ${640 - r * 0.7} ${150 - r * 0.78}, ${640 + r * 0.62} ${150 - r * 0.7}, ${640 + r * 0.95} ${150 + i * 9} S ${640 + r * 0.2} ${150 + r * 0.92}, ${640 - r * 0.45} ${150 + r * 0.78} S ${640 - r * 1.12} ${150 + r * 0.42}, ${640 - r} ${150 + i * 6} Z`}
          />
        ))}
      </g>
    </svg>
  );
}
