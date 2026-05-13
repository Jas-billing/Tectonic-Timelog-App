import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "../lib/supabase";
import { useAuth } from "../lib/auth";
import { StatusChip } from "../components/StatusChip";
import { NotificationBell } from "../components/NotificationBell";
import { PRIORITIES, STATUSES, STATUS_LABELS, isOverdue, type Priority, type Status, type WorkItem, type TaskClass } from "../lib/workItems";

export function ClientTasks() {
  const { profile, signOut } = useAuth();
  const navigate = useNavigate();
  const [items, setItems] = useState<WorkItem[]>([]);
  const [classes, setClasses] = useState<TaskClass[]>([]);
  const [checklistByItem, setChecklistByItem] = useState<Map<string, { done: number; total: number }>>(new Map());
  const [showCreate, setShowCreate] = useState(false);
  const [statusFilter, setStatusFilter] = useState<string>("open");
  const [priorityFilter, setPriorityFilter] = useState<string>("");
  const [classFilter, setClassFilter] = useState<string>("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!profile?.client_id) return;
    setError(null);
    const [{ data, error: e }, { data: cls }] = await Promise.all([
      supabase
        .from("work_items")
        .select("*")
        .eq("client_id", profile.client_id)
        .eq("is_active", true)
        .is("parent_task_id", null)
        .order("due_date", { ascending: true, nullsFirst: false }),
      supabase.from("tasks").select("*").eq("client_id", profile.client_id).eq("is_active", true).order("name"),
    ]);
    if (e) setError(e.message);
    const list = (data ?? []) as WorkItem[];
    setItems(list);
    setClasses(cls ?? []);
    if (list.length > 0) {
      const ids = list.map((x) => x.id);
      const { data: cl } = await supabase
        .from("work_item_checklist_items")
        .select("work_item_id, is_checked")
        .in("work_item_id", ids);
      const m = new Map<string, { done: number; total: number }>();
      for (const c of cl ?? []) {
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
      return true;
    });
  }, [items, statusFilter, priorityFilter, classFilter]);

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
          <NotificationBell />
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
        <div style={{ marginBottom: 16 }}>
          <h2 style={{ margin: 0 }}>Your tasks</h2>
          <p className="muted">
            {filtered.length} of {items.length} match these filters. Admin reviews and assigns each task to a developer.
          </p>
        </div>
        {error && <div className="error">{error}</div>}

        <div className="filter-row">
          <label>
            <span>Status</span>
            <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
              <option value="open">Open</option>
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
              {classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </label>
        </div>

        {filtered.length === 0 ? (
          <div className="empty">No tasks match these filters. Click "New task" to create one.</div>
        ) : (
          <div className="wi-grid">
            {filtered.map((it) => {
              const checklist = checklistByItem.get(it.id);
              const pct = checklist && checklist.total > 0 ? Math.round((checklist.done / checklist.total) * 100) : null;
              const cls = it.task_class_id ? classById.get(it.task_class_id) : null;
              return (
                <article key={it.id} className="wi-card" onClick={() => navigate(`/tasks/${it.id}`)}>
                  <div className={`edge ${it.status}`} />
                  <div className="wi-chips">
                    <StatusChip status={it.status} />
                    {it.priority && (
                      <span className="status-chip" style={{ background: it.priority === "urgent" ? "var(--error-container)" : "var(--warn-bg)", color: it.priority === "urgent" ? "var(--on-error-container)" : "var(--warn-text)", fontSize: 10 }}>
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
                      <div className="wi-progress-bar"><div className="fill" style={{ width: `${pct ?? 0}%` }} /></div>
                    </>
                  )}
                  <div className="wi-card-foot">
                    <span className={`due${isOverdue(it) ? " overdue" : ""}`}>
                      <span className="icon sm">calendar_today</span>
                      {it.due_date ? new Date(it.due_date).toLocaleDateString() : "No due date"}
                    </span>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </main>

      {showCreate && (
        <NewTaskModal
          clientId={profile?.client_id as string}
          classes={classes}
          onClose={(saved) => { setShowCreate(false); if (saved) void load(); }}
        />
      )}
    </div>
  );
}

function NewTaskModal({
  clientId,
  classes,
  onClose,
}: {
  clientId: string;
  classes: TaskClass[];
  onClose: (saved: boolean) => void;
}) {
  const { profile } = useAuth();
  const [taskClassId, setTaskClassId] = useState<string>("");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [priority, setPriority] = useState<Priority | "">("");
  const [dueDate, setDueDate] = useState("");
  const [checklistRows, setChecklistRows] = useState<string[]>([""]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim()) { setError("Title is required."); return; }
    setBusy(true);
    setError(null);
    const { data: created, error: e2 } = await supabase.from("work_items").insert({
      client_id: clientId,
      title: title.trim(),
      description: description.trim() || null,
      priority: priority || null,
      due_date: dueDate || null,
      task_class_id: taskClassId || null,
      created_by: profile!.id,
      // No assignee — admin will assign later.
    }).select().single();
    if (e2 || !created) {
      setBusy(false);
      setError(e2?.message ?? "Failed to create task");
      return;
    }
    // Insert checklist rows if provided.
    const items = checklistRows.map((l) => l.trim()).filter(Boolean);
    if (items.length > 0) {
      await supabase.from("work_item_checklist_items").insert(
        items.map((label, idx) => ({ work_item_id: created.id, label, position: idx })),
      );
    }
    setBusy(false);
    onClose(true);
  }

  return (
    <div className="modal-backdrop" onClick={() => onClose(false)}>
      <form className="modal modal-wide" onClick={(e) => e.stopPropagation()} onSubmit={submit}>
        <h2>New task</h2>
        <p className="muted small" style={{ marginTop: -8, textTransform: "none", letterSpacing: 0 }}>
          Admin will review and assign this task to a developer. You'll be notified of any updates.
        </p>
        <label>
          <span>Task class</span>
          <select value={taskClassId} onChange={(e) => setTaskClassId(e.target.value)}>
            <option value="">— Unclassified —</option>
            {classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          <span className="muted small" style={{ textTransform: "none", letterSpacing: 0 }}>
            Pick the class (e.g. Feature Development, Bug Fix, CS Task) so admin can route this faster.
          </span>
        </label>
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
        <div>
          <span className="label-caps" style={{ display: "block", marginBottom: 6 }}>Checklist (optional)</span>
          {checklistRows.map((row, i) => (
            <div key={i} style={{ display: "flex", gap: 6, marginBottom: 6 }}>
              <input
                value={row}
                onChange={(e) => {
                  const next = [...checklistRows];
                  next[i] = e.target.value;
                  setChecklistRows(next);
                }}
                placeholder={`Step ${i + 1}`}
              />
              {checklistRows.length > 1 && (
                <button
                  type="button"
                  className="ghost"
                  onClick={() => setChecklistRows(checklistRows.filter((_, idx) => idx !== i))}
                >
                  <span className="icon sm">close</span>
                </button>
              )}
            </div>
          ))}
          <button type="button" className="ghost" onClick={() => setChecklistRows([...checklistRows, ""])}>
            <span className="icon sm">add</span> Add step
          </button>
        </div>
        {error && <div className="error">{error}</div>}
        <div className="modal-actions">
          <button type="button" onClick={() => onClose(false)} disabled={busy}>Cancel</button>
          <button type="submit" className="primary" disabled={busy}>{busy ? "Creating…" : "Create task"}</button>
        </div>
      </form>
    </div>
  );
}
