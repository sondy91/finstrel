import { useCallback, useEffect, useState } from 'react';
import { ArrowDownLeft, ArrowUpRight, Folder, Pencil, Trash2 } from 'lucide-react';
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
import { cn } from '@/lib/utils';
import type { models } from '../../wailsjs/go/models';
import AddCategoryForm from '../components/AddCategoryForm';
import CategoryGroupForm from '@/components/CategoryGroupForm';
import type { CategoryGroup } from '@/lib/budgetFunding';
import {
  DeleteCategory,
  GetCategories,
  GetCategoryGroups,
  DeleteCategoryGroup,
} from '../wailsAdapter';

type Category = models.Category;
type Editor = { category: Category } | { group: CategoryGroup };

const sections = [
  { type: 'Income', title: 'Income', Icon: ArrowDownLeft },
  { type: 'Expense', title: 'Expenses', Icon: ArrowUpRight },
] as const;

export default function CategoriesPage() {
  const [categories, setCategories] = useState<Category[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');
  const [editor, setEditor] = useState<Editor | null>(null);
  const [categoryToDelete, setCategoryToDelete] = useState<Category | null>(null);
  const [deleteError, setDeleteError] = useState('');
  const [categoryGroups, setCategoryGroups] = useState<CategoryGroup[]>([]);
  const [groupEditor, setGroupEditor] = useState<CategoryGroup | null>(null);
  const [groupToDelete, setGroupToDelete] = useState<CategoryGroup | null>(null);
  const fetchCategories = useCallback(async () => {
    setIsLoading(true);
    setError('');
    try {
      const [cats, savedGroups] = await Promise.all([GetCategories(), GetCategoryGroups()]);
      setCategories(cats || []);
      setCategoryGroups(savedGroups || []);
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
  const creating = editor && 'group' in editor ? editor : null;
  const selectedGroup = editing
    ? categoryGroups.find((group) => group.categoryIds.includes(editing.id))
    : creating?.group;

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-8 sm:py-8">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Categories</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Organize income and expenses into groups. Plan amounts in Budgets.
          </p>
        </div>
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
        sections.map(({ type, title, Icon }) => {
          const sectionId = `categories-${type.toLowerCase()}`;
          const ungrouped = categories.filter(
            (category) =>
              category.type === type &&
              !categoryGroups.some((group) => group.categoryIds.includes(category.id))
          );
          const renderRow = (category: Category) => (
            <CategoryRow
              key={category.id}
              category={category}
              onEdit={() => setEditor({ category })}
              onDelete={() => setCategoryToDelete(category)}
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
                <div className="flex flex-wrap gap-2">
                  <Button
                    variant="ghost"
                    size="sm"
                    aria-label={`Create ${type.toLowerCase()} group`}
                    onClick={() => setGroupEditor({ id: 0, name: '', type, categoryIds: [] })}
                  >
                    Create group
                  </Button>
                </div>
              </div>
              <div className="space-y-3 p-3 sm:p-4">
                {categoryGroups
                  .filter((group) => group.type === type)
                  .map((group) => (
                    <article
                      key={group.id}
                      aria-label={`${group.name} category group`}
                      className="overflow-hidden rounded-xl border bg-muted/25"
                    >
                      <div className="flex items-center justify-between gap-3 border-b px-4 py-3">
                        <div>
                          <h3 className="flex items-center gap-2 font-bold">
                            <Folder
                              className="size-4 text-sky-600 dark:text-sky-400"
                              aria-hidden="true"
                            />
                            {group.name}
                          </h3>
                          <p className="mt-1 text-xs text-muted-foreground">
                            {group.categoryIds.length}{' '}
                            {group.categoryIds.length === 1 ? 'category' : 'categories'}
                          </p>
                        </div>
                        <div className="flex gap-1">
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => setGroupEditor(group)}
                            aria-label={`Edit ${group.name} group`}
                          >
                            Edit group
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            aria-label={`Remove ${group.name} group`}
                            onClick={() => setGroupToDelete(group)}
                          >
                            <Trash2 className="size-4" />
                          </Button>
                        </div>
                      </div>
                      <ul className="space-y-1 p-2">
                        {categories
                          .filter((category) => group.categoryIds.includes(category.id))
                          .map((category) => (
                            <li key={category.id}>{renderRow(category)}</li>
                          ))}
                      </ul>
                      {!group.categoryIds.length && (
                        <p className="px-4 pb-4 text-sm text-muted-foreground">
                          Add the first category to this group.
                        </p>
                      )}
                      <Button
                        type="button"
                        variant="ghost"
                        className="h-auto w-full justify-start rounded-none border-t px-4 py-3 text-muted-foreground"
                        aria-label={`Add category to ${group.name}`}
                        onClick={() => setEditor({ group })}
                      >
                        Add category
                      </Button>
                    </article>
                  ))}
                {ungrouped.length > 0 && (
                  <div className="space-y-2">
                    <h3 className="px-2 text-sm font-semibold text-muted-foreground">Ungrouped</h3>
                    <ul
                      aria-label={`Ungrouped ${title.toLowerCase()} categories`}
                      className="space-y-1.5"
                    >
                      {ungrouped.map((category) => (
                        <li key={category.id}>{renderRow(category)}</li>
                      ))}
                    </ul>
                  </div>
                )}
                {!ungrouped.length && !categoryGroups.some((group) => group.type === type) && (
                  <p className="px-2 py-3 text-sm text-muted-foreground">
                    Create a group to start adding {type === 'Income' ? 'income' : 'expense'}{' '}
                    categories.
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
                : creating
                  ? `Add to ${creating.group.name}`
                  : 'Add category'}
            </DialogTitle>
            <DialogDescription>
              Choose the category name and group. Its income or expense type follows the group.
            </DialogDescription>
          </DialogHeader>
          {editor && (
            <AddCategoryForm
              key={editing ? `edit-${editing.id}` : `new-${creating?.group.id}`}
              groups={categoryGroups}
              categoryToEdit={editing}
              initialGroupId={selectedGroup?.id}
              onCategoryAdded={(keepOpen) => {
                void fetchCategories();
                if (!keepOpen) setEditor(null);
              }}
            />
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={!!groupEditor} onOpenChange={(open) => !open && setGroupEditor(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {groupEditor?.id ? 'Edit category group' : 'Create category group'}
            </DialogTitle>
            <DialogDescription>
              Organize categories without changing their transactions or funded envelopes.
            </DialogDescription>
          </DialogHeader>
          {groupEditor && (
            <CategoryGroupForm
              group={groupEditor}
              categories={categories}
              onSaved={() => {
                setGroupEditor(null);
                void fetchCategories();
              }}
            />
          )}
        </DialogContent>
      </Dialog>
      <AlertDialog open={!!groupToDelete} onOpenChange={(open) => !open && setGroupToDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove {groupToDelete?.name} group?</AlertDialogTitle>
            <AlertDialogDescription>
              Categories become ungrouped. Their transactions, recurring bills, and budget envelopes
              stay intact.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (groupToDelete)
                  void DeleteCategoryGroup(groupToDelete.id)
                    .then(() => fetchCategories())
                    .catch((e) => setDeleteError(errorText(e)));
                setGroupToDelete(null);
              }}
            >
              Remove group
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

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
  category,
  onEdit,
  onDelete,
}: {
  category: Category;
  onEdit: () => void;
  onDelete: () => void;
}) {
  return (
    <div className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-2 rounded-md border bg-background/55 px-3 py-2">
      <p className="break-words text-sm font-semibold">{category.name}</p>
      <div className="flex gap-0.5">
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
