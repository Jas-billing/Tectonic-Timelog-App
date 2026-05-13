import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { supabase } from "../lib/supabase";
import { useAuth } from "../lib/auth";
import { useToast } from "../lib/toast";
import {
  EVENT_ICONS,
  deleteNotification,
  markAllRead,
  markClientRead,
  toggleRead,
  useNotifications,
  type Notification,
} from "../lib/notificationsCenter";
import type { Database } from "../lib/database.types";

type Client = Database["public"]["Tables"]["clients"]["Row"];

type Category = "task" | "alert" | "activity";

const CATEGORY_OF: Record<string, Category> = {
  work_item_assigned: "task",
  work_item_reassigned_away: "task",
  work_item_status_changed: "task",
  work_item_due_date_changed: "task",
  work_item_priority_changed: "task",
  work_item_subtask_added: "task",
  work_item_created_by_client: "task",
  work_item_cancelled: "alert",
  work_item_overdue: "alert",
  work_item_due_soon: "alert",
  work_item_comment_added: "activity",
  work_item_checklist_item_completed: "activity",
};

const CATEGORY_LABELS: Record<Category, string> = {
  task: "Task updates",
  alert: "Alerts",
  activity: "Activity",
};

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

type Filter = "all" | "unread" | Category;

export function NotificationsPage() {
  const { profile } = useAuth();
  const navigate = useNavigate();
  const toast = useToast();
  const { refresh } = useNotifications();
  const [items, setItems] = useState<Notification[]>([]);
  const [clients, setClients] = useState<Client[]>([]);
  const [clientFilter, setClientFilter] = useState<string>("");
  const [filter, setFilter] = useState<Filter>("all");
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
    if (clientFilter) q = q.eq("client_id", clientFilter);
    if (from) q = q.gte("created_at", new Date(from).toISOString());
    if (to) {
      const t = new Date(to); t.setDate(t.getDate() + 1);
      q = q.lt("created_at", t.toISOString());
    }
    const { data } = await q;
    setItems(data ?? []);
    setLoading(false);
  }, [profile, clientFilter, from, to]);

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

  const filtered = useMemo(() => {
    return items.filter((n) => {
      if (filter === "unread") return !n.is_read;
      if (filter === "task" || filter === "alert" || filter === "activity") return CATEGORY_OF[n.event_type] === filter;
      return true;
    });
  }, [items, filter]);

  const stats = useMemo(() => {
    let unread = 0, alerts = 0;
    for (const n of items) {
      if (!n.is_read) unread++;
      if (CATEGORY_OF[n.event_type] === "alert" && !n.is_read) alerts++;
    }
    return { unread, alerts, total: items.length };
  }, [items]);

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

  function NotifCard({ n, showCategory = false }: { n: Notification; showCategory?: boolean }) {
    const category = CATEGORY_OF[n.event_type] ?? "task";
    void showCategory;
    return (
      <div className={`notif-card ${category}${n.is_read ? " read" : ""}`} onClick={() => void openNotification(n)}>
        <div className="icon-box">
          <span className="icon" style={{ fontVariationSettings: '"FILL" 1' }}>
            {EVENT_ICONS[n.event_type] ?? "notifications"}
          </span>
        </div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div className="head">
            <h5 className="title">{n.title}</h5>
            <span className="when" title={new Date(n.created_at).toLocaleString()}>{relativeTime(n.created_at)}</span>
          </div>
          {n.body && <p className="body" style={{ margin: 0 }}>{n.body}</p>}
          <div className="actions" onClick={(e) => e.stopPropagation()}>
            {n.work_item_id && <button type="button" onClick={() => void openNotification(n)}>View task</button>}
            <button type="button" className="muted" onClick={() => void onToggleRead(n)}>{n.is_read ? "Mark unread" : "Mark read"}</button>
            <button type="button" className="muted" onClick={() => void onDelete(n)}>Dismiss</button>
          </div>
        </div>
        {!n.is_read && <div className="unread-dot" />}
      </div>
    );
  }

  if (loading) return <div className="page-loading">Loading…</div>;
  const isAdmin = profile?.role === "admin";

  // Group for non-admin: by category. For admin: by client → optionally by category.
  const groupedByCategory = (list: Notification[]): Record<Category, Notification[]> => {
    const r: Record<Category, Notification[]> = { task: [], alert: [], activity: [] };
    for (const n of list) r[CATEGORY_OF[n.event_type] ?? "task"].push(n);
    return r;
  };

  const content = (
    <>
      <header className="topbar">
        <div>
          <h1 style={{ margin: 0, color: "var(--primary)" }}>Notifications</h1>
          <p className="muted small" style={{ marginTop: 4, textTransform: "none", letterSpacing: 0 }}>
            Stay updated with task changes, comments, and reminders.
          </p>
        </div>
        <div className="notif-pills">
          <button type="button" className={filter === "all" ? "active" : ""} onClick={() => setFilter("all")}>All</button>
          <button type="button" className={filter === "unread" ? "active" : ""} onClick={() => setFilter("unread")}>Unread</button>
          <button type="button" className={filter === "task" ? "active" : ""} onClick={() => setFilter("task")}>Tasks</button>
          <button type="button" className={filter === "alert" ? "active" : ""} onClick={() => setFilter("alert")}>Alerts</button>
          <button type="button" className={filter === "activity" ? "active" : ""} onClick={() => setFilter("activity")}>Activity</button>
        </div>
      </header>

      <div className="notif-page-grid">
        {/* Left column — summary card + filters */}
        <aside style={{ display: "grid", gap: 16, alignSelf: "flex-start" }}>
          <div className="notif-summary-card">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 4 }}>
              <span className="label-caps">Inbox summary</span>
              <span className="icon" style={{ color: "var(--primary)" }}>analytics</span>
            </div>
            <div className="row">
              <span className="muted small">Unread</span>
              <span className="pill">{stats.unread}</span>
            </div>
            <div className="row">
              <span className="muted small">Urgent alerts</span>
              <span className="pill alert">{stats.alerts}</span>
            </div>
            <div className="row">
              <span className="muted small">Total visible</span>
              <span className="pill" style={{ background: "var(--surface-container-high)", color: "var(--on-surface-variant)" }}>{stats.total}</span>
            </div>
            <button
              type="button"
              className="primary"
              onClick={async () => { await markAllRead(); void load(); void refresh(); toast.show("All notifications marked read.", "success"); }}
              style={{ width: "100%", justifyContent: "center", marginTop: 8 }}
            >
              <span className="icon sm">done_all</span>
              Mark all as read
            </button>
          </div>

          <div className="notif-summary-card">
            <span className="label-caps" style={{ display: "block", marginBottom: 12 }}>Refine</span>
            {profile?.role === "admin" && (
              <label>
                <span>Client</span>
                <select value={clientFilter} onChange={(e) => setClientFilter(e.target.value)}>
                  <option value="">All clients</option>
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
            <Link to={profile?.role === "admin" ? "/admin" : profile?.role === "client" ? "/client" : "/dashboard"} style={{ display: "inline-block", marginTop: 4, color: "var(--primary)", fontSize: 13 }}>
              ← Back to dashboard
            </Link>
          </div>
        </aside>

        {/* Right column — grouped feed */}
        <section>
          {filtered.length === 0 ? (
            <div className="empty" style={{ marginTop: 0 }}>
              You're all caught up. No notifications match these filters.
            </div>
          ) : profile?.role === "admin" ? (
            // Admin: client groups; within each client, category groups
            <AdminGroupedFeed
              filtered={filtered}
              clientById={clientById}
              onMarkClient={async (cid) => { await markClientRead(cid); void load(); void refresh(); toast.show("Client notifications marked read.", "success"); }}
              renderCard={(n) => <NotifCard n={n} />}
              groupedByCategory={groupedByCategory}
            />
          ) : (
            // Developer / client: category groups
            (() => {
              const groups = groupedByCategory(filtered);
              return (
                <div style={{ display: "grid", gap: 16 }}>
                  {(["task", "alert", "activity"] as Category[]).map((cat) => {
                    const list = groups[cat];
                    if (list.length === 0) return null;
                    return (
                      <div key={cat}>
                        <h4 className="notif-category-head">
                          <span className={`notif-category-dot ${cat === "alert" ? "alert" : cat === "activity" ? "activity" : ""}`} />
                          {CATEGORY_LABELS[cat]}
                          <span className="muted small" style={{ marginLeft: 4, textTransform: "none", letterSpacing: 0 }}>({list.length})</span>
                        </h4>
                        <div style={{ display: "grid", gap: 8 }}>
                          {list.map((n) => <NotifCard key={n.id} n={n} />)}
                        </div>
                      </div>
                    );
                  })}
                </div>
              );
            })()
          )}
        </section>
      </div>
    </>
  );

  return isAdmin ? <>{content}</> : <div className="page">{content}</div>;
}

function AdminGroupedFeed({
  filtered,
  clientById,
  onMarkClient,
  renderCard,
  groupedByCategory,
}: {
  filtered: Notification[];
  clientById: Map<string, Client>;
  onMarkClient: (clientId: string) => Promise<void>;
  renderCard: (n: Notification) => React.ReactNode;
  groupedByCategory: (list: Notification[]) => Record<Category, Notification[]>;
}) {
  const byClient = useMemo(() => {
    const m = new Map<string | null, Notification[]>();
    for (const n of filtered) {
      const key = n.client_id ?? null;
      const list = m.get(key) ?? [];
      list.push(n);
      m.set(key, list);
    }
    return Array.from(m.entries());
  }, [filtered]);

  return (
    <div style={{ display: "grid", gap: 16 }}>
      {byClient.map(([clientId, list]) => {
        const unread = list.filter((n) => !n.is_read).length;
        const name = clientId ? clientById.get(clientId)?.name ?? "Unknown" : "No client";
        const groups = groupedByCategory(list);
        return (
          <details key={clientId ?? "none"} open className="card-surface" style={{ padding: 0 }}>
            <summary
              style={{
                display: "flex",
                alignItems: "center",
                gap: 10,
                padding: "12px 16px",
                cursor: "pointer",
                listStyle: "none",
                borderBottom: "1px solid var(--outline-variant)",
              }}
            >
              <span className="icon sm">business_center</span>
              <strong>{name}</strong>
              {unread > 0 && (
                <span className="status-chip" style={{ background: "var(--primary)", color: "var(--on-primary)", fontSize: 10 }}>
                  {unread} unread
                </span>
              )}
              <span style={{ marginLeft: "auto" }}>
                <button
                  type="button"
                  className="ghost"
                  onClick={async (e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    if (clientId) await onMarkClient(clientId);
                  }}
                  disabled={!clientId || unread === 0}
                >
                  Mark client read
                </button>
              </span>
            </summary>
            <div style={{ padding: 12, display: "grid", gap: 12 }}>
              {(["task", "alert", "activity"] as Category[]).map((cat) => {
                const catList = groups[cat];
                if (catList.length === 0) return null;
                return (
                  <div key={cat}>
                    <h4 className="notif-category-head" style={{ marginTop: 0 }}>
                      <span className={`notif-category-dot ${cat === "alert" ? "alert" : cat === "activity" ? "activity" : ""}`} />
                      {CATEGORY_LABELS[cat]}
                      <span className="muted small" style={{ marginLeft: 4, textTransform: "none", letterSpacing: 0 }}>({catList.length})</span>
                    </h4>
                    <div style={{ display: "grid", gap: 8 }}>
                      {catList.map((n) => renderCard(n))}
                    </div>
                  </div>
                );
              })}
            </div>
          </details>
        );
      })}
    </div>
  );
}
