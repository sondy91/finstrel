import PracticePage from './pages/PracticePage';
import { createPracticeSession, setPracticeSession, type PracticeSession } from './lib/practice';
import {
  GetBankFeedView,
  GetHouseholdStatus,
  UnlockHousehold,
  GetCategories,
  GetIncomeSchedules,
} from './wailsAdapter';
import { type TransactionFilter } from './lib/transactionBrowser';
import RecurringPage from './pages/CalendarPage';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import './App.css';
import AppShell from './components/layout/AppShell';
import { ThemeProvider } from './components/theme/ThemeProvider';
import {
  getOnboardingData,
  hasCompletedOnboarding,
  hasSeededBudget,
  markBudgetSeeded,
  clearBudgetSeeded,
} from './lib/onboarding';
import { seedInitialBudget } from './lib/seedBudget';
import { errorText } from './lib/planning';
import AccountsPage from './pages/AccountsPage';
import BudgetPage from './pages/BudgetPage';
import CategoriesPage from './pages/CategoriesPage';
import DashboardPage from './pages/DashboardPage';
import ReportsPage from './pages/ReportsPage';
import SettingsPage from './pages/SettingsPage';
import TransactionsPage from './pages/TransactionsPage';
import WelcomePage from './pages/WelcomePage';
import { GetAccounts, GetBudgetPeriods } from './wailsAdapter';

// Define possible views/pages
type View =
  | 'Dashboard'
  | 'Accounts'
  | 'Categories'
  | 'Transactions'
  | 'Budgets'
  | 'Reports'
  | 'Settings'
  | 'Recurring';

function BudgetApp({ onPractice }: { onPractice: () => void }) {
  const [hasOnboarded, setHasOnboarded] = useState(() => hasCompletedOnboarding());
  const [transactionFilter, setTransactionFilter] = useState<TransactionFilter | undefined>();
  const browseTransactions = useCallback((filter: TransactionFilter) => {
    setTransactionFilter(filter);
    setCurrentView('Transactions');
  }, []);
  const navigate = useCallback((view: View) => {
    if (view === 'Transactions') setTransactionFilter(undefined);
    setCurrentView(view);
  }, []);
  const [currentView, setCurrentView] = useState<View>('Dashboard');
  const [isSeeding, setIsSeeding] = useState(false);
  const [isCheckingLedger, setIsCheckingLedger] = useState(true);
  const [startupError, setStartupError] = useState('');
  const [startupAttempt, setStartupAttempt] = useState(0);
  const [maySeedBudget, setMaySeedBudget] = useState(false);
  const [seedError, setSeedError] = useState('');
  const [seedAttempt, setSeedAttempt] = useState(0);
  const seedingStarted = useRef(false);

  // The native webview may have fresh browser storage beside an existing ledger.
  // Check the ledger before offering onboarding or creating its starter budget.
  useEffect(() => {
    let active = true;
    Promise.all([GetAccounts(), GetBudgetPeriods()])
      .then(async ([accounts, periods]) => {
        if (!active) return;
        const hasExistingLedger = (accounts?.length || 0) > 0 || (periods?.length || 0) > 0;
        const pendingStarter =
          hasCompletedOnboarding() && !periods?.length && !!getOnboardingData();
        let resumeStarter = false;
        if (pendingStarter && (hasExistingLedger || hasSeededBudget())) {
          const [categories, incomes] = await Promise.all([GetCategories(), GetIncomeSchedules()]);
          if (!active) return;
          resumeStarter = !categories?.length && !incomes?.length;
        }
        setMaySeedBudget(!hasExistingLedger || resumeStarter);
        if (resumeStarter) {
          // Manual accounts can be created inside onboarding before the starter
          // budget commits. Their presence must not mark failed setup as done.
          clearBudgetSeeded();
          seedingStarted.current = false;
          setSeedError('');
          setSeedAttempt((attempt) => attempt + 1);
        }
        if (hasExistingLedger) {
          setHasOnboarded(true);
          // Resuming the ledger does not require writing browser preferences.
          try {
            if (!resumeStarter) markBudgetSeeded();
          } catch {
            /* The ledger check also guards this session. */
          }
        }
        setStartupError('');
        setIsCheckingLedger(false);
      })
      .catch(() => {
        if (!active) return;
        setStartupError(
          'Your existing accounts and budgets could not be checked. Try again to open your budget safely.'
        );
        setIsCheckingLedger(false);
      });
    return () => {
      active = false;
    };
  }, [startupAttempt]);

  // Seed initial budget on first app entry after onboarding
  useEffect(() => {
    async function initializeBudget() {
      if (
        !isCheckingLedger &&
        !startupError &&
        maySeedBudget &&
        hasOnboarded &&
        !hasSeededBudget() &&
        !seedingStarted.current
      ) {
        seedingStarted.current = true;
        setIsSeeding(true);
        try {
          const data = getOnboardingData();
          if (data) {
            await seedInitialBudget(data);
            markBudgetSeeded();
            console.log('Initial budget seeded successfully');
          }
        } catch (error) {
          console.error('Failed to seed initial budget:', error);
          setSeedError(
            `Your starter budget and paycheck schedules could not be created. ${errorText(error)}. Try again or set them up manually.`
          );
        } finally {
          setIsSeeding(false);
        }
      }
    }
    initializeBudget();
  }, [hasOnboarded, isCheckingLedger, maySeedBudget, startupError, seedAttempt]);

  const content = useMemo(() => {
    switch (currentView) {
      case 'Dashboard':
        return <DashboardPage onNavigate={navigate} />;
      case 'Recurring':
        return <RecurringPage />;
      case 'Accounts':
        return <AccountsPage onBrowseTransactions={browseTransactions} />;
      case 'Categories':
        return <CategoriesPage />;
      case 'Transactions':
        return (
          <TransactionsPage
            key={JSON.stringify(transactionFilter) || 'default'}
            initialFilter={transactionFilter}
          />
        );
      case 'Budgets':
        return (
          <BudgetPage
            onBrowseTransactions={browseTransactions}
            onRecurring={() => navigate('Recurring')}
          />
        );
      case 'Reports':
        return <ReportsPage />;
      case 'Settings':
        return <SettingsPage onRecurring={() => navigate('Recurring')} onPractice={onPractice} />;
      default:
        return <DashboardPage onNavigate={navigate} />;
    }
  }, [currentView, transactionFilter, browseTransactions, navigate, onPractice]);

  if (isCheckingLedger || startupError) {
    return (
      <ThemeProvider>
        <div className="flex min-h-screen items-center justify-center bg-background px-6 text-foreground">
          <div className="max-w-md text-center">
            {startupError ? (
              <>
                <p role="alert" className="mb-4 text-destructive">
                  {startupError}
                </p>
                <button
                  type="button"
                  className="rounded-md bg-primary px-4 py-2 text-primary-foreground"
                  onClick={() => {
                    setStartupError('');
                    setIsCheckingLedger(true);
                    setStartupAttempt((attempt) => attempt + 1);
                  }}
                >
                  Try again
                </button>
              </>
            ) : (
              <p role="status">Opening your budget...</p>
            )}
          </div>
        </div>
      </ThemeProvider>
    );
  }

  if (!hasOnboarded) {
    return (
      <ThemeProvider>
        <WelcomePage onGetStarted={() => setHasOnboarded(true)} onPractice={onPractice} />
      </ThemeProvider>
    );
  }

  if (isSeeding) {
    return (
      <ThemeProvider>
        <div className="flex min-h-screen items-center justify-center bg-background text-foreground">
          <div className="text-center">
            <h2 className="text-2xl font-semibold mb-2">Setting up your budget...</h2>
            <p className="text-muted-foreground">This will only take a moment.</p>
          </div>
        </div>
      </ThemeProvider>
    );
  }

  return (
    <ThemeProvider>
      <AppShell currentView={currentView} onNavigate={navigate}>
        {seedError && (
          <div
            role="alert"
            className="mx-6 mt-4 rounded border border-destructive p-3 text-sm text-destructive"
          >
            {seedError}{' '}
            <button
              type="button"
              className="underline"
              onClick={() => {
                setSeedError('');
                seedingStarted.current = false;
                setSeedAttempt((attempt) => attempt + 1);
              }}
            >
              Try again
            </button>
          </div>
        )}
        {content}
      </AppShell>
    </ThemeProvider>
  );
}

function FinstrelApp() {
  const [practice, setPractice] = useState<PracticeSession | null>(null);
  const [practiceRevision, setPracticeRevision] = useState(0);
  const [openingPractice, setOpeningPractice] = useState(false);
  const opening = useRef(false);
  const startPractice = useCallback(async () => {
    if (opening.current) return;
    opening.current = true;
    setOpeningPractice(true);
    let cached;
    try {
      cached = await GetBankFeedView();
    } catch {
      /* Manual practice remains usable. */
    }
    const next = createPracticeSession(cached);
    setPracticeSession(next);
    setPractice(next);
    opening.current = false;
    setOpeningPractice(false);
  }, []);
  if (practice)
    return (
      <ThemeProvider>
        <PracticePage
          key={practiceRevision}
          session={practice}
          onReset={() => {
            const reset = practice.reset();
            setPracticeSession(reset);
            setPractice(reset);
            setPracticeRevision((n) => n + 1);
          }}
          onExit={() => {
            setPracticeSession(null);
            setPractice(null);
          }}
        />
      </ThemeProvider>
    );
  return (
    <>
      <BudgetApp onPractice={() => void startPractice()} />
      {openingPractice && (
        <p
          role="status"
          className="fixed bottom-4 right-4 rounded border bg-background px-4 py-3 text-sm text-foreground shadow"
        >
          Opening practice household…
        </p>
      )}
    </>
  );
}

export default function App() {
  const [status, setStatus] = useState<'checking' | 'ready' | 'locked' | 'error'>('checking');
  const [passphrase, setPassphrase] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    GetHouseholdStatus()
      .then((result: string) => {
        if (active) setStatus(result === 'ready' || result === 'locked' ? result : 'error');
      })
      .catch(() => {
        if (active) setStatus('error');
      });
    return () => {
      active = false;
    };
  }, []);

  if (status === 'ready') return <FinstrelApp />;
  return (
    <ThemeProvider>
      <main className="flex min-h-screen items-center justify-center bg-background px-6 text-foreground">
        <div className="w-full max-w-sm">
          {status === 'checking' && (
            <p role="status" className="text-center">
              Opening your household...
            </p>
          )}
          {status === 'error' && (
            <p role="alert">
              Finstrel could not open your ledger or read your household settings. Check access and
              reopen Finstrel.
            </p>
          )}
          {status === 'locked' && (
            <form
              onSubmit={async (event) => {
                event.preventDefault();
                if (busy || !passphrase) return;
                setBusy(true);
                setError('');
                try {
                  await UnlockHousehold(passphrase);
                  setPassphrase('');
                  setStatus('ready');
                } catch {
                  setPassphrase('');
                  setError('Could not unlock the household. Check your passphrase and access.');
                } finally {
                  setBusy(false);
                }
              }}
            >
              <h1 className="mb-6 text-center text-2xl font-semibold">Unlock your household</h1>
              <label htmlFor="household-passphrase" className="mb-2 block text-sm">
                Household passphrase
              </label>
              <input
                id="household-passphrase"
                type="password"
                autoComplete="current-password"
                value={passphrase}
                onChange={(event) => setPassphrase(event.target.value)}
                className="w-full rounded-md border bg-background px-3 py-2"
              />
              {error && (
                <p role="alert" className="mt-3 text-sm text-destructive">
                  {error}
                </p>
              )}
              <button
                type="submit"
                disabled={busy || !passphrase}
                className="mt-5 w-full rounded-md bg-primary px-4 py-2 text-primary-foreground disabled:opacity-50"
              >
                {busy ? 'Unlocking...' : 'Unlock'}
              </button>
            </form>
          )}
        </div>
      </main>
    </ThemeProvider>
  );
}
