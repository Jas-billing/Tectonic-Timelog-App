import { useState } from "react";
import { supabase } from "../lib/supabase";
import type { Database } from "../lib/database.types";

type Session = Database["public"]["Tables"]["time_sessions"]["Row"];

export function ForceStopModal({
  session,
  onClose,
}: {
  session: Session;
  onClose: (changed: boolean) => void;
}) {
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!note.trim()) {
      setError("Note is required.");
      return;
    }
    setBusy(true);
    setError(null);
    const { error: e2 } = await supabase.rpc("admin_force_stop_session", {
      p_session_id: session.id,
      p_note: note.trim(),
    });
    setBusy(false);
    if (e2) {
      setError(e2.message);
      return;
    }
    onClose(true);
  }

  return (
    <div className="modal-backdrop" onClick={() => onClose(false)}>
      <form className="modal" onClick={(e) => e.stopPropagation()} onSubmit={submit}>
        <h2>Force-stop session</h2>
        <p>
          {session.client_name_snapshot} — {session.task_name_snapshot}
        </p>
        <p className="muted small">
          Started {new Date(session.start_time).toLocaleString()}
        </p>
        <label>
          <span>Reason / note (required)</span>
          <textarea
            value={note}
            onChange={(e) => setNote(e.target.value)}
            rows={3}
            required
          />
        </label>
        {error && <div className="error">{error}</div>}
        <div className="modal-actions">
          <button type="button" onClick={() => onClose(false)} disabled={busy}>
            Cancel
          </button>
          <button type="submit" className="danger" disabled={busy}>
            {busy ? "Stopping…" : "Force stop"}
          </button>
        </div>
      </form>
    </div>
  );
}
