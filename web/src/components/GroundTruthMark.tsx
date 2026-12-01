export function GroundTruthMark({
  size = 32,
  className = "",
}: {
  size?: number;
  className?: string;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 40 40"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      {/* Top calibration ring (echoing cover-v2 reticle) */}
      <circle cx="20" cy="4.5" r="2.2" stroke="currentColor" strokeWidth="1.5" />
      <line x1="20" y1="6.7" x2="20" y2="37" stroke="currentColor" strokeWidth="1.4" />
      <line x1="3" y1="21.5" x2="37" y2="21.5" stroke="currentColor" strokeWidth="1.4" />
      {/* Concentric optical circles */}
      <circle cx="20" cy="21.5" r="12.5" stroke="currentColor" strokeWidth="1.6" />
      <circle cx="20" cy="21.5" r="7.2" stroke="#0052D9" strokeWidth="1.4" />
      <circle cx="20" cy="21.5" r="2.4" fill="#0052D9" />
    </svg>
  );
}
