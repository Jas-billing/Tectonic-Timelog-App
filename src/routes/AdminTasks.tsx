import { useCallback, useEffect, useMemo, useState } from "react";
import { supabase } from "../lib/supabase";
import { useToast } from "../lib/toast";
import type { Database } from "../lib/database.types";

type Client = Database["public"]["Tables"]["clients"]["Row"];
type Task = Database["public"]["Tables"]["tasks"]["Row"];

export function AdminTasks() {
  const toast = useToast();
  const [clients, setClients] = useState<Client[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [editing, setEditing] = useState<Task | null>(null);
  const [showAdd, setShowAdd] = useState(false);
  const [filterClient, setFilterClient] = useState("");
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const [{ data: cs }, { data: ts, error: e }] = await Promise.all([
      supabase.from("clients").select("*").order("name"),
      supabase.from("tasks").select("*").order("name"),
    ]);
    if (e) setError(e.message);
    setClients(cs ?? []);
    setTasks(ts ?? []);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const filtered = useMemo(
    () => (filterClient ? tasks.filter((t) => t.client_id === filterClient) : tasks),
    [tasks, filterClient],
  );
  // Group tasks by client for the per-client section layout.
  const grouped = useMemo(() => {
    const m = new Map<string, Task[]>();
    for (const t of filtered) {
      const list = m.get(t.client_id) ?? [];
      list.push(t);
      m.set(t.client_id, list);
    }
    // Preserve client display order from the `clients` list.
    const ordered: { client: Client; tasks: Task[] }[] = [];
    for (const c of clients) {
      const list = m.get(c.id);
      if (list && list.length > 0) ordered.push({ client: c, tasks: list });
    }
    return ordered;
  }, [filtered, clients]);

  async function deactivate(t: Task) {
    if (!window.confirm(`Deactivate task "${t.name}"? Active timers will be force-stopped.`)) return;
    const { data, error: e } = await supabase.rpc("admin_deactivate_task", { p_task_id: t.id });
    if (e) {
      toast.show(e.message, "error");
      return;
    }
    toast.show(`Deactivated. ${data ?? 0} session(s) force-stopped.`, "success");
    await load();
  }

  async function activate(t: Task) {
    const { error: e } = await supabase.from("tasks").update({ is_active: true }).eq("id", t.id);
    if (e) {
      toast.show(e.message, "error");
      return;
    }
    await load();
  }

  return (
    <>
      <header className="topbar">
        <div>
          <h1>Task classes</h1>
          <p className="muted small" style={{ marginTop: 2, textTransform: "none", letterSpacing: 0 }}>
            Per-client classifications (e.g. Feature Development, Bug Fixes, CS Task). Used to group
            work items and time sessions for each client.
          </p>
        </div>
        <button type="button" className="primary" onClick={() => setShowAdd(true)}>
          <span className="icon sm">add</span>Add class
        </button>
      </header>
      <div className="filter-row">
        <label>
          <span>Filter by client</span>
          <select value={filterClient} onChange={(e) => setFilterClient(e.target.value)}>
            <option value="">All clients</option>
            {clients.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>
        </label>
      </div>
      {error && <div className="error">{error}</div>}
      {grouped.length === 0 ? (
        <div className="empty">{filterClient ? "No tasks for this client yet." : "No tasks yet."}</div>
      ) : (
        <div style={{ display: "grid", gap: 20 }}>
          {grouped.map(({ client, tasks: clientTasks }) => (
            <details key={client.id} open className="card-surface" style={{ padding: 0 }}>
              <summary
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 10,
                  padding: "12px 16px",
                  cursor: "pointer",
                  listStyle: "none",
                  borderBottom: "1px solid var(--outline-variant)",
                }}
              >
                <span className="icon sm">business_center</span>
                <strong>{client.name}</strong>
                {!client.is_active && (
                  <span className="status-chip" style={{ background: "var(--surface-container-high)", color: "var(--on-surface-variant)", fontSize: 10 }}>
                    inactive
                  </span>
                )}
                <span className="status-chip" style={{ background: "var(--surface-container-high)", color: "var(--primary)", fontSize: 10 }}>
                  {clientTasks.length} {clientTasks.length === 1 ? "task" : "tasks"}
                </span>
              </summary>
              <table className="log-table" style={{ borderRadius: 0, border: "none", boxShadow: "none" }}>
                <thead>
                  <tr>
                    <th>Task</th>
                    <th>Status</th>
                    <th style={{ width: 220 }}>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {clientTasks.map((t) => (
                    <tr key={t.id}>
                      <td>{t.name}</td>
                      <td>{t.is_active ? "Active" : "Inactive"}</td>
                      <td className="row-actions">
                        <button type="button" onClick={() => setEditing(t)}>Edit</button>
                        {t.is_active ? (
                          <button type="button" className="danger" onClick={() => void deactivate(t)}>Deactivate</button>
                        ) : (
                          <button type="button" onClick={() => void activate(t)}>Activate</button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </details>
          ))}
        </div>
      )}

      {showAdd && (
        <TaskForm
          clients={clients}
          onClose={(saved) => {
            setShowAdd(false);
            if (saved) void load();
          }}
        />
      )}
      {editing && (
        <TaskForm
          clients={clients}
          existing={editing}
          onClose={(saved) => {
            setEditing(null);
            if (saved) void load();
          }}
        />
      )}
    </>
  );
}

function TaskForm({
  clients,
  existing,
  onClose,
}: {
  clients: Client[];
  existing?: Task;
  onClose: (saved: boolean) => void;
}) {
  const [clientId, setClientId] = useState(existing?.client_id ?? "");
  const [name, setName] = useState(existing?.name ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    if (existing) {
      const { error: e2 } = await supabase
        .from("tasks")
        .update({ name: name.trim(), client_id: clientId })
        .eq("id", existing.id);
      setBusy(false);
      if (e2) { setError(e2.message); return; }
    } else {
      const { error: e2 } = await supabase
        .from("tasks")
        .insert({ name: name.trim(), client_id: clientId });
      setBusy(false);
      if (e2) { setError(e2.message); return; }
    }
    onClose(true);
  }

  return (
    <div className="modal-backdrop" onClick={() => onClose(false)}>
      <form className="modal" onClick={(e) => e.stopPropagation()} onSubmit={submit}>
        <h2>{existing ? "Edit task" : "Add task"}</h2>
        <label>
          <span>Client</span>
          <select value={clientId} onChange={(e) => setClientId(e.target.value)} required>
            <option value="">Select…</option>
            {clients.filter((c) => c.is_active || c.id === existing?.client_id).map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>
        </label>
        <label>
          <span>Task name</span>
          <input value={name} onChange={(e) => setName(e.target.value)} required />
        </label>
        {error && <div className="error">{error}</div>}
        <div className="modal-actions">
          <button type="button" onClick={() => onClose(false)} disabled={busy}>Cancel</button>
          <button type="submit" disabled={busy}>{busy ? "Saving…" : "Save"}</button>
        </div>
      </form>
    </div>
  );
}
