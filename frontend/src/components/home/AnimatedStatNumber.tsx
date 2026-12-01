import React, { useEffect, useRef, useState } from 'react';

/**
 * Animates a non-negative integer once when visible (650ms easeOutCubic).
 * Honors prefers-reduced-motion immediately without artificial delay.
 */
export function AnimatedStatNumber({ value }: { value: number }) {
  const ref = useRef<HTMLSpanElement | null>(null);
  const animatedRef = useRef<number>(-1);
  const [display, setDisplay] = useState<number>(value);

  useEffect(() => {
    if (typeof window === 'undefined') {
      setDisplay(value);
      return;
    }
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduced || value <= 0) {
      setDisplay(value);
      return;
    }
    if (animatedRef.current === value) return;

    const runAnimation = () => {
      animatedRef.current = value;
      const start = performance.now();
      const duration = 650;
      const step = (now: number) => {
        const elapsed = now - start;
        const progress = Math.min(1, elapsed / duration);
        const eased = 1 - Math.pow(1 - progress, 3);
        setDisplay(Math.round(value * eased));
        if (progress < 1) {
          requestAnimationFrame(step);
        }
      };
      requestAnimationFrame(step);
    };

    const el = ref.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      runAnimation();
      return;
    }
    const obs = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          runAnimation();
          obs.disconnect();
        }
      },
      { threshold: 0.2 }
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, [value]);

  return (
    <span ref={ref} className="tabular-nums">
      {display}
    </span>
  );
}
