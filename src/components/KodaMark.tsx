import { useId } from "react";

interface KodaMarkProps {
  size?: number;
  className?: string;
}

export function KodaMark({ size = 24, className }: KodaMarkProps) {
  const rawId = useId();
  const uid = rawId.replace(/[^a-zA-Z0-9_-]/g, "");
  const bgId = `koda-bg-${uid}`;
  const fgId = `koda-fg-${uid}`;
  const glowId = `koda-glow-${uid}`;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      className={className}
      aria-hidden="true"
      style={{ display: "block", flexShrink: 0 }}
    >
      <defs>
        <linearGradient id={bgId} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#192030" />
          <stop offset="100%" stopColor="#0e121b" />
        </linearGradient>
        <linearGradient id={fgId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="var(--accent)" />
          <stop offset="100%" stopColor="var(--accent-secondary)" />
        </linearGradient>
        <radialGradient id={glowId} cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="var(--accent)" stopOpacity="0.28" />
          <stop offset="100%" stopColor="var(--accent)" stopOpacity="0" />
        </radialGradient>
      </defs>

      <rect
        x="2"
        y="2"
        width="60"
        height="60"
        rx="16"
        fill={`url(#${bgId})`}
        stroke="rgba(255, 255, 255, 0.16)"
        strokeWidth="1.5"
      />
      <circle cx="32" cy="32" r="20" fill={`url(#${glowId})`} />
      <rect x="17" y="15" width="6" height="34" rx="3" fill={`url(#${fgId})`} />
      <rect x="26" y="19.5" width="6" height="25" rx="3" fill={`url(#${fgId})`} />
      <rect x="35" y="24" width="6" height="16" rx="3" fill={`url(#${fgId})`} />
      <rect x="44" y="28.5" width="6" height="7" rx="3" fill="var(--accent)" />
    </svg>
  );
}
