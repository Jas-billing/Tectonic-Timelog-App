// Shared helpers for the in-app Notification Centre.
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import type { ReactNode } from "react";
import { supabase } from "./supabase";
import { useAuth } from "./auth";
import { FEATURES } from "./features";
import type { Database } from "./database.types";

export type Notification = Database["public"]["Tables"]["notifications"]["Row"];

export const EVENT_LABELS: Record<string, string> = {
  work_item_assigned: "Task assigned",
  work_item_reassigned_away: "Reassigned away",
  work_item_status_changed: "Status changed",
  work_item_comment_added: "New comment",
  work_item_due_date_changed: "Due date changed",
  work_item_priority_changed: "Priority changed",
  work_item_subtask_added: "Subtask added",
  work_item_cancelled: "Task cancelled",
  work_item_created_by_client: "New client task",
  work_item_checklist_item_completed: "Checklist completed",
  work_item_overdue: "Overdue",
  work_item_due_soon: "Due soon",
};

export const EVENT_ICONS: Record<string, string> = {
  work_item_assigned: "assignment_ind",
  work_item_reassigned_away: "swap_horiz",
  work_item_status_changed: "track_changes",
  work_item_comment_added: "chat_bubble",
  work_item_due_date_changed: "calendar_today",
  work_item_priority_changed: "priority_high",
  work_item_subtask_added: "subdirectory_arrow_right",
  work_item_cancelled: "cancel",
  work_item_created_by_client: "add_task",
  work_item_checklist_item_completed: "check_circle",
  work_item_overdue: "warning",
  work_item_due_soon: "schedule",
};

type Ctx = {
  enabled: boolean;
  unread: number;
  recent: Notification[];
  refresh: () => Promise<void>;
};

const NotificationsContext = createContext<Ctx | undefined>(undefined);

export function NotificationsProvider({ children }: { children: ReactNode }) {
  const { profile } = useAuth();
  const enabled = FEATURES.WORK_ITEMS && !!profile;
  const [recent, setRecent] = useState<Notification[]>([]);
  const [unread, setUnread] = useState(0);

  const refresh = useCallback(async () => {
    if (!enabled || !profile) return;
    const [{ data }, { count }] = await Promise.all([
      supabase
        .from("notifications")
        .select("*")
        .eq("recipient_id", profile.id)
        .order("created_at", { ascending: false })
        .limit(15),
      supabase
        .from("notifications")
        .select("*", { head: true, count: "exact" })
        .eq("recipient_id", profile.id)
        .eq("is_read", false),
    ]);
    setRecent(data ?? []);
    setUnread(count ?? 0);
  }, [enabled, profile]);

  useEffect(() => {
    if (!enabled || !profile) return;
    void refresh();
    const channel = supabase
      .channel(`notifications-${profile.id}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "notifications", filter: `recipient_id=eq.${profile.id}` },
        () => void refresh(),
      )
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [enabled, profile, refresh]);

  const value = useMemo<Ctx>(() => ({ enabled, unread, recent, refresh }), [enabled, unread, recent, refresh]);
  return <NotificationsContext.Provider value={value}>{children}</NotificationsContext.Provider>;
}

export function useNotifications() {
  const ctx = useContext(NotificationsContext);
  if (!ctx) throw new Error("useNotifications must be used inside NotificationsProvider");
  return ctx;
}

export async function toggleRead(n: Notification) {
  await supabase
    .from("notifications")
    .update({ is_read: !n.is_read, read_at: !n.is_read ? new Date().toISOString() : null })
    .eq("id", n.id);
}

export async function deleteNotification(id: string) {
  await supabase.from("notifications").delete().eq("id", id);
}

export async function markAllRead() {
  await supabase.rpc("mark_all_notifications_read");
}

export async function markClientRead(clientId: string) {
  await supabase.rpc("mark_client_notifications_read", { p_client_id: clientId });
}
