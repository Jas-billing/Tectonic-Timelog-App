import { useEffect, useMemo, useState } from "react";
import { supabase } from "../lib/supabase";
import { useAuth } from "../lib/auth";
import { FEATURES } from "../lib/features";
import type { Database } from "../lib/database.types";

type Client = Database["public"]["Tables"]["clients"]["Row"];
type Task = Database["public"]["Tables"]["tasks"]["Row"];
type Session = Database["public"]["Tables"]["time_sessions"]["Row"];
type WorkItem = Database["public"]["Tables"]["work_items"]["Row"];

const CUSTOM_TASK_VALUE = "__custom__";
const WORK_ITEM_PREFIX = "wi:";

export function StartTimerModal({
  clients,
  tasks,
  activeSessions,
  prefill,
  onClose,
  onStarted,
}: {
  clients: Client[];
  tasks: Task[];
  activeSessions: Session[];
  prefill?: { workItemId: string; clientId: string } | null;
  onClose: () => void;
  onStarted: () => void;
}) {
  const { profile } = useAuth();
  const [clientId, setClientId] = useState(prefill?.clientId ?? "");
  const [taskValue, setTaskValue] = useState(prefill?.workItemId ? `${WORK_ITEM_PREFIX}${prefill.workItemId}` : "");
  const [customTaskName, setCustomTaskName] = useState("");
  const [notes, setNotes] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [confirmedParallel, setConfirmedParallel] = useState(false);
  const [workItems, setWorkItems] = useState<WorkItem[]>([]);

  const tasksForClient = useMemo(
    () => tasks.filter((t) => t.client_id === clientId && t.is_active),
    [tasks, clientId],
  );

  // Load assigned work items for the developer when the flag is on.
  useEffect(() => {
    if (!FEATURES.WORK_ITEMS || !profile || profile.role !== "developer" || !clientId) {
      setWorkItems([]);
      return;
    }
    void (async () => {
      const { data } = await supabase
        .from("work_items")
        .select("*")
        .eq("client_id", clientId)
        .eq("assignee_id", profile.id)
        .eq("is_active", true)
        .is("parent_task_id", null)
        .not("status", "in", "(done,cancelled)")
        .order("due_date", { ascending: true, nullsFirst: false });
      setWorkItems(data ?? []);
    })();
  }, [clientId, profile]);

  useEffect(() => {
    if (prefill) return;
    setTaskValue("");
    setCustomTaskName("");
  }, [clientId, prefill]);

  const isCustom = taskValue === CUSTOM_TASK_VALUE;
  const isWorkItem = taskValue.startsWith(WORK_ITEM_PREFIX);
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
    let linkedWorkItemId: string | null = null;
    let taskNameSnapshot = "";
    let customName: string | null = null;

    if (isCustom) {
      customName = customTaskName.trim();
      taskNameSnapshot = customName;
    } else if (isWorkItem) {
      const wiId = taskValue.slice(WORK_ITEM_PREFIX.length);
      const wi = workItems.find((w) => w.id === wiId);
      if (!wi) {
        setError("Selected work item not found.");
        return;
      }
      linkedWorkItemId = wi.id;
      taskNameSnapshot = wi.title;
    } else {
      const t = tasksForClient.find((x) => x.id === taskValue);
      if (!t) {
        setError("Selected task not found.");
        return;
      }
      taskId = t.id;
      taskNameSnapshot = t.name;
    }

    // Duplicate check.
    const dup = activeSessions.find((s) => {
      if (s.client_id !== clientId) return false;
      if (linkedWorkItemId && s.linked_work_item_id === linkedWorkItemId) return true;
      if (taskId && s.task_id === taskId) return true;
      if (customName && s.custom_task_name && s.custom_task_name.toLowerCase() === customName.toLowerCase()) {
        return true;
      }
      return false;
    });
    if (dup) {
      setError("You already have an active timer for this client and task.");
      return;
    }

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
      linked_work_item_id: linkedWorkItemId,
      custom_task_name: customName,
      client_name_snapshot: client.name,
      task_name_snapshot: taskNameSnapshot,
      start_time: new Date().toISOString(),
      notes: notes.length > 0 ? notes : null,
    });
    if (insertErr) {
      setSubmitting(false);
      setError(insertErr.message);
      return;
    }

    // If we started a work item that's still in `todo`, bump it to `in_progress`.
    if (linkedWorkItemId) {
      const wi = workItems.find((w) => w.id === linkedWorkItemId);
      if (wi && wi.status === "todo") {
        await supabase.from("work_items").update({ status: "in_progress" }).eq("id", linkedWorkItemId);
      }
    }
    setSubmitting(false);
    onStarted();
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <form className="modal" onClick={(e) => e.stopPropagation()} onSubmit={handleSubmit}>
        <h2>Start timer</h2>

        <label>
          <span>Client</span>
          <select value={clientId} onChange={(e) => setClientId(e.target.value)} required>
            <option value="">Select a client…</option>
            {clients.filter((c) => c.is_active).map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>
        </label>

        <label>
          <span>Task</span>
          <select value={taskValue} onChange={(e) => setTaskValue(e.target.value)} required disabled={!clientId}>
            <option value="">Select a task…</option>
            {FEATURES.WORK_ITEMS && workItems.length > 0 && (
              <optgroup label="Assigned to me">
                {workItems.map((wi) => (
                  <option key={wi.id} value={`${WORK_ITEM_PREFIX}${wi.id}`}>
                    {wi.title}
                    {wi.due_date ? ` · due ${new Date(wi.due_date).toLocaleDateString()}` : ""}
                  </option>
                ))}
              </optgroup>
            )}
            {tasksForClient.length > 0 && (
              <optgroup label={FEATURES.WORK_ITEMS ? "Task categories" : ""}>
                {tasksForClient.map((t) => (
                  <option key={t.id} value={t.id}>{t.name}</option>
                ))}
              </optgroup>
            )}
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
          <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={3} maxLength={1000} />
        </label>

        {error && <div className="error">{error}</div>}

        <div className="modal-actions">
          <button type="button" onClick={onClose} disabled={submitting}>Cancel</button>
          <button type="submit" disabled={!canSubmit || submitting}>
            {submitting ? "Starting…" : "Start"}
          </button>
        </div>
      </form>
    </div>
  );
}
