import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { supabase } from "../lib/supabase";
import { useAuth } from "../lib/auth";
import { StatusChip } from "../components/StatusChip";
import { isOverdue, STATUSES, PRIORITIES, type Status } from "../lib/workItems";
import type { Database } from "../lib/database.types";

type WorkItem = Database["public"]["Tables"]["work_items"]["Row"];
type Client = Database["public"]["Tables"]["clients"]["Row"];

export function DeveloperTasks() {
  const { profile, signOut } = useAuth();
  const navigate = useNavigate();
  const [items, setItems] = useState<WorkItem[]>([]);
  const [clients, setClients] = useState<Client[]>([]);
  const [statusFilter, setStatusFilter] = useState<Set<Status>>(new Set(STATUSES.filter((s) => s !== "done" && s !== "cancelled")));
  const [priorityFilter, setPriorityFilter] = useState<string>("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!profile) return;
    setError(null);
    const [{ data, error: e }, { data: cs }] = await Promise.all([
      supabase
        .from("work_items")
        .select("*")
        .or(`assignee_id.eq.${profile.id},created_by.eq.${profile.id}`)
        .is("parent_task_id", null)
        .eq("is_active", true)
        .order("due_date", { ascending: true, nullsFirst: false }),
      supabase.from("clients").select("*").order("name"),
    ]);
    if (e) setError(e.message);
    setItems(data ?? []);
    setClients(cs ?? []);
    setLoading(false);
  }, [profile]);

  useEffect(() => { void load(); }, [load]);

  const clientById = useMemo(() => {
    const m = new Map<string, Client>();
    for (const c of clients) m.set(c.id, c);
    return m;
  }, [clients]);

  const filtered = useMemo(() => {
    return items.filter((i) => {
      if (statusFilter.size > 0 && !statusFilter.has(i.status as Status)) return false;
      if (priorityFilter && i.priority !== priorityFilter) return false;
      return true;
    });
  }, [items, statusFilter, priorityFilter]);

  const grouped = useMemo(() => {
    const m = new Map<string, WorkItem[]>();
    for (const it of filtered) {
      const list = m.get(it.client_id) ?? [];
      list.push(it);
      m.set(it.client_id, list);
    }
    return m;
  }, [filtered]);

  function toggleStatus(s: Status) {
    setStatusFilter((prev) => {
      const next = new Set(prev);
      if (next.has(s)) next.delete(s);
      else next.add(s);
      return next;
    });
  }

  if (loading) return <div className="page-loading">Loading…</div>;

  return (
    <div className="page">
      <header className="topbar">
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <div className="admin-brand">
            <div className="logo"><span className="icon fill">schedule</span></div>
            TimeLog
          </div>
          <span className="badge">Tasks</span>
        </div>
        <div className="topbar-right">
          <Link to="/dashboard" className="ghost" style={{ display: "inline-flex", alignItems: "center", gap: 6, padding: "8px 14px", borderRadius: 6, color: "var(--on-surface)", textDecoration: "none" }}>
            <span className="icon sm">schedule</span> Timer
          </Link>
          <span className="muted">{profile?.display_name}</span>
          <button type="button" className="ghost" onClick={() => void signOut()}>
            <span className="icon sm">logout</span>Sign out
          </button>
        </div>
      </header>

      <main>
        <section>
          <div className="section-head">
            <h2>Your work items</h2>
          </div>
          {error && <div className="error">{error}</div>}

          <div className="filter-row">
            <div style={{ display: "flex", flexDirection: "column", gap: 4, flex: "1 1 auto" }}>
              <span className="label-caps">Status</span>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                {STATUSES.map((s) => (
                  <button
                    key={s}
                    type="button"
                    className={statusFilter.has(s) ? "primary" : "ghost"}
                    onClick={() => toggleStatus(s)}
                    style={{ padding: "4px 10px", fontSize: 12 }}
                  >
                    <StatusChip status={s} />
                  </button>
                ))}
              </div>
            </div>
            <label>
              <span>Priority</span>
              <select value={priorityFilter} onChange={(e) => setPriorityFilter(e.target.value)}>
                <option value="">All</option>
                {PRIORITIES.map((p) => <option key={p} value={p}>{p}</option>)}
              </select>
            </label>
          </div>

          {grouped.size === 0 ? (
            <div className="empty">No work items match these filters.</div>
          ) : (
            Array.from(grouped.entries()).map(([clientId, list]) => (
              <div key={clientId} style={{ marginBottom: 24 }}>
                <h3 style={{ marginBottom: 12, fontSize: 16, fontWeight: 600 }}>
                  {clientById.get(clientId)?.name ?? "Unknown client"}
                  <span className="muted small" style={{ marginLeft: 8 }}>({list.length})</span>
                </h3>
                <div style={{ display: "grid", gap: 8 }}>
                  {list.map((it) => (
                    <div
                      key={it.id}
                      className="card-surface"
                      style={{ padding: 14, cursor: "pointer", display: "flex", justifyContent: "space-between", alignItems: "center", gap: 16 }}
                      onClick={() => navigate(`/tasks/${it.id}`)}
                    >
                      <div style={{ flex: 1 }}>
                        <div style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 4 }}>
                          <StatusChip status={it.status} />
                          {it.priority && (
                            <span className="status-chip" style={{ background: "var(--warn-bg)", color: "var(--warn-text)", fontSize: 10 }}>{it.priority}</span>
                          )}
                          {isOverdue(it) && (
                            <span className="status-chip" style={{ background: "var(--error-container)", color: "var(--on-error-container)", fontSize: 10 }}>overdue</span>
                          )}
                        </div>
                        <div style={{ fontWeight: 600 }}>{it.title}</div>
                        <div className="muted small" style={{ marginTop: 4 }}>
                          {it.due_date ? `Due ${new Date(it.due_date).toLocaleDateString()}` : "No due date"}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ))
          )}
        </section>
      </main>
    </div>
  );
}
