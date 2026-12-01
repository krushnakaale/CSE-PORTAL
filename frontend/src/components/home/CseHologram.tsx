import React, { useEffect, useId, useRef, useState } from 'react';

/**
 * Approved CSE Holographic Processor Visualization.
 * Pure inline SVG + transform/opacity CSS orbital motion (~26s CW, 20s CCW).
 * Adapts dynamically to all six themes & appearance modes, and pauses outside viewport.
 */
export function CseHologram({
  className = '',
  compact = false,
}: {
  className?: string;
  compact?: boolean;
}) {
  const gradId = useId();
  const hostRef = useRef<HTMLDivElement | null>(null);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    const node = hostRef.current;
    if (!node || typeof IntersectionObserver === 'undefined') return;
    const obs = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (entry) setPaused(!entry.isIntersecting);
      },
      { threshold: 0.05 }
    );
    obs.observe(node);
    return () => obs.disconnect();
  }, []);

  const nodes = [
    { angle: 0, label: 'AI' },
    { angle: 60, label: 'CLD' },
    { angle: 120, label: 'SYS' },
    { angle: 180, label: 'SEC' },
    { angle: 240, label: 'NET' },
    { angle: 300, label: 'DB' },
  ];

  return (
    <div
      ref={hostRef}
      data-cse-hologram="true"
      aria-hidden="true"
      className={`relative flex shrink-0 select-none items-center justify-center ${
        paused ? 'hologram-paused' : ''
      } ${className}`}
    >
      {/* Ambient theme-aware hologram glow */}
      <div
        className="holo-pulse pointer-events-none absolute inset-1 rounded-full blur-lg"
        style={{
          background:
            'radial-gradient(circle, color-mix(in srgb, var(--accent) 26%, transparent) 0%, transparent 72%)',
        }}
      />
      <svg
        viewBox="0 0 200 200"
        className={
          compact
            ? 'h-16 w-16 sm:h-24 sm:w-24 md:h-28 md:w-28'
            : 'h-[64px] w-[64px] sm:h-20 sm:w-20 md:h-36 md:w-36 xl:h-40 xl:w-40'
        }
        fill="none"
      >
        <defs>
          <radialGradient id={gradId} cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="var(--accent)" stopOpacity="0.28" />
            <stop offset="100%" stopColor="var(--accent)" stopOpacity="0.02" />
          </radialGradient>
        </defs>

        {/* Core halo */}
        <circle cx="100" cy="100" r="88" fill={`url(#${gradId})`} />

        {/* Outer dashed telemetry ring (CW) */}
        <g className="holo-orbit-cw">
          <circle
            cx="100"
            cy="100"
            r="84"
            stroke="var(--accent)"
            strokeOpacity="0.38"
            strokeWidth="1.25"
            strokeDasharray="6 6"
          />
          {nodes.map((n) => {
            const rad = (n.angle * Math.PI) / 180;
            const nx = 100 + 84 * Math.cos(rad);
            const ny = 100 + 84 * Math.sin(rad);
            return (
              <g key={n.label}>
                <line
                  x1="100"
                  y1="100"
                  x2={nx}
                  y2={ny}
                  stroke="var(--accent)"
                  strokeOpacity="0.22"
                  strokeWidth="1"
                />
                <circle cx={nx} cy={ny} r="4.2" fill="var(--surface)" stroke="var(--accent)" strokeWidth="1.6" />
                <text
                  x={nx}
                  y={ny + (ny < 100 ? -8 : 13)}
                  textAnchor="middle"
                  fill="var(--accent-text)"
                  fontSize="7"
                  fontWeight="700"
                  fontFamily="JetBrains Mono, monospace"
                  className="hidden md:block"
                >
                  {n.label}
                </text>
              </g>
            );
          })}
        </g>

        {/* Inner counter-rotating orbital ring (CCW) */}
        <g className="holo-orbit-ccw">
          <circle
            cx="100"
            cy="100"
            r="56"
            stroke="var(--accent-text)"
            strokeOpacity="0.55"
            strokeWidth="1.2"
            strokeDasharray="16 8 4 8"
          />
          <polygon
            points="100,46 146,73 146,127 100,154 54,127 54,73"
            stroke="var(--accent)"
            strokeOpacity="0.35"
            strokeWidth="1.1"
          />
        </g>

        {/* Processor chip pins */}
        <g stroke="var(--accent-text)" strokeWidth="2" strokeLinecap="round" strokeOpacity="0.7">
          <line x1="84" y1="64" x2="84" y2="71" />
          <line x1="100" y1="64" x2="100" y2="71" />
          <line x1="116" y1="64" x2="116" y2="71" />
          <line x1="84" y1="129" x2="84" y2="136" />
          <line x1="100" y1="129" x2="100" y2="136" />
          <line x1="116" y1="129" x2="116" y2="136" />
          <line x1="64" y1="84" x2="71" y2="84" />
          <line x1="64" y1="100" x2="71" y2="100" />
          <line x1="64" y1="116" x2="71" y2="116" />
          <line x1="129" y1="84" x2="136" y2="84" />
          <line x1="129" y1="100" x2="136" y2="100" />
          <line x1="129" y1="116" x2="136" y2="116" />
        </g>

        {/* Central CSE Processor Core */}
        <rect
          x="72"
          y="72"
          width="56"
          height="56"
          rx="11"
          fill="var(--surface)"
          stroke="var(--accent)"
          strokeWidth="2.2"
        />
        <rect
          x="79"
          y="79"
          width="42"
          height="42"
          rx="7"
          fill="var(--bg)"
          stroke="var(--line)"
          strokeWidth="1"
        />
        <text
          x="100"
          y="105"
          textAnchor="middle"
          fill="var(--accent-text)"
          fontSize="16"
          fontWeight="800"
          fontFamily="JetBrains Mono, monospace"
          letterSpacing="1"
        >
          CSE
        </text>
      </svg>
    </div>
  );
}
