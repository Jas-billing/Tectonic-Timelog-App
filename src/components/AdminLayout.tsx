import { useState } from "react";
import { NavLink, Outlet } from "react-router-dom";
import type { ReactNode } from "react";
import { useAuth } from "../lib/auth";
import { ChangePasswordModal } from "./ChangePasswordModal";
import { NotificationBell } from "./NotificationBell";
import { FEATURES } from "../lib/features";

const NAV: { to: string; icon: string; label: string; end?: boolean }[] = [
  { to: "/admin", icon: "dashboard", label: "Overview", end: true },
  { to: "/admin/clients", icon: "business_center", label: "Clients" },
  { to: "/admin/tasks", icon: "category", label: "Task classes" },
  ...(FEATURES.WORK_ITEMS
    ? [
        { to: "/admin/tasks-board", icon: "view_kanban", label: "Tasks board" },
        { to: "/admin/notifications", icon: "notifications", label: "Notifications" },
      ]
    : []),
  { to: "/admin/users", icon: "group", label: "Users" },
  { to: "/admin/export", icon: "download", label: "Export" },
  { to: "/admin/audit-logs", icon: "history_edu", label: "Audit logs" },
  { to: "/admin/settings", icon: "tune", label: "Settings" },
];

export function AdminLayout({ children }: { children?: ReactNode }) {
  const { profile, signOut } = useAuth();
  const [changingPw, setChangingPw] = useState(false);
  return (
    <div className="admin-shell">
      <aside className="admin-nav">
        <div className="admin-brand">
          <div className="logo">
            <span className="icon fill">schedule</span>
          </div>
          TimeLog
        </div>
        <nav>
          {NAV.map((item) => (
            <NavLink key={item.to} to={item.to} end={item.end}>
              <span className="icon sm">{item.icon}</span>
              {item.label}
            </NavLink>
          ))}
        </nav>
        <div className="admin-foot">
          <div className="label-caps">Signed in as</div>
          <div className="body-sm" style={{ fontWeight: 500 }}>{profile?.display_name}</div>
          <button type="button" className="ghost" onClick={() => setChangingPw(true)} style={{ marginTop: 8 }}>
            <span className="icon sm">key</span>
            Change password
          </button>
          <button type="button" className="ghost" onClick={() => void signOut()}>
            <span className="icon sm">logout</span>
            Sign out
          </button>
        </div>
      </aside>
      <main className="admin-main">
        {FEATURES.WORK_ITEMS && (
          <div style={{ display: "flex", justifyContent: "flex-end", marginBottom: -16 }}>
            <NotificationBell />
          </div>
        )}
        {children ?? <Outlet />}
      </main>
      {changingPw && <ChangePasswordModal onClose={() => setChangingPw(false)} />}
    </div>
  );
}
