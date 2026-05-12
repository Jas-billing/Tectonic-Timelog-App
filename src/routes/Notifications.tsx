import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { supabase } from "../lib/supabase";
import { useAuth } from "../lib/auth";
import { useToast } from "../lib/toast";
import {
  EVENT_ICONS,
  EVENT_LABELS,
  deleteNotification,
  markAllRead,
  markClientRead,
  toggleRead,
  useNotifications,
  type Notification,
} from "../lib/notificationsCenter";
import type { Database } from "../lib/database.types";

type Client = Database["public"]["Tables"]["clients"]["Row"];

function relativeTime(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const min = Math.floor(diff / 60000);
  if (min < 1) return "just now";
  if (min < 60) return `${min}m ago`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr}h ago`;
  const d = Math.floor(hr / 24);
  if (d < 7) return `${d}d ago`;
  return new Date(iso).toLocaleDateString();
}

export function NotificationsPage() {
  const { profile } = useAuth();
  const navigate = useNavigate();
  const toast = useToast();
  const { refresh } = useNotifications();
  const [items, setItems] = useState<Notification[]>([]);
  const [clients, setClients] = useState<Client[]>([]);
  const [eventFilter, setEventFilter] = useState("");
  const [clientFilter, setClientFilter] = useState("");
  const [readFilter, setReadFilter] = useState<"all" | "unread">("all");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    if (!profile) return;
    setLoading(true);
    let q = supabase
      .from("notifications")
      .select("*")
      .eq("recipient_id", profile.id)
      .order("created_at", { ascending: false })
      .limit(500);
    if (eventFilter) q = q.eq("event_type", eventFilter);
    if (clientFilter) q = q.eq("client_id", clientFilter);
    if (readFilter === "unread") q = q.eq("is_read", false);
    if (from) q = q.gte("created_at", new Date(from).toISOString());
    if (to) {
      const t = new Date(to); t.setDate(t.getDate() + 1);
      q = q.lt("created_at", t.toISOString());
    }
    const { data } = await q;
    setItems(data ?? []);
    setLoading(false);
  }, [profile, eventFilter, clientFilter, readFilter, from, to]);

  useEffect(() => { void load(); }, [load]);

  useEffect(() => {
    void (async () => {
      const { data } = await supabase.from("clients").select("*").order("name");
      setClients(data ?? []);
    })();
  }, []);

  const clientById = useMemo(() => {
    const m = new Map<string, Client>();
    for (const c of clients) m.set(c.id, c);
    return m;
  }, [clients]);

  const grouped = useMemo(() => {
    if (profile?.role !== "admin") return null;
    const m = new Map<string | null, Notification[]>();
    for (const n of items) {
      const key = n.client_id ?? null;
      const list = m.get(key) ?? [];
      list.push(n);
      m.set(key, list);
    }
    return Array.from(m.entries());
  }, [items, profile]);

  async function openNotification(n: Notification) {
    if (!n.is_read) {
      await toggleRead(n);
      void load();
      void refresh();
    }
    if (n.work_item_id) navigate(`/tasks/${n.work_item_id}`);
    else toast.show("The related task has been removed.", "warn");
  }

  async function onToggleRead(n: Notification) {
    await toggleRead(n);
    void load();
    void refresh();
  }

  async function onDelete(n: Notification) {
    await deleteNotification(n.id);
    void load();
    void refresh();
  }

  if (loading) return <div className="page-loading">Loading…</div>;

  const renderRow = (n: Notification, showWho = true) => (
    <li
      key={n.id}
      className={`notif-row${n.is_read ? "" : " unread"}`}
      onClick={() => void openNotification(n)}
    >
      <span className="icon">{EVENT_ICONS[n.event_type] ?? "notifications"}</span>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontWeight: 500 }}>{n.title}</div>
        {n.body && <div className="muted small" style={{ marginTop: 2 }}>{n.body}</div>}
        <div className="muted small" style={{ marginTop: 4 }}>
          <span className="label-caps">{EVENT_LABELS[n.event_type] ?? n.event_type}</span>
          {showWho && n.client_id && <> · {clientById.get(n.client_id)?.name ?? "Unknown"}</>}
          <span title={new Date(n.created_at).toLocaleString()}> · {relativeTime(n.created_at)}</span>
        </div>
      </div>
      <div className="row-actions" onClick={(e) => e.stopPropagation()}>
        <button type="button" className="ghost" onClick={() => void onToggleRead(n)}>
          <span className="icon sm">{n.is_read ? "mark_email_unread" : "mark_email_read"}</span>
        </button>
        <button type="button" className="ghost" onClick={() => void onDelete(n)}>
          <span className="icon sm">close</span>
        </button>
      </div>
    </li>
  );

  return (
    <div className="page">
      <header className="topbar">
        <div>
          <h1 style={{ margin: 0 }}>Notifications</h1>
          <p className="muted small" style={{ marginTop: 4, textTransform: "none", letterSpacing: 0 }}>
            Work-item updates relevant to your role. Click any notification to jump to the task.
          </p>
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          <Link to={profile?.role === "admin" ? "/admin" : profile?.role === "client" ? "/client" : "/dashboard"} style={{ alignSelf: "center", color: "var(--primary)" }}>
            ← Back
          </Link>
          <button type="button" onClick={async () => { await markAllRead(); void load(); void refresh(); toast.show("All notifications marked read.", "success"); }}>
            <span className="icon sm">done_all</span>
            Mark all read
          </button>
        </div>
      </header>

      <div className="filter-row">
        <label>
          <span>Status</span>
          <select value={readFilter} onChange={(e) => setReadFilter(e.target.value as "all" | "unread")}>
            <option value="all">All</option>
            <option value="unread">Unread only</option>
          </select>
        </label>
        <label>
          <span>Event</span>
          <select value={eventFilter} onChange={(e) => setEventFilter(e.target.value)}>
            <option value="">All events</option>
            {Object.entries(EVENT_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </label>
        {profile?.role === "admin" && (
          <label>
            <span>Client</span>
            <select value={clientFilter} onChange={(e) => setClientFilter(e.target.value)}>
              <option value="">All</option>
              {clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </label>
        )}
        <label>
          <span>From</span>
          <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
        </label>
        <label>
          <span>To</span>
          <input type="date" value={to} onChange={(e) => setTo(e.target.value)} />
        </label>
      </div>

      {items.length === 0 ? (
        <div className="empty">You're all caught up. No notifications match these filters.</div>
      ) : profile?.role === "admin" && grouped ? (
        <div style={{ display: "grid", gap: 16 }}>
          {grouped.map(([clientId, list]) => {
            const unreadCount = list.filter((n) => !n.is_read).length;
            const name = clientId ? clientById.get(clientId)?.name ?? "Unknown" : "No client";
            return (
              <details key={clientId ?? "none"} open className="card-surface" style={{ padding: 0 }}>
                <summary style={{ display: "flex", alignItems: "center", gap: 10, padding: "12px 16px", cursor: "pointer", listStyle: "none", borderBottom: "1px solid var(--outline-variant)" }}>
                  <span className="icon sm">business_center</span>
                  <strong>{name}</strong>
                  {unreadCount > 0 && (
                    <span className="status-chip" style={{ background: "var(--primary)", color: "var(--on-primary)", fontSize: 10 }}>{unreadCount} unread</span>
                  )}
                  <span style={{ marginLeft: "auto" }}>
                    <button
                      type="button"
                      className="ghost"
                      onClick={async (e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        if (clientId) {
                          await markClientRead(clientId);
                          void load();
                          void refresh();
                        }
                      }}
                      disabled={!clientId || unreadCount === 0}
                    >
                      Mark client read
                    </button>
                  </span>
                </summary>
                <ul className="notif-list">{list.map((n) => renderRow(n, false))}</ul>
              </details>
            );
          })}
        </div>
      ) : (
        <ul className="notif-list card-surface" style={{ padding: 8 }}>{items.map((n) => renderRow(n, false))}</ul>
      )}
    </div>
  );
}
