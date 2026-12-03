import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import CategoriesPage from './CategoriesPage';
import { AddCategoryWithDefault, GetCategories } from '@/wailsAdapter';

vi.mock('@/wailsAdapter', () => ({
  GetCategories: vi.fn(),
  AddCategoryWithDefault: vi.fn(),
  UpdateCategory: vi.fn(),
  DeleteCategory: vi.fn(),
}));

it('groups saved categories and creates a child in the chosen income group', async () => {
  const entries = [
    { id: 1, name: 'Earnings', type: 'Income', defaultAmount: 0 },
    { id: 2, name: 'Paychecks', type: 'Income', parentCategoryId: 1, defaultAmount: 1000 },
    { id: 3, name: 'Groceries', type: 'Expense', defaultAmount: 250 },
  ];
  vi.mocked(GetCategories).mockResolvedValue(entries);
  vi.mocked(AddCategoryWithDefault).mockImplementation(
    async (name, type, parentCategoryId, defaultAmount) => {
      const category = { id: 4, name, type, parentCategoryId, defaultAmount };
      vi.mocked(GetCategories).mockResolvedValue([...entries, category]);
      return category;
    }
  );
  render(<CategoriesPage />);
  const user = userEvent.setup();
  const income = await screen.findByRole('region', { name: 'Income' });
  const group = within(income).getByRole('article', { name: 'Earnings group' });
  expect(within(group).getByText('Paychecks')).toBeInTheDocument();
  expect(within(group).getByText('$1,000.00')).toBeInTheDocument();
  expect(
    within(screen.getByRole('region', { name: 'Expenses' })).getByText('Groceries')
  ).toBeInTheDocument();

  await user.click(within(group).getByRole('button', { name: 'Add subcategory to Earnings' }));
  const editor = screen.getByRole('dialog', { name: 'Add to Earnings' });
  expect(within(editor).getByLabelText('Category Type')).toHaveValue('Income');
  expect(within(editor).getByLabelText('Parent Category (Optional)')).toHaveValue('1');
  await user.type(within(editor).getByLabelText('Category Name'), 'Interest');
  await user.click(within(editor).getByRole('button', { name: /add category/i }));
  expect(AddCategoryWithDefault).toHaveBeenCalledWith('Interest', 'Income', 1, 0);
  expect(await within(group).findByText('Interest')).toBeInTheDocument();
});
