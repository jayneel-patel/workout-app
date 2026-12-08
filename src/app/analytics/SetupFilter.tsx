"use client";

import { useRouter } from "next/navigation";

/** Attribute chips for implement / angle / attachment on an exercise page. */
export function SetupFilter({
  basePath,
  implement,
  angle,
  attachment,
  implements: implementOpts,
  angles,
  attachments,
}: {
  basePath: string;
  implement?: string;
  angle?: string;
  attachment?: string;
  implements: string[];
  angles: string[];
  attachments: string[];
}) {
  const router = useRouter();

  function go(patch: { implement?: string; angle?: string; attachment?: string }) {
    const path = basePath.split("?")[0]!;
    const qs = new URLSearchParams(basePath.includes("?") ? basePath.split("?")[1] : "");
    const next = {
      implement: patch.implement ?? implement,
      angle: patch.angle ?? angle,
      attachment: patch.attachment ?? attachment,
    };
    for (const key of ["implement", "angle", "attachment"] as const) {
      qs.delete(key);
      const val = next[key];
      if (val && val !== "all") qs.set(key, val);
    }
    const q = qs.toString();
    router.push(q ? `${path}?${q}` : path);
  }

  function Chip({
    active,
    label,
    onClick,
  }: {
    active: boolean;
    label: string;
    onClick: () => void;
  }) {
    return (
      <button
        type="button"
        onClick={onClick}
        className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition ${
          active
            ? "bg-[var(--accent)] text-white"
            : "border border-[var(--line)] text-[var(--ink-muted)] hover:border-[var(--accent)]"
        }`}
      >
        {label}
      </button>
    );
  }

  return (
    <div className="space-y-3">
      <div className="space-y-1.5">
        <p className="text-xs uppercase tracking-[0.14em] text-[var(--ink-muted)]">Implement</p>
        <div className="flex flex-wrap gap-2">
          <Chip active={!implement || implement === "all"} label="All" onClick={() => go({ implement: "all" })} />
          {implementOpts.map((v) => (
            <Chip key={v} active={implement === v} label={v.replace(/_/g, " ")} onClick={() => go({ implement: v })} />
          ))}
        </div>
      </div>
      {angles.length > 0 ? (
        <div className="space-y-1.5">
          <p className="text-xs uppercase tracking-[0.14em] text-[var(--ink-muted)]">Angle</p>
          <div className="flex flex-wrap gap-2">
            <Chip active={!angle || angle === "all"} label="All" onClick={() => go({ angle: "all" })} />
            {angles.map((v) => (
              <Chip key={v} active={angle === v} label={v} onClick={() => go({ angle: v })} />
            ))}
          </div>
        </div>
      ) : null}
      {attachments.length > 0 ? (
        <div className="space-y-1.5">
          <p className="text-xs uppercase tracking-[0.14em] text-[var(--ink-muted)]">Attachment</p>
          <div className="flex flex-wrap gap-2">
            <Chip
              active={!attachment || attachment === "all"}
              label="All"
              onClick={() => go({ attachment: "all" })}
            />
            {attachments.map((v) => (
              <Chip
                key={v}
                active={attachment === v}
                label={v}
                onClick={() => go({ attachment: v })}
              />
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}
