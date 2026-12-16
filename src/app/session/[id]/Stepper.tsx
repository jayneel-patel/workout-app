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
  return (
    <div className="space-y-1 text-sm">
      <span className="text-[var(--ink-muted)]">{label}</span>
      <InlineStepper
        label={label}
        value={value}
        onChange={onChange}
        step={step}
        min={min}
        emptyAs={emptyAs}
        wide={wide}
      />
    </div>
  );
}

/** Dense single-row stepper — for set tables and tight logging. */
export function InlineStepper({
  label,
  value,
  onChange,
  step = 1,
  min = 0,
  emptyAs = 0,
  wide,
  unit,
}: {
  label: string;
  value: string;
  onChange: (next: string) => void;
  step?: number;
  min?: number;
  emptyAs?: number;
  wide?: boolean;
  unit?: string;
}) {
  function bump(dir: -1 | 1) {
    const raw = value.trim() === "" ? emptyAs : Number(value);
    const base = Number.isFinite(raw) ? raw : emptyAs;
    const next = Math.max(min, Math.round((base + dir * step) * 1000) / 1000);
    onChange(String(next));
  }

  return (
    <div className="inline-flex items-center gap-0.5">
      <button
        type="button"
        aria-label={`Decrease ${label}`}
        onClick={() => bump(-1)}
        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[var(--line)] bg-[var(--bg-elevated)] text-base text-[var(--ink)] active:bg-[var(--accent-soft)] md:h-8 md:w-8"
      >
        −
      </button>
      <div className="relative">
        <input
          type="number"
          inputMode="decimal"
          aria-label={label}
          step={step}
          min={min}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className={`h-9 rounded-lg border border-[var(--line)] bg-[var(--control)] px-1.5 text-center text-sm tabular-nums text-[var(--ink)] outline-none focus:border-[var(--accent)] md:h-8 ${
            wide ? "w-[4.25rem]" : "w-14"
          } ${unit ? "pr-6" : ""}`}
        />
        {unit ? (
          <span className="pointer-events-none absolute inset-y-0 right-1.5 flex items-center text-[10px] text-[var(--ink-muted)]">
            {unit}
          </span>
        ) : null}
      </div>
      <button
        type="button"
        aria-label={`Increase ${label}`}
        onClick={() => bump(1)}
        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[var(--line)] bg-[var(--bg-elevated)] text-base text-[var(--ink)] active:bg-[var(--accent-soft)] md:h-8 md:w-8"
      >
        +
      </button>
    </div>
  );
}
