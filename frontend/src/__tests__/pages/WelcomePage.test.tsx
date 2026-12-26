import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import WelcomePage from '../../pages/WelcomePage';
import { ThemeProvider } from '../../components/theme/ThemeProvider';
import { SaveOnboardingDraft } from '@/wailsAdapter';

vi.mock('../../components/BankConnectionsPanel', () => ({
  default: () => <div>Bank connection controls</div>,
}));
vi.mock('@/wailsAdapter', () => ({
  AddAccount: vi.fn(async (name: string) => ({ name })),
  GetAccounts: vi.fn(async () => [
    { id: 1, name: 'Checking', type: 'Loan', initialBalance: 0, currentBalance: 0 },
  ]),
  UpdateManualAccount: vi.fn(async () => {}),
  GetOnboardingDraft: vi.fn(async () => ''),
  SaveOnboardingDraft: vi.fn(async () => {}),
  PreviewBudgetWindow: vi.fn(async (start: string) => {
    const [year, month] = start.split('-').map(Number);
    const last = new Date(year, month, 0).getDate();
    return { end: `${year}-${String(month).padStart(2, '0')}-${last}` };
  }),
}));

describe('WelcomePage', () => {
  beforeEach(() => localStorage.clear());
  beforeAll(() => {
    vi.stubGlobal(
      'matchMedia',
      vi.fn(() => ({
        matches: true,
        media: '(prefers-color-scheme: dark)',
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        addListener: vi.fn(),
        removeListener: vi.fn(),
        dispatchEvent: vi.fn(),
      }))
    );
  });

  afterAll(() => {
    vi.unstubAllGlobals();
  });

  const renderWelcome = () => {
    const onGetStarted = vi.fn();

    return {
      onGetStarted,
      user: userEvent.setup(),
      ...render(
        <ThemeProvider>
          <WelcomePage onGetStarted={onGetStarted} />
        </ThemeProvider>
      ),
    };
  };

  it('waits for pending draft writes before finishing setup', async () => {
    localStorage.setItem(
      'finstrel-onboarding-draft',
      JSON.stringify({
        step: 9,
        withPartner: false,
        data: {
          accentColor: '',
          themeMode: 'dark',
          goals: ['budget'],
          categories: ['groceries'],
          defaultAmounts: {},
        },
        amounts: { groceries: '250' },
        start: '2026-12-01',
        end: '2026-12-31',
        cadence: 'monthly',
        paychecks: [],
      })
    );
    let finishSave!: () => void;
    vi.mocked(SaveOnboardingDraft).mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          finishSave = resolve;
        })
    );
    const { user, onGetStarted } = renderWelcome();
    await user.click(await screen.findByRole('button', { name: 'Finish setup' }));
    expect(screen.getByRole('button', { name: 'Saving setup…' })).toBeDisabled();
    expect(onGetStarted).not.toHaveBeenCalled();
    expect(localStorage.getItem('vestra-onboarding-complete')).toBeNull();
    await act(async () => {
      finishSave();
    });
    await waitFor(() => expect(onGetStarted).toHaveBeenCalledOnce());
    expect(localStorage.getItem('vestra-onboarding-complete')).toBe('true');
    expect(localStorage.getItem('finstrel-onboarding-draft')).toBeNull();
  });

  it('restores the current step and entered choices after a reload', async () => {
    const first = renderWelcome();
    await first.user.click(await screen.findByRole('button', { name: /get started/i }));
    await first.user.click(screen.getByRole('button', { name: /continue/i }));
    await first.user.click(screen.getByLabelText(/select goal: pay off debt/i));
    await first.user.click(screen.getByRole('button', { name: /continue/i }));
    first.unmount();
    const second = renderWelcome();
    expect(await screen.findByRole('button', { name: /^no$/i })).toBeInTheDocument();
    await second.user.click(screen.getByRole('button', { name: /back/i }));
    expect(screen.getByLabelText(/select goal: pay off debt/i)).toHaveClass('border-primary');
  });

  it('renders hero copy and primary action', async () => {
    const { user } = renderWelcome();

    expect(
      await screen.findByRole('heading', { name: /welcome to finstrel/i })
    ).toBeInTheDocument();
    expect(screen.getByText(/plan budgets and track envelopes/i)).toBeInTheDocument();

    const cta = await screen.findByRole('button', { name: /get started/i });
    expect(cta).toBeInTheDocument();

    const stepIndicators = screen.getAllByLabelText(/wizard step/i);
    expect(stepIndicators).toHaveLength(9);
    expect(stepIndicators[0]).toHaveAttribute('data-active', 'true');

    await user.click(cta);
    expect(screen.getByText(/customize your experience/i)).toBeInTheDocument();
  });

  it('applies theme changes from step 2 customization', async () => {
    const { user } = renderWelcome();

    expect(document.documentElement.classList.contains('dark')).toBe(true);

    await user.click(await screen.findByRole('button', { name: /get started/i }));

    const lightModeBtn = screen.getByRole('button', { name: /light/i });
    await user.click(lightModeBtn);

    expect(document.documentElement.classList.contains('dark')).toBe(false);
    expect(window.localStorage.getItem('vestra-theme')).toBe('light');
  });

  it('navigates to step 2 and allows accent color and theme selection', async () => {
    const { user } = renderWelcome();

    const getStartedBtn = await screen.findByRole('button', { name: /get started/i });
    await user.click(getStartedBtn);

    expect(screen.getByText(/customize your experience/i)).toBeInTheDocument();

    const blueAccent = screen.getByLabelText(/select blue accent/i);
    await user.click(blueAccent);
    expect(blueAccent).toHaveClass('scale-110');
    expect(window.localStorage.getItem('vestra-accent')).toBe('blue');

    const lightModeBtn = screen.getByRole('button', { name: /light/i });
    await user.click(lightModeBtn);

    const continueBtn = screen.getByRole('button', { name: /continue/i });
    expect(continueBtn).toBeInTheDocument();
  });

  it('offers a logo-inspired gold accent in both themes', async () => {
    const { user } = renderWelcome();
    await user.click(await screen.findByRole('button', { name: /get started/i }));
    await user.click(screen.getByLabelText(/select gold accent/i));
    expect(window.localStorage.getItem('vestra-accent')).toBe('gold');
    expect(document.documentElement.style.getPropertyValue('--primary')).toBe('38 67% 69%');
    await user.click(screen.getByRole('button', { name: /light/i }));
    expect(document.documentElement.style.getPropertyValue('--primary')).toBe('37 48% 34%');
  });

  it('navigates back from step 2 to step 1', async () => {
    const { user } = renderWelcome();

    await user.click(await screen.findByRole('button', { name: /get started/i }));
    expect(screen.getByText(/customize your experience/i)).toBeInTheDocument();

    const backBtn = screen.getByRole('button', { name: /back/i });
    await user.click(backBtn);

    expect(screen.getByText(/welcome to finstrel/i)).toBeInTheDocument();
  });

  it('navigates to step 3 and allows goal selection', async () => {
    const { user } = renderWelcome();

    await user.click(await screen.findByRole('button', { name: /get started/i }));
    await user.click(screen.getByRole('button', { name: /continue/i }));

    expect(screen.getByText(/what are your goals\?/i)).toBeInTheDocument();

    const debtGoal = screen.getByLabelText(/select goal: pay off debt/i);
    await user.click(debtGoal);
    expect(debtGoal).toHaveClass('border-primary');

    const budgetGoal = screen.getByLabelText(/select goal: create a budget/i);
    await user.click(budgetGoal);
    expect(budgetGoal).toHaveClass('border-primary');

    await user.click(debtGoal);
    expect(debtGoal).not.toHaveClass('border-primary');
  });
  it('completes setup and saves the chosen category amounts', async () => {
    const { user, onGetStarted } = renderWelcome();
    await user.click(await screen.findByRole('button', { name: /get started/i }));
    await user.click(screen.getByRole('button', { name: /continue/i }));
    await user.click(screen.getByLabelText(/select goal: pay off debt/i));
    await user.click(screen.getByRole('button', { name: /continue/i }));
    await user.click(screen.getByRole('button', { name: /^no$/i }));
    await user.click(screen.getByRole('button', { name: /continue/i }));
    await user.click(screen.getByLabelText(/select category: groceries/i));
    await user.click(screen.getByLabelText(/select category: utilities/i));
    await user.click(screen.getByRole('button', { name: /continue/i }));
    expect(
      await screen.findByRole('heading', { name: 'Set your first budget period' })
    ).toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText('Budget period length'), 'custom');
    await user.clear(screen.getByLabelText('Start Date'));
    await user.type(screen.getByLabelText('Start Date'), '2026-10-23');
    await user.clear(screen.getByLabelText('End Date'));
    await user.type(screen.getByLabelText('End Date'), '2026-11-05');
    await user.click(screen.getByRole('button', { name: /back/i }));
    await user.click(screen.getByRole('button', { name: /continue/i }));
    expect(screen.getByLabelText('Budget period length')).toHaveValue('custom');
    expect(screen.getByLabelText('Start Date')).toHaveValue('2026-10-23');
    expect(screen.getByLabelText('End Date')).toHaveValue('2026-11-05');
    await user.click(screen.getByRole('button', { name: /continue/i }));
    expect(
      await screen.findByRole('heading', { name: 'Set your usual amounts' })
    ).toBeInTheDocument();
    await user.type(screen.getByRole('spinbutton', { name: /groceries/i }), '275.50');
    await user.click(screen.getByRole('button', { name: /continue/i }));
    expect(await screen.findByRole('heading', { name: 'Add paychecks' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Add a paycheck' }));
    await user.type(screen.getByLabelText('Name'), 'My pay');
    await user.type(screen.getByLabelText('Amount'), '1200');
    await user.type(screen.getByLabelText('Last or next payday'), '2026-10-23');
    await user.click(screen.getByRole('button', { name: 'Add a paycheck' }));
    const partner = screen.getByRole('region', { name: 'Paycheck 2' });
    expect(screen.getByRole('button', { name: /continue/i })).toBeDisabled();
    await user.type(within(partner).getByLabelText('Name'), 'Partner pay');
    await user.type(within(partner).getByLabelText('Amount'), '800');
    await user.type(within(partner).getByLabelText('Last or next payday'), '2026-10-01');
    await user.selectOptions(within(partner).getByLabelText('Frequency'), 'semimonthly');
    await user.type(within(partner).getByLabelText('Second day of month'), '15');
    await user.click(screen.getByRole('button', { name: /continue/i }));
    expect(screen.getByText(/bank connection controls/i)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Add an account manually' }));
    await user.type(screen.getByLabelText('Account Name'), 'Checking');
    await user.selectOptions(screen.getByLabelText('Account Type'), 'Loan');
    await user.click(screen.getByRole('button', { name: 'Add Account' }));
    expect(await screen.findByRole('button', { name: 'Edit Checking' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /finish setup/i }));
    expect(onGetStarted).toHaveBeenCalledOnce();
    expect(window.localStorage.getItem('vestra-onboarding-complete')).toBe('true');
    expect(JSON.parse(window.localStorage.getItem('vestra-onboarding-data')!)).toMatchObject({
      goals: ['debt'],
      categories: ['groceries', 'utilities'],
      defaultAmounts: { groceries: 275.5, utilities: 0 },
      budgetStartDate: '2026-10-23',
      budgetEndDate: '2026-11-05',
      paychecks: [
        {
          name: 'My pay',
          amount: 1200,
          cadence: 'biweekly',
          anchorDate: '2026-10-23',
          secondDay: 0,
        },
        {
          name: 'Partner pay',
          amount: 800,
          cadence: 'semimonthly',
          anchorDate: '2026-10-01',
          secondDay: 15,
        },
      ],
    });
  });

  it('branches for partners and returns to the right step', async () => {
    const { user } = renderWelcome();
    await user.click(await screen.findByRole('button', { name: /get started/i }));
    await user.click(screen.getByRole('button', { name: /continue/i }));
    await user.click(screen.getByLabelText(/select goal: pay off debt/i));
    await user.click(screen.getByRole('button', { name: /continue/i }));
    expect(screen.getByRole('button', { name: /continue/i })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: /^yes$/i }));
    await user.click(screen.getByRole('button', { name: /continue/i }));
    expect(screen.getByText(/email invitations aren't available yet/i)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /back/i }));
    await user.click(screen.getByRole('button', { name: /^no$/i }));
    await user.click(screen.getByRole('button', { name: /continue/i }));
    expect(screen.getByRole('heading', { name: /choose starter categories/i })).toBeInTheDocument();
  });
});
