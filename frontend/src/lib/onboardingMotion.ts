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
  'vellum-foil': 1.7,
  'gilded-sand': 0.7,
  'ink-marbling': 0.75,
  'silk-fold': 0.8,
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
        const strength = 0.75,
          angle = -Math.PI / 5,
          dTilt = sin(angle) * 0.1;
        for (let lane = 0; lane < 5; lane++) {
          const h0 = [0.27, 0.43, 0.67, 0.76, 0.52][lane],
            amp = [0.1, 0.085, 0.09, 0.063, 0.14][lane],
            sign = lane % 2 === 0 ? 1 : -1;
          const wave = (x: number) =>
            h *
            (h0 +
              dTilt * (x - 0.5) +
              amp * sin(x * (5.9 + lane * 0.95) + lane * 1.86 + t * 0.16) +
              0.043 * sin(x * 12.8 + lane * 0.83 - t * 0.13));
          for (let j = 0; j < 205; j++) {
            const [offset, noise, b, d] = dots[(j + lane * 271 + 901) % dots.length];
            const u = wrap(offset + sign * t * (0.055 + lane * 0.012)),
              tail = wrap(u + lane * 0.17 - sign * t * 0.039);
            const pulse = (0.5 + 0.5 * cos(tail * TAU)) ** 8,
              envelope = sin(u * Math.PI) ** 0.7;
            const op = strength * envelope * (0.16 + 0.62 * pulse) * (0.3 + 0.7 * b);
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
      const angle = -Math.PI / 5,
        da = cos(angle),
        db = sin(angle),
        span = Math.abs(da) * w + Math.abs(db) * h;
      for (let i = 0; i < 2200; i++) {
        const [j, q, b, d] = dots[i],
          u = (j + t * (0.047 + b * 0.024)) % 1;
        const sx = (u - 0.5) * span * 1.12;
        const sy =
          (0.24 * sin(u * TAU + t * 0.29) +
            (q - 0.5) * (0.12 + q * q * 0.23) +
            sin(j * 12 + t * 0.45 + d) * 0.017) *
          m;
        const x = mid + sx * da - sy * db,
          y = h * 0.53 + sx * db + sy * da;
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
            y = (q - 0.26 + 0.28 * sin(u * 2.8 + q * 4 + t * 0.25) + 0.25 * u) * h;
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
      const phases = [0.18, 0.68, 0.4, 0.85, 0.55, 0.29],
        velocities = [0.108, -0.083, 0.067, -0.094, 0.078, -0.069];
      for (let j = 0; j < 6; j++) {
        const a = 0.18 + j * 0.11;
        c.beginPath();
        c.moveTo(0, h * (0.9 - a * 0.53));
        c.bezierCurveTo(
          w * 0.43,
          h * (0.95 - a),
          w * 0.6,
          h * (0.28 + a * 0.4),
          w,
          h * (0.18 + a * 0.61)
        );
        c.strokeStyle = j === 2 ? '#c29e656e' : '#ad855242';
        c.lineWidth = j === 2 ? 1.35 : 0.65;
        c.stroke();
        if (j >= 4) continue;
        const head = wrap(phases[j] + velocities[j] * t);
        const sign = Math.sign(velocities[j]),
          width = 0.115 + 0.009 * j;
        const ramp = (core: string, close: string, far: string) => {
          const g = c.createLinearGradient(0, 0, w, 0);
          const marks = [
            0,
            1,
            head - width * (sign > 0 ? 1.9 : 1),
            head - width * 0.48,
            head,
            head + width * 0.48,
            head + width * (sign > 0 ? 1 : 1.9),
          ]
            .filter((u) => u >= 0 && u <= 1)
            .sort((x, y) => x - y);
          for (const u of marks) {
            const delta = u - head,
              extent = width * (delta * sign < 0 ? 1.9 : 1);
            const falloff = Math.max(0, 1 - Math.abs(delta) / extent);
            const alpha = falloff ** 1.52;
            const color = alpha > 0.62 ? core : alpha > 0.18 ? close : far;
            g.addColorStop(u, 'rgba(' + color + ',' + alpha + ')');
          }
          return g;
        };
        c.lineWidth = 5.8;
        c.strokeStyle = ramp('250,178,74', '246,163,65', '230,142,52');
        c.globalAlpha = 0.13;
        c.stroke();
        c.globalAlpha = 1;
        c.lineWidth = j === 2 ? 1.75 : 1.25;
        c.strokeStyle = ramp('255,231,179', '243,189,109', '220,156,82');
        c.stroke();
      }
      break;
    }
  }
}
