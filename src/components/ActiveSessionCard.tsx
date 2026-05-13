import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { supabase } from "../lib/supabase";
import {
  formatActiveElapsed,
  pauseSession,
  resumeSession,
} from "../lib/sessions";
import { StopSessionModal } from "./StopSessionModal";
import { STATUSES, STATUS_LABELS, type Status, type WorkItem } from "../lib/workItems";
import type { Database } from "../lib/database.types";

type Client = Database["public"]["Tables"]["clients"]["Row"];
type Task = Database["public"]["Tables"]["tasks"]["Row"];
type Session = Database["public"]["Tables"]["time_sessions"]["Row"];
type Pause = Database["public"]["Tables"]["time_session_pauses"]["Row"];

const CUSTOM_TASK_VALUE = "__custom__";

export function ActiveSessionCard({
  session,
  openPause,
  clients,
  tasks,
  onChanged,
  onStopped,
}: {
  session: Session;
  openPause: Pause | null;
  clients: Client[];
  tasks: Task[];
  onChanged: () => void;
  onStopped: () => void;
}) {
  const isPaused = openPause != null;

  const [now, setNow] = useState(() => Date.now());
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [clientId, setClientId] = useState(session.client_id);
  const [taskValue, setTaskValue] = useState(
    session.task_id ?? (session.custom_task_name ? CUSTOM_TASK_VALUE : ""),
  );
  const [customTaskName, setCustomTaskName] = useState(session.custom_task_name ?? "");
  const [notes, setNotes] = useState(session.notes ?? "");
  const [linkedItem, setLinkedItem] = useState<WorkItem | null>(null);
  const [statusBusy, setStatusBusy] = useState(false);

  // Lazy-load the linked work item so we can show its current status and let
  // the developer change it from the card itself.
  const loadLinked = useCallback(async () => {
    if (!session.linked_work_item_id) { setLinkedItem(null); return; }
    const { data } = await supabase
      .from("work_items")
      .select("*")
      .eq("id", session.linked_work_item_id)
      .maybeSingle();
    setLinkedItem(data as WorkItem | null);
  }, [session.linked_work_item_id]);

  useEffect(() => { void loadLinked(); }, [loadLinked]);

  async function changeLinkedStatus(newStatus: Status) {
    if (!linkedItem || newStatus === linkedItem.status) return;
    setStatusBusy(true);
    setError(null);
    const { error: e } = await supabase
      .from("work_items")
      .update({ status: newStatus })
      .eq("id", linkedItem.id);
    setStatusBusy(false);
    if (e) { setError(e.message); return; }
    await loadLinked();
    onChanged();
  }

  useEffect(() => {
    if (isPaused) return; // freeze the timer when paused
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [isPaused]);

  // When pause flips, snap `now` so the displayed timer matches the active elapsed.
  useEffect(() => {
    setNow(Date.now());
  }, [isPaused, session.total_paused_seconds]);

  const elapsed = formatActiveElapsed(session, openPause, now);

  const tasksForClient = useMemo(
    () => tasks.filter((t) => t.client_id === clientId && t.is_active),
    [tasks, clientId],
  );

  function cancelEdit() {
    setEditing(false);
    setError(null);
    setClientId(session.client_id);
    setTaskValue(session.task_id ?? (session.custom_task_name ? CUSTOM_TASK_VALUE : ""));
    setCustomTaskName(session.custom_task_name ?? "");
    setNotes(session.notes ?? "");
  }

  async function saveEdit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const client = clients.find((c) => c.id === clientId);
    if (!client) { setError("Client not found."); return; }

    let taskId: string | null = null;
    let taskNameSnapshot = "";
    let customName: string | null = null;
    if (taskValue === CUSTOM_TASK_VALUE) {
      const trimmed = customTaskName.trim();
      if (!trimmed) { setError("Custom task name required."); return; }
      customName = trimmed;
      taskNameSnapshot = trimmed;
    } else {
      const t = tasksForClient.find((x) => x.id === taskValue);
      if (!t) { setError("Task not found for this client."); return; }
      taskId = t.id;
      taskNameSnapshot = t.name;
    }
    if (notes.length > 1000) { setError("Notes must be 1,000 characters or fewer."); return; }

    const { error: updErr } = await supabase
      .from("time_sessions")
      .update({
        client_id: client.id,
        task_id: taskId,
        custom_task_name: customName,
        client_name_snapshot: client.name,
        task_name_snapshot: taskNameSnapshot,
        notes: notes.length > 0 ? notes : null,
      })
      .eq("id", session.id)
      .is("end_time", null);
    if (updErr) { setError(updErr.message); return; }
    setEditing(false);
    onChanged();
  }

  async function pause() {
    setBusy(true); setError(null);
    const res = await pauseSession(session.id);
    setBusy(false);
    if (res.error) { setError(res.error); return; }
    onChanged();
  }

  async function resume() {
    setBusy(true); setError(null);
    const res = await resumeSession(session.id);
    setBusy(false);
    if (res.error) { setError(res.error); return; }
    onChanged();
  }

  const [stopModalOpen, setStopModalOpen] = useState(false);
  function stop() {
    setError(null);
    setStopModalOpen(true);
  }

  return (
    <div className="session-card" style={isPaused ? { opacity: 0.78 } : undefined}>
      <div className="session-body">
        {!editing ? (
          <>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12 }}>
              <div>
                {isPaused ? (
                  <span className="status-chip" style={{ background: "var(--warn-bg)", color: "var(--warn-text)" }}>
                    <span className="icon">pause_circle</span>
                    Paused
                  </span>
                ) : (
                  <span className="status-chip">
                    <span className="icon fill">play_circle</span>
                    In progress
                  </span>
                )}
                <div className="session-title">{session.task_name_snapshot}</div>
              </div>
              <div style={{ textAlign: "right" }}>
                <div className="label-caps">Client</div>
                <div className="body-md" style={{ fontWeight: 600 }}>{session.client_name_snapshot}</div>
              </div>
            </div>
            <div className="session-meta-grid">
              <div>
                <div className="label-caps">Started</div>
                <div className="body-md">{new Date(session.start_time).toLocaleString()}</div>
              </div>
              <div>
                <div className="label-caps">Total paused</div>
                <div className="body-md">{formatPausedTotal(session.total_paused_seconds)}</div>
              </div>
              {linkedItem && (
                <div>
                  <div className="label-caps">Task status</div>
                  <select
                    value={linkedItem.status}
                    onChange={(e) => void changeLinkedStatus(e.target.value as Status)}
                    disabled={statusBusy}
                    style={{ marginTop: 4, padding: "6px 8px" }}
                  >
                    {STATUSES.map((s) => (
                      <option key={s} value={s}>{STATUS_LABELS[s as Status]}</option>
                    ))}
                  </select>
                </div>
              )}
            </div>
            {session.notes && (
              <div>
                <div className="label-caps">Notes</div>
                <div className="body-sm" style={{ marginTop: 4, whiteSpace: "pre-wrap" }}>{session.notes}</div>
              </div>
            )}
            <div className="session-actions">
              {linkedItem && (
                <Link
                  to={`/tasks/${linkedItem.id}`}
                  className="ghost"
                  style={{
                    display: "inline-flex", alignItems: "center", gap: 6,
                    padding: "8px 14px", borderRadius: 6,
                    border: "1px solid var(--outline-variant)",
                    color: "var(--on-surface)", textDecoration: "none",
                  }}
                >
                  <span className="icon sm">open_in_new</span>
                  Open task
                </Link>
              )}
              <button type="button" className="ghost" onClick={() => setEditing(true)} disabled={busy}>
                <span className="icon sm">edit</span>
                Edit session
              </button>
            </div>
            {error && <div className="error">{error}</div>}
          </>
        ) : (
          <form className="session-edit" onSubmit={saveEdit}>
            <label>
              <span>Client</span>
              <select value={clientId} onChange={(e) => { setClientId(e.target.value); setTaskValue(""); }}>
                {clients.filter((c) => c.is_active).map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
            </label>
            <label>
              <span>Task</span>
              <select value={taskValue} onChange={(e) => setTaskValue(e.target.value)}>
                <option value="">Select a task…</option>
                {tasksForClient.map((t) => (
                  <option key={t.id} value={t.id}>{t.name}</option>
                ))}
                <option value={CUSTOM_TASK_VALUE}>+ Custom task</option>
              </select>
            </label>
            {taskValue === CUSTOM_TASK_VALUE && (
              <label>
                <span>Custom task name</span>
                <input type="text" value={customTaskName} onChange={(e) => setCustomTaskName(e.target.value)} maxLength={200} />
              </label>
            )}
            <label>
              <span>Notes</span>
              <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={3} maxLength={1000} />
            </label>
            {error && <div className="error">{error}</div>}
            <div className="session-actions">
              <button type="button" onClick={cancelEdit}>Cancel</button>
              <button type="submit">Save</button>
            </div>
          </form>
        )}
      </div>
      <div className="session-rail">
        <div style={{ textAlign: "center" }}>
          <div className="label-caps">{isPaused ? "Paused at" : "Active duration"}</div>
          <div className="timer-display" style={{ marginTop: 6, color: isPaused ? "var(--on-surface-variant)" : "var(--primary)" }}>
            {elapsed}
          </div>
        </div>
        <div style={{ display: "flex", gap: 8, width: "100%" }}>
          {isPaused ? (
            <button
              type="button"
              className="primary"
              onClick={() => void resume()}
              disabled={busy || editing}
              style={{ flex: 1, justifyContent: "center" }}
            >
              <span className="icon fill">play_circle</span>
              Resume
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void pause()}
              disabled={busy || editing}
              style={{ flex: 1, justifyContent: "center" }}
            >
              <span className="icon">pause_circle</span>
              Pause
            </button>
          )}
        </div>
        <button
          type="button"
          className="danger"
          onClick={() => void stop()}
          disabled={busy || editing}
          style={{ width: "100%", justifyContent: "center" }}
        >
          <span className="icon fill">stop_circle</span>
          Stop
        </button>
      </div>

      {stopModalOpen && (
        <StopSessionModal
          session={session}
          isPaused={isPaused}
          onClose={() => setStopModalOpen(false)}
          onStopped={() => {
            setStopModalOpen(false);
            onStopped();
          }}
        />
      )}
    </div>
  );
}

function formatPausedTotal(total: number): string {
  if (total <= 0) return "—";
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}
