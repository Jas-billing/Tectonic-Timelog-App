import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "../lib/supabase";
import { StatusChip } from "../components/StatusChip";
import { isOverdue, STATUSES, PRIORITIES, STATUS_LABELS, type Status, type WorkItem, type TaskClass } from "../lib/workItems";
import type { Database } from "../lib/database.types";

// Lazy-loaded heavy panels (Recharts + react-calendar-timeline + moment).
const TasksCharts = lazy(() => import("../components/admin/TasksCharts").then(m => ({ default: m.TasksCharts })));
const TasksTimeline = lazy(() => import("../components/admin/TasksTimeline").then(m => ({ default: m.TasksTimeline })));

type Client = Database["public"]["Tables"]["clients"]["Row"];
type User = Database["public"]["Tables"]["users"]["Row"];

type Filters = {
  client: string;
  status: string; // "all" | "open" | one of STATUSES
  priority: string;
  taskClass: string;
  assignee: string;
  due_from: string;
  due_to: string;
};

const EMPTY: Filters = {
  client: "",
  status: "all",
  priority: "",
  taskClass: "",
  assignee: "",
  due_from: "",
  due_to: "",
};

const PAGE_SIZE = 25;

export function AdminTasksBoard() {
  const navigate = useNavigate();
  const [items, setItems] = useState<WorkItem[]>([]);
  const [clients, setClients] = useState<Client[]>([]);
  const [users, setUsers] = useState<User[]>([]);
  const [classes, setClasses] = useState<TaskClass[]>([]);
  const [draft, setDraft] = useState<Filters>(EMPTY);
  const [applied, setApplied] = useState<Filters>(EMPTY);
  const [page, setPage] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    console.log("[admin-tasks-board] load with filters", applied);
    setError(null);
    let q = supabase.from("work_items").select("*").is("parent_task_id", null).eq("is_active", true).order("created_at", { ascending: false });
    if (applied.client) q = q.eq("client_id", applied.client);
    if (applied.status === "open") q = q.not("status", "in", "(done,cancelled)");
    else if (applied.status !== "all") q = q.eq("status", applied.status);
    if (applied.priority) q = q.eq("priority", applied.priority);
    if (applied.taskClass) q = q.eq("task_class_id", applied.taskClass);
    if (applied.assignee) q = q.eq("assignee_id", applied.assignee);
    if (applied.due_from) q = q.gte("due_date", applied.due_from);
    if (applied.due_to) q = q.lte("due_date", applied.due_to);
    const { data, error: e } = await q;
    if (e) setError(e.message);
    setItems(data ?? []);
    setLoading(false);
  }, [applied]);

  useEffect(() => {
    void (async () => {
      const [{ data: cs }, { data: us }, { data: cls }] = await Promise.all([
        supabase.from("clients").select("*").order("name"),
        supabase.from("users").select("*").order("display_name"),
        supabase.from("tasks").select("*").order("name"),
      ]);
      setClients(cs ?? []);
      setUsers(us ?? []);
      setClasses(cls ?? []);
    })();
  }, []);

  useEffect(() => { void load(); }, [load]);

  const clientById = useMemo(() => {
    const m = new Map<string, Client>();
    for (const c of clients) m.set(c.id, c);
    return m;
  }, [clients]);
  const userById = useMemo(() => {
    const m = new Map<string, User>();
    for (const u of users) m.set(u.id, u);
    return m;
  }, [users]);
  const classById = useMemo(() => {
    const m = new Map<string, TaskClass>();
    for (const c of classes) m.set(c.id, c);
    return m;
  }, [classes]);

  const paged = useMemo(() => items.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE), [items, page]);

  // RPC args for charts — passed through to TasksCharts. Encoded once per
  // applied-filter change so the chart panels don't re-fire on draft edits.
  const rpcArgs = useMemo(() => ({
    p_client_id: applied.client || null,
    p_status: applied.status === "open"
      ? STATUSES.filter((s) => s !== "done" && s !== "cancelled") as unknown as string[]
      : applied.status === "all" ? null : [applied.status],
    p_priority: applied.priority ? [applied.priority] : null,
    p_assignee_id: applied.assignee || null,
    p_due_from: applied.due_from || null,
    p_due_to: applied.due_to || null,
    p_created_from: null,
    p_created_to: null,
  }), [applied]);

  const [tab, setTab] = useState<"table" | "charts" | "timeline">("table");

  if (loading) return <div className="page-loading">Loading…</div>;

  return (
    <>
      <header className="topbar"><h1>Tasks board</h1></header>
      {error && <div className="error">{error}</div>}

      <div className="filter-row">
        <label>
          <span>Client</span>
          <select value={draft.client} onChange={(e) => setDraft({ ...draft, client: e.target.value, taskClass: "" })}>
            <option value="">All</option>
            {clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </label>
        <label>
          <span>Status</span>
          <select value={draft.status} onChange={(e) => setDraft({ ...draft, status: e.target.value })}>
            <option value="all">All</option>
            <option value="open">Open (not done / cancelled)</option>
            {STATUSES.map((s) => <option key={s} value={s}>{STATUS_LABELS[s as Status]}</option>)}
          </select>
        </label>
        <label>
          <span>Priority</span>
          <select value={draft.priority} onChange={(e) => setDraft({ ...draft, priority: e.target.value })}>
            <option value="">All</option>
            {PRIORITIES.map((p) => <option key={p} value={p}>{p}</option>)}
          </select>
        </label>
        <label>
          <span>Task class</span>
          <select value={draft.taskClass} onChange={(e) => setDraft({ ...draft, taskClass: e.target.value })}>
            <option value="">All</option>
            {draft.client
              ? classes.filter((c) => c.client_id === draft.client).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)
              : clients.map((cl) => {
                  const list = classes.filter((c) => c.client_id === cl.id);
                  if (list.length === 0) return null;
                  return (
                    <optgroup key={cl.id} label={cl.name}>
                      {list.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                    </optgroup>
                  );
                })}
          </select>
        </label>
        <label>
          <span>Assignee</span>
          <select value={draft.assignee} onChange={(e) => setDraft({ ...draft, assignee: e.target.value })}>
            <option value="">All</option>
            {users.filter(u => u.role !== "client").map((u) => <option key={u.id} value={u.id}>{u.display_name}</option>)}
          </select>
        </label>
        <label>
          <span>Due from</span>
          <input type="date" value={draft.due_from} onChange={(e) => setDraft({ ...draft, due_from: e.target.value })} />
        </label>
        <label>
          <span>Due to</span>
          <input type="date" value={draft.due_to} onChange={(e) => setDraft({ ...draft, due_to: e.target.value })} />
        </label>
        <div style={{ display: "flex", gap: 8, alignSelf: "flex-end" }}>
          <button type="button" onClick={() => { setDraft(EMPTY); setApplied(EMPTY); setPage(0); }}>Reset</button>
          <button
            type="button"
            className="primary"
            onClick={() => { setPage(0); setApplied({ ...draft }); }}
          >
            <span className="icon sm">filter_alt</span>
            Apply
          </button>
        </div>
      </div>

      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 12, marginBottom: 12 }}>
        <p className="muted small" style={{ margin: 0 }}>{items.length} task{items.length === 1 ? "" : "s"} match</p>
        <div className="dev-tabs">
          <button type="button" className={tab === "table" ? "active" : ""} onClick={() => setTab("table")}>
            <span className="icon sm">view_list</span> Table
          </button>
          <button type="button" className={tab === "charts" ? "active" : ""} onClick={() => setTab("charts")}>
            <span className="icon sm">analytics</span> Charts
          </button>
          <button type="button" className={tab === "timeline" ? "active" : ""} onClick={() => setTab("timeline")}>
            <span className="icon sm">timeline</span> Timeline
          </button>
        </div>
      </div>

      {tab === "charts" && (
        <Suspense fallback={<div className="page-loading">Loading charts…</div>}>
          <TasksCharts rpcArgs={rpcArgs} items={items} />
        </Suspense>
      )}
      {tab === "timeline" && (
        <Suspense fallback={<div className="page-loading">Loading timeline…</div>}>
          <TasksTimeline items={items} clients={clients} />
        </Suspense>
      )}
      {tab === "table" && (paged.length === 0 ? (
        <div className="empty">No tasks match these filters.</div>
      ) : (
        <table className="log-table">
          <thead>
            <tr>
              <th>Title</th>
              <th>Class</th>
              <th>Client</th>
              <th>Assignee</th>
              <th>Status</th>
              <th>Priority</th>
              <th>Due</th>
              <th>Created</th>
            </tr>
          </thead>
          <tbody>
            {paged.map((it) => (
              <tr key={it.id} style={{ cursor: "pointer" }} onClick={() => navigate(`/tasks/${it.id}`)}>
                <td>
                  <div style={{ fontWeight: 500 }}>{it.title}</div>
                  {isOverdue(it) && <span className="status-chip" style={{ background: "var(--error-container)", color: "var(--on-error-container)", fontSize: 10 }}>overdue</span>}
                </td>
                <td>
                  {it.task_class_id
                    ? <span className="class-chip">{classById.get(it.task_class_id)?.name ?? "—"}</span>
                    : <span className="muted small">—</span>}
                </td>
                <td>{clientById.get(it.client_id)?.name ?? "—"}</td>
                <td>{it.assignee_id ? userById.get(it.assignee_id)?.display_name ?? "—" : <span className="muted">unassigned</span>}</td>
                <td><StatusChip status={it.status} /></td>
                <td>{it.priority ?? "—"}</td>
                <td>{it.due_date ? new Date(it.due_date).toLocaleDateString() : "—"}</td>
                <td className="muted small">{new Date(it.created_at).toLocaleDateString()}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ))}
      {tab === "table" && items.length > PAGE_SIZE && (
        <div className="pagination">
          <button type="button" onClick={() => setPage((p) => Math.max(0, p - 1))} disabled={page === 0}>Prev</button>
          <span className="muted">Page {page + 1} of {Math.ceil(items.length / PAGE_SIZE)}</span>
          <button type="button" onClick={() => setPage((p) => p + 1)} disabled={(page + 1) * PAGE_SIZE >= items.length}>Next</button>
        </div>
      )}
    </>
  );
}
