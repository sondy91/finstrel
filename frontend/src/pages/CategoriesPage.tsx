import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  CornerDownRight,
  Folder,
  Pencil,
  Plus,
  Tag,
  Trash2,
} from 'lucide-react';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { errorText } from '@/lib/planning';
import { cn, formatMoney } from '@/lib/utils';
import type { models } from '../../wailsjs/go/models';
import AddCategoryForm from '../components/AddCategoryForm';
import { DeleteCategory, GetCategories } from '../wailsAdapter';

type Category = models.Category;
type CategoryType = 'Income' | 'Expense';
type Editor = { category: Category } | { type: CategoryType; parent?: Category };
type Row = { category: Category; depth: number; parentName?: string };

const sections = [
  { type: 'Income', title: 'Income', Icon: ArrowDownLeft },
  { type: 'Expense', title: 'Expenses', Icon: ArrowUpRight },
] as const;

function categoryBranches(categories: Category[], type: CategoryType): Row[][] {
  const byId = new Map(categories.map((category) => [category.id, category]));
  const matching = categories
    .filter((category) => category.type === type)
    .sort((a, b) => a.name.localeCompare(b.name) || a.id - b.id);
  const children = new Map<number, Category[]>();
  const roots: Category[] = [];
  for (const category of matching) {
    const parent = byId.get(category.parentCategoryId ?? 0);
    if (parent?.type === type && parent.id !== category.id) {
      const siblings = children.get(parent.id) ?? [];
      siblings.push(category);
      children.set(parent.id, siblings);
    } else {
      roots.push(category);
    }
  }

  const visited = new Set<number>();
  const branches: Row[][] = [];
  // Start with rooted branches. A legacy cycle can leave a branch without a root.
  for (const root of [...roots, ...matching]) {
    if (visited.has(root.id)) continue;
    const branch: Row[] = [];
    const pending = [{ category: root, depth: 0 }];
    while (pending.length) {
      const node = pending.pop()!;
      if (visited.has(node.category.id)) continue;
      visited.add(node.category.id);
      const parentId = node.category.parentCategoryId;
      branch.push({
        ...node,
        parentName: parentId ? (byId.get(parentId)?.name ?? 'Unavailable category') : undefined,
      });
      const next = children.get(node.category.id) ?? [];
      for (let i = next.length - 1; i >= 0; i--) {
        pending.push({ category: next[i], depth: node.depth + 1 });
      }
    }
    branches.push(branch);
  }
  return branches;
}

export default function CategoriesPage() {
  const [categories, setCategories] = useState<Category[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');
  const [editor, setEditor] = useState<Editor | null>(null);
  const [categoryToDelete, setCategoryToDelete] = useState<Category | null>(null);
  const [deleteError, setDeleteError] = useState('');
  const groups = useMemo(
    () =>
      sections.map((section) => ({
        ...section,
        branches: categoryBranches(categories, section.type),
      })),
    [categories]
  );

  const fetchCategories = useCallback(async () => {
    setIsLoading(true);
    setError('');
    try {
      setCategories((await GetCategories()) || []);
    } catch (reason) {
      setError(errorText(reason) || 'Could not load categories.');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchCategories();
  }, [fetchCategories]);

  async function confirmDelete() {
    if (!categoryToDelete) return;
    setDeleteError('');
    try {
      await DeleteCategory(categoryToDelete.id);
      await fetchCategories();
    } catch (reason) {
      setDeleteError(errorText(reason) || 'Could not delete this category.');
    } finally {
      setCategoryToDelete(null);
    }
  }

  const editing = editor && 'category' in editor ? editor.category : null;
  const creating = editor && 'type' in editor ? editor : null;

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-8 sm:py-8">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Categories</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Organize income and expenses, and set the usual amounts for future budgets.
          </p>
        </div>
        <Button onClick={() => setEditor({ type: 'Expense' })}>
          <Plus aria-hidden="true" className="mr-2 size-4" /> Add category
        </Button>
      </header>

      {deleteError && (
        <p role="alert" className="rounded-lg border px-4 py-3 text-sm text-destructive">
          {deleteError}
        </p>
      )}
      {error ? (
        <div className="space-y-3 rounded-xl border bg-card p-5 text-sm">
          <p role="alert">{error}</p>
          <Button variant="outline" size="sm" onClick={() => void fetchCategories()}>
            Try again
          </Button>
        </div>
      ) : isLoading && !categories.length ? (
        <p role="status" className="text-sm text-muted-foreground">
          Loading categories…
        </p>
      ) : (
        groups.map(({ type, title, Icon, branches }) => {
          const sectionId = `categories-${type.toLowerCase()}`;
          const standalone = branches.filter((branch) => branch.length === 1);
          const grouped = branches.filter((branch) => branch.length > 1);
          const renderRow = (row: Row, group = false) => (
            <CategoryRow
              key={row.category.id}
              row={row}
              group={group}
              onEdit={() => setEditor({ category: row.category })}
              onAddChild={() => setEditor({ type, parent: row.category })}
              onDelete={() => setCategoryToDelete(row.category)}
            />
          );
          return (
            <section
              key={type}
              aria-labelledby={sectionId}
              className="rounded-xl border bg-card text-card-foreground"
            >
              <div className="flex flex-wrap items-center justify-between gap-3 border-b px-4 py-3 sm:px-5">
                <h2 id={sectionId} className="flex items-center gap-2.5 text-lg font-bold">
                  <span
                    className={cn(
                      'grid size-8 place-items-center rounded-lg',
                      type === 'Income'
                        ? 'bg-teal-500/10 text-teal-700 dark:text-teal-300'
                        : 'bg-amber-500/10 text-amber-700 dark:text-amber-300'
                    )}
                  >
                    <Icon aria-hidden="true" className="size-4" />
                  </span>
                  {title}
                </h2>
                <Button variant="outline" size="sm" onClick={() => setEditor({ type })}>
                  <Plus aria-hidden="true" className="mr-1.5 size-4" />{' '}
                  {type === 'Income' ? 'Add income category' : 'Add expense category'}
                </Button>
              </div>
              <div className="space-y-3 p-3 sm:p-4">
                {branches.length > 0 ? (
                  <>
                    {grouped.map(([parent, ...children]) => (
                      <article
                        key={parent.category.id}
                        aria-label={`${parent.category.name} group`}
                        className="overflow-hidden rounded-lg border bg-muted/25"
                      >
                        {renderRow(parent, true)}
                        <ul className="space-y-1 border-t p-2">
                          {children.map((row) => (
                            <li key={row.category.id}>{renderRow(row)}</li>
                          ))}
                        </ul>
                      </article>
                    ))}
                    {standalone.length > 0 && (
                      <ul
                        aria-label={`Ungrouped ${title.toLowerCase()} categories`}
                        className="space-y-1.5"
                      >
                        {standalone.map(([row]) => (
                          <li key={row.category.id}>{renderRow(row)}</li>
                        ))}
                      </ul>
                    )}
                  </>
                ) : (
                  <p className="px-2 py-3 text-sm text-muted-foreground">
                    {type === 'Income' ? 'No income categories yet.' : 'No expense categories yet.'}
                  </p>
                )}
              </div>
            </section>
          );
        })
      )}

      <Dialog open={!!editor} onOpenChange={(open) => !open && setEditor(null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              {editing
                ? `Edit ${editing.name}`
                : creating?.parent
                  ? `Add to ${creating.parent.name}`
                  : 'Create a category'}
            </DialogTitle>
            <DialogDescription>Set the category type, parent, and usual amount.</DialogDescription>
          </DialogHeader>
          {editor && (
            <AddCategoryForm
              key={editing ? `edit-${editing.id}` : `new-${creating?.type}-${creating?.parent?.id}`}
              categories={categories}
              categoryToEdit={editing}
              initialCategory={
                creating ? { type: creating.type, parentId: creating.parent?.id } : undefined
              }
              onCategoryAdded={(keepOpen) => {
                void fetchCategories();
                if (!keepOpen) setEditor(null);
              }}
            />
          )}
        </DialogContent>
      </Dialog>

      <AlertDialog
        open={!!categoryToDelete}
        onOpenChange={(open) => !open && setCategoryToDelete(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete {categoryToDelete?.name}?</AlertDialogTitle>
            <AlertDialogDescription>
              Its subcategories will become top-level categories, and its budget allocations will be
              removed. Categories still used by transactions cannot be deleted.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => void confirmDelete()}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              Delete category
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function CategoryRow({
  row,
  group,
  onEdit,
  onAddChild,
  onDelete,
}: {
  row: Row;
  group: boolean;
  onEdit: () => void;
  onAddChild: () => void;
  onDelete: () => void;
}) {
  const { category, depth, parentName } = row;
  const Icon = group ? Folder : depth > 0 ? CornerDownRight : Tag;
  const Name = group ? 'h3' : 'p';
  return (
    <div
      className={cn(
        'grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 gap-y-1 px-2 py-2 sm:grid-cols-[minmax(0,1fr)_auto_auto] sm:gap-x-4 sm:px-3',
        !group && 'rounded-md border bg-background/55'
      )}
    >
      <div
        className="flex min-w-0 items-center gap-2"
        style={{ paddingInlineStart: Math.min(depth, 4) * 10 }}
      >
        <Icon aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
        <div className="min-w-0">
          <Name className="break-words text-sm font-semibold">{category.name}</Name>
          {parentName && (
            <p className={depth > 0 ? 'sr-only' : 'text-xs text-muted-foreground'}>
              Parent: {parentName}
            </p>
          )}
        </div>
      </div>
      <div className="col-start-1 row-start-2 pl-6 text-xs text-muted-foreground sm:col-start-2 sm:row-start-1 sm:pl-0 sm:text-right">
        <span className="font-semibold tabular-nums text-card-foreground">
          ${formatMoney(category.defaultAmount ?? 0)}
        </span>{' '}
        / budget
      </div>
      <div className="col-start-2 row-span-2 row-start-1 flex gap-0.5 sm:col-start-3 sm:row-span-1">
        <Button
          size="icon"
          variant="ghost"
          className="size-8 text-muted-foreground"
          aria-label={`Add subcategory to ${category.name}`}
          title="Add subcategory"
          onClick={onAddChild}
        >
          <Plus aria-hidden="true" className="size-4" />
        </Button>
        <Button
          size="icon"
          variant="ghost"
          className="size-8 text-muted-foreground"
          aria-label={`Edit ${category.name}`}
          title="Edit category"
          onClick={onEdit}
        >
          <Pencil aria-hidden="true" className="size-4" />
        </Button>
        <Button
          size="icon"
          variant="ghost"
          className="size-8 text-muted-foreground hover:text-destructive"
          aria-label={`Delete ${category.name}`}
          title="Delete category"
          onClick={onDelete}
        >
          <Trash2 aria-hidden="true" className="size-4" />
        </Button>
      </div>
    </div>
  );
}
