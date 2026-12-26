import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import type { models } from '../../wailsjs/go/models';
import type { CategoryGroup } from '@/lib/budgetFunding';
import { errorText } from '@/lib/planning';
import { GetCategoryGroups, SaveCategoryInGroup } from '@/wailsAdapter';

export default function AddCategoryForm({
  onCategoryAdded,
  groups: providedGroups,
  categoryToEdit,
  initialGroupId,
}: {
  onCategoryAdded: (keepOpen: boolean) => void;
  groups?: CategoryGroup[];
  categoryToEdit?: models.Category | null;
  initialGroupId?: number;
}) {
  const [groups, setGroups] = useState<CategoryGroup[]>(providedGroups ?? []);
  const [name, setName] = useState(categoryToEdit?.name ?? '');
  const [groupId, setGroupId] = useState(String(initialGroupId ?? ''));
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(!providedGroups);
  const [error, setError] = useState('');
  const [addAnother, setAddAnother] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const isEdit = !!categoryToEdit;
  const initialType =
    categoryToEdit?.type ?? groups.find((group) => group.id === initialGroupId)?.type;
  const availableGroups = groups.filter((group) => !initialType || group.type === initialType);

  useEffect(() => {
    if (providedGroups) {
      setGroups(providedGroups);
      return;
    }
    let active = true;
    GetCategoryGroups()
      .then((saved) => {
        if (active) setGroups(saved || []);
      })
      .catch((e) => {
        if (active) setError(errorText(e));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [providedGroups]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy || loading) return;
    setBusy(true);
    setError('');
    try {
      await SaveCategoryInGroup(
        categoryToEdit?.id ?? 0,
        name.trim(),
        groupId ? Number(groupId) : null
      );
      if (addAnother && !isEdit) setName('');
      onCategoryAdded(addAnother && !isEdit);
      if (addAnother && !isEdit) requestAnimationFrame(() => input.current?.focus());
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      <div className="space-y-2">
        <Label htmlFor="category-name">Category name</Label>
        <Input
          ref={input}
          id="category-name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="e.g., Electricity"
          required
          disabled={busy}
        />
      </div>
      <div className="space-y-2">
        <Label htmlFor="category-group">Group</Label>
        <Select
          id="category-group"
          value={groupId}
          onChange={(e) => setGroupId(e.target.value)}
          required={!isEdit}
          disabled={busy || loading}
        >
          <option value="">{isEdit ? 'Ungrouped' : 'Choose a group'}</option>
          {availableGroups.map((group) => (
            <option key={group.id} value={group.id}>
              {group.name}
            </option>
          ))}
        </Select>
        {loading ? (
          <p role="status" className="text-xs text-muted-foreground">
            Loading groups…
          </p>
        ) : (
          !availableGroups.length && (
            <p className="text-xs text-muted-foreground">
              Create a group on the Categories page first.
            </p>
          )
        )}
      </div>
      {!isEdit && (
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={addAnother}
            onChange={(e) => setAddAnother(e.target.checked)}
            disabled={busy}
          />
          Keep this open to add another category
        </label>
      )}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <Button
        type="submit"
        disabled={busy || loading || (!isEdit && !availableGroups.length)}
        className="w-full"
      >
        {busy && <Loader2 className="mr-2 size-4 animate-spin" />}
        {busy ? 'Saving…' : isEdit ? 'Save category' : 'Add category'}
      </Button>
    </form>
  );
}
