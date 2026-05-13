import { useEffect, useMemo, useState } from "react";
import {
  PieChart, Pie, Cell, Tooltip, Legend,
  BarChart, Bar, XAxis, YAxis, CartesianGrid,
  LineChart, Line, ResponsiveContainer,
} from "recharts";
import { supabase } from "../../lib/supabase";
import { STATUSES, STATUS_COLORS, STATUS_LABELS, type Status, type WorkItem } from "../../lib/workItems";

type RpcArgs = {
  p_client_id?: string | null;
  p_status?: string[] | null;
  p_priority?: string[] | null;
  p_assignee_id?: string | null;
  p_due_from?: string | null;
  p_due_to?: string | null;
  p_created_from?: string | null;
  p_created_to?: string | null;
};

export function TasksCharts({
  rpcArgs,
  items,
}: {
  rpcArgs: RpcArgs;
  items: WorkItem[];
}) {
  const [statusCounts, setStatusCounts] = useState<{ status: string; count: number }[]>([]);
  const [assigneeCounts, setAssigneeCounts] = useState<{ assignee_id: string | null; display_name: string; status: string; count: number }[]>([]);
  const [clientCounts, setClientCounts] = useState<{ client_id: string; client_name: string; status: string; count: number }[]>([]);
  const [completion, setCompletion] = useState<{ week_start: string; completed: number }[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      setLoading(true);
      const [s, a, c, r] = await Promise.all([
        supabase.rpc("work_items_status_counts", rpcArgs),
        supabase.rpc("work_items_assignee_counts", rpcArgs),
        supabase.rpc("work_items_client_counts", rpcArgs),
        supabase.rpc("work_items_completion_rate", {
          p_client_id: rpcArgs.p_client_id ?? null,
          p_assignee_id: rpcArgs.p_assignee_id ?? null,
        }),
      ]);
      if (cancelled) return;
      setStatusCounts((s.data ?? []) as { status: string; count: number }[]);
      setAssigneeCounts((a.data ?? []) as { assignee_id: string | null; display_name: string; status: string; count: number }[]);
      setClientCounts((c.data ?? []) as { client_id: string; client_name: string; status: string; count: number }[]);
      setCompletion((r.data ?? []) as { week_start: string; completed: number }[]);
      setLoading(false);
    })();
    return () => { cancelled = true; };
  }, [rpcArgs]);

  // Reshape assignee/client rows into one row per group with one column per
  // status — Recharts stacked bar needs that shape.
  const byAssignee = useMemo(() => reshapeByGroup(assigneeCounts, "display_name"), [assigneeCounts]);
  const byClient = useMemo(() => reshapeByGroup(clientCounts.map(r => ({ ...r, _key: r.client_name })), "_key"), [clientCounts]);

  // Client-computed: overdue + upcoming deadlines come from the same filtered items.
  const now = Date.now();
  const overdue = items.filter((i) =>
    i.due_date && new Date(i.due_date).getTime() < now &&
    i.status !== "done" && i.status !== "cancelled",
  );
  const upcoming = items.filter((i) => {
    if (!i.due_date) return false;
    if (i.status === "done" || i.status === "cancelled") return false;
    const t = new Date(i.due_date).getTime();
    return t >= now && t < now + 30 * 24 * 60 * 60 * 1000;
  }).sort((a, b) => (a.due_date! < b.due_date! ? -1 : 1));

  if (loading) return <div className="page-loading">Loading charts…</div>;

  return (
    <div style={{ display: "grid", gap: 24 }}>
      {/* Top stat row */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 12 }}>
        <StatCard label="Open" value={items.filter(i => i.status !== "done" && i.status !== "cancelled").length} />
        <StatCard label="In progress" value={items.filter(i => i.status === "in_progress").length} tint="secondary" />
        <StatCard label="Overdue" value={overdue.length} tint="error" />
        <StatCard label="Done" value={items.filter(i => i.status === "done").length} tint="muted" />
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 24 }}>
        <Panel title="Status distribution">
          <ResponsiveContainer width="100%" height={280}>
            <PieChart>
              <Pie
                data={statusCounts.map(s => ({ name: STATUS_LABELS[s.status as Status] ?? s.status, value: Number(s.count), status: s.status }))}
                dataKey="value"
                nameKey="name"
                outerRadius={90}
                label={(entry) => `${entry.name}: ${entry.value}`}
              >
                {statusCounts.map((entry, idx) => (
                  <Cell key={idx} fill={STATUS_COLORS[entry.status as Status]?.bg ?? "#999"} />
                ))}
              </Pie>
              <Tooltip />
              <Legend />
            </PieChart>
          </ResponsiveContainer>
        </Panel>

        <Panel title="Weekly completion rate">
          {completion.length === 0 ? (
            <div className="empty">No completed tasks in the last 12 weeks.</div>
          ) : (
            <ResponsiveContainer width="100%" height={280}>
              <LineChart data={completion.map(r => ({ ...r, completed: Number(r.completed), week: new Date(r.week_start).toLocaleDateString(undefined, { month: "short", day: "numeric" }) }))}>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis dataKey="week" />
                <YAxis allowDecimals={false} />
                <Tooltip />
                <Line type="monotone" dataKey="completed" stroke="var(--primary)" strokeWidth={2} dot={{ r: 4 }} />
              </LineChart>
            </ResponsiveContainer>
          )}
        </Panel>

        <Panel title="Tasks by assignee">
          <ResponsiveContainer width="100%" height={Math.max(220, byAssignee.length * 36)}>
            <BarChart data={byAssignee} layout="vertical" margin={{ left: 24 }}>
              <CartesianGrid strokeDasharray="3 3" />
              <XAxis type="number" allowDecimals={false} />
              <YAxis dataKey="display_name" type="category" width={120} />
              <Tooltip />
              <Legend />
              {STATUSES.map(s => (
                <Bar key={s} dataKey={s} stackId="status" name={STATUS_LABELS[s as Status]} fill={STATUS_COLORS[s as Status].bg} />
              ))}
            </BarChart>
          </ResponsiveContainer>
        </Panel>

        <Panel title="Tasks by client">
          <ResponsiveContainer width="100%" height={Math.max(220, byClient.length * 36)}>
            <BarChart data={byClient} layout="vertical" margin={{ left: 24 }}>
              <CartesianGrid strokeDasharray="3 3" />
              <XAxis type="number" allowDecimals={false} />
              <YAxis dataKey="_key" type="category" width={120} />
              <Tooltip />
              <Legend />
              {STATUSES.map(s => (
                <Bar key={s} dataKey={s} stackId="status" name={STATUS_LABELS[s as Status]} fill={STATUS_COLORS[s as Status].bg} />
              ))}
            </BarChart>
          </ResponsiveContainer>
        </Panel>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 24 }}>
        <Panel title={`Overdue (${overdue.length})`}>
          {overdue.length === 0 ? (
            <div className="empty">Nothing overdue 🎉</div>
          ) : (
            <ul className="notif-list" style={{ maxHeight: 320, overflowY: "auto" }}>
              {overdue.slice(0, 20).map((i) => (
                <li key={i.id} className="notif-row">
                  <span className="icon" style={{ color: "var(--error)" }}>warning</span>
                  <div style={{ flex: 1 }}>
                    <div style={{ fontWeight: 600 }}>{i.title}</div>
                    <div className="muted small">Due {new Date(i.due_date!).toLocaleDateString()}</div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Panel>

        <Panel title={`Upcoming (next 30 days, ${upcoming.length})`}>
          {upcoming.length === 0 ? (
            <div className="empty">No deadlines in the next 30 days.</div>
          ) : (
            <ul className="notif-list" style={{ maxHeight: 320, overflowY: "auto" }}>
              {upcoming.slice(0, 30).map((i) => (
                <li key={i.id} className="notif-row">
                  <span className="icon">calendar_today</span>
                  <div style={{ flex: 1 }}>
                    <div style={{ fontWeight: 600 }}>{i.title}</div>
                    <div className="muted small">Due {new Date(i.due_date!).toLocaleDateString()}</div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
    </div>
  );
}

function Panel({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="card-surface" style={{ padding: 16 }}>
      <h3 style={{ margin: "0 0 12px", fontSize: 14, fontWeight: 600 }}>{title}</h3>
      {children}
    </div>
  );
}

function StatCard({ label, value, tint }: { label: string; value: number; tint?: "secondary" | "error" | "muted" }) {
  const bg =
    tint === "secondary" ? "var(--secondary-container)" :
    tint === "error" ? "var(--error-container)" :
    tint === "muted" ? "var(--surface-container)" :
    "var(--primary-container)";
  const fg =
    tint === "secondary" ? "var(--on-secondary-container)" :
    tint === "error" ? "var(--on-error-container)" :
    tint === "muted" ? "var(--on-surface-variant)" :
    "var(--on-primary-container)";
  return (
    <div className="card-surface" style={{ padding: 16, background: bg, color: fg }}>
      <div className="label-caps" style={{ opacity: 0.8 }}>{label}</div>
      <div style={{ fontSize: 28, fontWeight: 700, marginTop: 4 }}>{value}</div>
    </div>
  );
}

function reshapeByGroup<T extends { status: string; count: number | bigint }>(
  rows: T[],
  groupKey: keyof T,
): Array<Record<string, number | string>> {
  const out = new Map<string | number, Record<string, number | string>>();
  for (const row of rows) {
    const key = String(row[groupKey] ?? "—");
    const entry = out.get(key) ?? { [String(groupKey)]: key };
    entry[row.status] = (entry[row.status] as number | undefined ?? 0) + Number(row.count);
    out.set(key, entry);
  }
  return Array.from(out.values());
}
