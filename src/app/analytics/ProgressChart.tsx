"use client";

import { useState } from "react";
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

export interface ChartRow {
  date: string;
  bestWeight: number | null;
  bestE1rm: number | null;
  sessionVolume: number | null;
}

type Metric = "strength" | "volume";

export function ProgressChart({
  data,
  title,
}: {
  data: ChartRow[];
  title: string;
}) {
  const [metric, setMetric] = useState<Metric>("strength");

  if (data.length === 0) {
    return <p className="text-sm text-[var(--ink-muted)]">No chart data yet for {title}.</p>;
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="font-[family-name:var(--font-sora)] text-base font-semibold text-[var(--ink)]">{title}</h3>
        <div className="flex gap-1">
          {(
            [
              ["strength", "Weight / e1RM"],
              ["volume", "Session volume"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setMetric(id)}
              className={`rounded-md px-2 py-1 text-[11px] font-medium transition ${
                metric === id
                  ? "bg-[var(--accent)] text-[var(--on-accent)]"
                  : "border border-[var(--line)] text-[var(--ink-muted)] hover:border-[var(--accent)]"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      <div className="h-56 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
            <CartesianGrid stroke="var(--line)" strokeDasharray="3 3" />
            <XAxis
              dataKey="date"
              tick={{ fill: "var(--ink-muted)", fontSize: 11 }}
              tickFormatter={(v: string) => v.slice(2)}
              minTickGap={28}
            />
            <YAxis tick={{ fill: "var(--ink-muted)", fontSize: 11 }} width={44} />
            <Tooltip
              contentStyle={{
                background: "var(--bg-elevated)",
                border: "1px solid var(--line)",
                borderRadius: 8,
                fontSize: 12,
                color: "var(--ink)",
              }}
            />
            <Legend wrapperStyle={{ fontSize: 12 }} />
            {metric === "strength" ? (
              <>
                <Line
                  type="monotone"
                  dataKey="bestWeight"
                  name="Best weight"
                  stroke="var(--accent)"
                  strokeWidth={2}
                  dot={false}
                  connectNulls
                />
                <Line
                  type="monotone"
                  dataKey="bestE1rm"
                  name="e1RM (est.)"
                  stroke="var(--accent-deep)"
                  strokeWidth={2}
                  strokeDasharray="4 4"
                  dot={false}
                  connectNulls
                />
              </>
            ) : (
              <Line
                type="monotone"
                dataKey="sessionVolume"
                name="Session volume"
                stroke="var(--accent)"
                strokeWidth={2}
                dot={false}
                connectNulls
              />
            )}
          </LineChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
