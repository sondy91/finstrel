import { useEffect, useId, useRef, useState } from 'react';
import { Input } from '@/components/ui/input';
import { errorText } from '@/lib/planning';

type Category = { id: number; name: string; type: string };

export default function ExpenseCategorySelect({
  id,
  categories,
  value,
  disabled,
  onChange,
  onCreate,
}: {
  id: string;
  categories: Category[];
  value: number;
  disabled: boolean;
  onChange: (id: number) => void;
  onCreate: (name: string) => Promise<Category>;
}) {
  const listId = useId();
  const list = useRef<HTMLUListElement>(null);
  const [query, setQuery] = useState(() => categories.find((c) => c.id === value)?.name ?? '');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [error, setError] = useState('');
  const name = query.trim();
  const normalized = name.toLowerCase();
  const matches = categories.filter(
    (c) => c.type === 'Expense' && c.name.toLowerCase().includes(normalized)
  );
  const existing = categories.find((c) => c.name.trim().toLowerCase() === normalized);
  const canCreate = !!name && !existing;
  const optionCount = matches.length + Number(canCreate);
  const activeIndex = active >= 0 && active < optionCount ? active : -1;
  useEffect(() => {
    if (open && activeIndex >= 0) {
      list.current?.children[activeIndex]?.scrollIntoView?.({ block: 'nearest' });
    }
  }, [open, activeIndex]);

  const choose = (category: Category) => {
    setQuery(category.name);
    onChange(category.id);
    setOpen(false);
    setActive(-1);
    setError('');
  };
  const selectOption = async (index: number) => {
    if (disabled) return;
    if (index < matches.length) {
      choose(matches[index]);
    } else if (canCreate) {
      setError('');
      try {
        choose(await onCreate(name));
      } catch (e) {
        setError(errorText(e));
      }
    }
  };

  return (
    <div className="relative">
      <Input
        ref={(node) => {
          node?.setCustomValidity(value ? '' : 'Choose an expense category or create a new one.');
        }}
        id={id}
        role="combobox"
        autoComplete="off"
        aria-autocomplete="list"
        aria-expanded={open && !disabled}
        aria-controls={open && !disabled ? listId : undefined}
        aria-activedescendant={
          open && !disabled && activeIndex >= 0 ? `${listId}-${activeIndex}` : undefined
        }
        aria-describedby={`${listId}-help`}
        required
        disabled={disabled}
        value={query}
        placeholder="Search or create a category"
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onChange={(event) => {
          const text = event.target.value;
          setQuery(text);
          onChange(
            categories.find(
              (c) =>
                c.type === 'Expense' && c.name.trim().toLowerCase() === text.trim().toLowerCase()
            )?.id ?? 0
          );
          setOpen(true);
          setActive(-1);
          setError('');
        }}
        onKeyDown={(event) => {
          if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault();
            setOpen(true);
            setActive((index) =>
              optionCount
                ? index < 0
                  ? event.key === 'ArrowDown'
                    ? 0
                    : optionCount - 1
                  : (index + (event.key === 'ArrowDown' ? 1 : optionCount - 1)) % optionCount
                : -1
            );
          } else if (event.key === 'Enter' && open) {
            event.preventDefault();
            if (optionCount) void selectOption(activeIndex >= 0 ? activeIndex : 0);
          } else if (event.key === 'Escape' && open) {
            event.preventDefault();
            event.stopPropagation();
            setOpen(false);
          }
        }}
      />
      {open && !disabled && (
        <ul
          ref={list}
          id={listId}
          role="listbox"
          aria-label="Expense categories"
          className="absolute bottom-full z-50 mb-1 max-h-48 w-full overflow-y-auto rounded-md border bg-popover p-1 text-popover-foreground shadow-md"
        >
          {[...matches.map((c) => c.name), ...(canCreate ? [`Create “${name}”`] : [])].map(
            (label, index) => (
              <li
                key={index}
                id={`${listId}-${index}`}
                role="option"
                aria-selected={index < matches.length && matches[index].id === value}
                className={`cursor-pointer rounded-sm px-3 py-2 text-sm hover:bg-accent ${activeIndex === index ? 'bg-accent' : ''}`}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => void selectOption(index)}
                onMouseMove={() => setActive(index)}
              >
                {label}
              </li>
            )
          )}
          {!optionCount && (
            <li className="px-3 py-2 text-sm text-muted-foreground">
              No matching expense categories.
            </li>
          )}
        </ul>
      )}
      <p id={`${listId}-help`} className="mt-1 text-xs text-muted-foreground">
        Search existing expenses or type a new name and choose Create.
      </p>
      {existing?.type === 'Income' && (
        <p className="mt-1 text-xs text-destructive">
          An income category uses this name. Choose a different name.
        </p>
      )}
      {error && (
        <p role="alert" className="mt-1 text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
