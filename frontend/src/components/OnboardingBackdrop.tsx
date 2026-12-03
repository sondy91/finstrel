import { useEffect, useRef } from 'react';
import VellumFoilLines from '@/components/VellumFoilLines';

import { drawOnboardingMotion, motionFilter, type MotionLook } from '@/lib/onboardingMotion';

interface Props {
  look: MotionLook;
  theme: 'light' | 'dark';
  accent: string;
}

const FRAME_INTERVAL = 1000 / 30;
const PIXEL_BUDGET = 12_000_000;

export function backdropPixelScale(width: number, height: number, deviceScale: number) {
  return Math.min(deviceScale || 1, 2.5, Math.sqrt(PIXEL_BUDGET / (width * height)));
}

export default function OnboardingBackdrop({ look, theme, accent }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    let context: CanvasRenderingContext2D | null = null;
    let raf: number | undefined;
    let previous: number | undefined;
    let elapsed = 0;
    let width = 0;
    let height = 0;

    const draw = () => {
      if (context && width && height) {
        drawOnboardingMotion(context, look, width, height, elapsed);
      }
    };

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      width = rect.width;
      height = rect.height;
      context ??= canvas.getContext('2d', { alpha: false });
      if (!context) return;
      const scale = backdropPixelScale(width, height, window.devicePixelRatio);
      const pixelWidth = Math.max(1, Math.round(width * scale));
      const pixelHeight = Math.max(1, Math.round(height * scale));
      if (canvas.width !== pixelWidth) canvas.width = pixelWidth;
      if (canvas.height !== pixelHeight) canvas.height = pixelHeight;
      context.setTransform(pixelWidth / width, 0, 0, pixelHeight / height, 0, 0);
      draw();
    };

    const tick = (stamp: number) => {
      raf = undefined;
      if (document.hidden || reducedMotion.matches || !context) return;
      if (previous === undefined) previous = stamp;
      const delta = stamp - previous;
      if (delta >= FRAME_INTERVAL - 1) {
        elapsed += Math.min(delta, 66) / 1000;
        previous = stamp;
        draw();
      }
      raf = window.requestAnimationFrame(tick);
    };

    const stop = () => {
      if (raf !== undefined) window.cancelAnimationFrame(raf);
      raf = undefined;
      previous = undefined;
    };

    const sync = () => {
      stop();
      if (look !== 'vellum-foil' && context && !document.hidden && !reducedMotion.matches) {
        raf = window.requestAnimationFrame(tick);
      }
    };

    const onResize = () => {
      const hadContext = Boolean(context);
      resize();
      if (!hadContext && context) sync();
    };
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(onResize);
    observer?.observe(canvas);
    window.addEventListener('resize', onResize);
    document.addEventListener('visibilitychange', sync);
    reducedMotion.addEventListener('change', sync);
    onResize();
    return () => {
      stop();
      observer?.disconnect();
      window.removeEventListener('resize', onResize);
      document.removeEventListener('visibilitychange', sync);
      reducedMotion.removeEventListener('change', sync);
    };
  }, [look]);

  return (
    <>
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        data-onboarding-motion={look}
        className="pointer-events-none fixed inset-0 z-0 h-full w-full"
        style={{
          filter: motionFilter(look, theme, accent),
          opacity: look === 'ink-marbling' ? (theme === 'dark' ? 0.75 : 0.6) : 1,
        }}
      />
      {look === 'vellum-foil' && <VellumFoilLines theme={theme} />}
    </>
  );
}
