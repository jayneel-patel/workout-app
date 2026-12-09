"use client";

/** Compact − value + control for gym-floor tapping without typing. */
export function Stepper({
  label,
  value,
  onChange,
  step = 1,
  min = 0,
  emptyAs = 0,
  wide,
}: {
  label: string;
  value: string;
  onChange: (next: string) => void;
  step?: number;
  min?: number;
  /** When the field is blank, treat as this for the first +/- tap. */
  emptyAs?: number;
  wide?: boolean;
}) {
  function bump(dir: -1 | 1) {
    const raw = value.trim() === "" ? emptyAs : Number(value);
    const base = Number.isFinite(raw) ? raw : emptyAs;
    const next = Math.max(min, Math.round((base + dir * step) * 1000) / 1000);
    onChange(String(next));
  }

  return (
    <div className="space-y-1 text-sm">
      <span className="text-[var(--ink-muted)]">{label}</span>
      <div className="flex items-center gap-1">
        <button
          type="button"
          aria-label={`Decrease ${label}`}
          onClick={() => bump(-1)}
          className="flex h-10 w-10 items-center justify-center rounded-md border border-[var(--line)] bg-[var(--bg-elevated)] text-lg font-medium text-[var(--ink)] transition hover:border-[var(--accent)] active:bg-[var(--accent)]/10"
        >
          −
        </button>
        <input
          type="number"
          step={step}
          min={min}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className={`h-10 rounded-md border border-[var(--line)] bg-[var(--bg-elevated)] px-2 text-center tabular-nums text-[var(--ink)] outline-none focus:border-[var(--accent)] ${
            wide ? "w-24" : "w-16"
          }`}
        />
        <button
          type="button"
          aria-label={`Increase ${label}`}
          onClick={() => bump(1)}
          className="flex h-10 w-10 items-center justify-center rounded-md border border-[var(--line)] bg-[var(--bg-elevated)] text-lg font-medium text-[var(--ink)] transition hover:border-[var(--accent)] active:bg-[var(--accent)]/10"
        >
          +
        </button>
      </div>
    </div>
  );
}

export function BiasStepper({
  label,
  value,
  onChange,
}: {
  label: string;
  value: number;
  onChange: (next: number) => void;
}) {
  const shown = value === 0 ? "plan" : value > 0 ? `+${value}` : String(value);
  return (
    <div className="flex items-center gap-2">
      <span className="text-xs text-[var(--ink-muted)]">{label}</span>
      <div className="flex items-center gap-1">
        <button
          type="button"
          aria-label={`Decrease ${label}`}
          onClick={() => onChange(value - 1)}
          className="flex h-8 w-8 items-center justify-center rounded-md border border-[var(--line)] text-sm text-[var(--ink)] hover:border-[var(--accent)]"
        >
          −
        </button>
        <span
          className={`min-w-[3rem] text-center text-xs font-medium tabular-nums ${
            value === 0 ? "text-[var(--ink-muted)]" : "text-[var(--ink)]"
          }`}
        >
          {shown}
        </span>
        <button
          type="button"
          aria-label={`Increase ${label}`}
          onClick={() => onChange(value + 1)}
          className="flex h-8 w-8 items-center justify-center rounded-md border border-[var(--line)] text-sm text-[var(--ink)] hover:border-[var(--accent)]"
        >
          +
        </button>
      </div>
    </div>
  );
}
