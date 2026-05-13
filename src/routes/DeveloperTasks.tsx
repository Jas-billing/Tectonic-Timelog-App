import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "../lib/supabase";
import { useAuth } from "../lib/auth";
import { StatusChip } from "../components/StatusChip";
import { DeveloperTabs } from "../components/DeveloperTabs";
import { NotificationBell } from "../components/NotificationBell";
import { isOverdue, STATUSES, PRIORITIES, STATUS_LABELS, type Status } from "../lib/workItems";
import type { Database } from "../lib/database.types";

type WorkItem = Database["public"]["Tables"]["work_items"]["Row"];
type Client = Database["public"]["Tables"]["clients"]["Row"];
type TaskClass = Database["public"]["Tables"]["tasks"]["Row"];
type Checklist = Database["public"]["Tables"]["work_item_checklist_items"]["Row"];

export function DeveloperTasks() {
  const { profile, signOut } = useAuth();
  const navigate = useNavigate();
  const [items, setItems] = useState<WorkItem[]>([]);
  const [clients, setClients] = useState<Client[]>([]);
  const [classes, setClasses] = useState<TaskClass[]>([]);
  const [checklistByItem, setChecklistByItem] = useState<Map<string, { done: number; total: number }>>(new Map());
  const [statusFilter, setStatusFilter] = useState<string>("open"); // 'all' | 'open' | one of STATUSES
  const [priorityFilter, setPriorityFilter] = useState<string>("");
  const [classFilter, setClassFilter] = useState<string>("");
  const [dueFromFilter, setDueFromFilter] = useState<string>("");
  const [dueToFilter, setDueToFilter] = useState<string>("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!profile) return;
    setError(null);
    const [{ data, error: e }, { data: cs }, { data: cls }] = await Promise.all([
      supabase
        .from("work_items")
        .select("*")
        .or(`assignee_id.eq.${profile.id},created_by.eq.${profile.id}`)
        .is("parent_task_id", null)
        .eq("is_active", true)
        .order("due_date", { ascending: true, nullsFirst: false }),
      supabase.from("clients").select("*").order("name"),
      supabase.from("tasks").select("*").order("name"),
    ]);
    if (e) setError(e.message);
    const list = (data ?? []) as WorkItem[];
    setItems(list);
    setClients(cs ?? []);
    setClasses(cls ?? []);

    if (list.length > 0) {
      const ids = list.map((x) => x.id);
      const { data: cl } = await supabase
        .from("work_item_checklist_items")
        .select("work_item_id, is_checked")
        .in("work_item_id", ids);
      const m = new Map<string, { done: number; total: number }>();
      for (const c of (cl ?? []) as Pick<Checklist, "work_item_id" | "is_checked">[]) {
        const entry = m.get(c.work_item_id) ?? { done: 0, total: 0 };
        entry.total += 1;
        if (c.is_checked) entry.done += 1;
        m.set(c.work_item_id, entry);
      }
      setChecklistByItem(m);
    } else {
      setChecklistByItem(new Map());
    }
    setLoading(false);
  }, [profile]);

  useEffect(() => { void load(); }, [load]);

  const clientById = useMemo(() => {
    const m = new Map<string, Client>();
    for (const c of clients) m.set(c.id, c);
    return m;
  }, [clients]);
  const classById = useMemo(() => {
    const m = new Map<string, TaskClass>();
    for (const c of classes) m.set(c.id, c);
    return m;
  }, [classes]);

  const filtered = useMemo(() => {
    return items.filter((i) => {
      if (statusFilter === "open") {
        if (i.status === "done" || i.status === "cancelled") return false;
      } else if (statusFilter !== "all" && i.status !== statusFilter) {
        return false;
      }
      if (priorityFilter && i.priority !== priorityFilter) return false;
      if (classFilter && i.task_class_id !== classFilter) return false;
      if (dueFromFilter && (!i.due_date || i.due_date < dueFromFilter)) return false;
      if (dueToFilter && (!i.due_date || i.due_date > dueToFilter)) return false;
      return true;
    });
  }, [items, statusFilter, priorityFilter, classFilter, dueFromFilter, dueToFilter]);

  const grouped = useMemo(() => {
    const m = new Map<string, WorkItem[]>();
    for (const it of filtered) {
      const list = m.get(it.client_id) ?? [];
      list.push(it);
      m.set(it.client_id, list);
    }
    return m;
  }, [filtered]);

  if (loading) return <div className="page-loading">Loading…</div>;

  return (
    <div className="page">
      <header className="topbar">
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <div className="admin-brand">
            <div className="logo"><span className="icon fill">schedule</span></div>
            TimeLog
          </div>
          <span className="badge">Developer</span>
        </div>
        <div className="topbar-right">
          <NotificationBell />
          <span className="muted">{profile?.display_name}</span>
          <button type="button" className="ghost" onClick={() => void signOut()}>
            <span className="icon sm">logout</span>Sign out
          </button>
        </div>
      </header>

      <DeveloperTabs />

      <main>
        <div style={{ marginBottom: 16 }}>
          <h2 style={{ margin: 0 }}>Your work items</h2>
          <p className="muted">
            {filtered.length} of {items.length} {items.length === 1 ? "item" : "items"} match these filters.
          </p>
        </div>

        {error && <div className="error">{error}</div>}

        <div className="filter-row">
          <label>
            <span>Status</span>
            <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
              <option value="open">Open (not done / cancelled)</option>
              <option value="all">All</option>
              {STATUSES.map((s) => <option key={s} value={s}>{STATUS_LABELS[s as Status]}</option>)}
            </select>
          </label>
          <label>
            <span>Priority</span>
            <select value={priorityFilter} onChange={(e) => setPriorityFilter(e.target.value)}>
              <option value="">All</option>
              {PRIORITIES.map((p) => <option key={p} value={p}>{p}</option>)}
            </select>
          </label>
          <label>
            <span>Task class</span>
            <select value={classFilter} onChange={(e) => setClassFilter(e.target.value)}>
              <option value="">All</option>
              {clients.map((c) => {
                const list = classes.filter((cl) => cl.client_id === c.id);
                if (list.length === 0) return null;
                return (
                  <optgroup key={c.id} label={c.name}>
                    {list.map((cl) => <option key={cl.id} value={cl.id}>{cl.name}</option>)}
                  </optgroup>
                );
              })}
            </select>
          </label>
          <label>
            <span>Due from</span>
            <input type="date" value={dueFromFilter} onChange={(e) => setDueFromFilter(e.target.value)} />
          </label>
          <label>
            <span>Due to</span>
            <input type="date" value={dueToFilter} onChange={(e) => setDueToFilter(e.target.value)} />
          </label>
        </div>

        {grouped.size === 0 ? (
          <div className="empty">No work items match these filters.</div>
        ) : (
          Array.from(grouped.entries()).map(([clientId, list]) => {
            const client = clientById.get(clientId);
            return (
              <section key={clientId} style={{ marginBottom: 32 }}>
                <div style={{ display: "flex", gap: 10, alignItems: "center", marginBottom: 12 }}>
                  <div style={{ width: 32, height: 32, borderRadius: 8, background: "var(--primary-container)", color: "var(--primary)", display: "grid", placeItems: "center" }}>
                    <span className="icon sm">business_center</span>
                  </div>
                  <h3 style={{ margin: 0, fontSize: 18 }}>{client?.name ?? "Unknown client"}</h3>
                  <span className="status-chip" style={{ background: "var(--surface-container-high)", color: "var(--primary)" }}>
                    {list.length} {list.length === 1 ? "task" : "tasks"}
                  </span>
                </div>

                <div className="wi-grid">
                  {list.map((it) => {
                    const checklist = checklistByItem.get(it.id);
                    const pct = checklist && checklist.total > 0 ? Math.round((checklist.done / checklist.total) * 100) : null;
                    const due = it.due_date ? new Date(it.due_date) : null;
                    const cls = it.task_class_id ? classById.get(it.task_class_id) : null;
                    return (
                      <article key={it.id} className="wi-card" onClick={() => navigate(`/tasks/${it.id}`)}>
                        <div className={`edge ${it.status}`} />
                        <div className="wi-chips">
                          <StatusChip status={it.status} />
                          {it.priority && (
                            <span
                              className="status-chip"
                              style={{
                                background: it.priority === "urgent" ? "var(--error-container)" : "var(--warn-bg)",
                                color: it.priority === "urgent" ? "var(--on-error-container)" : "var(--warn-text)",
                                fontSize: 10,
                              }}
                            >
                              {it.priority}
                            </span>
                          )}
                        </div>
                        {cls && <span className="class-chip">{cls.name}</span>}
                        <h4>{it.title}</h4>
                        {it.description && (
                          <p className="muted small" style={{ margin: 0, display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden" }}>
                            {it.description}
                          </p>
                        )}
                        {checklist && checklist.total > 0 && (
                          <>
                            <div className="wi-progress-row">
                              <span>Progress {checklist.done}/{checklist.total}</span>
                              <span>{pct}%</span>
                            </div>
                            <div className="wi-progress-bar">
                              <div className="fill" style={{ width: `${pct ?? 0}%` }} />
                            </div>
                          </>
                        )}
                        <div className="wi-card-foot">
                          <span className={`due${isOverdue(it) ? " overdue" : ""}`}>
                            <span className="icon sm">calendar_today</span>
                            {due ? due.toLocaleDateString() : "No due date"}
                          </span>
                          {it.assignee_id === profile?.id && it.status !== "done" && it.status !== "cancelled" && (
                            <button
                              type="button"
                              className="primary"
                              onClick={(e) => {
                                e.stopPropagation();
                                navigate(`/dashboard?start_work_item=${it.id}&client=${it.client_id}`);
                              }}
                              style={{ background: "var(--secondary)", borderColor: "var(--secondary)", color: "var(--on-secondary)", padding: "6px 10px", fontSize: 12 }}
                            >
                              <span className="icon sm">play_arrow</span>
                              Start
                            </button>
                          )}
                        </div>
                      </article>
                    );
                  })}
                </div>
              </section>
            );
          })
        )}
      </main>
    </div>
  );
}
