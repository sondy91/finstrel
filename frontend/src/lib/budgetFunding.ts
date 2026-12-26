import { dateKey } from './planning';

export type CategoryGroup = { id: number; name: string; type: string; categoryIds: number[] };
export type RecurringFunding = {
  billId: number;
  categoryId: number;
  name: string;
  cadence: string;
  paymentAmount: number;
  amount: number;
  preciseAmount?: number;
};

export function fundingPreviewRange(cadence = 'monthly', now = new Date()) {
  const start = new Date(now.getFullYear(), now.getMonth(), 1, 12);
  const end = new Date(start);
  if (cadence === 'yearly') {
    start.setMonth(0);
    end.setFullYear(start.getFullYear(), 11, 31);
  } else if (cadence === 'monthly') end.setMonth(end.getMonth() + 1, 0);
  else end.setDate(cadence === 'weekly' ? 7 : cadence === 'biweekly' ? 14 : 15);
  return { from: dateKey(start), to: dateKey(end) };
}

export const fundingAmount = (line: RecurringFunding, roundUp: boolean) => {
  const precise = line.preciseAmount ?? line.amount;
  return roundUp ? Math.ceil(precise - 1e-9) : Math.ceil(precise * 100 - 1e-9) / 100;
};

export const fundingTotal = (lines: RecurringFunding[], categoryId: number) =>
  lines
    .filter((line) => line.categoryId === categoryId)
    .reduce((sum, line) => sum + line.amount, 0);
