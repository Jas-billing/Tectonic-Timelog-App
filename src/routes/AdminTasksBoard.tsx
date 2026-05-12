import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "../lib/supabase";
import { StatusChip } from "../components/StatusChip";
import { isOverdue, STATUSES, type Status, type Priority, type WorkItem } from "../lib/workItems";
import type { Database } from "../lib/database.types";

type Client = Database["public"]["Tables"]["clients"]["Row"];
type User = Database["public"]["Tables"]["users"]["Row"];

type Filters = {
  client: string;
  status: Set<Status>;
  priority: Set<Priority>;
  assignee: string;
  due_from: string;
  due_to: string;
};

const PAGE_SIZE = 25;

export function AdminTasksBoard() {
  const navigate = useNavigate();
  const [items, setItems] = useState<WorkItem[]>([]);
  const [clients, setClients] = useState<Client[]>([]);
  const [users, setUsers] = useState<User[]>([]);
  const [filters, setFilters] = useState<Filters>({
    client: "",
    status: new Set(),
    priority: new Set(),
    assignee: "",
    due_from: "",
    due_to: "",
  });
  const [page, setPage] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    let q = supabase.from("work_items").select("*").is("parent_task_id", null).order("created_at", { ascending: false });
    if (filters.client) q = q.eq("client_id", filters.client);
    if (filters.status.size > 0) q = q.in("status", Array.from(filters.status));
    if (filters.priority.size > 0) q = q.in("priority", Array.from(filters.priority));
    if (filters.assignee) q = q.eq("assignee_id", filters.assignee);
    if (filters.due_from) q = q.gte("due_date", filters.due_from);
    if (filters.due_to) q = q.lte("due_date", filters.due_to);
    const { data, error: e } = await q;
    if (e) setError(e.message);
    setItems(data ?? []);
    setLoading(false);
  }, [filters]);

  useEffect(() => {
    void (async () => {
      const [{ data: cs }, { data: us }] = await Promise.all([
        supabase.from("clients").select("*").order("name"),
        supabase.from("users").select("*").order("display_name"),
      ]);
      setClients(cs ?? []);
      setUsers(us ?? []);
    })();
  }, []);

  // Debounced reload on filter change.
  useEffect(() => {
    const t = window.setTimeout(() => void load(), 300);
    return () => window.clearTimeout(t);
  }, [load]);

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

  const paged = useMemo(() => items.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE), [items, page]);

  if (loading) return <div className="page-loading">Loading…</div>;

  return (
    <>
      <header className="topbar"><h1>Tasks board</h1></header>
      {error && <div className="error">{error}</div>}

      <div className="filter-row">
        <label>
          <span>Client</span>
          <select value={filters.client} onChange={(e) => { setPage(0); setFilters({ ...filters, client: e.target.value }); }}>
            <option value="">All</option>
            {clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </label>
        <label>
          <span>Assignee</span>
          <select value={filters.assignee} onChange={(e) => { setPage(0); setFilters({ ...filters, assignee: e.target.value }); }}>
            <option value="">All</option>
            {users.filter(u => u.role !== "client").map((u) => <option key={u.id} value={u.id}>{u.display_name}</option>)}
          </select>
        </label>
        <label>
          <span>Due from</span>
          <input type="date" value={filters.due_from} onChange={(e) => { setPage(0); setFilters({ ...filters, due_from: e.target.value }); }} />
        </label>
        <label>
          <span>Due to</span>
          <input type="date" value={filters.due_to} onChange={(e) => { setPage(0); setFilters({ ...filters, due_to: e.target.value }); }} />
        </label>
        <div style={{ display: "flex", flexDirection: "column", gap: 4, flex: "0 0 auto" }}>
          <span className="label-caps">Status</span>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>
            {STATUSES.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => {
                  setPage(0);
                  setFilters((prev) => {
                    const next = new Set(prev.status);
                    if (next.has(s)) next.delete(s); else next.add(s);
                    return { ...prev, status: next };
                  });
                }}
                style={{
                  padding: "2px 8px",
                  fontSize: 11,
                  background: filters.status.has(s) ? "var(--primary)" : "var(--surface-container-lowest)",
                  color: filters.status.has(s) ? "white" : "var(--on-surface-variant)",
                }}
              >
                {s}
              </button>
            ))}
          </div>
        </div>
      </div>

      <p className="muted small">{items.length} task{items.length === 1 ? "" : "s"} match</p>

      {paged.length === 0 ? (
        <div className="empty">No tasks match these filters.</div>
      ) : (
        <table className="log-table">
          <thead>
            <tr>
              <th>Title</th>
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
      )}
      {items.length > PAGE_SIZE && (
        <div className="pagination">
          <button type="button" onClick={() => setPage((p) => Math.max(0, p - 1))} disabled={page === 0}>Prev</button>
          <span className="muted">Page {page + 1} of {Math.ceil(items.length / PAGE_SIZE)}</span>
          <button type="button" onClick={() => setPage((p) => p + 1)} disabled={(page + 1) * PAGE_SIZE >= items.length}>Next</button>
        </div>
      )}
    </>
  );
}
