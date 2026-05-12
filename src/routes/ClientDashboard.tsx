import { useCallback, useEffect, useMemo, useState } from "react";
import { supabase } from "../lib/supabase";
import { useAuth } from "../lib/auth";
import { downloadCsv, toCsv } from "../lib/csv";
import { startOfMonthIstUtc, startOfWeekIstUtc } from "../lib/timezone";
import { ChangePasswordModal } from "../components/ChangePasswordModal";
import { Link } from "react-router-dom";
import { FEATURES } from "../lib/features";
import { NotificationBell } from "../components/NotificationBell";
import type { Database } from "../lib/database.types";

type SummaryRow =
  Database["public"]["Functions"]["get_client_task_summary"]["Returns"][number];

type Aggregates = {
  week: Map<string, number>;
  month: Map<string, number>;
  allTime: Map<string, number>;
  range: Map<string, number>;
};

async function callSummary(
  start: Date | null,
  end: Date | null,
): Promise<SummaryRow[]> {
  const args: { start_date?: string; end_date?: string } = {};
  if (start) args.start_date = start.toISOString();
  if (end) args.end_date = end.toISOString();
  const { data, error } = await supabase.rpc("get_client_task_summary", args);
  if (error) throw error;
  return data ?? [];
}

function toMap(rows: SummaryRow[]): Map<string, number> {
  const m = new Map<string, number>();
  for (const r of rows) m.set(r.task_name, r.total_hours_decimal);
  return m;
}

export function ClientDashboard() {
  const { profile, signOut } = useAuth();
  const [agg, setAgg] = useState<Aggregates | null>(null);
  const [rangeFrom, setRangeFrom] = useState<string>("");
  const [rangeTo, setRangeTo] = useState<string>("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [linkedClientActive, setLinkedClientActive] = useState<boolean | null>(null);
  const [changingPw, setChangingPw] = useState(false);

  const loadAll = useCallback(async (rFrom?: string, rTo?: string) => {
    setError(null);
    try {
      const weekStart = startOfWeekIstUtc();
      const monthStart = startOfMonthIstUtc();
      let rangeStart: Date | null = null;
      let rangeEnd: Date | null = null;
      if (rFrom) rangeStart = new Date(rFrom);
      if (rTo) {
        const d = new Date(rTo);
        d.setDate(d.getDate() + 1);
        rangeEnd = d;
      }
      const [week, month, all, range] = await Promise.all([
        callSummary(weekStart, null),
        callSummary(monthStart, null),
        callSummary(null, null),
        rangeStart || rangeEnd ? callSummary(rangeStart, rangeEnd) : Promise.resolve([]),
      ]);
      setAgg({
        week: toMap(week),
        month: toMap(month),
        allTime: toMap(all),
        range: toMap(range),
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  useEffect(() => {
    if (!profile?.client_id) return;
    void (async () => {
      const { data } = await supabase
        .from("clients")
        .select("is_active")
        .eq("id", profile.client_id as string)
        .maybeSingle();
      setLinkedClientActive(data?.is_active ?? false);
    })();
  }, [profile?.client_id]);

  const taskNames = useMemo(() => {
    if (!agg) return [];
    const set = new Set<string>();
    for (const m of [agg.week, agg.month, agg.allTime, agg.range]) {
      for (const k of m.keys()) set.add(k);
    }
    return Array.from(set).sort();
  }, [agg]);

  const totals = useMemo(() => {
    if (!agg) return null;
    const sum = (m: Map<string, number>) =>
      Array.from(m.values()).reduce((a, b) => a + b, 0);
    return {
      week: sum(agg.week),
      month: sum(agg.month),
      allTime: sum(agg.allTime),
      range: sum(agg.range),
    };
  }, [agg]);

  function exportCsv() {
    if (!agg) return;
    const headers = ["Task Name", "Total Hours", "Date Range Start", "Date Range End"];
    const start = rangeFrom || "all-time";
    const end = rangeTo || "all-time";
    const source = rangeFrom || rangeTo ? agg.range : agg.allTime;
    const rows: (string | number)[][] = Array.from(source.entries())
      .sort()
      .map(([name, hours]) => [name, hours.toFixed(2), start, end]);
    downloadCsv(`client_export_${start}_to_${end}.csv`, toCsv(headers, rows));
  }

  if (loading) return <div className="page-loading">Loading…</div>;

  if (linkedClientActive === false) {
    return (
      <div className="auth-shell">
        <div className="auth-card">
          <div className="auth-brand">
            <div className="logo" style={{ background: "var(--error)" }}>
              <span className="icon">block</span>
            </div>
            <h1>Account inactive</h1>
            <p>
              Your account is linked to a client that has been deactivated.
              Please contact your administrator.
            </p>
          </div>
          <button type="button" onClick={() => void signOut()} style={{ width: "100%", justifyContent: "center" }}>
            Sign out
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="page">
      <header className="topbar">
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <div className="admin-brand">
            <div className="logo"><span className="icon fill">schedule</span></div>
            TimeLog
          </div>
          <span className="badge">Client</span>
        </div>
        <div className="topbar-right">
          <NotificationBell />
          {FEATURES.WORK_ITEMS && (
            <Link to="/client/tasks" className="ghost" style={{ display: "inline-flex", alignItems: "center", gap: 6, padding: "8px 14px", borderRadius: 6, color: "var(--on-surface)", textDecoration: "none" }}>
              <span className="icon sm">checklist</span> Tasks
            </Link>
          )}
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
      {changingPw && <ChangePasswordModal onClose={() => setChangingPw(false)} />}
      {error && <div className="error">{error}</div>}

      {totals && (
        <section className="summary-grid">
          <div className="summary-card">
            <span className="label-caps">This week</span>
            <div className="summary-big">{totals.week.toFixed(2)} h</div>
          </div>
          <div className="summary-card">
            <span className="label-caps">This month</span>
            <div className="summary-big">{totals.month.toFixed(2)} h</div>
          </div>
          <div className="summary-card">
            <span className="label-caps">All time</span>
            <div className="summary-big">{totals.allTime.toFixed(2)} h</div>
          </div>
          <div className="summary-card">
            <span className="label-caps">Selected range</span>
            <div className="summary-big">{totals.range.toFixed(2)} h</div>
          </div>
        </section>
      )}

      <section>
        <div className="section-head">
          <h2>Date range</h2>
          <button type="button" onClick={exportCsv}>Download CSV</button>
        </div>
        <div className="filter-row">
          <label>
            <span>From</span>
            <input type="date" value={rangeFrom} onChange={(e) => setRangeFrom(e.target.value)} />
          </label>
          <label>
            <span>To</span>
            <input type="date" value={rangeTo} onChange={(e) => setRangeTo(e.target.value)} />
          </label>
          <button type="button" onClick={() => void loadAll(rangeFrom, rangeTo)}>Apply</button>
        </div>
      </section>

      <section>
        <h2>Task breakdown</h2>
        {taskNames.length === 0 ? (
          <div className="empty">No completed time recorded yet.</div>
        ) : (
          <table className="log-table">
            <thead>
              <tr>
                <th>Task</th>
                <th className="right">This week</th>
                <th className="right">This month</th>
                <th className="right">All time</th>
                <th className="right">Selected range</th>
              </tr>
            </thead>
            <tbody>
              {taskNames.map((name) => (
                <tr key={name}>
                  <td>{name}</td>
                  <td className="right">{(agg?.week.get(name) ?? 0).toFixed(2)}</td>
                  <td className="right">{(agg?.month.get(name) ?? 0).toFixed(2)}</td>
                  <td className="right">{(agg?.allTime.get(name) ?? 0).toFixed(2)}</td>
                  <td className="right">{(agg?.range.get(name) ?? 0).toFixed(2)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}
