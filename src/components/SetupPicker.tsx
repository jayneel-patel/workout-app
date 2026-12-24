"use client";

import { useState } from "react";
import { SearchSelect } from "@/components/SearchSelect";

export type PickerVariant = {
  id: string;
  name: string;
  implement?: string | null;
  angle?: string | null;
  attachment?: string | null;
};

export function SetupPicker({
  exerciseId,
  variants,
  value,
  onChange,
  onVariantCreated,
  currentVariantId,
  emptyLabel = "Any setup",
  placeholder = "Search or add an attachment",
  className = "",
  disabled = false,
  "aria-label": ariaLabel,
}: {
  exerciseId: string;
  variants: PickerVariant[];
  value: string;
  onChange: (variantId: string) => void;
  onVariantCreated?: (variant: PickerVariant) => void;
  currentVariantId?: string | null;
  emptyLabel?: string;
  placeholder?: string;
  className?: string;
  disabled?: boolean;
  "aria-label"?: string;
}) {
  const [created, setCreated] = useState<PickerVariant[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const options = [...variants, ...created.filter((item) => !variants.some((variant) => variant.id === item.id))];

  async function createAttachment(name: string) {
    setError(null);
    setPending(true);
    try {
      const res = await fetch(`/api/exercises/${exerciseId}/variants`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, currentVariantId: currentVariantId || value || null }),
      });
      const data = (await res.json().catch(() => ({}))) as PickerVariant & { error?: string };
      if (!res.ok || !data.id) {
        setError(data.error ?? "Couldn’t add that attachment");
        return;
      }
      const variant = {
        id: data.id,
        name: data.name,
        implement: data.implement ?? null,
        angle: data.angle ?? null,
        attachment: data.attachment ?? null,
      };
      setCreated((prev) => (prev.some((item) => item.id === variant.id) ? prev : [...prev, variant]));
      onVariantCreated?.(variant);
      onChange(variant.id);
    } catch {
      setError("Couldn’t add that attachment");
    } finally {
      setPending(false);
    }
  }

  return (
    <div className={className}>
      <SearchSelect
        aria-label={ariaLabel}
        value={value}
        placeholder={placeholder}
        disabled={disabled || pending || !exerciseId}
        options={[
          { value: "", label: emptyLabel },
          ...options.map((variant) => ({
            value: variant.id,
            label: variant.name,
            searchText: [variant.implement, variant.angle, variant.attachment].filter(Boolean).join(" "),
          })),
        ]}
        onChange={onChange}
        onCreate={(name) => void createAttachment(name)}
        createLabel={(name) => `Add “${name}”`}
      />
      {error ? <p className="mt-1 text-xs text-[var(--danger)]">{error}</p> : null}
    </div>
  );
}
