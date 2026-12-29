import { render, screen } from '@testing-library/react';
import { expect, it } from 'vitest';
import BudgetSummary from './BudgetSummary';

const props = {
  income: 2000,
  expenses: 2828.96,
  actualIncome: 0,
  actualExpenses: 0,
  groups: [],
  reserves: 0,
  ready: true,
  unbudgeted: 0,
};

it('counts positive carry as funds already included in expense envelopes', () => {
  render(<BudgetSummary {...props} carry={1414.48} />);
  expect(screen.getByText('Left to budget')).toBeInTheDocument();
  expect(screen.getByText('$585.52')).toBeInTheDocument();
  expect(screen.getByText('Carried balance included').parentElement).toHaveTextContent('$1,414.48');
});

it('accounts for negative carry and shows a funding gap', () => {
  render(<BudgetSummary {...props} income={100} expenses={0} carry={-150} />);
  expect(screen.getByText('Over available plan')).toBeInTheDocument();
  expect(screen.getByText('$50.00')).toBeInTheDocument();
  expect(screen.getByText('Carried balance included').parentElement).toHaveTextContent('-$150.00');
});

it('does not present an estimate when carry or income data failed to load', () => {
  render(<BudgetSummary {...props} carry={0} ready={false} />);
  expect(screen.getByText('Budget summary unavailable')).toBeInTheDocument();
  expect(screen.queryByText('Left to budget')).not.toBeInTheDocument();
});
