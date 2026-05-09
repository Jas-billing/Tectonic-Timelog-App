import { useCallback, useEffect, useMemo, useState } from "react";
import { supabase } from "../lib/supabase";
import { formatHHMM } from "../lib/timer";
import { formatIstDateTime } from "../lib/timezone";
import type { Database } from "../lib/database.types";

type Audit = Database["public"]["Tables"]["time_session_audit_logs"]["Row"];
type User = Database["public"]["Tables"]["users"]["Row"];

const PAGE_SIZE = 25;

const FIELD_LABELS: Record<string, string> = {
  client_id: "Client",
  client_name_snapshot: "Client (snapshot)",
  task_id: "Task",
  task_name_snapshot: "Task (snapshot)",
  custom_task_name: "Custom task name",
  start_time: "Start time",
  end_time: "End time",
  duration_seconds: "Duration",
  notes: "Notes",
  auto_stopped: "Auto-stopped flag",
  stop_reason: "Stop reason",
  extension_count: "Extensions used",
  force_stop_note: "Force-stop note",
  force_stopped_by: "Force-stopped by",
  excluded_from_billing: "Excluded from billing",
  deleted_at: "Deleted",
  deleted_reason: "Delete reason",
  user_id: "Developer",
};

const FIELD_ORDER = [
  "deleted_at",
  "excluded_from_billing",
  "client_name_snapshot",
  "task_name_snapshot",
  "custom_task_name",
  "start_time",
  "end_time",
  "duration_seconds",
  "notes",
  "auto_stopped",
  "stop_reason",
  "force_stop_note",
];

const HIDE_FIELDS = new Set([
  "id",
  "created_at",
  "updated_at",
  "updated_by",
  "auto_stop_deadline",
  "last_modal_threshold",
  "client_id",
  "task_id",
  "user_id",
  "deleted_by",
  "force_stopped_by",
  "deleted_reason",
  "extension_count",
]);

type DiffEntry = { field: string; before: unknown; after: unknown };

function diff(prev: unknown, next: unknown): DiffEntry[] {
  if (typeof prev !== "object" || prev == null || typeof next !== "object" || next == null) {
    return [];
  }
  const a = prev as Record<string, unknown>;
  const b = next as Record<string, unknown>;
  const entries: DiffEntry[] = [];
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  for (const k of keys) {
    if (HIDE_FIELDS.has(k)) continue;
    if (JSON.stringify(a[k]) !== JSON.stringify(b[k])) {
      entries.push({ field: k, before: a[k], after: b[k] });
    }
  }
  // Sort by FIELD_ORDER, then alphabetical for the rest.
  entries.sort((x, y) => {
    const xi = FIELD_ORDER.indexOf(x.field);
    const yi = FIELD_ORDER.indexOf(y.field);
    if (xi !== -1 && yi !== -1) return xi - yi;
    if (xi !== -1) return -1;
    if (yi !== -1) return 1;
    return x.field.localeCompare(y.field);
  });
  return entries;
}

function formatValue(field: string, value: unknown): string {
  if (value == null || value === "") return "—";
  if (field === "start_time" || field === "end_time" || field === "deleted_at") {
    return formatIstDateTime(String(value));
  }
  if (field === "duration_seconds" && typeof value === "number") {
    return `${formatHHMM(value)} (${(value / 3600).toFixed(2)} h)`;
  }
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (typeof value === "string") return value;
  return JSON.stringify(value);
}

export function AdminAuditLogs() {
  const [logs, setLogs] = useState<Audit[]>([]);
  const [users, setUsers] = useState<User[]>([]);
  const [count, setCount] = useState(0);
  const [page, setPage] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const [{ data: us }, { data, error: e, count }] = await Promise.all([
      supabase.from("users").select("*"),
      supabase
        .from("time_session_audit_logs")
        .select("*", { count: "exact" })
        .order("created_at", { ascending: false })
        .range(page * PAGE_SIZE, page * PAGE_SIZE + PAGE_SIZE - 1),
    ]);
    if (e) setError(e.message);
    setUsers(us ?? []);
    setLogs(data ?? []);
    setCount(count ?? 0);
  }, [page]);

  useEffect(() => { void load(); }, [load]);

  const userById = useMemo(() => {
    const m = new Map<string, User>();
    for (const u of users) m.set(u.id, u);
    return m;
  }, [users]);

  return (
    <>
      <header className="topbar"><h1>Audit logs</h1></header>
      {error && <div className="error">{error}</div>}
      {logs.length === 0 ? (
        <div className="empty">No audit entries yet.</div>
      ) : (
        <div className="audit-list">
          {logs.map((l) => {
            const entries = diff(l.previous_values, l.new_values);
            const action = entries.find((e) => e.field === "deleted_at" && e.after)
              ? "delete"
              : entries.find((e) => e.field === "deleted_at" && !e.after)
              ? "restore"
              : entries.find((e) => e.field === "excluded_from_billing")
              ? entries.find((e) => e.field === "excluded_from_billing")!.after
                ? "exclude"
                : "include"
              : "edit";
            return (
              <details key={l.id} className="audit-card">
                <summary>
                  <span className="status-chip" style={{
                    background:
                      action === "delete" ? "var(--error-container)" :
                      action === "exclude" ? "var(--warn-bg)" :
                      "var(--surface-container-high)",
                    color:
                      action === "delete" ? "var(--on-error-container)" :
                      action === "exclude" ? "var(--warn-text)" :
                      "var(--on-surface-variant)",
                  }}>
                    {action}
                  </span>
                  <span>{formatIstDateTime(l.created_at)}</span>
                  <span className="muted small">by {userById.get(l.edited_by)?.display_name ?? "—"}</span>
                  <span className="muted small">session {l.session_id.slice(0, 8)}…</span>
                </summary>
                <p style={{ marginTop: 12 }}><strong>Reason:</strong> {l.edit_note}</p>
                {entries.length === 0 ? (
                  <p className="muted small">No tracked field changes (notes-only edit).</p>
                ) : (
                  <table className="log-table" style={{ marginTop: 8 }}>
                    <thead>
                      <tr>
                        <th>Field</th>
                        <th>Before</th>
                        <th>After</th>
                      </tr>
                    </thead>
                    <tbody>
                      {entries.map((d) => (
                        <tr key={d.field}>
                          <td className="small" style={{ fontWeight: 600 }}>
                            {FIELD_LABELS[d.field] ?? d.field}
                          </td>
                          <td className="small muted">{formatValue(d.field, d.before)}</td>
                          <td className="small">{formatValue(d.field, d.after)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </details>
            );
          })}
        </div>
      )}
      {count > PAGE_SIZE && (
        <div className="pagination">
          <button type="button" onClick={() => setPage((p) => Math.max(0, p - 1))} disabled={page === 0}>Prev</button>
          <span className="muted">Page {page + 1} of {Math.ceil(count / PAGE_SIZE)}</span>
          <button type="button" onClick={() => setPage((p) => p + 1)} disabled={(page + 1) * PAGE_SIZE >= count}>Next</button>
        </div>
      )}
    </>
  );
}
