import {
  GetBudgetAllocationsByBudgetPeriodID,
  GetBudgetReview,
  GetCategories,
} from '@/wailsAdapter';
import type { models } from '../../wailsjs/go/models';

export async function readBudgetActivity(periodId: number) {
  const [allocations, categories, review]: [
    models.BudgetAllocation[],
    models.Category[],
    models.BudgetReview,
  ] = await Promise.all([
    GetBudgetAllocationsByBudgetPeriodID(periodId),
    GetCategories(),
    GetBudgetReview(periodId),
  ]);
  if (review.bankNotice?.includes('could not be opened')) throw new Error(review.bankNotice);

  const byCategory = new Map(
    (allocations || []).map((allocation) => [allocation.categoryId, allocation])
  );
  const rows = (categories || []).flatMap((category) => {
    if (category.type !== 'Expense') return [];
    const allocation = byCategory.get(category.id);
    const spent = review.spentByCategory?.[category.id] ?? 0;
    return allocation || spent !== 0
      ? [
          {
            id: category.id,
            name: category.name,
            planned: allocation?.allocatedAmount ?? 0,
            spent,
            allocated: Boolean(allocation),
          },
        ]
      : [];
  });

  const warnings: string[] = [];
  if (review.uncategorizedCount)
    warnings.push(
      review.uncategorizedCount === 1
        ? '1 bank transaction needs a category'
        : `${review.uncategorizedCount} bank transactions need a category`
    );
  if (review.unsupportedCurrencyCount)
    warnings.push(
      `${review.unsupportedCurrencyCount} unconverted ${review.unsupportedCurrencyCount === 1 ? 'transaction' : 'transactions'} excluded`
    );
  if (review.manualCount && review.importedCount)
    warnings.push('Manual and bank transactions may overlap');
  if (review.possibleBankOverlap)
    warnings.push('Disconnected and connected bank transactions may overlap');
  return {
    rows,
    warnings,
    needsBankReview: !!(review.uncategorizedCount || review.unsupportedCurrencyCount),
    sandbox: review.environment === 'sandbox' && review.importedCount > 0,
  };
}

export type BudgetActivityRow = Awaited<ReturnType<typeof readBudgetActivity>>['rows'][number];
