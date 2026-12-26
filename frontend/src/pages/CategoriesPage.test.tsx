import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, it, vi } from 'vitest';
import CategoriesPage from './CategoriesPage';
import { SaveCategoryInGroup, GetCategories } from '@/wailsAdapter';
import { GetCategoryGroups, GetRecurringFundingPlan, SaveCategoryGroup } from '@/wailsAdapter';

vi.mock('@/wailsAdapter', () => ({
  GetCategories: vi.fn(),
  SaveCategoryInGroup: vi.fn(),
  DeleteCategory: vi.fn(),
  GetCategoryGroups: vi.fn(),
  GetRecurringFundingPlan: vi.fn(),
  SaveCategoryGroup: vi.fn(),
  DeleteCategoryGroup: vi.fn(),
}));

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(GetCategoryGroups).mockResolvedValue([]);
  vi.mocked(GetRecurringFundingPlan).mockResolvedValue([]);
});

it('keeps existing categories editable without parent-category controls', async () => {
  vi.mocked(GetCategories).mockResolvedValue([
    { id: 1, name: 'Earnings', type: 'Income', defaultAmount: 0 },
    { id: 2, name: 'Paychecks', type: 'Income', parentCategoryId: 1, defaultAmount: 1000 },
  ]);
  vi.mocked(SaveCategoryInGroup).mockResolvedValue({
    id: 2,
    name: 'Salary',
    type: 'Income',
    defaultAmount: 1000,
  });
  render(<CategoriesPage />);
  const user = userEvent.setup();
  await user.click(await screen.findByRole('button', { name: 'Edit Paychecks' }));
  expect(screen.queryByLabelText(/Category Type|Parent Category/)).not.toBeInTheDocument();
  expect(screen.getByLabelText('Group')).toHaveValue('');
  await user.clear(screen.getByLabelText('Category name'));
  await user.type(screen.getByLabelText('Category name'), 'Salary');
  await user.click(screen.getByRole('button', { name: 'Save category' }));
  expect(SaveCategoryInGroup).toHaveBeenCalledWith(2, 'Salary', null);
});

it('shows organization controls without funding details or repeated category labels', async () => {
  vi.mocked(GetCategories).mockResolvedValue([
    { id: 7, name: 'Memberships', type: 'Expense', defaultAmount: 25 },
  ]);
  vi.mocked(GetCategoryGroups).mockResolvedValue([
    { id: 1, name: 'Lifestyle', type: 'Expense', categoryIds: [7] },
  ]);
  vi.mocked(GetRecurringFundingPlan).mockResolvedValue([
    {
      billId: 2,
      categoryId: 7,
      name: 'Costco membership',
      cadence: 'yearly',
      paymentAmount: 130,
      amount: 10.84,
    },
  ]);
  render(<CategoriesPage />);
  const group = await screen.findByRole('article', { name: 'Lifestyle category group' });
  expect(within(group).getByText('Memberships')).toBeInTheDocument();
  expect(
    screen.queryByText(/Costco membership|\$|envelope|transaction label/i)
  ).not.toBeInTheDocument();
  expect(GetRecurringFundingPlan).not.toHaveBeenCalled();
  const user = userEvent.setup();
  await user.click(within(group).getByRole('button', { name: 'Edit Lifestyle group' }));
  expect(screen.getByRole('checkbox', { name: 'Memberships' })).toBeChecked();
  await user.clear(screen.getByLabelText('Group name'));
  await user.type(screen.getByLabelText('Group name'), 'Everyday life');
  await user.click(screen.getByRole('button', { name: 'Save group' }));
  expect(SaveCategoryGroup).toHaveBeenCalledWith({
    id: 1,
    name: 'Everyday life',
    type: 'Expense',
    categoryIds: [7],
  });
});

it.each([
  ['Income', 'Income'],
  ['Expenses', 'Expense'],
])('targets new groups from the %s section', async (section, type) => {
  vi.mocked(GetCategories).mockResolvedValue([
    { id: 1, name: 'Paychecks', type: 'Income', defaultAmount: 1000 },
    { id: 2, name: 'Water', type: 'Expense', defaultAmount: 50 },
  ]);
  render(<CategoriesPage />);
  const user = userEvent.setup();
  const region = await screen.findByRole('region', { name: section });
  expect(screen.getAllByRole('button', { name: /Create .* group/ })).toHaveLength(2);
  await user.click(
    within(region).getByRole('button', { name: `Create ${type.toLowerCase()} group` })
  );
  expect(screen.getByLabelText('Group type')).toHaveValue(type);
  expect(
    screen.getByRole('checkbox', { name: type === 'Income' ? 'Paychecks' : 'Water' })
  ).toBeInTheDocument();
  expect(
    screen.queryByRole('checkbox', { name: type === 'Income' ? 'Water' : 'Paychecks' })
  ).not.toBeInTheDocument();
  await user.type(
    screen.getByLabelText('Group name'),
    type === 'Income' ? 'Earnings' : 'Utilities'
  );
  await user.click(screen.getByRole('button', { name: 'Save group' }));
  expect(SaveCategoryGroup).toHaveBeenCalledWith(expect.objectContaining({ type }));
});

it('edits the name and group while hiding type, parent, and budget fields', async () => {
  vi.mocked(GetCategories).mockResolvedValue([
    { id: 7, name: 'Water', type: 'Expense', defaultAmount: 75 },
  ]);
  vi.mocked(GetCategoryGroups).mockResolvedValue([
    { id: 1, name: 'Utilities', type: 'Expense', categoryIds: [7] },
    { id: 2, name: 'Home', type: 'Expense', categoryIds: [] },
    { id: 3, name: 'Earnings', type: 'Income', categoryIds: [] },
  ]);
  vi.mocked(SaveCategoryInGroup).mockResolvedValue({
    id: 7,
    name: 'City water',
    type: 'Expense',
    defaultAmount: 75,
  });
  render(<CategoriesPage />);
  const user = userEvent.setup();
  await user.click(await screen.findByRole('button', { name: 'Edit Water' }));
  expect(screen.getByLabelText('Group')).toHaveValue('1');
  expect(screen.queryByRole('option', { name: 'Earnings' })).not.toBeInTheDocument();
  expect(
    screen.queryByLabelText(/Extra spending|Planned income|Parent Category|Category Type/)
  ).not.toBeInTheDocument();
  await user.clear(screen.getByLabelText('Category name'));
  await user.type(screen.getByLabelText('Category name'), 'City water');
  await user.selectOptions(screen.getByLabelText('Group'), '2');
  await user.click(screen.getByRole('button', { name: 'Save category' }));
  expect(SaveCategoryInGroup).toHaveBeenCalledWith(7, 'City water', 2);
});

it.each(['Income', 'Expense'])('creates a category from its %s group footer', async (type) => {
  const group = {
    id: 4,
    name: type === 'Income' ? 'Earnings' : 'Utilities',
    type,
    categoryIds: [] as number[],
  };
  vi.mocked(GetCategories).mockResolvedValue([]);
  vi.mocked(GetCategoryGroups).mockResolvedValue([group]);
  vi.mocked(SaveCategoryInGroup).mockImplementation(async (_id, name, groupId) => {
    const category = { id: 8, name, type, defaultAmount: 0 };
    vi.mocked(GetCategories).mockResolvedValue([category]);
    vi.mocked(GetCategoryGroups).mockResolvedValue([{ ...group, categoryIds: [8] }]);
    expect(groupId).toBe(group.id);
    return category;
  });
  render(<CategoriesPage />);
  const user = userEvent.setup();
  const card = await screen.findByRole('article', { name: `${group.name} category group` });
  expect(
    screen.queryByRole('button', { name: /Add income category|Add expense category|subcategory/ })
  ).not.toBeInTheDocument();
  await user.click(within(card).getByRole('button', { name: `Add category to ${group.name}` }));
  const dialog = screen.getByRole('dialog', { name: `Add to ${group.name}` });
  expect(within(dialog).getByLabelText('Group')).toHaveValue('4');
  expect(within(dialog).queryByLabelText(/type|parent/i)).not.toBeInTheDocument();
  await user.type(
    within(dialog).getByLabelText('Category name'),
    type === 'Income' ? 'Salary' : 'Electricity'
  );
  await user.click(within(dialog).getByRole('button', { name: 'Add category' }));
  expect(SaveCategoryInGroup).toHaveBeenCalledWith(
    0,
    type === 'Income' ? 'Salary' : 'Electricity',
    4
  );
  expect(await screen.findByText(type === 'Income' ? 'Salary' : 'Electricity')).toBeInTheDocument();
  expect(
    within(screen.getByRole('article', { name: `${group.name} category group` })).getByText(
      type === 'Income' ? 'Salary' : 'Electricity'
    )
  ).toBeInTheDocument();
});
