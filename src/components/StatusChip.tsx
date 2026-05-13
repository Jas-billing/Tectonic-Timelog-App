import { STATUS_COLORS, STATUS_LABELS, type Status } from "../lib/workItems";

export function StatusChip({ status }: { status: string }) {
  const s = status as Status;
  const colors = STATUS_COLORS[s] ?? STATUS_COLORS.todo;
  return (
    <span
      className="status-chip"
      style={{ background: colors.bg, color: colors.fg, fontSize: 10 }}
    >
      {STATUS_LABELS[s] ?? status}
    </span>
  );
}

export function PriorityChip({ priority }: { priority: string | null }) {
  if (!priority) return <span className="muted small">—</span>;
  const colors = (priority in STATUS_COLORS
    ? STATUS_COLORS
    : undefined) as never;
  void colors;
  return (
    <span className="status-chip" style={{ fontSize: 10 }}>
      {priority}
    </span>
  );
}
