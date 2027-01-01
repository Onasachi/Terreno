/** The Terreno mark: a T standing on its ground point. */
export function Mark({ size = 30 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" focusable="false">
      <circle cx="16" cy="16" r="16" fill="var(--mark-bg)" />
      <path d="M8.2 9.4h13.2v3.5h-4.85v10.7h-3.5V12.9H8.2z" fill="var(--mark-ink)" />
      <circle cx="22.2" cy="21.7" r="2.3" fill="var(--clay)" />
    </svg>
  );
}

export function Logo({ size = 30 }: { size?: number }) {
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
