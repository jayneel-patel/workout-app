"use client";

import { useRouter } from "next/navigation";

export function StartSessionButton({
  templateId,
  date,
  status,
  variety,
  label = "Start",
}: {
  templateId: string;
  date?: string;
  status?: "planned" | "in_progress";
  variety?: boolean;
  label?: string;
}) {
  const router = useRouter();
  const params = new URLSearchParams({ templateId });
  if (date) params.set("date", date);
  if (status === "planned") params.set("status", "planned");
  if (variety) params.set("variety", "1");

  return (
    <button
      type="button"
      onClick={() => router.push(`/session/setup?${params.toString()}`)}
      className="btn-primary !min-h-[44px] shrink-0 px-4 md:!min-h-0 md:py-2"
    >
      {label}
    </button>
  );
}
