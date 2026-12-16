"use client";

import { useRouter } from "next/navigation";

export function StartSessionButton({ templateId }: { templateId: string }) {
  const router = useRouter();

  return (
    <button
      type="button"
      onClick={() => router.push(`/session/setup?templateId=${templateId}`)}
      className="btn-primary !min-h-[44px] shrink-0 px-4 md:!min-h-0 md:py-2"
    >
      Start
    </button>
  );
}
