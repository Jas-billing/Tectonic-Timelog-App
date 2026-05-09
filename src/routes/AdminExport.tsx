import { useCallback, useEffect, useMemo, useState } from "react";
import { supabase } from "../lib/supabase";
import { downloadCsv, toCsv } from "../lib/csv";
import { formatHHMM, formatHHMMSS } from "../lib/timer";
import { formatIstDate, formatIstDateTime } from "../lib/timezone";
import type { Database } from "../lib/database.types";

type Client = Database["public"]["Tables"]["clients"]["Row"];
type User = Database["public"]["Tables"]["users"]["Row"];
type Session = Database["public"]["Tables"]["time_sessions"]["Row"];

type Filters = {
  dev: string;
  client: string;
  from: string;
  to: string;
  includeExcluded: boolean;
  includeDeleted: boolean;
};

const EMPTY: Filters = {
  dev: "",
  client: "",
  from: "",
  to: "",
  includeExcluded: false,
  includeDeleted: false,
};

const PREVIEW_LIMIT = 10;

async function fetchRows(filters: Filters): Promise<{ rows: Session[]; error: string | null }> {
  let q = supabase
    .from("time_sessions")
    .select("*")
    .not("end_time", "is", null)
    .order("start_time", { ascending: true });
  if (!filters.includeDeleted) q = q.is("deleted_at", null);
  if (!filters.includeExcluded) q = q.eq("excluded_from_billing", false);
  if (filters.dev) q = q.eq("user_id", filters.dev);
  if (filters.client) q = q.eq("client_id", filters.client);
  if (filters.from) q = q.gte("start_time", new Date(filters.from).toISOString());
  if (filters.to) {
    const to = new Date(filters.to);
    to.setDate(to.getDate() + 1);
    q = q.lt("start_time", to.toISOString());
  }
  const all: Session[] = [];
  const pageSize = 1000;
  let from = 0;
  while (true) {
    const { data, error } = await q.range(from, from + pageSize - 1);
    if (error) return { rows: [], error: error.message };
    const batch = data ?? [];
    all.push(...batch);
    if (batch.length < pageSize) break;
    from += pageSize;
  }
  return { rows: all, error: null };
}

export function AdminExport() {
  const [clients, setClients] = useState<Client[]>([]);
  const [users, setUsers] = useState<User[]>([]);
  const [draft, setDraft] = useState<Filters>(EMPTY);
  const [previewed, setPreviewed] = useState<{ filters: Filters; rows: Session[] } | null>(null);
  const [busy, setBusy] = useState<"preview" | "download" | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void (async () => {
      const [{ data: cs }, { data: us }] = await Promise.all([
        supabase.from("clients").select("*").order("name"),
        supabase.from("users").select("*").order("display_name"),
      ]);
      setClients(cs ?? []);
      setUsers(us ?? []);
    })();
  }, []);

  const userById = useMemo(() => {
    const m = new Map<string, User>();
    for (const u of users) m.set(u.id, u);
    return m;
  }, [users]);

  const draftDirty = previewed != null && JSON.stringify(previewed.filters) !== JSON.stringify(draft);

  async function applyPreview() {
    console.log("[export] preview firing", draft);
    setBusy("preview");
    setError(null);
    const { rows, error: e } = await fetchRows(draft);
    setBusy(null);
    if (e) {
      setError(e);
      setPreviewed(null);
      return;
    }
    setPreviewed({ filters: draft, rows });
  }

  async function download() {
    if (!previewed) return;
    console.log("[export] downloading", previewed.filters, previewed.rows.length, "rows");
    setBusy("download");
    setError(null);
    const headers = [
      "Date",
      "Developer",
      "Client",
      "Task",
      "Start Time (Asia/Kolkata)",
      "End Time (Asia/Kolkata)",
      "Net Billable Duration HH:MM:SS",
      "Net Billable Duration HH:MM",
      "Net Billable Duration Decimal",
      "Has Been Paused",
      "Total Paused Duration HH:MM:SS",
      "Total Paused Duration HH:MM",
      "Total Paused Duration Decimal",
      "Notes",
      "Auto-Stopped",
      "Stop Reason",
      "Excluded From Billing",
      "Deleted",
    ];
    const rows = previewed.rows.map((s) => [
      formatIstDate(s.start_time),
      userById.get(s.user_id)?.display_name ?? "",
      s.client_name_snapshot,
      s.task_name_snapshot,
      formatIstDateTime(s.start_time),
      s.end_time ? formatIstDateTime(s.end_time) : "",
      s.duration_seconds != null ? formatHHMMSS(s.duration_seconds) : "",
      s.duration_seconds != null ? formatHHMM(s.duration_seconds) : "",
      s.duration_seconds != null ? (s.duration_seconds / 3600).toFixed(4) : "",
      s.has_been_paused ? "true" : "false",
      s.total_paused_seconds > 0 ? formatHHMMSS(s.total_paused_seconds) : "",
      s.total_paused_seconds > 0 ? formatHHMM(s.total_paused_seconds) : "",
      s.total_paused_seconds > 0 ? (s.total_paused_seconds / 3600).toFixed(4) : "",
      s.notes ?? "",
      s.auto_stopped ? "true" : "false",
      s.stop_reason ?? "",
      s.excluded_from_billing ? "true" : "false",
      s.deleted_at ? "true" : "false",
    ]);
    const csv = toCsv(headers, rows);
    const start = previewed.filters.from || (previewed.rows[0] ? formatIstDate(previewed.rows[0].start_time) : "all");
    const last = previewed.rows[previewed.rows.length - 1];
    const end = previewed.filters.to || (last ? formatIstDate(last.start_time) : "all");
    downloadCsv(`timelog_export_${start}_to_${end}.csv`, csv);
    setBusy(null);
  }

  const totals = useMemo(() => {
    if (!previewed) return null;
    let net = 0, paused = 0;
    for (const s of previewed.rows) {
      net += s.duration_seconds ?? 0;
      paused += s.total_paused_seconds ?? 0;
    }
    return { net, paused };
  }, [previewed]);

  return (
    <>
      <header className="topbar"><h1>Export</h1></header>
      <div className="filter-row">
        <label>
          <span>From</span>
          <input type="date" value={draft.from} onChange={(e) => setDraft({ ...draft, from: e.target.value })} />
        </label>
        <label>
          <span>To</span>
          <input type="date" value={draft.to} onChange={(e) => setDraft({ ...draft, to: e.target.value })} />
        </label>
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
          <select value={draft.client} onChange={(e) => setDraft({ ...draft, client: e.target.value })}>
            <option value="">All</option>
            {clients.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>
        </label>
        <label style={{ flex: "0 0 auto", minWidth: 0 }}>
          <span>Include excluded</span>
          <input
            type="checkbox"
            checked={draft.includeExcluded}
            onChange={(e) => setDraft({ ...draft, includeExcluded: e.target.checked })}
            style={{ width: "auto" }}
          />
        </label>
        <label style={{ flex: "0 0 auto", minWidth: 0 }}>
          <span>Include deleted</span>
          <input
            type="checkbox"
            checked={draft.includeDeleted}
            onChange={(e) => setDraft({ ...draft, includeDeleted: e.target.checked })}
            style={{ width: "auto" }}
          />
        </label>
        <div style={{ display: "flex", gap: 8, alignSelf: "flex-end" }}>
          <button type="button" onClick={() => { setDraft(EMPTY); setPreviewed(null); }}>Reset</button>
          <button type="button" className="primary" onClick={() => void applyPreview()} disabled={busy != null}>
            <span className="icon sm">filter_alt</span>
            {busy === "preview" ? "Loading…" : "Apply / Preview"}
          </button>
        </div>
      </div>

      <p className="muted small">
        Active sessions are excluded. Deleted and billing-excluded rows are omitted unless you opt in. Times are converted to Asia/Kolkata.
      </p>

      {error && <div className="error">{error}</div>}

      {!previewed ? (
        <div className="empty">Set filters and click <strong>Apply / Preview</strong> to see what will be exported.</div>
      ) : (
        <>
          <div className="summary-grid" style={{ marginBottom: 16 }}>
            <div className="summary-card">
              <span className="label-caps">Rows</span>
              <div className="summary-big">{previewed.rows.length}</div>
            </div>
            <div className="summary-card">
              <span className="label-caps">Total billable</span>
              <div className="summary-big">{totals ? (totals.net / 3600).toFixed(2) : "0.00"} h</div>
            </div>
            <div className="summary-card">
              <span className="label-caps">Total paused</span>
              <div className="summary-big">{totals ? (totals.paused / 3600).toFixed(2) : "0.00"} h</div>
            </div>
          </div>

          {draftDirty && (
            <div className="error" style={{ background: "var(--warn-bg)", color: "var(--warn-text)" }}>
              Filters have changed since the last preview. Click <strong>Apply / Preview</strong> to refresh, or download will use the previewed set.
            </div>
          )}

          <div className="section-head">
            <h2>Preview {previewed.rows.length > PREVIEW_LIMIT && `(first ${PREVIEW_LIMIT} of ${previewed.rows.length})`}</h2>
            <button type="button" className="primary" onClick={() => void download()} disabled={busy != null || previewed.rows.length === 0}>
              <span className="icon sm">download</span>
              {busy === "download" ? "Building…" : `Download ${previewed.rows.length} row${previewed.rows.length === 1 ? "" : "s"}`}
            </button>
          </div>

          {previewed.rows.length === 0 ? (
            <div className="empty">No sessions match these filters.</div>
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
                  <th className="right">Net</th>
                  <th className="right">Paused</th>
                  <th>Flags</th>
                </tr>
              </thead>
              <tbody>
                {previewed.rows.slice(0, PREVIEW_LIMIT).map((s) => (
                  <tr key={s.id}>
                    <td>{formatIstDate(s.start_time)}</td>
                    <td>{userById.get(s.user_id)?.display_name ?? "—"}</td>
                    <td>{s.client_name_snapshot}</td>
                    <td>{s.task_name_snapshot}</td>
                    <td>{formatIstDateTime(s.start_time)}</td>
                    <td>{s.end_time ? formatIstDateTime(s.end_time) : "—"}</td>
                    <td className="right">{s.duration_seconds != null ? formatHHMMSS(s.duration_seconds) : "—"}</td>
                    <td className="right">{s.total_paused_seconds > 0 ? formatHHMMSS(s.total_paused_seconds) : "—"}</td>
                    <td className="small muted">
                      {[
                        s.has_been_paused && "paused",
                        s.excluded_from_billing && "excluded",
                        s.deleted_at && "deleted",
                        s.auto_stopped && (s.stop_reason ?? "auto"),
                      ].filter(Boolean).join(" · ")}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </>
      )}
    </>
  );
}
