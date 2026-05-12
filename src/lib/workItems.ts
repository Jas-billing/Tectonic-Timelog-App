import type { Database } from "./database.types";

export type WorkItem = Database["public"]["Tables"]["work_items"]["Row"];
export type WorkItemInsert = Database["public"]["Tables"]["work_items"]["Insert"];
export type WorkItemUpdate = Database["public"]["Tables"]["work_items"]["Update"];
export type WorkItemChecklist = Database["public"]["Tables"]["work_item_checklist_items"]["Row"];
export type WorkItemComment = Database["public"]["Tables"]["work_item_comments"]["Row"];
export type WorkItemLink = Database["public"]["Tables"]["work_item_external_links"]["Row"];
export type WorkItemActivity = Database["public"]["Tables"]["work_item_activity"]["Row"];
export type TaskClass = Database["public"]["Tables"]["tasks"]["Row"];

export const STATUSES = [
  "todo",
  "in_progress",
  "in_review",
  "blocked",
  "done",
  "cancelled",
] as const;
export type Status = (typeof STATUSES)[number];

export const STATUS_LABELS: Record<Status, string> = {
  todo: "To do",
  in_progress: "In progress",
  in_review: "In review",
  blocked: "Blocked",
  done: "Done",
  cancelled: "Cancelled",
};

export const STATUS_COLORS: Record<Status, { bg: string; fg: string }> = {
  todo: { bg: "var(--surface-container-high)", fg: "var(--on-surface-variant)" },
  in_progress: { bg: "var(--secondary-container)", fg: "var(--on-secondary-container)" },
  in_review: { bg: "var(--primary-fixed)", fg: "var(--primary)" },
  blocked: { bg: "var(--warn-bg)", fg: "var(--warn-text)" },
  done: { bg: "var(--secondary-container)", fg: "var(--on-secondary-container)" },
  cancelled: { bg: "var(--surface-container-high)", fg: "var(--on-surface-variant)" },
};

export const PRIORITIES = ["low", "medium", "high", "urgent"] as const;
export type Priority = (typeof PRIORITIES)[number];

export const PRIORITY_COLORS: Record<Priority, { bg: string; fg: string }> = {
  low: { bg: "var(--surface-container-high)", fg: "var(--on-surface-variant)" },
  medium: { bg: "var(--primary-fixed)", fg: "var(--primary)" },
  high: { bg: "var(--warn-bg)", fg: "var(--warn-text)" },
  urgent: { bg: "var(--error-container)", fg: "var(--on-error-container)" },
};

export function isOverdue(item: Pick<WorkItem, "due_date" | "status">): boolean {
  if (!item.due_date) return false;
  if (item.status === "done" || item.status === "cancelled") return false;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return new Date(item.due_date) < today;
}
