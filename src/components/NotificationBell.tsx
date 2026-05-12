import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../lib/auth";
import {
  EVENT_ICONS,
  EVENT_LABELS,
  deleteNotification,
  toggleRead,
  useNotifications,
  type Notification,
} from "../lib/notificationsCenter";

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

export function NotificationBell() {
  const { enabled, unread, recent, refresh } = useNotifications();
  const { profile } = useAuth();
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const navigate = useNavigate();
  const viewAllHref = profile?.role === "admin" ? "/admin/notifications" : "/notifications";

  useEffect(() => {
    if (!open) return;
    function onClickAway(e: MouseEvent) {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false);
    }
    window.addEventListener("mousedown", onClickAway);
    return () => window.removeEventListener("mousedown", onClickAway);
  }, [open]);

  if (!enabled) return null;

  async function openNotification(n: Notification) {
    if (!n.is_read) {
      await toggleRead(n);
      void refresh();
    }
    setOpen(false);
    if (n.work_item_id) navigate(`/tasks/${n.work_item_id}`);
  }

  return (
    <div ref={wrapRef} className="bell-wrap" style={{ position: "relative" }}>
      <button
        type="button"
        className="ghost"
        onClick={() => setOpen((v) => !v)}
        aria-label={`${unread} unread notification${unread === 1 ? "" : "s"}`}
        style={{ position: "relative" }}
      >
        <span className="icon">notifications</span>
        {unread > 0 && (
          <span className="bell-badge">{unread > 99 ? "99+" : unread}</span>
        )}
      </button>
      {open && (
        <div className="bell-dropdown">
          <div className="bell-dropdown-head">
            <strong>Notifications</strong>
            <Link to={viewAllHref} onClick={() => setOpen(false)} style={{ fontSize: 13, color: "var(--primary)" }}>
              View all
            </Link>
          </div>
          {recent.length === 0 ? (
            <div className="empty" style={{ padding: 20, border: "none" }}>You're all caught up.</div>
          ) : (
            <ul className="bell-list">
              {recent.map((n) => (
                <li
                  key={n.id}
                  className={n.is_read ? "" : "unread"}
                  onClick={() => void openNotification(n)}
                >
                  <span className="icon sm">{EVENT_ICONS[n.event_type] ?? "notifications"}</span>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div className="body" style={{ fontSize: 13, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{n.title}</div>
                    <div className="muted small" style={{ marginTop: 2 }}>
                      <span style={{ textTransform: "uppercase", letterSpacing: 0.04, fontWeight: 600 }}>
                        {EVENT_LABELS[n.event_type] ?? n.event_type}
                      </span>
                      <span> · {relativeTime(n.created_at)}</span>
                    </div>
                  </div>
                  <button
                    type="button"
                    className="ghost"
                    onClick={(e) => {
                      e.stopPropagation();
                      void (async () => { await deleteNotification(n.id); await refresh(); })();
                    }}
                    title="Delete"
                    style={{ padding: "2px 6px" }}
                  >
                    <span className="icon sm">close</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
