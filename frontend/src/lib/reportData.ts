import type { BankFeedView } from '@/components/BankConnectionsPanel';
import type { models } from '../../wailsjs/go/models';
import { GetBankFeedView, GetCategories, GetTransactions } from '@/wailsAdapter';

export type MonthlyActivity = { key: string; name: string; income: number; expense: number };

const reportCurrency = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
export const reportMoney = (amount: number) =>
  reportCurrency.format(Math.abs(amount) < 0.005 ? 0 : amount);

export async function readReportInputs(): Promise<
  [models.Transaction[], models.Category[], BankFeedView]
> {
  const [transactions, categories, feeds] = await Promise.all([
    GetTransactions(),
    GetCategories(),
    GetBankFeedView(),
  ]);
  return [transactions || [], categories || [], feeds];
}

export function buildReportData(
  transactions: models.Transaction[],
  categories: models.Category[],
  feeds: BankFeedView,
  month = ''
) {
  const monthly = new Map<string, MonthlyActivity>();
  const spending = new Map<number, number>();
  const categoryById = new Map(categories.map((category) => [category.id, category]));
  let excluded = 0;
  let includedBank = 0;
  let includedManual = 0;
  let includedConnected = 0;
  let includedArchived = 0;
  const add = (date: string, categoryId: number, type: string, amount: number) => {
    const key = date.slice(0, 7);
    if (
      (month && month !== key) ||
      !/^\d{4}-(0[1-9]|1[0-2])$/.test(key) ||
      !Number.isFinite(amount)
    )
      return false;
    const entry = monthly.get(key) || {
      key,
      name: new Date(`${key}-01T12:00:00`).toLocaleDateString(undefined, {
        month: 'short',
        year: 'numeric',
      }),
      income: 0,
      expense: 0,
    };
    if (type === 'Income') entry.income += amount;
    else if (type === 'Expense') {
      entry.expense -= amount;
      spending.set(categoryId, (spending.get(categoryId) || 0) - amount);
    } else return false;
    monthly.set(key, entry);
    return true;
  };
  for (const tx of transactions) {
    if (add(String(tx.date), tx.categoryId, tx.type, tx.amount)) includedManual++;
  }
  for (const [items, archived] of [
    [feeds.items, false],
    [feeds.archivedItems, true],
  ] as const) {
    for (const item of items || []) {
      for (const tx of item.transactions || []) {
        if (tx.excludeFromBudget || (month && tx.date.slice(0, 7) !== month)) continue;
        const category = categoryById.get(tx.budgetCategoryId ?? 0);
        if (!category) {
          excluded++;
          continue;
        }
        // Converted foreign rows budget in USD; unconverted rows stay excluded.
        const amount = tx.currency === 'USD' ? tx.amount : tx.amountUsd;
        if (amount === null || amount === undefined) {
          excluded++;
          continue;
        }
        if (add(tx.date, category.id, category.type, amount)) {
          includedBank++;
          if (archived) includedArchived++;
          else includedConnected++;
        }
      }
    }
  }
  const categoryData = [...spending.entries()]
    .filter(([, value]) => Math.round(value * 100) !== 0)
    .map(([id, value]) => ({
      name: categoryById.get(id)?.name || `Category ${id}`,
      value,
    }))
    .sort((a, b) => b.value - a.value);
  return {
    monthlyData: [...monthly.values()].sort((a, b) => a.key.localeCompare(b.key)),
    categoryData,
    excluded,
    possibleOverlap:
      (includedManual > 0 && includedBank > 0) || (includedConnected > 0 && includedArchived > 0),
  };
}
