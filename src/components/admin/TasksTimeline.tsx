import { useMemo } from "react";
import { useNavigate } from "react-router-dom";
import Timeline, { type TimelineGroupBase, type TimelineItemBase } from "react-calendar-timeline";
import "react-calendar-timeline/style.css";
import moment from "moment";
import { STATUS_COLORS, type Status, type WorkItem } from "../../lib/workItems";
import type { Database } from "../../lib/database.types";

type Client = Database["public"]["Tables"]["clients"]["Row"];

export function TasksTimeline({
  items,
  clients,
}: {
  items: WorkItem[];
  clients: Client[];
}) {
  const navigate = useNavigate();

  const scheduled = useMemo(
    () => items.filter((i) => i.due_date != null),
    [items],
  );

  const groups: TimelineGroupBase[] = useMemo(() => {
    const usedClients = new Set(scheduled.map((i) => i.client_id));
    return clients
      .filter((c) => usedClients.has(c.id))
      .map((c) => ({ id: c.id, title: c.name }));
  }, [clients, scheduled]);

  const timelineItems: TimelineItemBase<number>[] = useMemo(() => {
    return scheduled.map((i) => {
      const start = moment(i.created_at);
      const end = moment(i.due_date!).endOf("day");
      const colors = STATUS_COLORS[i.status as Status] ?? STATUS_COLORS.todo;
      return {
        id: i.id,
        group: i.client_id,
        title: i.title,
        start_time: start.valueOf(),
        end_time: end.valueOf(),
        itemProps: {
          style: {
            background: colors.bg,
            color: colors.fg,
            border: `1px solid ${colors.bg}`,
            borderRadius: 6,
            fontSize: 12,
            padding: "2px 6px",
          },
          title: `${i.title} · ${i.status}`,
        },
      };
    });
  }, [scheduled]);

  if (scheduled.length === 0) {
    return <div className="empty">No tasks with due dates match the current filters. Set a due date to see them on the timeline.</div>;
  }
  if (groups.length === 0) {
    return <div className="empty">No client groups for the current filter set.</div>;
  }

  return (
    <div className="card-surface" style={{ padding: 0, overflow: "hidden" }}>
      <Timeline
        groups={groups}
        items={timelineItems}
        defaultTimeStart={moment().subtract(7, "days").valueOf()}
        defaultTimeEnd={moment().add(30, "days").valueOf()}
        canMove={false}
        canResize={false}
        canChangeGroup={false}
        canSelect={true}
        stackItems
        lineHeight={40}
        onItemClick={(itemId) => navigate(`/tasks/${itemId}`)}
      />
    </div>
  );
}
