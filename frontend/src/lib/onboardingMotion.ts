export const MOTION_PRESETS = [
  { id: 'vellum-foil', label: 'Vellum & Foil' },
  { id: 'gilded-sand', label: 'Gilded Sand' },
  { id: 'ink-marbling', label: 'Ink Marbling' },
  { id: 'silk-fold', label: 'Silk Fold' },
  { id: 'off', label: 'Off' },
] as const;

export type OnboardingMotion = (typeof MOTION_PRESETS)[number]['id'];
export type MotionLook = Exclude<OnboardingMotion, 'off'>;
export const ONBOARDING_MOTION_KEY = 'finstrel-onboarding-motion';

export function parseOnboardingMotion(value: string | null): OnboardingMotion {
  return MOTION_PRESETS.find((preset) => preset.id === value)?.id ?? 'gilded-sand';
}

const speeds: Record<MotionLook, number> = {
  'vellum-foil': 1,
  'gilded-sand': 0.25,
  'ink-marbling': 0.75,
  'silk-fold': 0.65,
};
const nativeHues: Record<MotionLook, number> = {
  'vellum-foil': 36,
  'gilded-sand': 34,
  'ink-marbling': 204,
  'silk-fold': 24,
};
const accentHues = new Map([
  ['indigo', 239],
  ['blue', 217],
  ['green', 160],
  ['purple', 271],
  ['pink', 330],
  ['gold', 37],
]);

export function motionFilter(look: MotionLook, theme: 'light' | 'dark', accent: string): string {
  const light = theme === 'light';
  const shift = (accentHues.get(accent) ?? 239) - nativeHues[look];
  return (
    'invert(' +
    (light ? 1 : 0) +
    ') hue-rotate(' +
    (shift + (light ? 180 : 0)) +
    'deg) saturate(.77)'
  );
}

// Seeded paths and grains keep the artwork recognizable from one launch to the next.
const TAU = Math.PI * 2,
  sin = Math.sin,
  cos = Math.cos,
  wrap = (v: number) => ((v % 1) + 1) % 1;
let seed = 71;
const random = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296;
const dots = Array.from({ length: 3200 }, () => [random(), random(), random(), random()] as const);
const paperDots = dots.slice(0, 1600);
function base(
  c: CanvasRenderingContext2D,
  w: number,
  h: number,
  light: string,
  dark: string,
  x = 0.54,
  y = 0.49
) {
  const g = c.createRadialGradient(w * x, h * y, 0, w * x, h * y, Math.hypot(w, h) * 0.64);
  g.addColorStop(0, light);
  g.addColorStop(1, dark);
  c.fillStyle = g;
  c.fillRect(0, 0, w, h);
}
export function drawOnboardingMotion(
  c: CanvasRenderingContext2D,
  look: MotionLook,
  w: number,
  h: number,
  seconds: number
) {
  const t = seconds * speeds[look],
    m = Math.min(w, h),
    mid = 0.53 * w;
  switch (look) {
    case 'gilded-sand': {
      base(c, w, h, '#362519', '#120e0c', 0.58, 0.6);
      {
        // Background trails at 100%, with the horizontal Dune preset.
        for (let lane = 0; lane < 5; lane++) {
          const h0 = [0.27, 0.43, 0.67, 0.76, 0.52][lane],
            amp = [0.1, 0.085, 0.09, 0.063, 0.14][lane],
            sign = lane % 2 === 0 ? 1 : -1;
          const wave = (x: number) =>
            h *
            (h0 +
              amp * sin(x * (5.9 + lane * 0.95) + lane * 1.86 + t * 0.16) +
              0.043 * sin(x * 12.8 + lane * 0.83 - t * 0.13));
          for (let j = 0; j < 205; j++) {
            const [offset, noise, b, d] = dots[(j + lane * 271 + 901) % dots.length];
            const u = wrap(offset + sign * t * (0.055 + lane * 0.012)),
              tail = wrap(u + lane * 0.17 - sign * t * 0.039);
            const pulse = (0.5 + 0.5 * cos(tail * TAU)) ** 8,
              envelope = sin(u * Math.PI) ** 0.7;
            const op = envelope * (0.16 + 0.62 * pulse) * (0.3 + 0.7 * b);
            c.fillStyle = 'rgba(' + (d > 0.79 ? '251,209,145' : '175,130,80') + ',' + op + ')';
            c.fillRect(
              Math.floor(u * w),
              Math.floor(wave(u) + (noise - 0.5) * (4 + lane * 1.6) * (1.5 + d)),
              b > 0.91 ? 1.5 : 1,
              1
            );
          }
        }
      }
      // Dune, left to right, at the study's full grain density.
      for (let i = 0; i < 3000; i++) {
        const [j, q, b, d] = dots[i],
          u = (j + t * (0.047 + b * 0.024)) % 1;
        const sx = (u - 0.5) * w * 1.12;
        const sy =
          (0.14 * sin(u * 5.4 + t * 0.21) -
            0.085 * cos(u * 8.2) +
            (q - 0.5) * (0.27 + q * q * 0.23) +
            sin(j * 12 + t * 0.45 + d) * 0.017) *
          m;
        const x = mid + sx,
          y = h * 0.53 + sy;
        const glow = (0.13 + b * 0.85) * (0.44 + 0.56 * sin(u * Math.PI)),
          radius = b > 0.96 ? 2.3 : b > 0.68 ? 1.5 : 1;
        c.fillStyle =
          'rgba(' +
          (b > 0.83 ? '245,197,116' : '184,131,75') +
          ',' +
          glow * (0.55 + 0.42 * sin(t * 0.46 + d * TAU) ** 2) +
          ')';
        c.fillRect(Math.floor(x), Math.floor(y), radius, radius);
      }
      break;
    }
    case 'silk-fold': {
      base(c, w, h, '#352218', '#130c0a', 0.53, 0.5);
      for (let j = 0; j < 105; j++) {
        const q = j / 104;
        c.beginPath();
        for (let k = 0; k <= 50; k++) {
          const u = k / 50,
            x = u * w,
            y = (q - 0.26 + 0.28 * 0.8 * sin(u * 2.8 + q * 4 + t * 0.25) + 0.25 * u) * h;
          if (k) c.lineTo(x, y);
          else c.moveTo(x, y);
        }
        const n = Math.pow(Math.max(0, cos(q * 15 + t * 0.35)), 3);
        c.strokeStyle = 'rgba(241,172,126,' + (0.014 + 0.2 * n) + ')';
        c.lineWidth = 0.8 + 1.8 * n;
        c.stroke();
      }
      break;
    }
    case 'ink-marbling': {
      base(c, w, h, '#293f4d', '#10151a', 0.56, 0.54);
      for (let j = 0; j < 88; j++) {
        const q = j / 88;
        c.beginPath();
        for (let k = 0; k <= 72; k++) {
          const u = k / 72,
            x = u * w;
          const swell = Math.exp(-((u - 0.57) * (u - 0.57)) * 5.3);
          const y =
            h *
            (q * 0.92 +
              0.08 +
              0.17 * sin(u * 5.7 + q * 9 + t * 0.18) * swell +
              0.074 * sin(u * 16 + q * 7 - t * 0.12));
          if (k) c.lineTo(x, y);
          else c.moveTo(x, y);
        }
        const shine = (0.5 + 0.5 * sin(j * 0.67 + t * 0.35)) ** 5;
        c.strokeStyle =
          'rgba(' +
          (j % 5 === 0 ? '187,210,217' : '115,161,178') +
          ',' +
          (0.09 + 0.43 * shine) +
          ')';
        c.lineWidth = j % 9 === 0 ? 1.7 : 0.64;
        c.stroke();
      }
      break;
    }
    case 'vellum-foil': {
      base(c, w, h, '#5a4430', '#1a130e', 0.54, 0.47);
      for (const [u, z, b, d] of paperDots) {
        c.fillStyle =
          'rgba(' + (b > 0.48 ? '242,197,137' : '26,16,12') + ',' + (0.019 + d * 0.13) + ')';
        c.fillRect(u * w, z * h, 0.7 + b, 0.8);
      }
      break;
    }
  }
}
