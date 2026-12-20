"use client";

import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

export function VolumeChart({
  data,
}: {
  data: { weekStart: string; sessionCount: number; volume: number; setCount: number }[];
}) {
  if (data.length === 0) {
    return <p className="text-sm text-[var(--ink-muted)]">No weekly volume in this range.</p>;
  }

  const trimmed = data.slice(-26).map((row) => ({
    ...row,
    avgSets: row.sessionCount > 0 ? Math.round((row.setCount / row.sessionCount) * 10) / 10 : 0,
  }));

  return (
    <div className="space-y-8">
      <div className="h-64 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={trimmed} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
            <CartesianGrid stroke="var(--line)" strokeDasharray="3 3" />
            <XAxis
              dataKey="weekStart"
              tick={{ fill: "var(--ink-muted)", fontSize: 11 }}
              tickFormatter={(v: string) => v.slice(5)}
              minTickGap={24}
            />
            <YAxis yAxisId="vol" tick={{ fill: "var(--ink-muted)", fontSize: 11 }} width={48} />
            <YAxis
              yAxisId="sess"
              orientation="right"
              tick={{ fill: "var(--ink-muted)", fontSize: 11 }}
              width={28}
              allowDecimals={false}
            />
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
            <Bar yAxisId="vol" dataKey="volume" name="Volume" fill="var(--accent)" radius={[3, 3, 0, 0]} />
            <Bar
              yAxisId="sess"
              dataKey="sessionCount"
              name="Frequency"
              fill="var(--accent-deep)"
              radius={[3, 3, 0, 0]}
            />
          </BarChart>
        </ResponsiveContainer>
      </div>

      <div className="h-52 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={trimmed} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
            <CartesianGrid stroke="var(--line)" strokeDasharray="3 3" />
            <XAxis
              dataKey="weekStart"
              tick={{ fill: "var(--ink-muted)", fontSize: 11 }}
              tickFormatter={(v: string) => v.slice(5)}
              minTickGap={24}
            />
            <YAxis tick={{ fill: "var(--ink-muted)", fontSize: 11 }} width={36} />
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
            <Line
              type="monotone"
              dataKey="avgSets"
              name="Avg sets / workout"
              stroke="var(--accent)"
              strokeWidth={2}
              dot={false}
            />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
