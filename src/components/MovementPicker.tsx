"use client";

import { useState } from "react";
import { SearchSelect } from "@/components/SearchSelect";

export type PickerExercise = {
  id: string;
  name: string;
  uses?: number;
  searchText?: string;
};

export function MovementPicker({
  exercises,
  value,
  onChange,
  onExerciseCreated,
  placeholder = "Search or add a movement",
  className = "",
  "aria-label": ariaLabel,
}: {
  exercises: PickerExercise[];
  value: string;
  onChange: (exerciseId: string) => void;
  onExerciseCreated?: (exercise: PickerExercise) => void;
  placeholder?: string;
  className?: string;
  "aria-label"?: string;
}) {
  const [created, setCreated] = useState<PickerExercise[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const options = [...exercises, ...created.filter((item) => !exercises.some((ex) => ex.id === item.id))];

  async function createMovement(name: string) {
    setError(null);
    setPending(true);
    try {
      const res = await fetch("/api/exercises", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name }),
      });
      const data = (await res.json().catch(() => ({}))) as PickerExercise & { error?: string };
      if (!res.ok || !data.id) {
        setError(data.error ?? "Couldn’t add that movement");
        return;
      }
      const exercise = { id: data.id, name: data.name, uses: data.uses ?? 0, searchText: data.searchText ?? name };
      setCreated((prev) => (prev.some((item) => item.id === exercise.id) ? prev : [...prev, exercise]));
      onExerciseCreated?.(exercise);
      onChange(exercise.id);
    } catch {
      setError("Couldn’t add that movement");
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
        disabled={pending}
        options={options.map((exercise) => ({
          value: exercise.id,
          label: exercise.name,
          searchText: exercise.searchText,
        }))}
        onChange={onChange}
        onCreate={(name) => void createMovement(name)}
        createLabel={(name) => `Add “${name}”`}
      />
      {error ? <p className="mt-1 text-xs text-[var(--danger)]">{error}</p> : null}
    </div>
  );
}
