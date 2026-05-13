import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "../lib/supabase";
import { useToast } from "../lib/toast";
import { ForceStopModal } from "../components/ForceStopModal";
import { EditCompletedLogModal } from "../components/EditCompletedLogModal";
import { ReasonModal } from "../components/ReasonModal";
import { PauseHistoryModal } from "../components/PauseHistoryModal";
import { formatHHMMSS } from "../lib/timer";
import { formatActiveElapsed, pauseSession, resumeSession } from "../lib/sessions";
import { formatIstDate, formatIstDateTime } from "../lib/timezone";
import { stopReasonLabel } from "../lib/labels";
import { FEATURES } from "../lib/features";
import { Link, useNavigate } from "react-router-dom";
import type { Database as DB2 } from "../lib/database.types";
type WorkItemActivity = DB2["public"]["Tables"]["work_item_activity"]["Row"];
import type { Database } from "../lib/database.types";

type Client = Database["public"]["Tables"]["clients"]["Row"];
type Task = Database["public"]["Tables"]["tasks"]["Row"];
type Session = Database["public"]["Tables"]["time_sessions"]["Row"];
type User = Database["public"]["Tables"]["users"]["Row"];
type Pause = Database["public"]["Tables"]["time_session_pauses"]["Row"];

type Filters = {
  dev: string;
  client: string;
  task: string;
  from: string;
  to: string;
  showDeleted: boolean;
};

const PAGE_SIZE = 25;
const EMPTY_FILTERS: Filters = { dev: "", client: "", task: "", from: "", to: "", showDeleted: false };

export function AdminDashboard() {
  const toast = useToast();
  const navigate = useNavigate();
  const [clients, setClients] = useState<Client[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [users, setUsers] = useState<User[]>([]);
  const [active, setActive] = useState<Session[]>([]);
  const [openPauses, setOpenPauses] = useState<Pause[]>([]);
  const [pauseHistorySession, setPauseHistorySession] = useState<Session | null>(null);
  const [clientActivity, setClientActivity] = useState<WorkItemActivity[]>([]);
  const [history, setHistory] = useState<Session[]>([]);
  const [historyCount, setHistoryCount] = useState(0);
  const [page, setPage] = useState(0);

  // Two-stage filter state: `draft` is what's in the inputs, `applied` drives queries.
  const [draft, setDraft] = useState<Filters>(EMPTY_FILTERS);
  const [applied, setApplied] = useState<Filters>(EMPTY_FILTERS);

  const [forceStopTarget, setForceStopTarget] = useState<Session | null>(null);
  const [editTarget, setEditTarget] = useState<Session | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Session | null>(null);
  const [undeleteTarget, setUndeleteTarget] = useState<Session | null>(null);
  const [excludeTarget, setExcludeTarget] = useState<{ session: Session; next: boolean } | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [error, setError] = useState<string | null>(null);

  const tickRef = useRef<number | null>(null);
  useEffect(() => {
    tickRef.current = window.setInterval(() => setNow(Date.now()), 1000);
    return () => { if (tickRef.current) window.clearInterval(tickRef.current); };
  }, []);

  const userById = useMemo(() => {
    const m = new Map<string, User>();
    for (const u of users) m.set(u.id, u);
    return m;
  }, [users]);

  const openPauseBySessionId = useMemo(() => {
    const m = new Map<string, Pause>();
    for (const p of openPauses) m.set(p.session_id, p);
    return m;
  }, [openPauses]);

  const loadRefs = useCallback(async () => {
    const [{ data: cs }, { data: ts }, { data: us }] = await Promise.all([
      supabase.from("clients").select("*").order("name"),
      supabase.from("tasks").select("*"),
      supabase.from("users").select("*").order("display_name"),
    ]);
    setClients(cs ?? []);
    setTasks(ts ?? []);
    setUsers(us ?? []);
  }, []);

  const loadActive = useCallback(async () => {
    const { data, error: e } = await supabase
      .from("time_sessions")
      .select("*")
      .is("end_time", null)
      .is("deleted_at", null)
      .order("start_time", { ascending: true });
    if (e) setError(e.message);
    const list = data ?? [];
    setActive(list);
    if (list.length > 0) {
      const ids = list.map((s) => s.id);
      const { data: pauses } = await supabase
        .from("time_session_pauses")
        .select("*")
        .in("session_id", ids)
        .is("resumed_at", null);
      setOpenPauses(pauses ?? []);
    } else {
      setOpenPauses([]);
    }
  }, []);

  const loadHistory = useCallback(async () => {
    console.log("[admin] loadHistory firing", { page, applied });
    let q = supabase
      .from("time_sessions")
      .select("*", { count: "exact" })
      .not("end_time", "is", null)
      .order("start_time", { ascending: false });
    if (!applied.showDeleted) q = q.is("deleted_at", null);
    if (applied.dev) q = q.eq("user_id", applied.dev);
    if (applied.client) q = q.eq("client_id", applied.client);
    if (applied.task) q = q.eq("task_id", applied.task);
    if (applied.from) q = q.gte("start_time", new Date(applied.from).toISOString());
    if (applied.to) {
      const to = new Date(applied.to);
      to.setDate(to.getDate() + 1);
      q = q.lt("start_time", to.toISOString());
    }
    q = q.range(page * PAGE_SIZE, page * PAGE_SIZE + PAGE_SIZE - 1);
    const { data, error: e, count } = await q;
    if (e) setError(e.message);
    setHistory(data ?? []);
    setHistoryCount(count ?? 0);
  }, [page, applied]);

  useEffect(() => { void loadRefs(); }, [loadRefs]);
  useEffect(() => { void loadActive(); void loadHistory(); }, [loadActive, loadHistory]);

  useEffect(() => {
    const channel = supabase
      .channel("admin-active")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "time_sessions" },
        () => { void loadActive(); void loadHistory(); },
      )
      .subscribe();
    const poll = window.setInterval(() => void loadActive(), 60000);
    return () => { void supabase.removeChannel(channel); window.clearInterval(poll); };
  }, [loadActive, loadHistory]);

  function applyFilters() {
    console.log("[admin] applyFilters clicked, draft=", draft);
    setPage(0);
    // Spread to force a new object reference even if draft hasn't changed shape.
    setApplied({ ...draft });
    toast.show("Filters applied.", "info");
  }

  // Realtime: subscribe to UNREAD admin notifications so client-originated
  // events appear instantly in the overview panel. Hides as soon as marked
  // read so the panel acts like an inbox of actionable items.
  useEffect(() => {
    if (!FEATURES.WORK_ITEMS) return;
    let cancelled = false;
    async function load() {
      const me = (await supabase.auth.getUser()).data.user?.id;
      if (!me) return;
      // Map notifications back to work_item_activity-like rows so the existing
      // UI keeps working: only show unread notifications surfaced as activity.
      const { data: notifs } = await supabase
        .from("notifications")
        .select("*")
        .eq("recipient_id", me)
        .eq("is_read", false)
        .order("created_at", { ascending: false })
        .limit(20);
      if (cancelled) return;
      const rows: WorkItemActivity[] = (notifs ?? [])
        .filter((n) => n.work_item_id)
        .map((n) => ({
          id: n.id,
          work_item_id: n.work_item_id as string,
          actor_id: n.actor_id,
          kind: n.event_type === "work_item_created_by_client" ? "created"
            : n.event_type === "work_item_comment_added" ? "comment_added"
            : n.event_type === "work_item_status_changed" ? "status_changed"
            : n.event_type === "work_item_due_date_changed" ? "due_changed"
            : n.event_type === "work_item_priority_changed" ? "priority_changed"
            : n.event_type === "work_item_checklist_item_completed" ? "checklist_completed"
            : "updated",
          details: { title: n.title, preview: n.body },
          created_at: n.created_at,
        } as unknown as WorkItemActivity));
      setClientActivity(rows);
    }
    void load();
    const channel = supabase
      .channel("admin-overview-notifs")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "notifications" },
        () => void load(),
      )
      .subscribe();
    return () => {
      cancelled = true;
      void supabase.removeChannel(channel);
    };
  }, []);
  function resetFilters() {
    setDraft(EMPTY_FILTERS);
    setApplied(EMPTY_FILTERS);
    setPage(0);
  }

  // Per-row totals: only sessions that count toward billing.
  const completedTotalSeconds = useMemo(
    () => history
      .filter((s) => s.deleted_at == null && !s.excluded_from_billing && s.duration_seconds != null)
      .reduce((sum, s) => sum + (s.duration_seconds ?? 0), 0),
    [history],
  );

  return (
    <>
      <header className="topbar"><h1>Admin overview</h1></header>
      {error && <div className="error">{error}</div>}

      {FEATURES.WORK_ITEMS && clientActivity.length > 0 && (
        <section style={{ marginBottom: 24 }}>
          <div className="section-head">
            <h2>
              Unread notifications
              <span className="status-chip" style={{ marginLeft: 8, background: "var(--primary)", color: "var(--on-primary)" }}>{clientActivity.length}</span>
            </h2>
            <Link to="/admin/notifications" style={{ fontSize: 13, color: "var(--primary)" }}>View all →</Link>
          </div>
          <div className="card-surface" style={{ padding: 12 }}>
            <div className="activity-feed">
              {clientActivity.slice(0, 8).map((a) => {
                const kind = a.kind;
                const details = (a.details ?? null) as Record<string, unknown> | null;
                let label = kind;
                if (kind === "created") label = `created a new task: "${(details?.title as string) ?? ""}"`;
                else if (kind === "comment_added") label = `commented: "${(details?.preview as string) ?? ""}"`;
                else if (kind === "title_changed") label = `renamed a task to "${(details?.to as string) ?? ""}"`;
                else if (kind === "status_changed") label = `moved status to ${(details?.to as string) ?? ""}`;
                else if (kind === "due_changed") label = `changed due date`;
                else if (kind === "priority_changed") label = `set priority to ${(details?.to as string) ?? "—"}`;
                else if (kind === "checklist_added") label = `added checklist item "${(details?.label as string) ?? ""}"`;
                const userName = userById.get(a.actor_id ?? "")?.display_name ?? "A client";
                const when = new Date(a.created_at);
                return (
                  <div key={a.id} className="activity-row">
                    <div className="activity-icon"><span className="icon sm">notifications</span></div>
                    <div className="activity-body">
                      <Link to={`/tasks/${a.work_item_id}`} style={{ color: "inherit", textDecoration: "none" }}>
                        <span className="who">{userName}</span> {label}
                      </Link>
                      <span className="when" title={when.toLocaleString()}>· {when.toLocaleString()}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </section>
      )}

      <section>
        <div className="section-head">
          <h2>Active sessions ({active.length})</h2>
        </div>
        {active.length === 0 ? (
          <div className="empty">No active sessions.</div>
        ) : (
          <table className="log-table">
            <thead>
              <tr>
                <th>Developer</th>
                <th>Client</th>
                <th>Task</th>
                <th>Started</th>
                <th>State</th>
                <th className="right">Active elapsed</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {active.map((s) => {
                const open = openPauseBySessionId.get(s.id) ?? null;
                const paused = open != null;
                return (
                  <tr key={s.id}>
                    <td>{userById.get(s.user_id)?.display_name ?? s.user_id}</td>
                    <td>{s.client_name_snapshot}</td>
                    <td>{s.task_name_snapshot}</td>
                    <td>{formatIstDateTime(s.start_time)}</td>
                    <td>
                      <span className="status-chip" style={paused
                        ? { background: "var(--warn-bg)", color: "var(--warn-text)" }
                        : undefined}>
                        <span className="icon sm">{paused ? "pause_circle" : "play_circle"}</span>
                        {paused ? "Paused" : "Active"}
                      </span>
                    </td>
                    <td className="right">{formatActiveElapsed(s, open, now)}</td>
                    <td className="row-actions">
                      {paused ? (
                        <button
                          type="button"
                          onClick={async () => {
                            const r = await resumeSession(s.id);
                            if (r.error) { toast.show(r.error, "error"); return; }
                            void loadActive();
                          }}
                          title="Resume"
                        >
                          <span className="icon sm">play_arrow</span>
                          Resume
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={async () => {
                            const r = await pauseSession(s.id);
                            if (r.error) { toast.show(r.error, "error"); return; }
                            void loadActive();
                          }}
                          title="Pause"
                        >
                          <span className="icon sm">pause</span>
                          Pause
                        </button>
                      )}
                      <button type="button" className="danger" onClick={() => setForceStopTarget(s)}>
                        <span className="icon sm">stop_circle</span>
                        Force stop
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </section>

      <section>
        <div className="section-head">
          <h2>Completed logs</h2>
          <div className="muted small">
            Page total (billable): <strong>{(completedTotalSeconds / 3600).toFixed(2)} h</strong>
          </div>
        </div>

        <div className="filter-row">
          <label>
            <span>Developer</span>
            <select value={draft.dev} onChange={(e) => setDraft({ ...draft, dev: e.target.value })}>
              <option value="">All</option>
              {users.filter((u) => u.role === "developer").map((u) => (
                <option key={u.id} value={u.id}>{u.display_name}</option>
              ))}
            </select>
          </label>
          <label>
            <span>Client</span>
            <select value={draft.client} onChange={(e) => setDraft({ ...draft, client: e.target.value, task: "" })}>
              <option value="">All</option>
              {clients.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </label>
          <label>
            <span>Task</span>
            <select value={draft.task} onChange={(e) => setDraft({ ...draft, task: e.target.value })}>
              <option value="">All</option>
              {draft.client
                ? tasks
                    .filter((t) => t.client_id === draft.client)
                    .map((t) => <option key={t.id} value={t.id}>{t.name}</option>)
                : clients.map((c) => {
                    const list = tasks.filter((t) => t.client_id === c.id);
                    if (list.length === 0) return null;
                    return (
                      <optgroup key={c.id} label={c.name}>
                        {list.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                      </optgroup>
                    );
                  })}
            </select>
          </label>
          <label>
            <span>From</span>
            <input type="date" value={draft.from} onChange={(e) => setDraft({ ...draft, from: e.target.value })} />
          </label>
          <label>
            <span>To</span>
            <input type="date" value={draft.to} onChange={(e) => setDraft({ ...draft, to: e.target.value })} />
          </label>
          <label style={{ flex: "0 0 auto", minWidth: 0 }}>
            <span>Include deleted</span>
            <input
              type="checkbox"
              checked={draft.showDeleted}
              onChange={(e) => setDraft({ ...draft, showDeleted: e.target.checked })}
              style={{ width: "auto" }}
            />
          </label>
          <div style={{ display: "flex", gap: 8, alignSelf: "flex-end" }}>
            <button type="button" onClick={resetFilters}>Reset</button>
            <button type="button" className="primary" onClick={applyFilters}>
              <span className="icon sm">filter_alt</span>
              Apply
            </button>
          </div>
        </div>

        {history.length === 0 ? (
          <div className="empty">No completed logs for these filters.</div>
        ) : (
          <table className="log-table">
            <thead>
              <tr>
                <th>Date</th>
                <th>Developer</th>
                <th>Client</th>
                <th>Task</th>
                <th>Start (IST)</th>
                <th>End (IST)</th>
                <th className="right">Net billable</th>
                <th className="right">Total paused</th>
                <th>Paused?</th>
                <th>Flags</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {history.map((s) => {
                const isDeleted = s.deleted_at != null;
                const linked = s.linked_work_item_id;
                return (
                  <tr
                    key={s.id}
                    style={{
                      ...(isDeleted ? { opacity: 0.55 } : null),
                      ...(linked ? { cursor: "pointer" } : null),
                    }}
                    onClick={(e) => {
                      // Don't navigate when the click was on an action button.
                      const target = e.target as HTMLElement;
                      if (target.closest("button")) return;
                      if (linked) navigate(`/tasks/${linked}`);
                    }}
                    title={linked ? "Open linked task" : undefined}
                  >
                    <td>{formatIstDate(s.start_time)}</td>
                    <td>{userById.get(s.user_id)?.display_name ?? "—"}</td>
                    <td>{s.client_name_snapshot}</td>
                    <td>
                      {s.task_name_snapshot}
                      {linked && (
                        <span className="icon sm" style={{ marginLeft: 6, opacity: 0.6, verticalAlign: "middle" }}>
                          open_in_new
                        </span>
                      )}
                    </td>
                    <td>{formatIstDateTime(s.start_time)}</td>
                    <td>{s.end_time ? formatIstDateTime(s.end_time) : "—"}</td>
                    <td className="right">{s.duration_seconds != null ? formatHHMMSS(s.duration_seconds) : "—"}</td>
                    <td className="right">{s.total_paused_seconds > 0 ? formatHHMMSS(s.total_paused_seconds) : "—"}</td>
                    <td>
                      {s.has_been_paused ? (
                        <button
                          type="button"
                          className="ghost"
                          onClick={() => setPauseHistorySession(s)}
                          title="View pause history"
                        >
                          <span className="icon sm">pause_circle</span>
                          History
                        </button>
                      ) : (
                        <span className="muted small">—</span>
                      )}
                    </td>
                    <td className="small">
                      <FlagBadges session={s} />
                    </td>
                    <td className="row-actions" style={{ flexWrap: "wrap" }}>
                      {!isDeleted && (
                        <>
                          <button type="button" onClick={() => setEditTarget(s)} title="Edit">
                            <span className="icon sm">edit</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setExcludeTarget({ session: s, next: !s.excluded_from_billing })}
                            title={s.excluded_from_billing ? "Include in billing" : "Exclude from billing"}
                          >
                            <span className="icon sm">{s.excluded_from_billing ? "visibility" : "visibility_off"}</span>
                          </button>
                          <button type="button" className="danger" onClick={() => setDeleteTarget(s)} title="Delete">
                            <span className="icon sm">delete</span>
                          </button>
                        </>
                      )}
                      {isDeleted && (
                        <button type="button" onClick={() => setUndeleteTarget(s)} title="Restore">
                          <span className="icon sm">restore</span>
                          Restore
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
        {historyCount > PAGE_SIZE && (
          <div className="pagination">
            <button type="button" onClick={() => setPage((p) => Math.max(0, p - 1))} disabled={page === 0}>Prev</button>
            <span className="muted">Page {page + 1} of {Math.ceil(historyCount / PAGE_SIZE)}</span>
            <button type="button" onClick={() => setPage((p) => p + 1)} disabled={(page + 1) * PAGE_SIZE >= historyCount}>Next</button>
          </div>
        )}
      </section>

      {forceStopTarget && (
        <ForceStopModal
          session={forceStopTarget}
          onClose={(changed) => {
            setForceStopTarget(null);
            if (changed) { void loadActive(); void loadHistory(); }
          }}
        />
      )}
      {editTarget && (
        <EditCompletedLogModal
          session={editTarget}
          clients={clients}
          tasks={tasks}
          onClose={(changed) => { setEditTarget(null); if (changed) void loadHistory(); }}
        />
      )}
      {deleteTarget && (
        <ReasonModal
          title="Delete session"
          description={`${deleteTarget.client_name_snapshot} — ${deleteTarget.task_name_snapshot}. The row will be hidden and excluded from all aggregations. You can restore it later.`}
          confirmLabel="Delete"
          confirmDanger
          onClose={() => setDeleteTarget(null)}
          onConfirm={async (reason) => {
            const { error: e } = await supabase.rpc("admin_delete_session", { p_session_id: deleteTarget.id, p_reason: reason });
            if (e) return { error: e.message };
            toast.show("Session deleted.", "success");
            void loadHistory();
            return { error: null };
          }}
        />
      )}
      {undeleteTarget && (
        <ReasonModal
          title="Restore session"
          description={`Restore ${undeleteTarget.client_name_snapshot} — ${undeleteTarget.task_name_snapshot}.`}
          confirmLabel="Restore"
          onClose={() => setUndeleteTarget(null)}
          onConfirm={async (reason) => {
            const { error: e } = await supabase.rpc("admin_undelete_session", { p_session_id: undeleteTarget.id, p_reason: reason });
            if (e) return { error: e.message };
            toast.show("Session restored.", "success");
            void loadHistory();
            return { error: null };
          }}
        />
      )}
      {pauseHistorySession && (
        <PauseHistoryModal
          sessionId={pauseHistorySession.id}
          title={`${pauseHistorySession.client_name_snapshot} — ${pauseHistorySession.task_name_snapshot}`}
          onClose={() => setPauseHistorySession(null)}
        />
      )}
      {excludeTarget && (
        <ReasonModal
          title={excludeTarget.next ? "Exclude from billing" : "Include in billing"}
          description={`${excludeTarget.session.client_name_snapshot} — ${excludeTarget.session.task_name_snapshot}.`}
          confirmLabel={excludeTarget.next ? "Exclude" : "Include"}
          onClose={() => setExcludeTarget(null)}
          onConfirm={async (reason) => {
            const { error: e } = await supabase.rpc("admin_set_excluded", {
              p_session_id: excludeTarget.session.id,
              p_excluded: excludeTarget.next,
              p_reason: reason,
            });
            if (e) return { error: e.message };
            toast.show(excludeTarget.next ? "Excluded from billing." : "Included in billing.", "success");
            void loadHistory();
            return { error: null };
          }}
        />
      )}
    </>
  );
}

function FlagBadges({ session }: { session: Session }) {
  const badges: { label: string; tone: "neutral" | "warn" | "error" | "good"; title?: string }[] = [];
  if (session.deleted_at) badges.push({ label: "Deleted", tone: "error", title: session.deleted_reason ?? undefined });
  if (session.excluded_from_billing) badges.push({ label: "Excluded", tone: "warn" });
  if (session.auto_stopped && session.stop_reason) {
    const tone =
      session.stop_reason === "admin_force_stop"
        ? "error"
        : session.stop_reason === "max_duration_reached" || session.stop_reason === "ignored_timer_prompt"
        ? "warn"
        : "neutral";
    badges.push({
      label: stopReasonLabel(session.stop_reason),
      tone,
      title: session.force_stop_note ?? undefined,
    });
  }
  if (badges.length === 0) return null;
  return (
    <div style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>
      {badges.map((b) => (
        <span
          key={b.label}
          className="status-chip"
          title={b.title}
          style={{
            background:
              b.tone === "error"
                ? "var(--error-container)"
                : b.tone === "warn"
                ? "var(--warn-bg)"
                : b.tone === "good"
                ? "var(--secondary-container)"
                : "var(--surface-container-high)",
            color:
              b.tone === "error"
                ? "var(--on-error-container)"
                : b.tone === "warn"
                ? "var(--warn-text)"
                : "var(--on-surface-variant)",
            fontSize: 10,
          }}
        >
          {b.label}
        </span>
      ))}
    </div>
  );
}
