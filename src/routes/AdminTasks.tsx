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
  const clientById = useMemo(() => {
    const m = new Map<string, Client>();
    for (const c of clients) m.set(c.id, c);
    return m;
  }, [clients]);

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
        <h1>Tasks</h1>
        <button type="button" className="primary" onClick={() => setShowAdd(true)}>
          <span className="icon sm">add</span>Add task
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
      {filtered.length === 0 ? (
        <div className="empty">No tasks yet.</div>
      ) : (
        <table className="log-table">
          <thead>
            <tr>
              <th>Client</th>
              <th>Task</th>
              <th>Status</th>
              <th>Action</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((t) => (
              <tr key={t.id}>
                <td>{clientById.get(t.client_id)?.name ?? "—"}</td>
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
