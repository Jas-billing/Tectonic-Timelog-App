import { useEffect, useMemo, useState } from "react";
import { supabase } from "../lib/supabase";
import { useAuth } from "../lib/auth";
import type { Database } from "../lib/database.types";

type Client = Database["public"]["Tables"]["clients"]["Row"];
type Task = Database["public"]["Tables"]["tasks"]["Row"];
type Session = Database["public"]["Tables"]["time_sessions"]["Row"];

const CUSTOM_TASK_VALUE = "__custom__";

export function StartTimerModal({
  clients,
  tasks,
  activeSessions,
  onClose,
  onStarted,
}: {
  clients: Client[];
  tasks: Task[];
  activeSessions: Session[];
  onClose: () => void;
  onStarted: () => void;
}) {
  const { profile } = useAuth();
  const [clientId, setClientId] = useState("");
  const [taskValue, setTaskValue] = useState("");
  const [customTaskName, setCustomTaskName] = useState("");
  const [notes, setNotes] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [confirmedParallel, setConfirmedParallel] = useState(false);

  const tasksForClient = useMemo(
    () => tasks.filter((t) => t.client_id === clientId && t.is_active),
    [tasks, clientId],
  );

  // When client changes, reset task selection.
  useEffect(() => {
    setTaskValue("");
    setCustomTaskName("");
  }, [clientId]);

  const isCustom = taskValue === CUSTOM_TASK_VALUE;
  const canSubmit =
    clientId &&
    (isCustom ? customTaskName.trim().length > 0 : taskValue.length > 0) &&
    notes.length <= 1000;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!profile) return;
    if (!canSubmit) return;

    const client = clients.find((c) => c.id === clientId);
    if (!client) {
      setError("Selected client not found.");
      return;
    }

    let taskId: string | null = null;
    let taskNameSnapshot = "";
    let customName: string | null = null;

    if (isCustom) {
      customName = customTaskName.trim();
      taskNameSnapshot = customName;
    } else {
      const t = tasksForClient.find((x) => x.id === taskValue);
      if (!t) {
        setError("Selected task not found.");
        return;
      }
      taskId = t.id;
      taskNameSnapshot = t.name;
    }

    // Duplicate check: same client + same task (or same custom name) already active
    const dup = activeSessions.find((s) => {
      if (s.client_id !== clientId) return false;
      if (taskId && s.task_id === taskId) return true;
      if (
        customName &&
        s.custom_task_name &&
        s.custom_task_name.toLowerCase() === customName.toLowerCase()
      ) {
        return true;
      }
      return false;
    });
    if (dup) {
      setError("You already have an active timer for this client and task.");
      return;
    }

    // Parallel warning if any other active session exists.
    if (activeSessions.length > 0 && !confirmedParallel) {
      const ok = window.confirm(
        "You already have an active timer running. Are you sure you want to start another task in parallel?",
      );
      if (!ok) return;
      setConfirmedParallel(true);
    }

    setSubmitting(true);
    const { error: insertErr } = await supabase.from("time_sessions").insert({
      user_id: profile.id,
      client_id: client.id,
      task_id: taskId,
      custom_task_name: customName,
      client_name_snapshot: client.name,
      task_name_snapshot: taskNameSnapshot,
      start_time: new Date().toISOString(),
      notes: notes.length > 0 ? notes : null,
    });
    setSubmitting(false);

    if (insertErr) {
      setError(insertErr.message);
      return;
    }
    onStarted();
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <form
        className="modal"
        onClick={(e) => e.stopPropagation()}
        onSubmit={handleSubmit}
      >
        <h2>Start timer</h2>

        <label>
          <span>Client</span>
          <select
            value={clientId}
            onChange={(e) => setClientId(e.target.value)}
            required
          >
            <option value="">Select a client…</option>
            {clients
              .filter((c) => c.is_active)
              .map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
          </select>
        </label>

        <label>
          <span>Task</span>
          <select
            value={taskValue}
            onChange={(e) => setTaskValue(e.target.value)}
            required
            disabled={!clientId}
          >
            <option value="">Select a task…</option>
            {tasksForClient.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
            <option value={CUSTOM_TASK_VALUE}>+ Custom task</option>
          </select>
        </label>

        {isCustom && (
          <label>
            <span>Custom task name</span>
            <input
              type="text"
              value={customTaskName}
              onChange={(e) => setCustomTaskName(e.target.value)}
              required
              maxLength={200}
            />
          </label>
        )}

        <label>
          <span>Notes (optional, max 1,000 chars)</span>
          <textarea
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            rows={3}
            maxLength={1000}
          />
        </label>

        {error && <div className="error">{error}</div>}

        <div className="modal-actions">
          <button type="button" onClick={onClose} disabled={submitting}>
            Cancel
          </button>
          <button type="submit" disabled={!canSubmit || submitting}>
            {submitting ? "Starting…" : "Start"}
          </button>
        </div>
      </form>
    </div>
  );
}
