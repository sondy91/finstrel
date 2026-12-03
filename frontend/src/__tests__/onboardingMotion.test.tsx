import { cleanup, render, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

import { backdropPixelScale } from '@/components/OnboardingBackdrop';
import { ThemeProvider } from '@/components/theme/ThemeProvider';
import {
  drawOnboardingMotion,
  motionFilter,
  MOTION_PRESETS,
  ONBOARDING_MOTION_KEY,
} from '@/lib/onboardingMotion';
import WelcomePage from '@/pages/WelcomePage';

vi.mock('@/wailsAdapter', () => ({
  GetAccounts: vi.fn(async () => []),
  GetOnboardingDraft: vi.fn(async () => ''),
  SaveOnboardingDraft: vi.fn(async () => {}),
}));
vi.mock('@/components/BankConnectionsPanel', () => ({ default: () => null }));

// Other tests with dialogs can leave a body pointer lock in the shared DOM.
beforeEach(() => {
  localStorage.clear();
  cleanup();
  document.body.style.removeProperty('pointer-events');
});
afterEach(cleanup);

const mount = () =>
  render(
    <ThemeProvider>
      <WelcomePage onGetStarted={vi.fn()} />
    </ThemeProvider>
  );

test('chooses an onboarding backdrop, follows the app theme, and preserves it across steps and remounts', async () => {
  const user = userEvent.setup();
  const { container, unmount } = mount();
  const screen = within(container);
  const backdrop = () => container.querySelector('canvas');
  await screen.findByRole('button', { name: 'Get started' });
  expect(backdrop()).toHaveAttribute('data-onboarding-motion', 'silk-fold');
  await user.click(screen.getByRole('button', { name: 'Get started' }));
  const style = screen.getByRole('combobox', { name: 'Background style' });
  expect(Array.from((style as HTMLSelectElement).options, (item) => item.text)).toEqual([
    'Vellum & Foil',
    'Gilded Sand',
    'Ink Marbling',
    'Silk Fold',
    'Off',
  ]);
  for (const preset of ['vellum-foil', 'ink-marbling', 'silk-fold', 'gilded-sand']) {
    await user.selectOptions(style, preset);
    expect(backdrop()).toHaveAttribute('data-onboarding-motion', preset);
    expect(window.localStorage.getItem(ONBOARDING_MOTION_KEY)).toBe(preset);
    if (preset !== 'ink-marbling') expect(backdrop()).toHaveStyle({ opacity: 1 });
    const foil = container.querySelector('[data-foil-lines]');
    if (preset === 'vellum-foil') {
      expect(foil?.querySelectorAll('linearGradient')).toHaveLength(4);
      expect(foil?.querySelectorAll('path[vector-effect="non-scaling-stroke"]')).toHaveLength(14);
    } else {
      expect(foil).not.toBeInTheDocument();
    }
  }
  await user.selectOptions(style, 'silk-fold');
  await user.click(screen.getByRole('button', { name: 'Select gold accent' }));
  await user.click(screen.getByRole('button', { name: 'Dark' }));
  expect(backdrop()).toHaveStyle({ filter: motionFilter('silk-fold', 'dark', 'gold') });
  await user.click(screen.getByRole('button', { name: 'Continue' }));
  expect(screen.getByRole('heading', { name: 'What are your goals?' })).toBeInTheDocument();
  expect(backdrop()).toHaveAttribute('data-onboarding-motion', 'silk-fold');
  unmount();
  localStorage.removeItem('finstrel-onboarding-draft');
  const next = mount();
  await within(next.container).findByRole('button', { name: 'Get started' });
  expect(next.container.querySelector('canvas')).toHaveAttribute(
    'data-onboarding-motion',
    'silk-fold'
  );
});

test('allows turning the backdrop off without blocking onboarding', async () => {
  const user = userEvent.setup();
  const { container } = mount();
  const screen = within(container);
  await user.click(await screen.findByRole('button', { name: 'Get started' }));
  await user.selectOptions(screen.getByRole('combobox', { name: 'Background style' }), 'off');
  expect(container.querySelector('canvas')).not.toBeInTheDocument();
  expect(window.localStorage.getItem(ONBOARDING_MOTION_KEY)).toBe('off');
  await user.click(screen.getByRole('button', { name: 'Continue' }));
  expect(screen.getByRole('heading', { name: 'What are your goals?' })).toBeInTheDocument();
});

test('renders every preset within a bounded draw budget', () => {
  for (const { id } of MOTION_PRESETS) {
    if (id === 'off') continue;
    const addColorStop = vi.fn((offset: number) => {
      expect(offset).toBeGreaterThanOrEqual(0);
      expect(offset).toBeLessThanOrEqual(1);
    });
    const ctx = {
      createRadialGradient: vi.fn(() => ({ addColorStop })),
      createLinearGradient: vi.fn(() => ({ addColorStop })),
      beginPath: vi.fn(),
      moveTo: vi.fn(),
      lineTo: vi.fn(),
      bezierCurveTo: vi.fn(),
      fillRect: vi.fn(),
      stroke: vi.fn(),
    };
    drawOnboardingMotion(ctx as unknown as CanvasRenderingContext2D, id, 1440, 900, 2.4);
    expect(ctx.fillRect).toHaveBeenCalledWith(0, 0, 1440, 900);
    expect(ctx.fillRect.mock.calls.length + ctx.lineTo.mock.calls.length).toBeLessThan(6500);
    if (id === 'gilded-sand') expect(ctx.fillRect).toHaveBeenCalledTimes(1 + 3000 + 5 * 205);
  }
});

test('keeps full Retina resolution at normal window sizes and caps oversized displays', () => {
  expect(backdropPixelScale(1728, 1117, 2)).toBe(2);
  expect(backdropPixelScale(2048, 1209, 2)).toBe(2);
  expect(backdropPixelScale(7680, 4320, 2)).toBeLessThan(1);
});
