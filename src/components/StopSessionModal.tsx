import { useEffect, useState } from "react";
import { supabase } from "../lib/supabase";
import { stopSession } from "../lib/sessions";
import { STATUSES, STATUS_LABELS, type Status, type WorkItem } from "../lib/workItems";
import type { Database } from "../lib/database.types";

type Session = Database["public"]["Tables"]["time_sessions"]["Row"];

export function StopSessionModal({
  session,
  isPaused,
  onClose,
  onStopped,
}: {
  session: Session;
  isPaused: boolean;
  onClose: () => void;
  onStopped: () => void;
}) {
  const [workItem, setWorkItem] = useState<WorkItem | null>(null);
  const [newStatus, setNewStatus] = useState<Status | "">("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  // Lazy-load the linked work item (if any) so we can offer a status update.
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      if (!session.linked_work_item_id) {
        if (!cancelled) setLoading(false);
        return;
      }
      const { data } = await supabase
        .from("work_items")
        .select("*")
        .eq("id", session.linked_work_item_id)
        .maybeSingle();
      if (cancelled) return;
      const wi = data as WorkItem | null;
      setWorkItem(wi);
      if (wi) {
        // Sensible default: if work was active and is being stopped, suggest "in_review".
        // If user was paused, default to current. Caller can change.
        setNewStatus(wi.status === "in_progress" ? "in_review" : (wi.status as Status));
      }
      setLoading(false);
    })();
    return () => { cancelled = true; };
  }, [session.linked_work_item_id]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);

    const res = await stopSession(session.id, new Date(), "manual_stop", false);
    if (res.error) {
      setBusy(false);
      setError(res.error);
      return;
    }

    // Optionally roll the work-item status forward. The DB trigger then fans
    // out work_item_status_changed notifications to admin + client.
    if (workItem && newStatus && newStatus !== workItem.status) {
      const { error: e2 } = await supabase
        .from("work_items")
        .update({ status: newStatus })
        .eq("id", workItem.id);
      if (e2) {
        // Session is already stopped; surface a soft warning but still close.
        console.warn("[stop] work item status update failed", e2);
      }
    }

    setBusy(false);
    onStopped();
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <form className="modal" onClick={(e) => e.stopPropagation()} onSubmit={submit}>
        <h2>Stop session</h2>
        <p className="muted small" style={{ marginTop: -8, textTransform: "none", letterSpacing: 0 }}>
          {session.client_name_snapshot} — {session.task_name_snapshot}
        </p>

        {isPaused && (
          <div className="info-chip" style={{ marginTop: 8 }}>
            <span className="icon">pause_circle</span>
            This session is currently paused. Paused time is excluded from the logged duration.
          </div>
        )}

        {!loading && workItem && (
          <label style={{ marginTop: 12 }}>
            <span>Update task status (optional)</span>
            <select value={newStatus} onChange={(e) => setNewStatus(e.target.value as Status)}>
              {STATUSES.map((s) => (
                <option key={s} value={s}>{STATUS_LABELS[s as Status]}</option>
              ))}
            </select>
            <span className="muted small" style={{ textTransform: "none", letterSpacing: 0 }}>
              Current: <strong>{STATUS_LABELS[workItem.status as Status]}</strong>
              {newStatus && newStatus !== workItem.status
                ? <> → will change to <strong>{STATUS_LABELS[newStatus]}</strong> (notifies admin + client)</>
                : " — no change"}
            </span>
          </label>
        )}

        {!loading && !workItem && session.linked_work_item_id && (
          <div className="muted small" style={{ marginTop: 8 }}>
            The linked work item is no longer available; only the session will be stopped.
          </div>
        )}

        {error && <div className="error">{error}</div>}

        <div className="modal-actions">
          <button type="button" onClick={onClose} disabled={busy}>Cancel</button>
          <button type="submit" className="danger" disabled={busy || loading}>
            <span className="icon sm">stop_circle</span>
            {busy ? "Stopping…" : "Stop session"}
          </button>
        </div>
      </form>
    </div>
  );
}
