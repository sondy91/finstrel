import { useState, type FormEvent } from 'react';
import { SaveCategoryGroup } from '@/wailsAdapter';
import type { CategoryGroup } from '@/lib/budgetFunding';
import { errorText } from '@/lib/planning';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';

export default function CategoryGroupForm({
  group,
  categories,
  onSaved,
}: {
  group: CategoryGroup;
  categories: { id: number; name: string; type: string }[];
  onSaved: () => void;
}) {
  const [draft, setDraft] = useState(group);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      await SaveCategoryGroup(draft);
      onSaved();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <form onSubmit={submit} className="space-y-4">
      <div className="space-y-2">
        <Label htmlFor="group-name">Group name</Label>
        <Input
          id="group-name"
          required
          value={draft.name}
          onChange={(e) => setDraft({ ...draft, name: e.target.value })}
          placeholder="e.g., Home & utilities"
        />
      </div>
      <div className="space-y-2">
        <Label htmlFor="group-type">Group type</Label>
        <Select
          id="group-type"
          value={draft.type}
          onChange={(e) => setDraft({ ...draft, type: e.target.value, categoryIds: [] })}
        >
          <option value="Expense">Expense</option>
          <option value="Income">Income</option>
        </Select>
      </div>
      <fieldset className="space-y-2">
        <legend className="mb-2 text-sm font-medium">Categories in this group</legend>
        <p className="text-xs text-muted-foreground">
          Each category can belong to one group. Selecting it moves it here without changing its
          transactions or funded envelopes.
        </p>
        <div className="max-h-64 space-y-2 overflow-y-auto rounded-lg border p-3">
          {categories
            .filter((c) => c.type === draft.type)
            .map((category) => (
              <label key={category.id} className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={draft.categoryIds.includes(category.id)}
                  onChange={(e) =>
                    setDraft((current) => ({
                      ...current,
                      categoryIds: e.target.checked
                        ? [...current.categoryIds, category.id]
                        : current.categoryIds.filter((id) => id !== category.id),
                    }))
                  }
                />
                {category.name}
              </label>
            ))}
          {!categories.some((c) => c.type === draft.type) && (
            <p className="text-sm text-muted-foreground">
              Create categories first, then add them to this group.
            </p>
          )}
        </div>
      </fieldset>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <Button type="submit" disabled={busy} className="w-full">
        {busy ? 'Saving…' : 'Save group'}
      </Button>
    </form>
  );
}
