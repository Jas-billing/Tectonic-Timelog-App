import { useCallback, useEffect, useMemo, useState } from "react";
import { supabase } from "../lib/supabase";
import { useAuth } from "../lib/auth";
import { useToast } from "../lib/toast";
import { StartTimerModal } from "../components/StartTimerModal";
import { ActiveSessionCard } from "../components/ActiveSessionCard";
import { ExtensionModal } from "../components/ExtensionModal";
import { useReminders } from "../hooks/useReminders";
import { useBrowserCloseStop } from "../hooks/useBrowserCloseStop";
import { useSessionRecovery } from "../hooks/useSessionRecovery";
import { useNotificationActions } from "../hooks/useNotificationActions";
import { stopSession } from "../lib/sessions";
import { formatHHMM, formatHHMMSS } from "../lib/timer";
import { formatIstDate, formatIstDateTime, startOfMonthIstUtc, startOfWeekIstUtc } from "../lib/timezone";
import { stopReasonLabel } from "../lib/labels";
import { maybeRequestNotificationPermission } from "../lib/notifications";
import { testNotification } from "../lib/sw";
import { ChangePasswordModal } from "../components/ChangePasswordModal";
import { useNavigate, useSearchParams } from "react-router-dom";
import { FEATURES } from "../lib/features";
import { DeveloperTabs } from "../components/DeveloperTabs";
import { NotificationBell } from "../components/NotificationBell";
import type { Database } from "../lib/database.types";

type Client = Database["public"]["Tables"]["clients"]["Row"];
type Task = Database["public"]["Tables"]["tasks"]["Row"];
type Session = Database["public"]["Tables"]["time_sessions"]["Row"];
type Pause = Database["public"]["Tables"]["time_session_pauses"]["Row"];

const PAGE_SIZE = 25;

export function DeveloperDashboard() {
  const { profile, signOut } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();

  const [clients, setClients] = useState<Client[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [active, setActive] = useState<Session[]>([]);
  const [openPauses, setOpenPauses] = useState<Pause[]>([]);
  const [history, setHistory] = useState<Session[]>([]);
  const [historyCount, setHistoryCount] = useState(0);
  const [page, setPage] = useState(0);
  // Two-stage filter state.
  const [draftClient, setDraftClient] = useState<string>("");
  const [draftTask, setDraftTask] = useState<string>("");
  const [draftFrom, setDraftFrom] = useState<string>("");
  const [draftTo, setDraftTo] = useState<string>("");
  const [filterClient, setFilterClient] = useState<string>("");
  const [filterTask, setFilterTask] = useState<string>("");
  const [filterFrom, setFilterFrom] = useState<string>("");
  const [filterTo, setFilterTo] = useState<string>("");

  const [monthSessions, setMonthSessions] = useState<Session[]>([]);
  const [loading, setLoading] = useState(true);
  const [showStart, setShowStart] = useState(false);
  const [changingPw, setChangingPw] = useState(false);
  const [startPrefill, setStartPrefill] = useState<{ workItemId: string; clientId: string } | null>(null);
  const [searchParams, setSearchParams] = useSearchParams();
  const [error, setError] = useState<string | null>(null);
  const [extension, setExtension] = useState<{
    session: Session;
    threshold: number;
  } | null>(null);

  useEffect(() => {
    void maybeRequestNotificationPermission();
  }, []);

  // Honor the ?start_work_item=…&client=… deep link from a task card.
  useEffect(() => {
    const wid = searchParams.get("start_work_item");
    const cid = searchParams.get("client");
    if (wid && cid) {
      setStartPrefill({ workItemId: wid, clientId: cid });
      setShowStart(true);
      searchParams.delete("start_work_item");
      searchParams.delete("client");
      setSearchParams(searchParams, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  const loadActive = useCallback(async () => {
    if (!profile) return;
    const { data, error: e } = await supabase
      .from("time_sessions")
      .select("*")
      .eq("user_id", profile.id)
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
  }, [profile]);

  const loadHistory = useCallback(async () => {
    if (!profile) return;
    console.log("[dev] loadHistory firing", { page, filterClient, filterTask, filterFrom, filterTo });
    let q = supabase
      .from("time_sessions")
      .select("*", { count: "exact" })
      .eq("user_id", profile.id)
      .not("end_time", "is", null)
      .order("start_time", { ascending: false });
    if (filterClient) q = q.eq("client_id", filterClient);
    if (filterTask) q = q.eq("task_id", filterTask);
    if (filterFrom) q = q.gte("start_time", new Date(filterFrom).toISOString());
    if (filterTo) {
      const to = new Date(filterTo);
      to.setDate(to.getDate() + 1);
      q = q.lt("start_time", to.toISOString());
    }
    q = q.range(page * PAGE_SIZE, page * PAGE_SIZE + PAGE_SIZE - 1);
    const { data, error: e, count } = await q;
    if (e) setError(e.message);
    setHistory(data ?? []);
    setHistoryCount(count ?? 0);
  }, [profile, page, filterClient, filterTask, filterFrom, filterTo]);

  const loadSummaries = useCallback(async () => {
    if (!profile) return;
    const monthStart = startOfMonthIstUtc().toISOString();
    const { data, error: e } = await supabase
      .from("time_sessions")
      .select("*")
      .eq("user_id", profile.id)
      .not("end_time", "is", null)
      .is("deleted_at", null)
      .gte("start_time", monthStart);
    if (e) setError(e.message);
    setMonthSessions(data ?? []);
  }, [profile]);

  const loadRefs = useCallback(async () => {
    const [{ data: cs }, { data: ts }] = await Promise.all([
      supabase.from("clients").select("*").eq("is_active", true).order("name"),
      supabase.from("tasks").select("*").eq("is_active", true),
    ]);
    setClients(cs ?? []);
    setTasks(ts ?? []);
  }, []);

  const reloadAll = useCallback(async () => {
    setError(null);
    await Promise.all([loadRefs(), loadActive(), loadHistory(), loadSummaries()]);
    setLoading(false);
  }, [loadRefs, loadActive, loadHistory, loadSummaries]);

  useEffect(() => {
    void reloadAll();
  }, [reloadAll]);

  useSessionRecovery(profile != null, useCallback((n) => {
    if (n > 0) {
      toast.show(`Recovered ${n} stale session${n > 1 ? "s" : ""} from a prior browser instance.`, "warn");
      void loadActive();
      void loadHistory();
      void loadSummaries();
    }
  }, [toast, loadActive, loadHistory, loadSummaries]));

  const openPauseBySessionId = useMemo(() => {
    const m = new Map<string, Pause>();
    for (const p of openPauses) m.set(p.session_id, p);
    return m;
  }, [openPauses]);

  useNotificationActions(() => {
    void loadActive();
    void loadHistory();
    void loadSummaries();
  });

  useReminders(active, openPauseBySessionId, {
    onActionTaken: () => void reloadAll(),
    onExtensionDue: (s, h) => setExtension({ session: s, threshold: h }),
    onHardStop: async (s) => {
      const res = await stopSession(
        s.id,
        new Date(),
        "max_duration_reached",
        true,
      );
      if (!res.error) {
        toast.show("Maximum session length reached. Please start a new session to continue logging.", "warn");
        void loadActive();
        void loadHistory();
      }
    },
  });

  const activeIds = useMemo(
    () => active.filter((s) => !openPauseBySessionId.has(s.id)).map((s) => s.id),
    [active, openPauseBySessionId],
  );
  const pausedIds = useMemo(
    () => active.filter((s) => openPauseBySessionId.has(s.id)).map((s) => s.id),
    [active, openPauseBySessionId],
  );
  useBrowserCloseStop(activeIds, pausedIds);

  const personalSummary = useMemo(() => {
    const weekStart = startOfWeekIstUtc().getTime();
    // monthSessions is already month-scoped by loadSummaries, so we only need
    // to filter the week subset here.
    const totals = { week: 0, month: 0 };
    const byClient = new Map<string, number>();
    for (const s of monthSessions) {
      const start = new Date(s.start_time).getTime();
      const dur = s.duration_seconds ?? 0;
      totals.month += dur;
      if (start >= weekStart) totals.week += dur;
      byClient.set(
        s.client_name_snapshot,
        (byClient.get(s.client_name_snapshot) ?? 0) + dur,
      );
    }
    return { totals, byClient: Array.from(byClient.entries()).sort((a, b) => b[1] - a[1]) };
  }, [monthSessions]);

  const filteredTaskOptions = useMemo(
    () => (draftClient ? tasks.filter((t) => t.client_id === draftClient) : tasks),
    [tasks, draftClient],
  );

  if (loading) return <div className="page-loading">Loading…</div>;

  return (
    <div className="page">
      <header className="topbar">
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <div className="admin-brand">
            <div className="logo"><span className="icon fill">schedule</span></div>
            TimeLog
          </div>
          <span className="badge">Developer</span>
        </div>
        <div className="topbar-right">
          <NotificationBell />
          <button
            type="button"
            className="ghost"
            onClick={async () => {
              const ok = await testNotification();
              if (!ok) {
                toast.show("Notification couldn't be shown — check Console for details.", "warn");
              } else {
                toast.show(
                  "Test notification dispatched. If you don't see the OS banner, check System Settings → Notifications → Chrome, and turn off Focus / Do Not Disturb.",
                  "info",
                );
              }
            }}
            title="Fire a test browser notification"
          >
            <span className="icon sm">notifications_active</span>
            Test notif
          </button>
          <span className="muted">{profile?.display_name}</span>
          <button type="button" className="ghost" onClick={() => setChangingPw(true)} title="Change password">
            <span className="icon sm">key</span>
            Password
          </button>
          <button type="button" className="ghost" onClick={() => void signOut()}>
            <span className="icon sm">logout</span>
            Sign out
          </button>
        </div>
      </header>

      {FEATURES.WORK_ITEMS && <DeveloperTabs />}

      <main>
        <section className="active-panel">
          <div className="section-head">
            <h2>Active sessions</h2>
            <button type="button" className="primary" onClick={() => setShowStart(true)}>
              <span className="icon sm">play_arrow</span>
              Start timer
            </button>
          </div>
          {error && <div className="error">{error}</div>}
          {active.length === 0 ? (
            <div className="empty">No active timers.</div>
          ) : (
            active.map((s) => (
              <ActiveSessionCard
                key={s.id}
                session={s}
                openPause={openPauseBySessionId.get(s.id) ?? null}
                clients={clients}
                tasks={tasks}
                onChanged={() => void reloadAll()}
                onStopped={() => void reloadAll()}
              />
            ))
          )}
        </section>

        <section>
          <div className="section-head"><h2>Personal summary</h2></div>
          <div className="summary-grid">
            <div className="summary-card">
              <span className="label-caps">Hours this week</span>
              <div className="summary-big">{(personalSummary.totals.week / 3600).toFixed(2)} h</div>
            </div>
            <div className="summary-card">
              <span className="label-caps">Hours this month</span>
              <div className="summary-big">{(personalSummary.totals.month / 3600).toFixed(2)} h</div>
            </div>
          </div>
          {personalSummary.byClient.length > 0 && (
            <div className="summary-by-client">
              <h3>By client (this month)</h3>
              <ul>
                {personalSummary.byClient.map(([name, sec]) => (
                  <li key={name}>
                    <span>{name}</span>
                    <span className="muted">{(sec / 3600).toFixed(2)} h</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>

        <section>
          <div className="section-head">
            <h2>Log history</h2>
          </div>
          <div className="filter-row">
            <label>
              <span>From</span>
              <input type="date" value={draftFrom} onChange={(e) => setDraftFrom(e.target.value)} />
            </label>
            <label>
              <span>To</span>
              <input type="date" value={draftTo} onChange={(e) => setDraftTo(e.target.value)} />
            </label>
            <label>
              <span>Client</span>
              <select value={draftClient} onChange={(e) => { setDraftClient(e.target.value); setDraftTask(""); }}>
                <option value="">All</option>
                {clients.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
            </label>
            <label>
              <span>Task</span>
              <select value={draftTask} onChange={(e) => setDraftTask(e.target.value)}>
                <option value="">All</option>
                {draftClient
                  ? filteredTaskOptions.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)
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
            <div style={{ display: "flex", gap: 8, alignSelf: "flex-end" }}>
              <button
                type="button"
                onClick={() => {
                  setDraftClient(""); setDraftTask(""); setDraftFrom(""); setDraftTo("");
                  setFilterClient(""); setFilterTask(""); setFilterFrom(""); setFilterTo("");
                  setPage(0);
                }}
              >
                Reset
              </button>
              <button
                type="button"
                className="primary"
                onClick={() => {
                  setPage(0);
                  setFilterClient(draftClient);
                  setFilterTask(draftTask);
                  setFilterFrom(draftFrom);
                  setFilterTo(draftTo);
                }}
              >
                <span className="icon sm">filter_alt</span>
                Apply
              </button>
            </div>
          </div>

          {history.length === 0 ? (
            <div className="empty">No completed sessions for these filters.</div>
          ) : (
            <table className="log-table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Client</th>
                  <th>Task</th>
                  <th>Start (IST)</th>
                  <th>End (IST)</th>
                  <th>Duration</th>
                  <th>Notes</th>
                  <th>Flags</th>
                </tr>
              </thead>
              <tbody>
                {history.map((s) => {
                  const linked = s.linked_work_item_id;
                  return (
                    <tr
                      key={s.id}
                      onClick={() => { if (linked) navigate(`/tasks/${linked}`); }}
                      style={linked ? { cursor: "pointer" } : undefined}
                      title={linked ? "Open linked task" : undefined}
                    >
                      <td>{formatIstDate(s.start_time)}</td>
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
                      <td className="mono">
                        {s.duration_seconds != null ? formatHHMMSS(s.duration_seconds) : "—"}
                      </td>
                      <td className="muted">{s.notes ?? ""}</td>
                      <td className="muted small">
                        {s.auto_stopped ? stopReasonLabel(s.stop_reason) : ""}
                        {s.has_been_paused && (
                          <span title={`Total paused: ${formatHHMM(s.total_paused_seconds)}`} style={{ marginLeft: 6 }}>
                            <span className="icon sm">pause_circle</span>
                          </span>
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
              <button
                type="button"
                onClick={() => setPage((p) => Math.max(0, p - 1))}
                disabled={page === 0}
              >
                Prev
              </button>
              <span className="muted">
                Page {page + 1} of {Math.ceil(historyCount / PAGE_SIZE)}
              </span>
              <button
                type="button"
                onClick={() => setPage((p) => p + 1)}
                disabled={(page + 1) * PAGE_SIZE >= historyCount}
              >
                Next
              </button>
            </div>
          )}
        </section>
      </main>

      {showStart && (
        <StartTimerModal
          clients={clients}
          tasks={tasks}
          activeSessions={active}
          prefill={startPrefill}
          onClose={() => { setShowStart(false); setStartPrefill(null); }}
          onStarted={() => {
            setShowStart(false);
            setStartPrefill(null);
            void reloadAll();
          }}
        />
      )}

      {changingPw && <ChangePasswordModal onClose={() => setChangingPw(false)} />}

      {extension && (
        <ExtensionModal
          session={extension.session}
          thresholdHours={extension.threshold}
          onClose={(changed) => {
            setExtension(null);
            if (changed) void reloadAll();
          }}
        />
      )}
    </div>
  );
}
