import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { supabase } from "../lib/supabase";
import { useAuth } from "../lib/auth";
import { StatusChip } from "../components/StatusChip";
import { STATUSES, PRIORITIES, isOverdue, type Status, type WorkItem, type WorkItemChecklist, type WorkItemComment, type WorkItemLink } from "../lib/workItems";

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

export function TaskDetail() {
  const { id } = useParams<{ id: string }>();
  const { profile } = useAuth();
  const navigate = useNavigate();
  const [item, setItem] = useState<WorkItem | null>(null);
  const [client, setClient] = useState<{ id: string; name: string } | null>(null);
  const [checklist, setChecklist] = useState<WorkItemChecklist[]>([]);
  const [comments, setComments] = useState<WorkItemComment[]>([]);
  const [links, setLinks] = useState<WorkItemLink[]>([]);
  const [users, setUsers] = useState<Map<string, string>>(new Map());
  const [newComment, setNewComment] = useState("");
  const [newChecklist, setNewChecklist] = useState("");
  const [newLinkLabel, setNewLinkLabel] = useState("");
  const [newLinkUrl, setNewLinkUrl] = useState("");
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
      { data: us },
    ] = await Promise.all([
      supabase.from("work_items").select("*").eq("id", id).maybeSingle(),
      supabase.from("work_item_checklist_items").select("*").eq("work_item_id", id).order("position"),
      supabase.from("work_item_comments").select("*").eq("work_item_id", id).order("created_at"),
      supabase.from("work_item_external_links").select("*").eq("work_item_id", id).order("created_at"),
      supabase.from("users").select("id, display_name"),
    ]);
    if (ie) setError(ie.message);
    const itm = it as WorkItem | null;
    setItem(itm);
    setChecklist(cl ?? []);
    setComments(cm ?? []);
    setLinks(lk ?? []);
    const m = new Map<string, string>();
    for (const u of us ?? []) m.set(u.id, (u as { display_name: string }).display_name);
    setUsers(m);
    if (itm) {
      const { data: c } = await supabase.from("clients").select("id, name").eq("id", itm.client_id).maybeSingle();
      setClient(c as { id: string; name: string } | null);
    }
    setLoading(false);
  }, [id]);

  useEffect(() => { void load(); }, [load]);

  const checklistProgress = useMemo(() => {
    if (checklist.length === 0) return { done: 0, total: 0, pct: 0 };
    const done = checklist.filter((c) => c.is_checked).length;
    return { done, total: checklist.length, pct: Math.round((done / checklist.length) * 100) };
  }, [checklist]);

  async function setField<K extends "status" | "priority" | "due_date" | "title" | "description">(key: K, value: WorkItem[K]) {
    if (!item) return;
    const update: Partial<WorkItem> = { [key]: value };
    const { error: e } = await supabase.from("work_items").update(update).eq("id", item.id);
    if (e) setError(e.message);
    else void load();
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
  const showAssignee = profile?.role !== "client";
  const homeLink = profile?.role === "client" ? "/client/tasks" : profile?.role === "admin" ? "/admin/tasks-board" : "/tasks";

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
        <div style={{ display: "flex", gap: 8 }}>
          {profile?.role === "developer" && item.assignee_id === profile.id && item.status !== "done" && item.status !== "cancelled" && (
            <button type="button" className="primary" onClick={startTimerFromHere} style={{ background: "var(--secondary)", borderColor: "var(--secondary)", color: "var(--on-secondary)" }}>
              <span className="icon sm">play_arrow</span> Start timer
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
              <h1 style={{ margin: 0, color: "var(--primary)" }}>{item.title}</h1>
              <StatusChip status={item.status} />
            </div>

            <div className="wi-meta-grid">
              <div className="field">
                <span className="label-caps">Status</span>
                {canEdit ? (
                  <select value={item.status} onChange={(e) => void setField("status", e.target.value as Status)}>
                    {STATUSES.map((s) => <option key={s} value={s}>{s.replace("_", " ")}</option>)}
                  </select>
                ) : (
                  <span>{item.status}</span>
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
              {showAssignee && item.assignee_id && (
                <div className="field">
                  <span className="label-caps">Assignee</span>
                  <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                    <span className="wi-comment-avatar-inline" style={{ width: 24, height: 24, borderRadius: "50%", background: "var(--primary-container)", color: "var(--primary)", display: "grid", placeItems: "center", fontSize: 11, fontWeight: 600 }}>
                      {initials(users.get(item.assignee_id) ?? "?")}
                    </span>
                    <span>{users.get(item.assignee_id) ?? "—"}</span>
                  </div>
                </div>
              )}
            </div>

            {item.description !== null && item.description !== undefined && (
              <div style={{ marginTop: 16 }}>
                <span className="label-caps">Description</span>
                {canEdit ? (
                  <textarea
                    value={item.description ?? ""}
                    onChange={(e) => setItem({ ...item, description: e.target.value })}
                    onBlur={(e) => void setField("description", e.target.value || null)}
                    rows={4}
                    style={{ marginTop: 4 }}
                  />
                ) : (
                  <p style={{ whiteSpace: "pre-wrap", marginTop: 4 }}>{item.description}</p>
                )}
              </div>
            )}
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
            <ul style={{ listStyle: "none", padding: 0, margin: 0, display: "grid", gap: 6 }}>
              {checklist.map((c) => (
                <li key={c.id} style={{ display: "flex", alignItems: "center", gap: 10, padding: 6, borderRadius: 6 }}>
                  <input type="checkbox" checked={c.is_checked} onChange={() => void toggleChecklist(c)} style={{ width: "auto", margin: 0 }} />
                  <span style={{ textDecoration: c.is_checked ? "line-through" : "none", color: c.is_checked ? "var(--on-surface-variant)" : "var(--on-surface)", flex: 1 }}>{c.label}</span>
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
            <h2 style={{ margin: "0 0 16px", fontSize: 18 }}>Activity &amp; comments</h2>
            <div style={{ display: "grid", gap: 16, marginBottom: 16 }}>
              {comments.length === 0 ? (
                <p className="muted small">No comments yet — start the discussion.</p>
              ) : (
                comments.map((c) => (
                  <div key={c.id} className="wi-comment">
                    <div className="avatar">{initials(users.get(c.user_id) ?? "?")}</div>
                    <div className="bubble">
                      <div className="meta">
                        <span className="name">{users.get(c.user_id) ?? "—"}</span>
                        <span className="time">{relativeTime(c.created_at)}</span>
                      </div>
                      <div className="body">{c.body}</div>
                    </div>
                  </div>
                ))
              )}
            </div>
            <form onSubmit={addComment} style={{ display: "flex", gap: 8, alignItems: "flex-end" }}>
              <textarea value={newComment} onChange={(e) => setNewComment(e.target.value)} placeholder="Add a comment…" rows={2} />
              <button type="submit" className="primary">Post</button>
            </form>
          </section>
        </div>

        {/* Sidebar: external links */}
        <aside style={{ display: "grid", gap: 16, alignSelf: "flex-start" }}>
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
