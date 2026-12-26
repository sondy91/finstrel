import type { BankFeedView } from '@/components/BankConnectionsPanel';
import { dateKey } from './planning';
import type { CategoryGroup } from './budgetFunding';

type Period = { id: number; name: string; startDate: string; endDate: string; status: string };
type Category = {
  id: number;
  name: string;
  type: string;
  defaultAmount: number;
  parentCategoryId: number | null;
};
type Allocation = {
  id: number;
  budgetPeriodId: number;
  categoryId: number;
  allocatedAmount: number;
};
type Transaction = {
  id: number;
  date: string;
  amount: number;
  type: string;
  description: string;
  categoryId: number;
  accountId: number;
  notes: string;
  status: string;
};
export interface PracticeSession {
  hasPlaidData: boolean;
  reset: () => PracticeSession;
  call: (name: string, args: any[]) => Promise<any>;
}
const copy = <T>(value: T): T => JSON.parse(JSON.stringify(value));

// The adapter checks this before either native bridge. No unsupported practice
// action may fall through to the real ledger or a bank connection.
let session: PracticeSession | null = null;
export const getPracticeSession = () => session;
export const setPracticeSession = (next: PracticeSession | null) => {
  session = next;
};

// Shift calendar days in UTC arithmetic so DST cannot shorten or lengthen
// the preserved gaps. Keep timestamp suffixes and missing/sentinel dates intact.
const dayNumber = (value: string): number | null => {
  const key = value.slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(key) || key.startsWith('0001-')) return null;
  const date = new Date(`${key}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === key
    ? date.getTime() / 86400000
    : null;
};
function shiftTimeline(records: { date: string }[], target: string) {
  const days = records
    .map((record) => dayNumber(record.date))
    .filter((day): day is number => day !== null);
  if (!days.length) return;
  const offset = dayNumber(target)! - Math.max(...days);
  records.forEach((record) => {
    const day = dayNumber(record.date);
    if (day !== null)
      record.date =
        new Date((day + offset) * 86400000).toISOString().slice(0, 10) + record.date.slice(10);
  });
}

export function createPracticeSession(cached?: BankFeedView, now = new Date()): PracticeSession {
  const day = (offset: number) => {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12);
    d.setDate(d.getDate() + offset);
    return dateKey(d);
  };
  // Only simulated Plaid snapshots can enter the practice household. A real
  // connection is neither copied, updated, nor needed to run this workflow.
  const feeds: BankFeedView =
    cached?.environment === 'sandbox'
      ? copy({
          ...cached,
          pendingSession: '',
          archivedItems: [],
          items: (cached.items || []).map((item) => ({
            ...item,
            accounts: item.accounts || [],
            transactions: item.transactions || [],
            liabilities: item.liabilities || [],
            holdings: item.holdings || [],
            investmentTransactions: item.investmentTransactions || [],
          })),
        })
      : { configured: false, environment: 'sandbox', items: [] };
  const hasPlaidData = feeds.items.length > 0;
  feeds.items.forEach((item) =>
    item.transactions.forEach((transaction) => {
      transaction.budgetCategoryId = 0;
      transaction.excludeFromBudget = false;
    })
  );
  shiftTimeline(
    feeds.items.flatMap((item) => item.transactions),
    day(-1)
  );
  shiftTimeline(
    feeds.items.flatMap((item) => item.investmentTransactions),
    day(-1)
  );
  feeds.items.forEach((item) =>
    item.liabilities.forEach((liability) => {
      if (dayNumber(liability.nextPaymentDate) !== null)
        liability.nextPaymentDate = day(7) + liability.nextPaymentDate.slice(10);
    })
  );
  feeds.items.push({
    id: 'practice-example-bank',
    institution: 'Example bank',
    status: 'connected',
    lastImported: '',
    notice: '',
    accounts: [
      {
        id: 'practice-example-checking',
        name: 'Example checking',
        mask: '1234',
        type: 'depository',
        subtype: 'checking',
        currency: 'USD',
        current: null,
        available: null,
        limit: null,
      },
    ],
    transactions: [
      {
        id: 'practice-example-groceries',
        accountId: 'practice-example-checking',
        date: day(-5),
        description: 'Example grocery purchase',
        currency: 'USD',
        category: 'FOOD_AND_DRINK_GROCERIES',
        amount: -35,
        pending: false,
        budgetCategoryId: 1,
      },
      {
        id: 'practice-example-dinner',
        accountId: 'practice-example-checking',
        date: day(-3),
        description: 'Example dinner',
        currency: 'USD',
        category: 'FOOD_AND_DRINK_RESTAURANT',
        amount: -24,
        pending: false,
        budgetCategoryId: 0,
      },
    ],
    liabilities: [],
    holdings: [],
    investmentTransactions: [],
  });
  let nextId = 100;
  const categories: Category[] = [
    { id: 1, name: 'Groceries', type: 'Expense', defaultAmount: 350, parentCategoryId: null },
    {
      id: 2,
      name: 'Bills and payment plans',
      type: 'Expense',
      defaultAmount: 600,
      parentCategoryId: null,
    },
    { id: 3, name: 'Eating out', type: 'Expense', defaultAmount: 100, parentCategoryId: null },
    { id: 4, name: 'Household pay', type: 'Income', defaultAmount: 2800, parentCategoryId: null },
  ];
  const periods: Period[] = [
    { id: 1, name: 'Previous two weeks', startDate: day(-14), endDate: day(-1), status: 'Open' },
  ];
  const handoffs: { sourceId: number; targetId: number; amounts: Record<number, number> }[] = [];
  const allocations: Allocation[] = categories.map((c) => ({
    id: nextId++,
    budgetPeriodId: 1,
    categoryId: c.id,
    allocatedAmount: c.defaultAmount,
  }));
  const transactions: Transaction[] = [
    {
      id: 4,
      date: day(-5),
      amount: -35,
      type: 'Expense',
      description: 'Example duplicate grocery entry',
      categoryId: 1,
      accountId: 1,
      notes: 'Example duplicate',
      status: 'Cleared',
    },
    {
      id: 1,
      date: day(-10),
      amount: -86,
      type: 'Expense',
      description: 'Practice grocery shop',
      categoryId: 1,
      accountId: 1,
      notes: 'Fictional manual entry',
      status: 'Cleared',
    },
    {
      id: 2,
      date: day(-7),
      amount: -42,
      type: 'Expense',
      description: 'Practice dinner',
      categoryId: 3,
      accountId: 1,
      notes: 'Fictional manual entry',
      status: 'Cleared',
    },
    {
      id: 3,
      date: day(-6),
      amount: -120,
      type: 'Expense',
      description: 'Practice utility bill',
      categoryId: 2,
      accountId: 1,
      notes: 'Fictional manual entry',
      status: 'Cleared',
    },
  ];
  const period = (id: number) => {
    const p = periods.find((p) => p.id === id);
    if (!p) throw new Error('Practice budget not found.');
    return p;
  };
  const populate = (id: number) => {
    period(id);
    categories.forEach((c) => {
      if (!allocations.some((a) => a.budgetPeriodId === id && a.categoryId === c.id))
        allocations.push({
          id: nextId++,
          budgetPeriodId: id,
          categoryId: c.id,
          allocatedAmount: c.defaultAmount,
        });
    });
  };
  const addPeriod = (name: string, startDate: string, endDate: string, status = 'Open') => {
    if (!name.trim() || !startDate || endDate <= startDate)
      throw new Error('Enter a name and an end date after the start date.');
    const p = { id: nextId++, name, startDate, endDate, status };
    periods.push(p);
    populate(p.id);
    return p;
  };
  const review = (id: number) => {
    const p = period(id);
    const inside = (date: string) =>
      date.slice(0, 10) >= p.startDate.slice(0, 10) && date.slice(0, 10) <= p.endDate.slice(0, 10);
    const manual = transactions.filter((t) => inside(t.date));
    const imported = feeds.items.flatMap((item) =>
      item.transactions
        .filter((t) => inside(t.date))
        .map((t) => ({ ...t, institution: item.institution }))
    );
    const spentByCategory: Record<number, number> = {};
    const incomeByCategory: Record<number, number> = {};
    for (const t of manual)
      if (t.type === 'Expense')
        spentByCategory[t.categoryId] = (spentByCategory[t.categoryId] || 0) + Math.abs(t.amount);
    for (const t of manual)
      if (t.type === 'Income')
        incomeByCategory[t.categoryId] = (incomeByCategory[t.categoryId] || 0) + Math.abs(t.amount);
    for (const t of imported)
      if (
        !t.excludeFromBudget &&
        t.budgetCategoryId &&
        t.currency === 'USD' &&
        categories.some((c) => c.id === t.budgetCategoryId && c.type === 'Expense')
      )
        spentByCategory[t.budgetCategoryId] = (spentByCategory[t.budgetCategoryId] || 0) - t.amount;
    for (const t of imported)
      if (
        !t.excludeFromBudget &&
        t.budgetCategoryId &&
        t.currency === 'USD' &&
        categories.some((c) => c.id === t.budgetCategoryId && c.type === 'Income')
      )
        incomeByCategory[t.budgetCategoryId] =
          (incomeByCategory[t.budgetCategoryId] || 0) + t.amount;
    return {
      manualCount: manual.length,
      manualPending: manual.filter((t) => t.status === 'Pending').length,
      spentByCategory,
      incomeByCategory,
      uncategorizedCount: imported.filter((t) => !t.budgetCategoryId && !t.excludeFromBudget)
        .length,
      unsupportedCurrencyCount: imported.filter((t) => t.currency !== 'USD' && !t.excludeFromBudget)
        .length,
      manualExpenses: manual
        .filter((t) => t.type === 'Expense')
        .reduce((sum, t) => sum + Math.abs(t.amount), 0),
      plannedExpenses: allocations
        .filter(
          (a) =>
            a.budgetPeriodId === id &&
            categories.find((c) => c.id === a.categoryId)?.type === 'Expense'
        )
        .reduce((sum, a) => sum + a.allocatedAmount, 0),
      importedCount: imported.length,
      importedPending: imported.filter((t) => t.pending).length,
      importedExpensesUSD: imported
        .filter((t) => t.currency === 'USD' && t.amount < 0)
        .reduce((sum, t) => sum - t.amount, 0),
      imported,
      environment: 'sandbox',
      bankNotice:
        'Practice manual entries are fictional. Plaid test dates are shifted for practice.',
    };
  };
  const carryBalances = (id: number) => {
    const reviewed = review(id);
    if (reviewed.uncategorizedCount || reviewed.unsupportedCurrencyCount)
      throw new Error(
        'Categorize or exclude unbudgeted bank transactions before carrying balances.'
      );
    return Object.fromEntries(
      categories
        .filter((c) => c.type === 'Expense')
        .map((c) => {
          const allocation = allocations.find(
            (a) => a.budgetPeriodId === id && a.categoryId === c.id
          );
          return [
            c.id,
            Math.round(
              ((allocation?.allocatedAmount || 0) - (reviewed.spentByCategory[c.id] || 0)) * 100
            ) / 100,
          ];
        })
    ) as Record<number, number>;
  };
  const carryStatus = (targetId: number) => {
    const handoff = handoffs.find((h) => h.targetId === targetId);
    if (!handoff) return null;
    const source = period(handoff.sourceId);
    let changes: Record<number, number> = {};
    let reviewError = '';
    try {
      const expected = carryBalances(source.id);
      for (const id of new Set([...Object.keys(expected), ...Object.keys(handoff.amounts)])) {
        const delta =
          Math.round(((expected[Number(id)] || 0) - (handoff.amounts[Number(id)] || 0)) * 100) /
          100;
        if (delta) changes[Number(id)] = delta;
      }
    } catch (error) {
      reviewError = error instanceof Error ? error.message : String(error);
    }
    return {
      sourceId: source.id,
      sourceName: source.name,
      sourceStatus: source.status,
      amounts: handoff.amounts,
      changes,
      reviewError,
    };
  };
  const preview = (start: string, cadence: string) => {
    const end = new Date(`${start}T12:00:00`);
    if (!Number.isFinite(end.getTime())) throw new Error('Choose a start date.');
    if (cadence === 'weekly' || cadence === 'biweekly')
      end.setDate(end.getDate() + (cadence === 'weekly' ? 6 : 13));
    else if (cadence === 'monthly' && end.getDate() === 1) end.setMonth(end.getMonth() + 1, 0);
    else if (cadence === 'semimonthly' && [1, 16].includes(end.getDate())) {
      if (end.getDate() === 1) end.setDate(15);
      else end.setMonth(end.getMonth() + 1, 0);
    } else
      throw new Error(
        'Choose the 1st for monthly budgets, or the 1st or 16th for twice-monthly budgets.'
      );
    return { start, end: dateKey(end) };
  };
  let categoryGroups: CategoryGroup[] = [];
  let fundingRoundUp = false;
  const actions: Record<string, (...args: any[]) => unknown> = {
    AddBudgetEnvelope: (periodId: number, categoryId: number, extra: number) =>
      actions.AddBudgetAllocation(periodId, categoryId, extra),
    GetCategoryGroups: () => categoryGroups,
    SaveCategoryInGroup: (id: number, name: string, groupId: number | null) => {
      const group = categoryGroups.find((entry) => entry.id === groupId);
      const current = categories.find((entry) => entry.id === id);
      if (!name.trim()) throw new Error('Enter a category name.');
      if (categories.some((entry) => entry.id !== id && entry.name === name.trim()))
        throw new Error('A category with that name already exists.');
      if ((!id && !group) || (groupId && !group)) throw new Error('Choose an existing group.');
      if (id && !current) throw new Error('Category no longer exists.');
      if (current && group && current.type !== group.type)
        throw new Error('Choose a group with the same income or expense type.');
      const category = current ?? {
        id: nextId++,
        name: '',
        type: group!.type,
        defaultAmount: 0,
        parentCategoryId: null,
      };
      category.name = name.trim();
      category.parentCategoryId = null;
      if (!current) categories.push(category);
      categoryGroups = categoryGroups.map((entry) => ({
        ...entry,
        categoryIds: [
          ...entry.categoryIds.filter((categoryId) => categoryId !== category.id),
          ...(entry.id === groupId ? [category.id] : []),
        ],
      }));
      return category;
    },
    SaveCategoryGroup: (group: CategoryGroup) => {
      const saved = { ...group, id: group.id || nextId++ };
      categoryGroups = categoryGroups
        .filter((entry) => entry.id !== saved.id)
        .map((entry) => ({
          ...entry,
          categoryIds: entry.categoryIds.filter((id) => !saved.categoryIds.includes(id)),
        }));
      categoryGroups.push(saved);
      return saved;
    },
    DeleteCategoryGroup: (id: number) => {
      categoryGroups = categoryGroups.filter((group) => group.id !== id);
    },
    GetBudgetRecurringFunding: () => [],
    GetRecurringFundingPlan: () => [],
    ApplyRecurringFunding: () => undefined,
    GetBudgetFundingRoundUp: () => fundingRoundUp,
    SetBudgetFundingRoundUp: (round: boolean) => {
      fundingRoundUp = round;
    },
    SaveBudgetTemplate: (amounts: Record<number, number>, periodId: number, round: boolean) => {
      if (periodId) actions.SaveBudgetDefaultsAndPeriod(amounts, periodId);
      else actions.SaveBudgetDefaults(amounts);
      fundingRoundUp = round;
    },
    GetBudgetPeriods: () => periods,
    GetCategories: () => categories,
    GetAccounts: () => [
      {
        id: 1,
        name: 'Practice checking',
        type: 'Checking',
        balance: 2400,
        includeInCashFlow: true,
      },
    ],
    GetTransactions: () => transactions,
    GetBankFeedView: () => feeds,
    GetBudgetAllocationsByBudgetPeriodID: (id: number) =>
      allocations.filter((a) => a.budgetPeriodId === id),
    GetBudgetReview: review,
    GetCarryStatus: carryStatus,
    StartNextBudget: (id: number, name: string, start: string, end: string) => {
      const source = period(id);
      if (!['Open', 'Closed'].includes(source.status) || handoffs.some((h) => h.sourceId === id))
        throw new Error('This budget already has a next period.');
      if (
        start <= source.endDate.slice(0, 10) ||
        periods.some((p) => p.startDate.slice(0, 10) <= end && p.endDate.slice(0, 10) >= start)
      )
        throw new Error('Next budget overlaps an existing period.');
      const previous = carryStatus(id);
      if (
        previous &&
        (previous.sourceStatus !== 'Closed' ||
          previous.reviewError ||
          Object.keys(previous.changes).length)
      )
        throw new Error("Resolve the previous budget's carry-forward first.");
      const amounts = carryBalances(id);
      const next = addPeriod(name, start, end);
      for (const [categoryId, amount] of Object.entries(amounts)) {
        const allocation = allocations.find(
          (a) => a.budgetPeriodId === next.id && a.categoryId === Number(categoryId)
        );
        if (allocation) allocation.allocatedAmount += amount;
      }
      source.status = 'Closed';
      handoffs.push({ sourceId: id, targetId: next.id, amounts });
      return next;
    },
    ReconcileBudgetCarry: (targetId: number) => {
      const status = carryStatus(targetId);
      if (!status) throw new Error('No carry-forward found.');
      if (status.reviewError) throw new Error(status.reviewError);
      if (status.sourceStatus !== 'Closed' || period(targetId).status !== 'Open')
        throw new Error('Close the previous budget and reopen this one.');
      const handoff = handoffs.find((h) => h.targetId === targetId)!;
      for (const [id, delta] of Object.entries(status.changes)) {
        let allocation = allocations.find(
          (a) => a.budgetPeriodId === targetId && a.categoryId === Number(id)
        );
        if (!allocation) {
          allocation = {
            id: nextId++,
            budgetPeriodId: targetId,
            categoryId: Number(id),
            allocatedAmount: 0,
          };
          allocations.push(allocation);
        }
        allocation.allocatedAmount += delta;
        handoff.amounts[Number(id)] = (handoff.amounts[Number(id)] || 0) + delta;
      }
    },
    PreviewBudgetWindow: preview,
    SetBankTransactionCategory: (itemId: string, transactionId: string, categoryId: number) => {
      const transaction = feeds.items
        .find((item) => item.id === itemId)
        ?.transactions.find((t) => t.id === transactionId);
      if (!transaction || (categoryId && !categories.some((c) => c.id === categoryId)))
        throw new Error('Transaction or category not found.');
      transaction.budgetCategoryId = categoryId;
      return feeds;
    },
    SetBankTransactionExcluded: (itemId: string, transactionId: string, excluded: boolean) => {
      const transaction = feeds.items
        .find((item) => item.id === itemId)
        ?.transactions.find((t) => t.id === transactionId);
      if (!transaction) throw new Error('Transaction not found.');
      transaction.excludeFromBudget = excluded;
      return feeds;
    },
    UpdateBudgetPeriodStatus: (id: number, status: string) => {
      if (!['Open', 'Closed'].includes(status)) throw new Error('Choose Open or Closed.');
      period(id).status = status;
    },
    AddBudgetPeriod: addPeriod,
    CloseAndCreateBudgetPeriod: (id: number, name: string, start: string, end: string) => {
      const old = period(id);
      if (old.status !== 'Open') throw new Error('This budget is already closed.');
      const next = addPeriod(name, start, end);
      old.status = 'Closed';
      return next;
    },
    PopulateBudgetPeriodFromDefaults: populate,
    GetScheduledIncomeForBudget: () => ({}),
    SaveBudgetDefaultsAndPeriod: (amounts: Record<number, number>, id: number) => {
      if (period(id).status !== 'Open') throw new Error('Select an open budget.');
      for (const [key, value] of Object.entries(amounts)) {
        const category = categories.find((item) => item.id === Number(key));
        if (!category || category.type !== 'Income')
          throw new Error('Only income amounts can be applied to the selected budget.');
        category.defaultAmount = value;
        const allocation = allocations.find(
          (item) => item.budgetPeriodId === id && item.categoryId === category.id
        );
        if (allocation) allocation.allocatedAmount = value;
        else
          allocations.push({
            id: nextId++,
            budgetPeriodId: id,
            categoryId: category.id,
            allocatedAmount: value,
          });
      }
    },
    GetBudgetDefaultAmountsFromPeriod: (id: number) => {
      const carry = handoffs.find((handoff) => handoff.targetId === id)?.amounts;
      return Object.fromEntries(
        allocations
          .filter((allocation) => allocation.budgetPeriodId === id)
          .map((allocation) => [
            allocation.categoryId,
            Math.max(
              0,
              Math.round(
                (allocation.allocatedAmount - (carry?.[allocation.categoryId] ?? 0)) * 100
              ) / 100
            ),
          ])
      );
    },
    SaveBudgetDefaults: (amounts: Record<number, number>) => {
      for (const category of categories) {
        if (amounts[category.id] !== undefined) category.defaultAmount = amounts[category.id];
      }
    },
    UpdateBudgetPeriod: (id: number, name: string, startDate: string, endDate: string) => {
      const earlier = handoffs.find((h) => h.targetId === id);
      const later = handoffs.find((h) => h.sourceId === id);
      if (
        (earlier && period(earlier.sourceId).endDate.slice(0, 10) >= startDate) ||
        (later && period(later.targetId).startDate.slice(0, 10) <= endDate)
      )
        throw new Error('Dates overlap a linked budget.');
      return Object.assign(period(id), { name, startDate, endDate });
    },
    AddBudgetAllocation: (budgetPeriodId: number, categoryId: number, allocatedAmount: number) => {
      period(budgetPeriodId);
      if (
        allocations.some((a) => a.budgetPeriodId === budgetPeriodId && a.categoryId === categoryId)
      )
        throw new Error('Category already has an envelope.');
      const a = { id: nextId++, budgetPeriodId, categoryId, allocatedAmount };
      allocations.push(a);
      return a;
    },
    UpdateBudgetAllocation: (id: number, amount: number) => {
      const a = allocations.find((a) => a.id === id);
      if (!a || !Number.isFinite(amount) || amount < 0)
        throw new Error('Enter a valid envelope amount.');
      a.allocatedAmount = amount;
      return a;
    },
    DeleteBudgetAllocation: (id: number) => {
      const i = allocations.findIndex((a) => a.id === id);
      if (i >= 0) {
        const a = allocations[i];
        const handoff = handoffs.find((h) => h.targetId === a.budgetPeriodId);
        if (handoff?.amounts[a.categoryId])
          throw new Error('Cannot delete an envelope with a carried balance.');
        allocations.splice(i, 1);
      }
    },
    AddCategoryWithDefault: (
      name: string,
      type: string,
      parentCategoryId: number | null,
      defaultAmount: number
    ) => {
      const c = { id: nextId++, name, type, parentCategoryId, defaultAmount };
      categories.push(c);
      return c;
    },
    AddTransaction: (
      date: string,
      amount: number,
      type: string,
      description: string,
      categoryId: number,
      accountId: number,
      notes: string,
      status: string
    ) => {
      const t = {
        id: nextId++,
        date,
        amount,
        type,
        description,
        categoryId,
        accountId,
        notes,
        status,
      };
      transactions.push(t);
      return t;
    },
  };
  return {
    hasPlaidData,
    reset: (): PracticeSession => createPracticeSession(cached),
    async call(name: string, args: any[]) {
      const action = actions[name];
      if (!action) throw new Error('This action is not available in the practice household.');
      const result = action(...args);
      return result === undefined ? undefined : copy(result);
    },
  };
}
