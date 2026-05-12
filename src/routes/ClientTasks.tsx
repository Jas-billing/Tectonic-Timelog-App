import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "../lib/supabase";
import { useAuth } from "../lib/auth";
import { StatusChip } from "../components/StatusChip";
import { PRIORITIES, type Priority, type WorkItem } from "../lib/workItems";
import type { Database } from "../lib/database.types";

type User = Database["public"]["Tables"]["users"]["Row"];

export function ClientTasks() {
  const { profile, signOut } = useAuth();
  const navigate = useNavigate();
  const [items, setItems] = useState<WorkItem[]>([]);
  const [developers, setDevelopers] = useState<User[]>([]);
  const [showCreate, setShowCreate] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!profile?.client_id) return;
    setError(null);
    const [{ data, error: e }, { data: devs }] = await Promise.all([
      supabase
        .from("work_items")
        .select("*")
        .eq("client_id", profile.client_id)
        .eq("is_active", true)
        .is("parent_task_id", null)
        .order("due_date", { ascending: true, nullsFirst: false }),
      supabase
        .from("users")
        .select("*")
        .in("role", ["developer", "admin"])
        .eq("is_active", true)
        .order("display_name"),
    ]);
    if (e) setError(e.message);
    setItems(data ?? []);
    setDevelopers(devs ?? []);
    setLoading(false);
  }, [profile]);

  useEffect(() => { void load(); }, [load]);

  const byStatus = useMemo(() => {
    const m = new Map<string, WorkItem[]>();
    for (const i of items) {
      const list = m.get(i.status) ?? [];
      list.push(i);
      m.set(i.status, list);
    }
    return m;
  }, [items]);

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
          <button type="button" onClick={() => navigate("/client")}>
            <span className="icon sm">analytics</span> Hours
          </button>
          <button type="button" className="primary" onClick={() => setShowCreate(true)}>
            <span className="icon sm">add</span> New task
          </button>
          <span className="muted">{profile?.display_name}</span>
          <button type="button" className="ghost" onClick={() => void signOut()}>
            <span className="icon sm">logout</span>Sign out
          </button>
        </div>
      </header>

      <main>
        {error && <div className="error">{error}</div>}
        <section>
          <div className="section-head"><h2>Your tasks ({items.length})</h2></div>
          {items.length === 0 ? (
            <div className="empty">No tasks yet. Click "New task" to create one.</div>
          ) : (
            Array.from(byStatus.entries()).map(([status, list]) => (
              <div key={status} style={{ marginBottom: 20 }}>
                <h3 style={{ marginBottom: 8, fontSize: 14 }}>
                  <StatusChip status={status} /> <span style={{ marginLeft: 8 }}>({list.length})</span>
                </h3>
                <div style={{ display: "grid", gap: 8 }}>
                  {list.map((it) => (
                    <div
                      key={it.id}
                      className="card-surface"
                      style={{ padding: 14, cursor: "pointer" }}
                      onClick={() => navigate(`/tasks/${it.id}`)}
                    >
                      <div style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 4 }}>
                        {it.priority && <span className="status-chip" style={{ fontSize: 10 }}>{it.priority}</span>}
                      </div>
                      <div style={{ fontWeight: 600 }}>{it.title}</div>
                      <div className="muted small" style={{ marginTop: 4 }}>
                        {it.due_date ? `Due ${new Date(it.due_date).toLocaleDateString()}` : "No due date"}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ))
          )}
        </section>
      </main>

      {showCreate && (
        <NewTaskModal
          clientId={profile?.client_id as string}
          developers={developers}
          onClose={(saved) => { setShowCreate(false); if (saved) void load(); }}
        />
      )}
    </div>
  );
}

function NewTaskModal({
  clientId,
  developers,
  onClose,
}: {
  clientId: string;
  developers: User[];
  onClose: (saved: boolean) => void;
}) {
  const { profile } = useAuth();
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [priority, setPriority] = useState<Priority | "">("");
  const [dueDate, setDueDate] = useState("");
  const [assigneeId, setAssigneeId] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!assigneeId) { setError("Pick a developer to assign."); return; }
    if (!title.trim()) { setError("Title is required."); return; }
    setBusy(true);
    setError(null);
    const { error: e2 } = await supabase.from("work_items").insert({
      client_id: clientId,
      title: title.trim(),
      description: description.trim() || null,
      priority: priority || null,
      due_date: dueDate || null,
      assignee_id: assigneeId,
      created_by: profile!.id,
    });
    setBusy(false);
    if (e2) { setError(e2.message); return; }
    onClose(true);
  }

  return (
    <div className="modal-backdrop" onClick={() => onClose(false)}>
      <form className="modal" onClick={(e) => e.stopPropagation()} onSubmit={submit}>
        <h2>New task</h2>
        <label>
          <span>Title</span>
          <input value={title} onChange={(e) => setTitle(e.target.value)} required />
        </label>
        <label>
          <span>Description</span>
          <textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={3} />
        </label>
        <div className="grid-2">
          <label>
            <span>Priority</span>
            <select value={priority} onChange={(e) => setPriority(e.target.value as Priority)}>
              <option value="">—</option>
              {PRIORITIES.map((p) => <option key={p} value={p}>{p}</option>)}
            </select>
          </label>
          <label>
            <span>Due date</span>
            <input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
          </label>
        </div>
        <label>
          <span>Assign to</span>
          <select value={assigneeId} onChange={(e) => setAssigneeId(e.target.value)} required>
            <option value="">Select…</option>
            {developers.map((d) => <option key={d.id} value={d.id}>{d.display_name}</option>)}
          </select>
        </label>
        {error && <div className="error">{error}</div>}
        <div className="modal-actions">
          <button type="button" onClick={() => onClose(false)} disabled={busy}>Cancel</button>
          <button type="submit" className="primary" disabled={busy}>{busy ? "Creating…" : "Create task"}</button>
        </div>
      </form>
    </div>
  );
}
