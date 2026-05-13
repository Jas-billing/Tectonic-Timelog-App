import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { supabase } from "../lib/supabase";
import { useAuth } from "../lib/auth";
import { useToast } from "../lib/toast";
import { StatusChip } from "../components/StatusChip";
import { STATUSES, PRIORITIES, isOverdue, STATUS_LABELS, type Status, type WorkItem, type WorkItemChecklist, type WorkItemComment, type WorkItemLink, type WorkItemActivity, type TaskClass } from "../lib/workItems";

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).slice(0, 2);
  return parts.map((p) => p[0]?.toUpperCase() ?? "").join("") || "?";
}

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

const ACTIVITY_KIND_LABELS: Record<string, { icon: string; label: (d: Record<string, unknown> | null) => string }> = {
  created: { icon: "add_task", label: () => "created the task" },
  title_changed: { icon: "edit", label: (d) => `renamed to "${d?.to as string ?? ""}"` },
  status_changed: { icon: "track_changes", label: (d) => `moved status: ${d?.from as string ?? "?"} → ${d?.to as string ?? "?"}` },
  priority_changed: { icon: "priority_high", label: (d) => `set priority: ${d?.to as string ?? "—"}` },
  due_changed: { icon: "calendar_today", label: (d) => `due date → ${d?.to ? new Date(d.to as string).toLocaleDateString() : "cleared"}` },
  assignee_changed: { icon: "person", label: () => "reassigned" },
  class_changed: { icon: "category", label: () => "changed task class" },
  description_changed: { icon: "description", label: () => "edited description" },
  comment_added: { icon: "chat_bubble", label: () => "commented" },
  checklist_added: { icon: "playlist_add", label: (d) => `added checklist item "${d?.label as string ?? ""}"` },
  checklist_completed: { icon: "check_circle", label: (d) => `checked off "${d?.label as string ?? ""}"` },
  deleted: { icon: "delete", label: () => "deleted the task" },
};

export function TaskDetail() {
  const { id } = useParams<{ id: string }>();
  const { profile } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const [item, setItem] = useState<WorkItem | null>(null);
  const [client, setClient] = useState<{ id: string; name: string } | null>(null);
  const [classes, setClasses] = useState<TaskClass[]>([]);
  const [checklist, setChecklist] = useState<WorkItemChecklist[]>([]);
  const [comments, setComments] = useState<WorkItemComment[]>([]);
  const [links, setLinks] = useState<WorkItemLink[]>([]);
  const [activity, setActivity] = useState<WorkItemActivity[]>([]);
  const [users, setUsers] = useState<Map<string, string>>(new Map());
  const [developers, setDevelopers] = useState<{ id: string; display_name: string }[]>([]);
  const [activeSession, setActiveSession] = useState<{ id: string; user_id: string; start_time: string } | null>(null);
  const [newComment, setNewComment] = useState("");
  const [newChecklist, setNewChecklist] = useState("");
  const [newLinkLabel, setNewLinkLabel] = useState("");
  const [newLinkUrl, setNewLinkUrl] = useState("");
  const [editingTitle, setEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!id) return;
    setError(null);
    const [
      { data: it, error: ie },
      { data: cl },
      { data: cm },
      { data: lk },
      { data: act },
    ] = await Promise.all([
      supabase.from("work_items").select("*").eq("id", id).maybeSingle(),
      supabase.from("work_item_checklist_items").select("*").eq("work_item_id", id).order("position"),
      supabase.from("work_item_comments").select("*").eq("work_item_id", id).order("created_at"),
      supabase.from("work_item_external_links").select("*").eq("work_item_id", id).order("created_at"),
      supabase.from("work_item_activity").select("*").eq("work_item_id", id).order("created_at", { ascending: false }).limit(50),
    ]);
    if (ie) setError(ie.message);
    const itm = it as WorkItem | null;
    setItem(itm);
    setChecklist(cl ?? []);
    setComments(cm ?? []);
    setLinks(lk ?? []);
    setActivity(act ?? []);

    // Collect all user IDs we need names for (commenters, activity actors,
    // assignee, creator, checklist completers) and resolve via the SECURITY
    // DEFINER directory RPC so non-admin viewers can still see commenter names.
    const ids = new Set<string>();
    for (const c of cm ?? []) ids.add((c as { user_id: string }).user_id);
    for (const a of act ?? []) {
      const r = a as { actor_id: string | null };
      if (r.actor_id) ids.add(r.actor_id);
    }
    for (const cl2 of cl ?? []) {
      const r = cl2 as { checked_by: string | null };
      if (r.checked_by) ids.add(r.checked_by);
    }
    for (const lk2 of lk ?? []) ids.add((lk2 as { added_by: string }).added_by);
    if (itm) {
      ids.add(itm.created_by);
      if (itm.assignee_id) ids.add(itm.assignee_id);
    }
    if (ids.size > 0) {
      const { data: dir } = await supabase.rpc("get_user_directory", { p_ids: Array.from(ids) });
      const m = new Map<string, string>();
      for (const u of (dir ?? []) as { id: string; display_name: string; role: string }[]) {
        // Clients shouldn't see actual names of dev/admin per PRD; render a role label instead.
        if (profile?.role === "client" && u.role !== "client" && u.id !== profile.id) {
          m.set(u.id, u.role === "admin" ? "Admin" : "Team member");
        } else {
          m.set(u.id, u.display_name);
        }
      }
      setUsers(m);
    } else {
      setUsers(new Map());
    }

    if (itm) {
      const [{ data: c }, { data: cls }] = await Promise.all([
        supabase.from("clients").select("id, name").eq("id", itm.client_id).maybeSingle(),
        supabase.from("tasks").select("*").eq("client_id", itm.client_id).order("name"),
      ]);
      setClient(c as { id: string; name: string } | null);
      setClasses(cls ?? []);
    }

    // Is there an active timer linked to this task? Surfaces the "in progress"
    // chip and replaces the developer's Start timer CTA.
    if (itm) {
      const { data: as } = await supabase
        .from("time_sessions")
        .select("id, user_id, start_time")
        .eq("linked_work_item_id", itm.id)
        .is("end_time", null)
        .order("start_time", { ascending: false })
        .limit(1)
        .maybeSingle();
      setActiveSession(as as { id: string; user_id: string; start_time: string } | null);
    }

    // Admin needs a developer list to assign tasks. Loaded once per visit.
    if (profile?.role === "admin") {
      const { data: devs } = await supabase
        .from("users")
        .select("id, display_name")
        .in("role", ["developer", "admin"])
        .eq("is_active", true)
        .order("display_name");
      setDevelopers((devs ?? []) as { id: string; display_name: string }[]);
    }
    setLoading(false);
  }, [id, profile]);

  useEffect(() => { void load(); }, [load]);

  // Realtime: if a timer is started or stopped against this work item,
  // refresh the active-session indicator immediately.
  useEffect(() => {
    if (!id) return;
    const channel = supabase
      .channel(`wi-active-${id}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "time_sessions", filter: `linked_work_item_id=eq.${id}` },
        () => void load(),
      )
      .subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [id, load]);

  const checklistProgress = useMemo(() => {
    if (checklist.length === 0) return { done: 0, total: 0, pct: 0 };
    const done = checklist.filter((c) => c.is_checked).length;
    return { done, total: checklist.length, pct: Math.round((done / checklist.length) * 100) };
  }, [checklist]);

  async function setField<K extends "status" | "priority" | "due_date" | "title" | "description" | "task_class_id" | "assignee_id">(key: K, value: WorkItem[K]) {
    if (!item) return;
    const update: Partial<WorkItem> = { [key]: value };
    const { error: e } = await supabase.from("work_items").update(update).eq("id", item.id);
    if (e) setError(e.message);
    else void load();
  }

  async function saveTitle() {
    if (!item) return;
    const t = titleDraft.trim();
    if (!t || t === item.title) {
      setEditingTitle(false);
      return;
    }
    await setField("title", t);
    setEditingTitle(false);
  }

  async function deleteTask() {
    if (!item) return;
    if (!window.confirm(`Delete "${item.title}"? This will hide it from all views.`)) return;
    const { error: e } = await supabase.from("work_items").update({ is_active: false }).eq("id", item.id);
    if (e) {
      toast.show(e.message, "error");
      return;
    }
    toast.show("Task deleted.", "success");
    navigate(-1);
  }

  async function addChecklist() {
    if (!item || !newChecklist.trim()) return;
    const { error: e } = await supabase.from("work_item_checklist_items").insert({
      work_item_id: item.id,
      label: newChecklist.trim(),
      position: checklist.length,
    });
    if (e) setError(e.message);
    else { setNewChecklist(""); void load(); }
  }

  async function toggleChecklist(c: WorkItemChecklist) {
    if (!profile) return;
    const { error: e } = await supabase
      .from("work_item_checklist_items")
      .update({
        is_checked: !c.is_checked,
        checked_by: !c.is_checked ? profile.id : null,
        checked_at: !c.is_checked ? new Date().toISOString() : null,
      })
      .eq("id", c.id);
    if (e) setError(e.message);
    else void load();
  }

  async function deleteChecklist(c: WorkItemChecklist) {
    if (!window.confirm(`Remove "${c.label}"?`)) return;
    const { error: e } = await supabase.from("work_item_checklist_items").delete().eq("id", c.id);
    if (e) toast.show(e.message, "error");
    else void load();
  }

  async function addComment(e: React.FormEvent) {
    e.preventDefault();
    if (!item || !profile || !newComment.trim()) return;
    const { error: e2 } = await supabase.from("work_item_comments").insert({
      work_item_id: item.id,
      user_id: profile.id,
      body: newComment.trim(),
    });
    if (e2) setError(e2.message);
    else { setNewComment(""); void load(); }
  }

  async function addLink(e: React.FormEvent) {
    e.preventDefault();
    if (!item || !profile || !newLinkLabel.trim() || !newLinkUrl.trim()) return;
    const { error: e2 } = await supabase.from("work_item_external_links").insert({
      work_item_id: item.id,
      label: newLinkLabel.trim(),
      url: newLinkUrl.trim(),
      added_by: profile.id,
    });
    if (e2) setError(e2.message);
    else { setNewLinkLabel(""); setNewLinkUrl(""); void load(); }
  }

  function startTimerFromHere() {
    if (!item) return;
    navigate(`/dashboard?start_work_item=${item.id}&client=${item.client_id}`);
  }

  if (loading) return <div className="page-loading">Loading…</div>;
  if (!item) return <div className="page"><div className="empty">Task not found or you don't have access.</div></div>;

  const canEdit = profile && (item.assignee_id === profile.id || item.created_by === profile.id || profile.role === "admin");
  const canDelete = profile && (profile.role === "admin" || item.created_by === profile.id);
  const showAssignee = profile?.role !== "client";
  const homeLink = profile?.role === "client" ? "/client/tasks" : profile?.role === "admin" ? "/admin/tasks-board" : "/tasks";
  const taskClass = item.task_class_id ? classes.find((c) => c.id === item.task_class_id) : null;

  return (
    <div className="page">
      <header className="topbar">
        <nav className="breadcrumbs" aria-label="breadcrumb">
          <Link to={homeLink}>Tasks</Link>
          <span className="icon sm">chevron_right</span>
          {client && (
            <>
              <span>{client.name}</span>
              <span className="icon sm">chevron_right</span>
            </>
          )}
          <span className="current">{item.title}</span>
        </nav>
        <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
          {activeSession && (
            <Link
              to="/dashboard"
              className="status-chip"
              style={{
                background: "var(--secondary-container)",
                color: "var(--on-secondary-container)",
                padding: "8px 12px",
                textDecoration: "none",
                fontSize: 12,
                display: "inline-flex",
                alignItems: "center",
                gap: 6,
              }}
              title={`Active timer by ${users.get(activeSession.user_id) ?? "someone"} — started ${new Date(activeSession.start_time).toLocaleString()}`}
            >
              <span className="icon fill">play_circle</span>
              Timer in progress
              {profile?.role !== "developer" && (
                <span style={{ opacity: 0.85 }}>· {users.get(activeSession.user_id) ?? "someone"}</span>
              )}
              {profile?.role === "developer" && activeSession.user_id === profile.id && (
                <span style={{ opacity: 0.85 }}>· open timer →</span>
              )}
            </Link>
          )}
          {!activeSession && profile?.role === "developer" && item.assignee_id === profile.id && item.status !== "done" && item.status !== "cancelled" && (
            <button type="button" className="primary" onClick={startTimerFromHere} style={{ background: "var(--secondary)", borderColor: "var(--secondary)", color: "var(--on-secondary)" }}>
              <span className="icon sm">play_arrow</span> Start timer
            </button>
          )}
          {canDelete && (
            <button type="button" className="danger" onClick={() => void deleteTask()}>
              <span className="icon sm">delete</span> Delete
            </button>
          )}
          <button type="button" className="ghost" onClick={() => navigate(-1)}>
            <span className="icon sm">close</span> Close
          </button>
        </div>
      </header>

      {error && <div className="error">{error}</div>}

      <div className="wi-detail-grid">
        <div style={{ display: "grid", gap: 16 }}>
          {/* Header card */}
          <section className="card-surface" style={{ padding: 24 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12 }}>
              {editingTitle ? (
                <input
                  value={titleDraft}
                  onChange={(e) => setTitleDraft(e.target.value)}
                  onKeyDown={(e) => { if (e.key === "Enter") void saveTitle(); if (e.key === "Escape") setEditingTitle(false); }}
                  onBlur={() => void saveTitle()}
                  autoFocus
                  style={{ fontSize: 28, fontWeight: 700, color: "var(--primary)" }}
                />
              ) : (
                <h1
                  style={{ margin: 0, color: "var(--primary)", cursor: canEdit ? "text" : "default" }}
                  onClick={() => {
                    if (!canEdit) return;
                    setTitleDraft(item.title);
                    setEditingTitle(true);
                  }}
                  title={canEdit ? "Click to edit" : undefined}
                >
                  {item.title}
                </h1>
              )}
              <StatusChip status={item.status} />
            </div>

            {taskClass && (
              <div style={{ marginTop: 8 }}>
                <span className="class-chip">{taskClass.name}</span>
              </div>
            )}

            <div className="wi-meta-grid">
              <div className="field">
                <span className="label-caps">Status</span>
                {canEdit ? (
                  <select value={item.status} onChange={(e) => void setField("status", e.target.value as Status)}>
                    {STATUSES.map((s) => <option key={s} value={s}>{STATUS_LABELS[s as Status]}</option>)}
                  </select>
                ) : (
                  <span>{STATUS_LABELS[item.status as Status] ?? item.status}</span>
                )}
              </div>
              <div className="field">
                <span className="label-caps">Priority</span>
                {canEdit ? (
                  <select value={item.priority ?? ""} onChange={(e) => void setField("priority", (e.target.value || null) as WorkItem["priority"])}>
                    <option value="">—</option>
                    {PRIORITIES.map((p) => <option key={p} value={p}>{p}</option>)}
                  </select>
                ) : (
                  <span>{item.priority ?? "—"}</span>
                )}
              </div>
              <div className="field">
                <span className="label-caps">Due date</span>
                {canEdit ? (
                  <input type="date" value={item.due_date ?? ""} onChange={(e) => void setField("due_date", e.target.value || null)} />
                ) : (
                  <span>{item.due_date ? new Date(item.due_date).toLocaleDateString() : "—"}{" "}
                    {isOverdue(item) && <span className="status-chip" style={{ background: "var(--error-container)", color: "var(--on-error-container)", fontSize: 10 }}>overdue</span>}
                  </span>
                )}
              </div>
              <div className="field">
                <span className="label-caps">Task class</span>
                {canEdit ? (
                  <select value={item.task_class_id ?? ""} onChange={(e) => void setField("task_class_id", e.target.value || null)}>
                    <option value="">— Unclassified —</option>
                    {classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </select>
                ) : (
                  <span>{taskClass?.name ?? "—"}</span>
                )}
              </div>
              {showAssignee && (
                <div className="field">
                  <span className="label-caps">Assignee</span>
                  {profile?.role === "admin" ? (
                    <select
                      value={item.assignee_id ?? ""}
                      onChange={(e) => void setField("assignee_id", e.target.value || null)}
                    >
                      <option value="">Unassigned</option>
                      {developers.map((d) => <option key={d.id} value={d.id}>{d.display_name}</option>)}
                    </select>
                  ) : item.assignee_id ? (
                    <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                      <span style={{ width: 24, height: 24, borderRadius: "50%", background: "var(--primary-container)", color: "var(--primary)", display: "grid", placeItems: "center", fontSize: 11, fontWeight: 600 }}>
                        {initials(users.get(item.assignee_id) ?? "?")}
                      </span>
                      <span>{users.get(item.assignee_id) ?? "—"}</span>
                    </div>
                  ) : (
                    <span className="muted">Unassigned</span>
                  )}
                </div>
              )}
            </div>

            <div style={{ marginTop: 16 }}>
              <span className="label-caps">Description</span>
              {canEdit ? (
                <textarea
                  defaultValue={item.description ?? ""}
                  onBlur={(e) => {
                    const v = e.target.value;
                    if (v !== (item.description ?? "")) void setField("description", v || null);
                  }}
                  rows={4}
                  placeholder="Add a description…"
                  style={{ marginTop: 4 }}
                />
              ) : (
                <p style={{ whiteSpace: "pre-wrap", marginTop: 4 }}>{item.description ?? <span className="muted">No description</span>}</p>
              )}
            </div>
          </section>

          {/* Checklist */}
          <section className="card-surface" style={{ padding: 24 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
              <h2 style={{ margin: 0, fontSize: 18 }}>Checklist</h2>
              <span className="muted small">{checklistProgress.done} of {checklistProgress.total} completed</span>
            </div>
            {checklistProgress.total > 0 && (
              <div className="wi-progress-bar" style={{ marginBottom: 16 }}>
                <div className="fill" style={{ width: `${checklistProgress.pct}%` }} />
              </div>
            )}
            <ul style={{ listStyle: "none", padding: 0, margin: 0, display: "grid", gap: 4 }}>
              {checklist.map((c) => (
                <li key={c.id} className="checklist-row" style={{ display: "flex", alignItems: "center", gap: 10, padding: 8, borderRadius: 6 }}>
                  <input type="checkbox" checked={c.is_checked} onChange={() => void toggleChecklist(c)} style={{ width: "auto", margin: 0 }} />
                  <span style={{ textDecoration: c.is_checked ? "line-through" : "none", color: c.is_checked ? "var(--on-surface-variant)" : "var(--on-surface)", flex: 1 }}>{c.label}</span>
                  <button
                    type="button"
                    className="ghost"
                    onClick={() => void deleteChecklist(c)}
                    title="Remove this item"
                    style={{ padding: "2px 6px", color: "var(--on-surface-variant)" }}
                  >
                    <span className="icon sm">close</span>
                  </button>
                </li>
              ))}
            </ul>
            <div style={{ display: "flex", gap: 8, marginTop: 12 }}>
              <input value={newChecklist} onChange={(e) => setNewChecklist(e.target.value)} placeholder="Add a checklist item" onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); void addChecklist(); } }} />
              <button type="button" onClick={() => void addChecklist()}>
                <span className="icon sm">add</span> Add
              </button>
            </div>
          </section>

          {/* Comments */}
          <section className="card-surface" style={{ padding: 24 }}>
            <h2 style={{ margin: "0 0 16px", fontSize: 18 }}>Comments</h2>
            <div style={{ display: "grid", gap: 16, marginBottom: 16 }}>
              {comments.length === 0 ? (
                <p className="muted small">No comments yet — start the discussion.</p>
              ) : (
                comments.map((c) => {
                  const name = users.get(c.user_id) ?? "—";
                  return (
                    <div key={c.id} className="wi-comment">
                      <div className="avatar">{initials(name)}</div>
                      <div className="bubble">
                        <div className="meta">
                          <span className="name">{name}</span>
                          <span className="time" title={new Date(c.created_at).toLocaleString()}>{relativeTime(c.created_at)}</span>
                        </div>
                        <div className="body">{c.body}</div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
            <form onSubmit={addComment} style={{ display: "flex", gap: 8, alignItems: "flex-end" }}>
              <textarea value={newComment} onChange={(e) => setNewComment(e.target.value)} placeholder="Add a comment…" rows={2} />
              <button type="submit" className="primary">Post</button>
            </form>
          </section>
        </div>

        {/* Sidebar: activity feed + external links */}
        <aside style={{ display: "grid", gap: 16, alignSelf: "flex-start" }}>
          <section className="card-surface" style={{ padding: 20 }}>
            <h3 style={{ margin: "0 0 12px", fontSize: 16 }}>Activity</h3>
            {activity.length === 0 ? (
              <p className="muted small">No activity yet.</p>
            ) : (
              <div className="activity-feed">
                {activity.map((a) => {
                  const meta = ACTIVITY_KIND_LABELS[a.kind] ?? { icon: "info", label: () => a.kind };
                  const who = a.actor_id ? users.get(a.actor_id) ?? "—" : "System";
                  const details = (a.details ?? null) as Record<string, unknown> | null;
                  return (
                    <div key={a.id} className="activity-row">
                      <div className="activity-icon"><span className="icon sm">{meta.icon}</span></div>
                      <div className="activity-body">
                        <span className="who">{who}</span> {meta.label(details)}
                        <span className="when" title={new Date(a.created_at).toLocaleString()}>· {relativeTime(a.created_at)}</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          <section className="card-surface" style={{ padding: 20 }}>
            <h3 style={{ margin: "0 0 12px", fontSize: 16 }}>External links</h3>
            {links.length === 0 ? (
              <p className="muted small">Add a Slack thread, doc, or sheet for context.</p>
            ) : (
              <ul style={{ listStyle: "none", padding: 0, margin: "0 0 12px", display: "grid", gap: 6 }}>
                {links.map((l) => (
                  <li key={l.id}>
                    <a href={l.url} target="_blank" rel="noopener noreferrer" style={{ color: "var(--primary)", display: "inline-flex", alignItems: "center", gap: 4 }}>
                      <span className="icon sm">open_in_new</span> {l.label}
                    </a>
                  </li>
                ))}
              </ul>
            )}
            <form onSubmit={addLink} style={{ display: "grid", gap: 6 }}>
              <input value={newLinkLabel} onChange={(e) => setNewLinkLabel(e.target.value)} placeholder="Label" />
              <input value={newLinkUrl} onChange={(e) => setNewLinkUrl(e.target.value)} placeholder="https://…" type="url" />
              <button type="submit"><span className="icon sm">add_link</span> Add link</button>
            </form>
          </section>
        </aside>
      </div>
    </div>
  );
}
