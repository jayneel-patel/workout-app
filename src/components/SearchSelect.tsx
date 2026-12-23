"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { matchesSearch, type SearchOption } from "@/lib/ui/searchMatch";

export function SearchSelect({
  value,
  options,
  onChange,
  placeholder = "Search",
  emptyLabel = "No matches",
  allowCustom = false,
  onCreate,
  createLabel = (query) => `Add “${query}”`,
  disabled = false,
  className = "",
  "aria-label": ariaLabel,
}: {
  value: string;
  options: SearchOption[];
  onChange: (next: string) => void;
  placeholder?: string;
  emptyLabel?: string;
  allowCustom?: boolean;
  onCreate?: (query: string) => void;
  createLabel?: (query: string) => string;
  disabled?: boolean;
  className?: string;
  "aria-label"?: string;
}) {
  const listId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);

  const selected = options.find((option) => option.value === value);
  const closedLabel = selected?.label ?? (allowCustom ? value : "");

  const filtered = useMemo(
    () => options.filter((option) => matchesSearch(option, open ? query : "")),
    [options, open, query],
  );
  const typed = query.trim();
  const exactMatch = options.some((option) => option.label.toLowerCase() === typed.toLowerCase());
  const canCreate = Boolean(onCreate) && typed.length > 0 && !exactMatch;
  const optionCount = filtered.length + (canCreate ? 1 : 0);

  useEffect(() => {
    function onPointer(event: MouseEvent) {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", onPointer);
    return () => document.removeEventListener("mousedown", onPointer);
  }, []);

  function choose(next: string) {
    onChange(next);
    setQuery("");
    setOpen(false);
  }

  function createTyped() {
    if (!onCreate || !typed) return;
    onCreate(typed);
    setQuery("");
    setOpen(false);
  }

  function commitTyped() {
    if (!allowCustom) {
      setOpen(false);
      setQuery("");
      return;
    }
    if (!typed) {
      setOpen(false);
      return;
    }
    const exact = options.find((option) => option.label.toLowerCase() === typed.toLowerCase());
    choose(exact ? exact.value : typed);
  }

  return (
    <div ref={rootRef} className={`relative ${className}`}>
      <input
        role="combobox"
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-label={ariaLabel}
        disabled={disabled}
        value={open ? query : closedLabel}
        placeholder={placeholder}
        onFocus={() => {
          setOpen(true);
          setQuery("");
          setActive(0);
        }}
        onChange={(event) => {
          setOpen(true);
          setQuery(event.target.value);
          setActive(0);
        }}
        onBlur={() => {
          window.setTimeout(() => {
            if (!rootRef.current?.contains(document.activeElement)) commitTyped();
          }, 0);
        }}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown") {
            event.preventDefault();
            setOpen(true);
            setActive((index) => Math.min(index + 1, Math.max(optionCount - 1, 0)));
          } else if (event.key === "ArrowUp") {
            event.preventDefault();
            setActive((index) => Math.max(index - 1, 0));
          } else if (event.key === "Enter") {
            event.preventDefault();
            if (canCreate && active === filtered.length) {
              createTyped();
              return;
            }
            const option = filtered[active];
            if (option) choose(option.value);
            else if (canCreate) createTyped();
            else commitTyped();
          } else if (event.key === "Escape") {
            setOpen(false);
            setQuery("");
          }
        }}
        className="block w-full rounded-md border border-[var(--line)] bg-[var(--control)] px-3 py-2 text-sm text-[var(--ink)] outline-none focus:border-[var(--accent)] disabled:opacity-60"
      />
      {open ? (
        <ul
          id={listId}
          role="listbox"
          className="absolute z-30 mt-1 max-h-56 w-full overflow-auto rounded-md border border-[var(--line)] bg-[var(--bg-elevated)] py-1 shadow-[var(--shadow)]"
        >
          {filtered.length === 0 && !canCreate ? (
            <li>
              {allowCustom && query.trim() ? (
                <button
                  type="button"
                  className="block w-full px-3 py-2 text-left text-sm text-[var(--ink)] hover:bg-[var(--accent-soft)]"
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => choose(query.trim())}
                >
                  Use “{query.trim()}”
                </button>
              ) : (
                <p className="px-3 py-2 text-sm text-[var(--ink-muted)]">{emptyLabel}</p>
              )}
            </li>
          ) : (
            filtered.map((option, index) => (
              <li key={option.value || option.label} role="option" aria-selected={option.value === value}>
                <button
                  type="button"
                  className={`block w-full px-3 py-2 text-left text-sm ${
                    index === active
                      ? "bg-[var(--accent-soft)] text-[var(--ink)]"
                      : "text-[var(--ink)] hover:bg-[var(--accent-soft)]"
                  }`}
                  onMouseDown={(event) => event.preventDefault()}
                  onMouseEnter={() => setActive(index)}
                  onClick={() => choose(option.value)}
                >
                  {option.label}
                </button>
              </li>
            ))
          )}
          {canCreate ? (
            <li role="option" aria-selected={false}>
              <button
                type="button"
                className={`block w-full px-3 py-2 text-left text-sm ${
                  active === filtered.length
                    ? "bg-[var(--accent-soft)] text-[var(--ink)]"
                    : "text-[var(--accent)] hover:bg-[var(--accent-soft)]"
                }`}
                onMouseDown={(event) => event.preventDefault()}
                onMouseEnter={() => setActive(filtered.length)}
                onClick={() => createTyped()}
              >
                {createLabel(typed)}
              </button>
            </li>
          ) : null}
        </ul>
      ) : null}
    </div>
  );
}
