"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { SetupPicker } from "@/components/SetupPicker";

export function AddAttachmentForm({
  exerciseId,
  variants,
}: {
  exerciseId: string;
  variants: { id: string; name: string; attachment: string | null }[];
}) {
  const router = useRouter();
  const [value, setValue] = useState("");
  const [rows, setRows] = useState(variants);

  return (
    <div className="space-y-2">
      <p className="text-sm text-[var(--ink-muted)]">Add an attachment for this movement. It stays available for later workouts and progress.</p>
      <SetupPicker
        aria-label="Add attachment"
        exerciseId={exerciseId}
        variants={rows}
        value={value}
        emptyLabel="Choose a setup"
        onChange={setValue}
        onVariantCreated={(variant) => {
          setRows((prev) =>
            prev.some((row) => row.id === variant.id)
              ? prev
              : [...prev, { id: variant.id, name: variant.name, attachment: variant.attachment ?? null }],
          );
          router.refresh();
        }}
      />
    </div>
  );
}
