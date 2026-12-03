import {
  Bar,
  BarChart,
  CartesianGrid,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { reportMoney, type MonthlyActivity } from '@/lib/reportData';

const incomeColor = '#3b9c8a';
const expenseColor = '#ce8c4c';
const compactDollars = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  notation: 'compact',
});

export default function RecordedCashFlowChart({ months }: { months: MonthlyActivity[] }) {
  return (
    <figure aria-label="Recorded income and expenses by month" className="min-w-0 space-y-3">
      <div className="h-56 min-w-0 sm:h-64">
        <ResponsiveContainer width="100%" height="100%" minWidth={0}>
          <BarChart
            data={months}
            accessibilityLayer
            margin={{ top: 12, right: 8, left: 0, bottom: 3 }}
          >
            <CartesianGrid vertical={false} stroke="hsl(var(--border))" />
            <XAxis
              dataKey="name"
              tickLine={false}
              axisLine={false}
              tick={{ fill: 'hsl(var(--muted-foreground))', fontSize: 12 }}
              minTickGap={20}
            />
            <YAxis
              width={60}
              tickLine={false}
              axisLine={false}
              tick={{ fill: 'hsl(var(--muted-foreground))', fontSize: 12 }}
              tickFormatter={(value: number) => compactDollars.format(value)}
            />
            <ReferenceLine y={0} stroke="hsl(var(--muted-foreground))" />
            <Tooltip
              formatter={(value: number) => reportMoney(value)}
              contentStyle={{
                backgroundColor: 'hsl(var(--popover))',
                borderColor: 'hsl(var(--border))',
                borderRadius: 8,
              }}
              itemStyle={{ color: 'hsl(var(--popover-foreground))' }}
              cursor={{ fill: 'hsl(var(--muted))' }}
            />
            <Bar
              dataKey="income"
              name="Income"
              fill={incomeColor}
              radius={3}
              maxBarSize={28}
              isAnimationActive={false}
            />
            <Bar
              dataKey="expense"
              name="Expenses after refunds"
              fill={expenseColor}
              radius={3}
              maxBarSize={28}
              isAnimationActive={false}
            />
          </BarChart>
        </ResponsiveContainer>
      </div>
      <figcaption className="flex flex-wrap justify-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
        <span className="flex items-center gap-2">
          <span
            aria-hidden="true"
            className="size-2.5 rounded-sm"
            style={{ backgroundColor: incomeColor }}
          />
          Income
        </span>
        <span className="flex items-center gap-2">
          <span
            aria-hidden="true"
            className="size-2.5 rounded-sm"
            style={{ backgroundColor: expenseColor }}
          />
          Expenses after refunds
        </span>
      </figcaption>
    </figure>
  );
}
