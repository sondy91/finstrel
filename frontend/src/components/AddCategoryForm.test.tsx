import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, it, vi } from 'vitest';
import AddCategoryForm from './AddCategoryForm';
import { SaveCategoryInGroup } from '@/wailsAdapter';

vi.mock('@/wailsAdapter', () => ({ SaveCategoryInGroup: vi.fn(), GetCategoryGroups: vi.fn() }));
beforeEach(() => {
  vi.resetAllMocks();
});
const groups = [{ id: 1, name: 'Food', type: 'Expense', categoryIds: [] }];

it('keeps name and group after a native save error so the user can retry', async () => {
  vi.mocked(SaveCategoryInGroup)
    .mockRejectedValueOnce('a category with that name already exists')
    .mockResolvedValueOnce({ id: 7, name: 'Groceries', type: 'Expense', defaultAmount: 0 });
  const saved = vi.fn();
  const user = userEvent.setup();
  render(<AddCategoryForm groups={groups} initialGroupId={1} onCategoryAdded={saved} />);
  await user.type(screen.getByLabelText('Category name'), 'Groceries');
  await user.click(screen.getByRole('button', { name: 'Add category' }));
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'a category with that name already exists'
  );
  expect(screen.getByLabelText('Category name')).toHaveValue('Groceries');
  expect(screen.getByLabelText('Group')).toHaveValue('1');
  expect(saved).not.toHaveBeenCalled();
  await user.click(screen.getByRole('button', { name: 'Add category' }));
  expect(saved).toHaveBeenCalledWith(false);
});

it('keeps the selected group when adding another category', async () => {
  vi.mocked(SaveCategoryInGroup).mockResolvedValue({
    id: 7,
    name: 'Groceries',
    type: 'Expense',
    defaultAmount: 0,
  });
  const saved = vi.fn();
  const user = userEvent.setup();
  render(<AddCategoryForm groups={groups} initialGroupId={1} onCategoryAdded={saved} />);
  await user.type(screen.getByLabelText('Category name'), 'Groceries');
  await user.click(
    screen.getByRole('checkbox', { name: 'Keep this open to add another category' })
  );
  await user.click(screen.getByRole('button', { name: 'Add category' }));
  expect(saved).toHaveBeenCalledWith(true);
  expect(screen.getByLabelText('Category name')).toHaveValue('');
  expect(screen.getByLabelText('Group')).toHaveValue('1');
});
