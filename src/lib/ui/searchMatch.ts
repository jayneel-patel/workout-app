export type SearchOption = {
  value: string;
  label: string;
  searchText?: string;
};

/** Case-insensitive match: every typed word must appear in the label or extra search text. */
export function matchesSearch(option: SearchOption, query: string): boolean {
  const parts = query
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return true;
  const haystack = `${option.label} ${option.searchText ?? ""}`.toLowerCase();
  return parts.every((part) => haystack.includes(part));
}
