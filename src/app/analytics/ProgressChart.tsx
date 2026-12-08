"use client";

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

export function ProgressChart({
  data,
  title,
}: {
  data: ChartRow[];
  title: string;
}) {
  if (data.length === 0) {
    return <p className="text-sm text-[var(--ink-muted)]">No chart data yet for {title}.</p>;
  }

  return (
    <div className="space-y-2">
      <h3 className="font-[family-name:var(--font-sora)] text-base font-semibold text-[var(--ink)]">{title}</h3>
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
            <YAxis tick={{ fill: "var(--ink-muted)", fontSize: 11 }} width={40} />
            <Tooltip
              contentStyle={{
                background: "var(--bg-elevated)",
                border: "1px solid var(--line)",
                borderRadius: 8,
                fontSize: 12,
              }}
            />
            <Legend wrapperStyle={{ fontSize: 12 }} />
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
          </LineChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
