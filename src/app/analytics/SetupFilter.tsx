"use client";

import { useRouter } from "next/navigation";

/** Attribute chips for implement / angle / attachment / grip on an exercise page. */
export function SetupFilter({
  basePath,
  implement,
  angle,
  attachment,
  grip,
  implements: implementOpts,
  angles,
  attachments,
  grips = [],
}: {
  basePath: string;
  implement?: string;
  angle?: string;
  attachment?: string;
  grip?: string;
  implements: string[];
  angles: string[];
  attachments: string[];
  grips?: string[];
}) {
  const router = useRouter();

  function go(patch: { implement?: string; angle?: string; attachment?: string; grip?: string }) {
    const path = basePath.split("?")[0]!;
    const qs = new URLSearchParams(basePath.includes("?") ? basePath.split("?")[1] : "");
    const next = {
      implement: patch.implement ?? implement,
      angle: patch.angle ?? angle,
      attachment: patch.attachment ?? attachment,
      grip: patch.grip ?? grip,
    };
    for (const key of ["implement", "angle", "attachment", "grip"] as const) {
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
            ? "bg-[var(--accent)] text-[var(--on-accent)]"
            : "border border-[var(--line)] text-[var(--ink-muted)] hover:border-[var(--accent)]"
        }`}
      >
        {label}
      </button>
    );
  }

  function Row({
    title,
    value,
    options,
    onAll,
    onPick,
  }: {
    title: string;
    value?: string;
    options: string[];
    onAll: () => void;
    onPick: (v: string) => void;
  }) {
    if (options.length === 0) return null;
    return (
      <div className="space-y-1.5">
        <p className="text-xs uppercase tracking-[0.14em] text-[var(--ink-muted)]">{title}</p>
        <div className="flex flex-wrap gap-2">
          <Chip active={!value || value === "all"} label="All" onClick={onAll} />
          {options.map((v) => (
            <Chip key={v} active={value === v} label={v.replace(/_/g, " ")} onClick={() => onPick(v)} />
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <Row
        title="Implement"
        value={implement}
        options={implementOpts}
        onAll={() => go({ implement: "all" })}
        onPick={(v) => go({ implement: v })}
      />
      <Row title="Angle" value={angle} options={angles} onAll={() => go({ angle: "all" })} onPick={(v) => go({ angle: v })} />
      <Row
        title="Attachment"
        value={attachment}
        options={attachments}
        onAll={() => go({ attachment: "all" })}
        onPick={(v) => go({ attachment: v })}
      />
      <Row title="Grip" value={grip} options={grips} onAll={() => go({ grip: "all" })} onPick={(v) => go({ grip: v })} />
    </div>
  );
}
