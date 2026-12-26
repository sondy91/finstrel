import {
  Car,
  Film,
  Home,
  MoonStar,
  Shield,
  ShoppingBag,
  Target,
  FileText,
  Sparkles,
  SunMedium,
  CreditCard,
  Info,
  ChevronDown,
  ChevronUp,
  Trash2,
  Pencil,
} from 'lucide-react';
import { useEffect, useState } from 'react';

import { useTheme } from '@/components/theme/ThemeProvider';
import { Button } from '@/components/ui/button';
import BrandMark from '@/components/BrandMark';
import BankConnectionsPanel from '@/components/BankConnectionsPanel';
import OnboardingBackdrop from '@/components/OnboardingBackdrop';
import {
  MOTION_PRESETS,
  ONBOARDING_MOTION_KEY,
  parseOnboardingMotion,
  type OnboardingMotion,
} from '@/lib/onboardingMotion';
import AddAccountForm from '@/components/AddAccountForm';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import BudgetDateFields from '@/components/BudgetDateFields';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { Steps } from '@/components/ui/steps';
import { saveOnboardingData, type OnboardingData } from '@/lib/onboarding';
import { dateKey } from '@/lib/planning';
import { GetAccounts, GetOnboardingDraft, SaveOnboardingDraft } from '@/wailsAdapter';

type WelcomePageProps = {
  onGetStarted: () => void;
  onPractice?: () => void;
};
const DRAFT_KEY = 'finstrel-onboarding-draft';
type PaycheckDraft = {
  name: string;
  amount: string;
  cadence: string;
  anchorDate: string;
  secondDay: string;
};
type OnboardingDraft = {
  step: number;
  withPartner: boolean | null;
  data: OnboardingData;
  amounts: Record<string, string>;
  start: string;
  end: string;
  cadence: string;
  paychecks: PaycheckDraft[];
};
function readDraft(raw?: string): OnboardingDraft | null {
  try {
    const value = JSON.parse(raw || localStorage.getItem(DRAFT_KEY) || 'null');
    if (
      !value ||
      !Number.isInteger(value.step) ||
      value.step < 1 ||
      value.step > (value.withPartner ? 11 : 10) ||
      !value.data ||
      !Array.isArray(value.data.goals) ||
      !Array.isArray(value.data.categories) ||
      !value.amounts ||
      typeof value.start !== 'string' ||
      typeof value.end !== 'string' ||
      typeof value.cadence !== 'string' ||
      !Array.isArray(value.paychecks)
    )
      return null;
    return value;
  } catch {
    return null;
  }
}
const LogoMark = () => <BrandMark className="mx-auto mb-6 h-32 w-32" />;

let pendingSave = Promise.resolve();

export default function WelcomePage(props: WelcomePageProps) {
  const [loaded, setLoaded] = useState(false);
  const [savedDraft, setSavedDraft] = useState<OnboardingDraft | null>(null);
  useEffect(() => {
    let active = true;
    pendingSave
      .then(() => GetOnboardingDraft())
      .then((raw) => {
        if (active) setSavedDraft(readDraft(raw));
      })
      .catch(() => {
        if (active) setSavedDraft(readDraft());
      })
      .finally(() => {
        if (active) setLoaded(true);
      });
    return () => {
      active = false;
    };
  }, []);
  if (!loaded) return <p role="status">Loading setup…</p>;
  return <WelcomeWizard {...props} savedDraft={savedDraft} />;
}

function WelcomeWizard({
  onGetStarted,
  onPractice,
  savedDraft,
}: WelcomePageProps & { savedDraft: OnboardingDraft | null }) {
  const [motion, setMotion] = useState<OnboardingMotion>(() => {
    try {
      return parseOnboardingMotion(localStorage.getItem(ONBOARDING_MOTION_KEY));
    } catch {
      return parseOnboardingMotion(null);
    }
  });
  const changeMotion = (value: string) => {
    const next = parseOnboardingMotion(value);
    setMotion(next);
    try {
      localStorage.setItem(ONBOARDING_MOTION_KEY, next);
    } catch {
      /* Keep the current selection. */
    }
  };
  const [manualAccountOpen, setManualAccountOpen] = useState(false);
  const [manualAccounts, setManualAccounts] = useState<
    {
      id: number;
      name: string;
      type: string;
      initialBalance: number;
      currentBalance: number;
      includeInCashFlow: boolean;
    }[]
  >([]);
  const [editingAccount, setEditingAccount] = useState<
    (typeof manualAccounts)[number] | undefined
  >();
  const [accountError, setAccountError] = useState('');
  const loadAccounts = () =>
    GetAccounts()
      .then((accounts) => {
        setManualAccounts(accounts || []);
        setAccountError('');
      })
      .catch(() => setAccountError('Could not load manual accounts.'));
  useEffect(() => {
    void loadAccounts();
  }, []);
  const { theme, setTheme, accentColor, setAccentColor } = useTheme();
  const [draft] = useState(savedDraft);
  const [currentStep, setCurrentStep] = useState(draft?.step ?? 1);
  const [withPartner, setWithPartner] = useState<boolean | null>(draft?.withPartner ?? null);
  const [onboardingData, setOnboardingData] = useState<OnboardingData>(
    draft?.data ?? {
      accentColor,
      themeMode: theme,
      goals: [],
      categories: [],
      defaultAmounts: {},
    }
  );
  // Keep amount entry as text so a controlled number input can be cleared
  // before it is normalized to a safe value on completion.
  const [defaultAmountDrafts, setDefaultAmountDrafts] = useState<Record<string, string>>(
    draft?.amounts ?? {}
  );
  const [budgetStart, setBudgetStart] = useState(() => {
    if (draft) return draft.start;
    const now = new Date();
    return dateKey(new Date(now.getFullYear(), now.getMonth(), 1));
  });
  const [budgetEnd, setBudgetEnd] = useState(() => {
    if (draft) return draft.end;
    const now = new Date();
    return dateKey(new Date(now.getFullYear(), now.getMonth() + 1, 0));
  });
  const [budgetCadence, setBudgetCadence] = useState(draft?.cadence ?? 'monthly');
  const [paychecks, setPaychecks] = useState<
    { name: string; amount: string; cadence: string; anchorDate: string; secondDay: string }[]
  >(draft?.paychecks ?? []);
  const [expandedPaycheck, setExpandedPaycheck] = useState<number | null>(null);
  const [isFinishing, setIsFinishing] = useState(false);

  useEffect(() => {
    try {
      const serialized = JSON.stringify({
        step: currentStep,
        withPartner,
        data: onboardingData,
        amounts: defaultAmountDrafts,
        start: budgetStart,
        end: budgetEnd,
        cadence: budgetCadence,
        paychecks,
      });
      localStorage.setItem(DRAFT_KEY, serialized);
      pendingSave = pendingSave.catch(() => {}).then(() => SaveOnboardingDraft(serialized));
      void pendingSave.catch((error) => console.error('Failed to save onboarding draft:', error));
    } catch (error) {
      console.error('Failed to save onboarding draft:', error);
    }
  }, [
    currentStep,
    withPartner,
    onboardingData,
    defaultAmountDrafts,
    budgetStart,
    budgetEnd,
    budgetCadence,
    paychecks,
  ]);

  const goalOptions = [
    { id: 'debt', label: 'Pay off debt', Icon: CreditCard },
    { id: 'emergency', label: 'Build an emergency fund', Icon: Shield },
    { id: 'savings', label: 'Save for a goal', Icon: Target },
    { id: 'budget', label: 'Create a budget', Icon: FileText },
    { id: 'other', label: 'Something else', Icon: Sparkles },
  ];

  const toggleGoal = (goalId: string) => {
    setOnboardingData((prev) => ({
      ...prev,
      goals: prev.goals.includes(goalId)
        ? prev.goals.filter((g) => g !== goalId)
        : [...prev.goals, goalId],
    }));
  };

  const starterCategories = [
    { id: 'groceries', label: 'Groceries', Icon: ShoppingBag },
    { id: 'rent', label: 'Rent/Mortgage', Icon: Home },
    { id: 'utilities', label: 'Utilities', Icon: Sparkles },
    { id: 'transportation', label: 'Transportation', Icon: Car },
    { id: 'entertainment', label: 'Entertainment', Icon: Film },
    { id: 'savings', label: 'Savings', Icon: Target },
  ];

  const toggleCategory = (categoryId: string) => {
    setOnboardingData((prev) => ({
      ...prev,
      categories: prev.categories.includes(categoryId)
        ? prev.categories.filter((c) => c !== categoryId)
        : [...prev.categories, categoryId],
      defaultAmounts: prev.categories.includes(categoryId)
        ? Object.fromEntries(
            Object.entries(prev.defaultAmounts).filter(([id]) => id !== categoryId)
          )
        : { ...prev.defaultAmounts, [categoryId]: 0 },
    }));
    setDefaultAmountDrafts((prev) => {
      if (onboardingData.categories.includes(categoryId)) {
        const { [categoryId]: _removed, ...remaining } = prev;
        return remaining;
      }
      return { ...prev, [categoryId]: '' };
    });
  };

  const labels = [
    'Welcome',
    'Customize',
    'Goals',
    'About you',
    ...(withPartner ? ['Partner'] : []),
    'Categories',
    'Budget period',
    'Amounts',
    'Paychecks',
    'Connect accounts',
  ];
  const steps = labels.map((label, index) => ({ id: index + 1, label }));
  const step = labels[currentStep - 1];

  const canProceed = () => {
    if (step === 'Goals' && onboardingData.goals.length === 0) {
      return false;
    }
    if (step === 'Categories' && onboardingData.categories.length === 0) {
      return false;
    }
    if (step === 'About you' && withPartner === null) return false;
    if (step === 'Budget period' && (!budgetStart || !budgetEnd || budgetEnd <= budgetStart))
      return false;
    if (
      step === 'Paychecks' &&
      paychecks.some(
        (paycheck) =>
          !paycheck.name.trim() ||
          paycheck.amount === '' ||
          !Number.isFinite(Number(paycheck.amount)) ||
          Number(paycheck.amount) < 0 ||
          !paycheck.anchorDate ||
          (paycheck.cadence === 'semimonthly' &&
            (!Number.isInteger(Number(paycheck.secondDay)) ||
              Number(paycheck.secondDay) <= Number(paycheck.anchorDate.slice(8, 10)) ||
              Number(paycheck.secondDay) > 31))
      )
    )
      return false;
    return true;
  };

  const handleNext = async () => {
    if (isFinishing || !canProceed()) {
      return;
    }
    if (currentStep < steps.length) {
      setCurrentStep((prev) => prev + 1);
    } else {
      // Save onboarding data before completing
      const completedData: OnboardingData = {
        ...onboardingData,
        budgetStartDate: budgetStart,
        budgetEndDate: budgetEnd,
        paychecks: paychecks.map((paycheck) => ({
          ...paycheck,
          name: paycheck.name.trim(),
          amount: Number(paycheck.amount),
          secondDay: paycheck.cadence === 'semimonthly' ? Number(paycheck.secondDay) : 0,
        })),
        defaultAmounts: Object.fromEntries(
          onboardingData.categories.map((categoryId) => {
            const amount = Number(defaultAmountDrafts[categoryId]);
            return [categoryId, Number.isFinite(amount) && amount >= 0 ? amount : 0];
          })
        ),
      };
      setIsFinishing(true);
      try {
        // Finish queued draft writes before starter creation begins. The native
        // starter transaction clears its draft atomically after setup succeeds.
        await pendingSave.catch(() => {});
        saveOnboardingData(completedData);
        localStorage.removeItem(DRAFT_KEY);
        onGetStarted();
      } finally {
        setIsFinishing(false);
      }
    }
  };

  const handleBack = () => {
    if (isFinishing) return;
    if (currentStep > 1) {
      setCurrentStep((prev) => prev - 1);
    }
  };

  return (
    <div className="relative isolate min-h-screen bg-background text-foreground">
      {motion !== 'off' && <OnboardingBackdrop look={motion} theme={theme} accent={accentColor} />}
      <div className="relative z-10 mx-auto flex min-h-screen w-full max-w-5xl flex-col px-6 py-10">
        {/* <header className="flex items-center justify-between">
          <span className="text-lg font-semibold tracking-wide text-muted-foreground">Finstrel</span>
        </header> */}
        <main className="flex flex-1 items-center justify-center">
          <Card
            className={`w-full ${step === 'Paychecks' && paychecks.length > 3 ? 'max-w-4xl' : 'max-w-2xl'} border-border/70 bg-card/80 backdrop-blur`}
          >
            <CardHeader className="space-y-4 text-center">
              <LogoMark />
              {step === 'Welcome' && (
                <div className="space-y-3">
                  <h1 className="text-3xl font-semibold tracking-tight">Welcome to Finstrel</h1>
                  <p className="text-base text-muted-foreground">
                    Plan budgets and track envelopes on your device. Optional bank imports use
                    Plaid.
                  </p>
                </div>
              )}
              {step === 'Customize' && (
                <div className="space-y-3">
                  <h1 className="text-3xl font-semibold tracking-tight">
                    Customize your experience
                  </h1>
                  <p className="text-base text-muted-foreground">
                    Choose an accent color and theme mode that suits your style.
                  </p>
                </div>
              )}
              {step === 'Goals' && (
                <div className="space-y-3">
                  <h1 className="text-3xl font-semibold tracking-tight">What are your goals?</h1>
                  <p className="text-base text-muted-foreground">
                    Select all that apply to personalize your experience.
                  </p>
                </div>
              )}
              {step === 'About you' && (
                <div className="space-y-3">
                  <h1 className="text-3xl font-semibold tracking-tight">Tell us about yourself</h1>
                  <p className="text-base text-muted-foreground">Let's set up your household.</p>
                </div>
              )}
              {step === 'Partner' && (
                <div className="space-y-3">
                  <h1 className="text-3xl font-semibold tracking-tight">Plan together</h1>
                  <p className="text-base text-muted-foreground">
                    Your household can use Finstrel together on this device.
                  </p>
                </div>
              )}
              {step === 'Connect accounts' && (
                <div className="space-y-3">
                  <h1 className="text-3xl font-semibold tracking-tight">Add an account</h1>
                  <p className="text-base text-muted-foreground">
                    Connect a bank or add an account manually. You can also do this later.
                  </p>
                </div>
              )}
              {step === 'Categories' && (
                <div className="space-y-3">
                  <h1 className="text-3xl font-semibold tracking-tight">
                    Choose starter categories
                  </h1>
                  <p className="text-base text-muted-foreground">
                    Select categories to help build your first budget.
                  </p>
                </div>
              )}
              {step === 'Amounts' && (
                <div className="space-y-3">
                  <h1 className="text-3xl font-semibold tracking-tight">Set your usual amounts</h1>
                  <p className="text-base text-muted-foreground">
                    Enter the amount for each category for your selected budget period. These
                    defaults will also be used for future budgets.
                  </p>
                </div>
              )}
              {step === 'Budget period' && (
                <h1 className="text-3xl font-semibold tracking-tight">
                  Set your first budget period
                </h1>
              )}
              {step === 'Paychecks' && (
                <div className="space-y-3">
                  <h1 className="text-3xl font-semibold tracking-tight">Add paychecks</h1>
                  <p className="text-sm text-muted-foreground">
                    Optional. Each paycheck can have its own schedule.
                  </p>
                </div>
              )}
            </CardHeader>
            <CardContent className="flex flex-col min-h-[420px]">
              <div className="flex-1 flex flex-col items-center justify-center">
                {step === 'Welcome' && (
                  <div className="text-center">
                    <p className="mb-4 max-w-sm text-sm text-muted-foreground">
                      See how a two-week budget works before entering your own numbers.
                    </p>
                    {onPractice && (
                      <Button variant="outline" onClick={onPractice}>
                        Try a practice household
                      </Button>
                    )}
                  </div>
                )}
                {step === 'Customize' && (
                  <div className="w-full">
                    <div className="space-y-3">
                      <label className="block text-sm text-center font-medium">Accent color</label>
                      <div className="flex gap-3 justify-center">
                        {['indigo', 'blue', 'green', 'purple', 'pink', 'gold'].map((color) => (
                          <button
                            key={color}
                            onClick={() => {
                              setOnboardingData({ ...onboardingData, accentColor: color });
                              setAccentColor(color);
                            }}
                            className={`h-10 w-10 rounded-full transition-all ${
                              onboardingData.accentColor === color
                                ? 'ring-2 ring-offset-2 ring-primary scale-110'
                                : 'hover:scale-105'
                            }`}
                            style={{
                              backgroundColor:
                                color === 'indigo'
                                  ? '#6366f1'
                                  : color === 'blue'
                                    ? '#3b82f6'
                                    : color === 'green'
                                      ? '#10b981'
                                      : color === 'purple'
                                        ? '#a855f7'
                                        : color === 'pink'
                                          ? '#ec4899'
                                          : '#a88656',
                            }}
                            aria-label={`Select ${color} accent`}
                          />
                        ))}
                      </div>
                    </div>
                    <div className="space-y-3 mt-6">
                      <label className="block text-sm text-center font-medium">Theme mode</label>
                      <div className="flex gap-3 justify-center">
                        <Button
                          variant={onboardingData.themeMode === 'light' ? 'default' : 'outline'}
                          onClick={() => {
                            setOnboardingData({ ...onboardingData, themeMode: 'light' });
                            setTheme('light');
                          }}
                          className="min-w-[120px]"
                        >
                          <SunMedium className="mr-2 h-4 w-4" />
                          Light
                        </Button>
                        <Button
                          variant={onboardingData.themeMode === 'dark' ? 'default' : 'outline'}
                          onClick={() => {
                            setOnboardingData({ ...onboardingData, themeMode: 'dark' });
                            setTheme('dark');
                          }}
                          className="min-w-[120px]"
                        >
                          <MoonStar className="mr-2 h-4 w-4" />
                          Dark
                        </Button>
                      </div>
                    </div>
                    <div className="mx-auto mt-6 max-w-60 space-y-2 text-center">
                      <Label htmlFor="onboarding-background">Background style</Label>
                      <Select
                        id="onboarding-background"
                        value={motion}
                        onChange={(e) => changeMotion(e.target.value)}
                      >
                        {MOTION_PRESETS.map(({ id, label }) => (
                          <option key={id} value={id}>
                            {label}
                          </option>
                        ))}
                      </Select>
                      <p className="text-xs text-muted-foreground">
                        Onboarding only. Respects your system motion preference.
                      </p>
                    </div>
                  </div>
                )}
                {step === 'Goals' && (
                  <div className="w-full max-w-md">
                    <div className="grid grid-cols-1 gap-3">
                      {goalOptions.map((goal) => {
                        const isSelected = onboardingData.goals.includes(goal.id);
                        const IconComponent = goal.Icon;
                        return (
                          <button
                            key={goal.id}
                            onClick={() => toggleGoal(goal.id)}
                            className={`flex items-center gap-3 rounded-lg border-2 p-4 text-left transition-colors min-h-[60px] ${
                              isSelected
                                ? 'border-primary bg-primary/10 shadow-sm'
                                : 'border-border hover:border-primary/50 hover:bg-accent/50'
                            }`}
                            aria-label={`Select goal: ${goal.label}`}
                          >
                            <IconComponent className="h-5 w-5 flex-shrink-0 text-muted-foreground" />
                            <span className="flex-1 font-medium">{goal.label}</span>
                            <span className="w-5 h-5 flex-shrink-0 flex items-center justify-center">
                              {isSelected && <span className="text-primary text-xl">✓</span>}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
                {step === 'About you' && (
                  <fieldset className="w-full max-w-md space-y-4">
                    <legend className="mb-4 text-center font-medium">
                      Do you manage your finances with a partner?
                    </legend>
                    <div className="grid grid-cols-2 gap-3">
                      {[true, false].map((value) => (
                        <button
                          key={String(value)}
                          type="button"
                          aria-pressed={withPartner === value}
                          onClick={() => setWithPartner(value)}
                          className={`rounded-lg border-2 p-4 font-medium ${withPartner === value ? 'border-primary bg-primary/10' : 'border-border hover:border-primary/50'}`}
                        >
                          {value ? 'Yes' : 'No'}
                        </button>
                      ))}
                    </div>
                  </fieldset>
                )}
                {step === 'Partner' && (
                  <div className="max-w-md rounded-lg border bg-muted/30 p-5 text-sm text-muted-foreground">
                    <p className="font-medium text-foreground">
                      Email invitations aren't available yet
                    </p>
                    <p className="mt-2">
                      Finstrel keeps your household on this device. You can continue setting up your
                      budget together.
                    </p>
                  </div>
                )}
                {step === 'Connect accounts' && (
                  <div className="w-full">
                    <BankConnectionsPanel centerControls />
                    <div className="text-center">
                      <Button
                        variant="link"
                        type="button"
                        onClick={() => {
                          setEditingAccount(undefined);
                          setManualAccountOpen(true);
                        }}
                      >
                        Add an account manually
                      </Button>
                      {accountError && (
                        <p role="alert" className="text-sm text-destructive">
                          {accountError}
                        </p>
                      )}
                      {manualAccounts.length > 0 && (
                        <ul className="mx-auto mt-3 max-w-md divide-y rounded-lg border text-left">
                          {manualAccounts.map((account) => (
                            <li
                              key={account.id}
                              className="flex items-center justify-between gap-3 p-3"
                            >
                              <div>
                                <p className="font-medium">{account.name}</p>
                                <p className="text-sm text-muted-foreground">
                                  {account.type} ·{' '}
                                  {account.currentBalance.toLocaleString(undefined, {
                                    style: 'currency',
                                    currency: 'USD',
                                  })}
                                </p>
                              </div>
                              <Button
                                variant="ghost"
                                size="icon"
                                aria-label={`Edit ${account.name}`}
                                title="Edit account"
                                onClick={() => {
                                  setEditingAccount(account);
                                  setManualAccountOpen(true);
                                }}
                              >
                                <Pencil className="size-4" />
                              </Button>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                    <Dialog open={manualAccountOpen} onOpenChange={setManualAccountOpen}>
                      <DialogContent>
                        <DialogHeader>
                          <DialogTitle>
                            {editingAccount ? 'Edit manual account' : 'Add a manual account'}
                          </DialogTitle>
                          <DialogDescription>
                            Save an account and its current balance to your ledger.
                          </DialogDescription>
                        </DialogHeader>
                        <AddAccountForm
                          key={editingAccount?.id ?? 'new'}
                          account={editingAccount}
                          onAccountAdded={() => {
                            setManualAccountOpen(false);
                            void loadAccounts();
                          }}
                        />
                      </DialogContent>
                    </Dialog>
                  </div>
                )}
                {step === 'Budget period' && (
                  <div className="w-full max-w-md">
                    <BudgetDateFields
                      prefix="onboarding"
                      start={budgetStart}
                      end={budgetEnd}
                      onStart={setBudgetStart}
                      onEnd={setBudgetEnd}
                      cadence={budgetCadence}
                      onCadenceChange={setBudgetCadence}
                      showHint={false}
                    />
                  </div>
                )}
                {step === 'Paychecks' && (
                  <div className="w-full space-y-4">
                    <div
                      className={
                        paychecks.length > 3
                          ? 'grid gap-3 sm:grid-cols-2'
                          : 'mx-auto grid max-w-md gap-3'
                      }
                    >
                      {paychecks.map((paycheck, index) => {
                        const update = (field: string, value: string) =>
                          setPaychecks((current) =>
                            current.map((item, i) =>
                              i === index ? { ...item, [field]: value } : item
                            )
                          );
                        return (
                          <section
                            key={index}
                            aria-label={`Paycheck ${index + 1}`}
                            className={`space-y-3 rounded-lg border p-4 ${expandedPaycheck === index && paychecks.length > 3 ? 'sm:col-span-2' : ''}`}
                          >
                            <div className="flex items-center justify-between">
                              <button
                                type="button"
                                className="min-w-0 flex-1 text-left font-semibold"
                                aria-expanded={expandedPaycheck === index}
                                onClick={() =>
                                  setExpandedPaycheck(expandedPaycheck === index ? null : index)
                                }
                              >
                                {paycheck.name || `Paycheck ${index + 1}`}
                                {expandedPaycheck === index ? (
                                  <ChevronUp
                                    aria-hidden="true"
                                    className="ml-2 inline-block size-4"
                                  />
                                ) : (
                                  <ChevronDown
                                    aria-hidden="true"
                                    className="ml-2 inline-block size-4"
                                  />
                                )}
                              </button>
                              <Button
                                variant="ghost"
                                size="icon"
                                onClick={() => {
                                  setPaychecks((current) => current.filter((_, i) => i !== index));
                                  setExpandedPaycheck((current) =>
                                    current === null || current === index
                                      ? null
                                      : current > index
                                        ? current - 1
                                        : current
                                  );
                                }}
                                aria-label={`Remove paycheck ${index + 1}`}
                                title="Remove paycheck"
                              >
                                <Trash2 aria-hidden="true" className="size-4" />
                              </Button>
                            </div>
                            {expandedPaycheck === index && (
                              <>
                                <div>
                                  <Label htmlFor={`pay-name-${index}`}>Name</Label>
                                  <Input
                                    id={`pay-name-${index}`}
                                    value={paycheck.name}
                                    onChange={(event) => update('name', event.target.value)}
                                  />
                                </div>
                                <div className="grid grid-cols-2 gap-3">
                                  <div>
                                    <Label htmlFor={`pay-amount-${index}`}>Amount</Label>
                                    <Input
                                      id={`pay-amount-${index}`}
                                      type="number"
                                      min="0"
                                      step="0.01"
                                      value={paycheck.amount}
                                      onChange={(event) => update('amount', event.target.value)}
                                    />
                                  </div>
                                  <div>
                                    <Label htmlFor={`pay-date-${index}`}>Last or next payday</Label>
                                    <Input
                                      id={`pay-date-${index}`}
                                      type="date"
                                      value={paycheck.anchorDate}
                                      onChange={(event) => update('anchorDate', event.target.value)}
                                    />
                                  </div>
                                </div>
                                <div>
                                  <Label htmlFor={`pay-frequency-${index}`}>Frequency</Label>
                                  <Select
                                    id={`pay-frequency-${index}`}
                                    value={paycheck.cadence}
                                    onChange={(event) => update('cadence', event.target.value)}
                                  >
                                    <option value="weekly">Weekly</option>
                                    <option value="biweekly">Every 2 weeks</option>
                                    <option value="threeweekly">Every 3 weeks</option>
                                    <option value="semimonthly">Twice monthly</option>
                                    <option value="monthly">Monthly</option>
                                  </Select>
                                </div>
                                {paycheck.cadence === 'semimonthly' && (
                                  <div>
                                    <Label htmlFor={`pay-second-${index}`}>
                                      Second day of month
                                    </Label>
                                    <Input
                                      id={`pay-second-${index}`}
                                      type="number"
                                      min="1"
                                      max="31"
                                      step="1"
                                      value={paycheck.secondDay}
                                      onChange={(event) => update('secondDay', event.target.value)}
                                    />
                                    <p className="mt-1 text-xs text-muted-foreground">
                                      Choose the earlier monthly payday above.
                                    </p>
                                  </div>
                                )}
                              </>
                            )}
                          </section>
                        );
                      })}
                    </div>
                    <Button
                      variant="outline"
                      className="mx-auto flex"
                      onClick={() => {
                        setExpandedPaycheck(paychecks.length);
                        setPaychecks((current) => [
                          ...current,
                          {
                            name: '',
                            amount: '',
                            cadence: 'biweekly',
                            anchorDate: '',
                            secondDay: '',
                          },
                        ]);
                      }}
                    >
                      Add a paycheck
                    </Button>
                  </div>
                )}
                {step === 'Categories' && (
                  <div className="w-full max-w-md">
                    <div className="grid grid-cols-2 gap-3">
                      {starterCategories.map((category) => {
                        const isSelected = onboardingData.categories.includes(category.id);
                        const IconComponent = category.Icon;
                        return (
                          <button
                            key={category.id}
                            onClick={() => toggleCategory(category.id)}
                            className={`flex flex-col items-center gap-2 rounded-lg border-2 p-4 text-center transition-colors h-[100px] ${
                              isSelected
                                ? 'border-primary bg-primary/10 shadow-sm'
                                : 'border-border hover:border-primary/50 hover:bg-accent/50'
                            }`}
                            aria-label={`Select category: ${category.label}`}
                          >
                            <div className="flex-1 flex flex-col items-center justify-center gap-2">
                              <IconComponent className="h-6 w-6 flex-shrink-0 text-muted-foreground" />
                              <span className="text-sm font-medium leading-tight">
                                {category.label}
                              </span>
                            </div>
                            <span className="h-5 flex items-center justify-center">
                              {isSelected && <span className="text-primary text-lg">✓</span>}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
                {step === 'Amounts' && (
                  <div className="w-full max-w-md space-y-3">
                    {onboardingData.categories.map((categoryId) => {
                      const category = starterCategories.find((item) => item.id === categoryId);
                      return (
                        <label
                          key={categoryId}
                          className="flex items-center justify-between gap-4 rounded-lg border p-3"
                        >
                          <span className="font-medium">{category?.label || categoryId}</span>
                          <div className="flex items-center gap-2">
                            <span className="text-sm text-muted-foreground">$</span>
                            <Input
                              className="w-28"
                              type="number"
                              min="0"
                              step="0.01"
                              placeholder="0"
                              value={defaultAmountDrafts[categoryId] ?? ''}
                              onChange={(e) =>
                                setDefaultAmountDrafts((prev) => ({
                                  ...prev,
                                  [categoryId]: e.target.value,
                                }))
                              }
                            />
                          </div>
                        </label>
                      );
                    })}
                    <p className="flex items-center justify-center gap-2 pt-2 text-center text-xs text-muted-foreground">
                      <Info aria-hidden="true" className="h-4 w-4 shrink-0" />
                      Leave an amount blank to use $0.
                    </p>
                  </div>
                )}
              </div>
              <div className="mt-auto pt-6 space-y-4">
                <div className="flex gap-3 justify-center">
                  {step === 'Welcome' && (
                    <Button size="lg" className="min-w-[200px]" onClick={handleNext}>
                      Get started
                    </Button>
                  )}
                  {currentStep > 1 && (
                    <>
                      <Button variant="outline" onClick={handleBack}>
                        Back
                      </Button>
                      <Button
                        onClick={handleNext}
                        className="min-w-[120px]"
                        disabled={isFinishing || !canProceed()}
                      >
                        {isFinishing
                          ? 'Saving setup…'
                          : currentStep === steps.length
                            ? 'Finish setup'
                            : 'Continue'}
                      </Button>
                    </>
                  )}
                </div>
                <div className="text-center text-xs text-muted-foreground">
                  Step {currentStep} of {steps.length} · {step}
                </div>
                <div className="flex justify-center">
                  <Steps steps={steps} current={currentStep} />
                </div>
              </div>
            </CardContent>
          </Card>
        </main>
        <footer className="mt-10 flex justify-center text-xs text-muted-foreground">
          <span>Local budgets • Optional bank imports • Privacy-first</span>
        </footer>
      </div>
    </div>
  );
}
