import { useMemo, useState } from "react";
import { supabase } from "../lib/supabase";
import type { Database } from "../lib/database.types";

type Client = Database["public"]["Tables"]["clients"]["Row"];
type Task = Database["public"]["Tables"]["tasks"]["Row"];
type Session = Database["public"]["Tables"]["time_sessions"]["Row"];

const CUSTOM_TASK_VALUE = "__custom__";

function toLocalInput(iso: string): string {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function EditCompletedLogModal({
  session,
  clients,
  tasks,
  onClose,
}: {
  session: Session;
  clients: Client[];
  tasks: Task[];
  onClose: (changed: boolean) => void;
}) {
  const [clientId, setClientId] = useState(session.client_id);
  const [taskValue, setTaskValue] = useState(
    session.task_id ?? (session.custom_task_name ? CUSTOM_TASK_VALUE : ""),
  );
  const [customTaskName, setCustomTaskName] = useState(session.custom_task_name ?? "");
  const [startLocal, setStartLocal] = useState(toLocalInput(session.start_time));
  const [endLocal, setEndLocal] = useState(toLocalInput(session.end_time ?? session.start_time));
  const [notes, setNotes] = useState(session.notes ?? "");
  const [autoStopped, setAutoStopped] = useState(session.auto_stopped);
  const [stopReason, setStopReason] = useState(session.stop_reason ?? "");
  const [editNote, setEditNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const tasksForClient = useMemo(
    () => tasks.filter((t) => t.client_id === clientId),
    [tasks, clientId],
  );

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!editNote.trim()) {
      setError("Edit note is required.");
      return;
    }

    let p_task_id: string | null = null;
    let p_custom_task_name: string | null = null;
    let p_clear_custom_task = false;
    if (taskValue === CUSTOM_TASK_VALUE) {
      const t = customTaskName.trim();
      if (!t) {
        setError("Custom task name required.");
        return;
      }
      p_custom_task_name = t;
    } else if (taskValue) {
      p_task_id = taskValue;
      p_clear_custom_task = true;
    } else {
      setError("Task is required.");
      return;
    }

    const startIso = new Date(startLocal).toISOString();
    const endIso = new Date(endLocal).toISOString();
    if (new Date(endIso) < new Date(startIso)) {
      setError("End time must be on or after start time.");
      return;
    }

    setBusy(true);
    setError(null);

    const args: Database["public"]["Functions"]["admin_edit_completed_session"]["Args"] = {
      p_session_id: session.id,
      p_edit_note: editNote.trim(),
      p_client_id: clientId,
      p_start_time: startIso,
      p_end_time: endIso,
      p_auto_stopped: autoStopped,
    };
    if (p_task_id) args.p_task_id = p_task_id;
    if (p_custom_task_name) args.p_custom_task_name = p_custom_task_name;
    if (p_clear_custom_task) args.p_clear_custom_task = true;
    if (notes !== (session.notes ?? "")) {
      if (notes.length === 0) args.p_clear_notes = true;
      else args.p_notes = notes;
    }
    if (stopReason !== (session.stop_reason ?? "")) {
      args.p_set_stop_reason = true;
      args.p_stop_reason = stopReason || undefined;
    }

    const { error: e2 } = await supabase.rpc("admin_edit_completed_session", args);
    setBusy(false);
    if (e2) {
      setError(e2.message);
      return;
    }
    onClose(true);
  }

  return (
    <div className="modal-backdrop" onClick={() => onClose(false)}>
      <form className="modal modal-wide" onClick={(e) => e.stopPropagation()} onSubmit={submit}>
        <h2>Edit completed session</h2>
        <label>
          <span>Client</span>
          <select value={clientId} onChange={(e) => { setClientId(e.target.value); setTaskValue(""); }}>
            {clients.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>
        </label>
        <label>
          <span>Task</span>
          <select value={taskValue} onChange={(e) => setTaskValue(e.target.value)}>
            <option value="">Select…</option>
            {tasksForClient.map((t) => (
              <option key={t.id} value={t.id}>{t.name}</option>
            ))}
            <option value={CUSTOM_TASK_VALUE}>+ Custom task</option>
          </select>
        </label>
        {taskValue === CUSTOM_TASK_VALUE && (
          <label>
            <span>Custom task name</span>
            <input
              type="text"
              value={customTaskName}
              onChange={(e) => setCustomTaskName(e.target.value)}
              maxLength={200}
            />
          </label>
        )}
        <div className="grid-2">
          <label>
            <span>Start time (browser local)</span>
            <input type="datetime-local" value={startLocal} onChange={(e) => setStartLocal(e.target.value)} />
          </label>
          <label>
            <span>End time (browser local)</span>
            <input type="datetime-local" value={endLocal} onChange={(e) => setEndLocal(e.target.value)} />
          </label>
        </div>
        <label>
          <span>Notes</span>
          <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={3} maxLength={1000} />
        </label>
        <div className="grid-2">
          <label>
            <span>Auto-stopped flag</span>
            <select
              value={autoStopped ? "1" : "0"}
              onChange={(e) => setAutoStopped(e.target.value === "1")}
            >
              <option value="0">No</option>
              <option value="1">Yes</option>
            </select>
          </label>
          <label>
            <span>Stop reason</span>
            <select value={stopReason} onChange={(e) => setStopReason(e.target.value)}>
              <option value="">(unchanged / none)</option>
              <option value="manual_stop">manual_stop</option>
              <option value="browser_closed">browser_closed</option>
              <option value="recovered_after_browser_close">recovered_after_browser_close</option>
              <option value="ignored_timer_prompt">ignored_timer_prompt</option>
              <option value="max_duration_reached">max_duration_reached</option>
              <option value="admin_force_stop">admin_force_stop</option>
              <option value="client_deactivated">client_deactivated</option>
              <option value="task_deactivated">task_deactivated</option>
              <option value="admin_adjusted">admin_adjusted</option>
            </select>
          </label>
        </div>
        <label>
          <span>Edit reason / note (required)</span>
          <textarea
            value={editNote}
            onChange={(e) => setEditNote(e.target.value)}
            rows={2}
            required
          />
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
