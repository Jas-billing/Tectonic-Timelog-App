import { useEffect, useState } from "react";
import { supabase } from "../lib/supabase";
import { formatIstDateTime } from "../lib/timezone";
import type { Database } from "../lib/database.types";

type Pause = Database["public"]["Tables"]["time_session_pauses"]["Row"];
type User = Database["public"]["Tables"]["users"]["Row"];

function durationLabel(p: Pause): string {
  const start = new Date(p.paused_at).getTime();
  const end = p.resumed_at ? new Date(p.resumed_at).getTime() : Date.now();
  const sec = Math.max(0, Math.floor((end - start) / 1000));
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

export function PauseHistoryModal({
  sessionId,
  title,
  onClose,
}: {
  sessionId: string;
  title: string;
  onClose: () => void;
}) {
  const [pauses, setPauses] = useState<Pause[]>([]);
  const [users, setUsers] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void (async () => {
      const [{ data, error: e }, { data: us }] = await Promise.all([
        supabase
          .from("time_session_pauses")
          .select("*")
          .eq("session_id", sessionId)
          .order("paused_at", { ascending: true }),
        supabase.from("users").select("*"),
      ]);
      if (e) setError(e.message);
      setPauses(data ?? []);
      setUsers(us ?? []);
      setLoading(false);
    })();
  }, [sessionId]);

  const userName = (id: string | null) =>
    users.find((u) => u.id === id)?.display_name ?? "—";

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal modal-wide" onClick={(e) => e.stopPropagation()}>
        <h2>Pause history</h2>
        <p className="muted small">{title}</p>
        {loading ? (
          <div className="empty">Loading…</div>
        ) : error ? (
          <div className="error">{error}</div>
        ) : pauses.length === 0 ? (
          <div className="empty">No pauses recorded for this session.</div>
        ) : (
          <table className="log-table">
            <thead>
              <tr>
                <th>Paused at (IST)</th>
                <th>Paused by</th>
                <th>Resumed at (IST)</th>
                <th>Resumed by</th>
                <th className="right">Duration</th>
                <th>Note</th>
              </tr>
            </thead>
            <tbody>
              {pauses.map((p) => (
                <tr key={p.id}>
                  <td>{formatIstDateTime(p.paused_at)}</td>
                  <td>{userName(p.paused_by)}</td>
                  <td>{p.resumed_at ? formatIstDateTime(p.resumed_at) : <span className="muted">— still paused</span>}</td>
                  <td>{p.resumed_by ? userName(p.resumed_by) : "—"}</td>
                  <td className="right">{durationLabel(p)}</td>
                  <td className="muted small">{p.pause_note ?? ""}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <div className="modal-actions">
          <button type="button" onClick={onClose}>Close</button>
        </div>
      </div>
    </div>
  );
}
