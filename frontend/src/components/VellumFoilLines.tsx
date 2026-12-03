import { useEffect, useId, useRef } from 'react';

const WIDTH = 1000;
const HEIGHT = 600;
const PATHS = Array.from({ length: 6 }, (_, i) => {
  const a = 0.18 + i * 0.11;
  return `M0 ${HEIGHT * (0.9 - a * 0.53)} C430 ${HEIGHT * (0.95 - a)} 600 ${HEIGHT * (0.28 + a * 0.4)} 1000 ${HEIGHT * (0.18 + a * 0.61)}`;
});
const SWEEPS = [0.18, 0.68, 0.4, 0.85].map((phase, index) => ({
  phase,
  velocity: [0.108, -0.083, 0.067, -0.094][index],
  width: (0.115 + 0.009 * index) * 0.5,
}));

function span(i: number, elapsed: number) {
  const { phase, velocity, width } = SWEEPS[i];
  const head = ((((phase + velocity * elapsed) % 1) + 1) % 1) * WIDTH;
  return {
    x1: head - WIDTH * width * (velocity > 0 ? 1.9 : 1),
    x2: head + WIDTH * width * (velocity > 0 ? 1 : 1.9),
  };
}

export default function VellumFoilLines({ theme }: { theme: 'dark' | 'light' }) {
  const id = `finstrel-foil-${useId().replace(/[^a-z0-9-]/gi, '')}`;
  const gradients = useRef<(SVGLinearGradientElement | null)[]>([]);

  useEffect(() => {
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    let elapsed = 0;
    let last: number | undefined;
    let frame: number | undefined;

    const paint = () =>
      gradients.current.forEach((gradient, i) => {
        const { x1, x2 } = span(i, elapsed);
        gradient?.setAttribute('x1', String(x1));
        gradient?.setAttribute('x2', String(x2));
      });

    const tick = (now: number) => {
      if (last !== undefined) elapsed += Math.min(50, now - last) / 1000;
      last = now;
      paint();
      frame = window.requestAnimationFrame(tick);
    };
    const stop = () => {
      if (frame !== undefined) window.cancelAnimationFrame(frame);
      frame = undefined;
      last = undefined;
    };
    const sync = () => {
      stop();
      if (reduced.matches) {
        elapsed = 0;
        paint();
      } else if (!document.hidden) {
        frame = window.requestAnimationFrame(tick);
      }
    };
    reduced.addEventListener('change', sync);
    document.addEventListener('visibilitychange', sync);
    sync();
    return () => {
      stop();
      reduced.removeEventListener('change', sync);
      document.removeEventListener('visibilitychange', sync);
    };
  }, []);

  const tipColor = theme === 'dark' ? '#fff8ed' : 'hsl(var(--primary))';
  return (
    <svg
      aria-hidden="true"
      data-foil-lines=""
      className="pointer-events-none fixed inset-0 z-0 h-full w-full text-primary"
      viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
      preserveAspectRatio="none"
      fill="none"
    >
      <defs>
        {SWEEPS.map(({ velocity }, i) => (
          <linearGradient
            key={i}
            id={`${id}-${i}`}
            ref={(el) => {
              gradients.current[i] = el;
            }}
            gradientUnits="userSpaceOnUse"
            y1="0"
            y2="0"
            {...span(i, 0)}
          >
            <stop offset="0" stopColor="currentColor" stopOpacity="0" />
            <stop offset=".28" stopColor="currentColor" stopOpacity=".25" />
            <stop offset={velocity > 0 ? '.655' : '.345'} stopColor={tipColor} stopOpacity=".9" />
            <stop offset=".82" stopColor="currentColor" stopOpacity=".24" />
            <stop offset="1" stopColor="currentColor" stopOpacity="0" />
          </linearGradient>
        ))}
      </defs>
      {PATHS.map((path, i) => (
        <g key={path}>
          <path
            d={path}
            vectorEffect="non-scaling-stroke"
            stroke="currentColor"
            strokeWidth={i === 2 ? 1.25 : 0.85}
            opacity={i === 2 ? 0.42 : 0.24}
          />
          {i < SWEEPS.length && (
            <>
              <path
                d={path}
                vectorEffect="non-scaling-stroke"
                stroke={`url(#${id}-${i})`}
                strokeWidth="4"
                opacity=".16"
              />
              <path
                d={path}
                vectorEffect="non-scaling-stroke"
                stroke={`url(#${id}-${i})`}
                strokeWidth={i === 2 ? 1.65 : 1.25}
              />
            </>
          )}
        </g>
      ))}
    </svg>
  );
}
