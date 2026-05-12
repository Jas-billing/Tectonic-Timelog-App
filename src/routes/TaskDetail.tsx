import { useCallback, useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { supabase } from "../lib/supabase";
import { useAuth } from "../lib/auth";
import { StatusChip } from "../components/StatusChip";
import { STATUSES, PRIORITIES, type Status, type WorkItem, type WorkItemChecklist, type WorkItemComment, type WorkItemLink } from "../lib/workItems";

export function TaskDetail() {
  const { id } = useParams<{ id: string }>();
  const { profile } = useAuth();
  const navigate = useNavigate();
  const [item, setItem] = useState<WorkItem | null>(null);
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
    setItem(it as WorkItem | null);
    setChecklist(cl ?? []);
    setComments(cm ?? []);
    setLinks(lk ?? []);
    const m = new Map<string, string>();
    for (const u of us ?? []) m.set(u.id, (u as { display_name: string }).display_name);
    setUsers(m);
    setLoading(false);
  }, [id]);

  useEffect(() => { void load(); }, [load]);

  async function setStatus(s: Status) {
    if (!item) return;
    const { error: e } = await supabase.from("work_items").update({ status: s }).eq("id", item.id);
    if (e) setError(e.message);
    else void load();
  }

  async function setPriority(p: string) {
    if (!item) return;
    const { error: e } = await supabase.from("work_items").update({ priority: p || null }).eq("id", item.id);
    if (e) setError(e.message);
    else void load();
  }

  async function setDueDate(d: string) {
    if (!item) return;
    const { error: e } = await supabase.from("work_items").update({ due_date: d || null }).eq("id", item.id);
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

  async function startTimerFromHere() {
    if (!item) return;
    navigate(`/dashboard?start_work_item=${item.id}&client=${item.client_id}`);
  }

  if (loading) return <div className="page-loading">Loading…</div>;
  if (!item) return <div className="empty">Task not found or you don't have access.</div>;

  const canEdit = profile && (item.assignee_id === profile.id || item.created_by === profile.id || profile.role === "admin");
  const showAssignee = profile?.role !== "client";

  return (
    <div className="page">
      <header className="topbar">
        <button type="button" className="ghost" onClick={() => navigate(-1)}>
          <span className="icon sm">arrow_back</span> Back
        </button>
        <div style={{ display: "flex", gap: 8 }}>
          {profile?.role === "developer" && (
            <button type="button" className="primary" onClick={() => void startTimerFromHere()}>
              <span className="icon sm">play_arrow</span> Start timer
            </button>
          )}
        </div>
      </header>
      {error && <div className="error">{error}</div>}

      <section>
        <div style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 8 }}>
          <StatusChip status={item.status} />
          {item.priority && (
            <span className="status-chip">{item.priority}</span>
          )}
        </div>
        <h1 style={{ margin: 0 }}>{item.title}</h1>
        {item.description && <p className="muted" style={{ whiteSpace: "pre-wrap", marginTop: 8 }}>{item.description}</p>}

        {canEdit && (
          <div className="filter-row" style={{ marginTop: 12 }}>
            <label>
              <span>Status</span>
              <select value={item.status} onChange={(e) => void setStatus(e.target.value as Status)}>
                {STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
            </label>
            <label>
              <span>Priority</span>
              <select value={item.priority ?? ""} onChange={(e) => void setPriority(e.target.value)}>
                <option value="">—</option>
                {PRIORITIES.map((p) => <option key={p} value={p}>{p}</option>)}
              </select>
            </label>
            <label>
              <span>Due date</span>
              <input type="date" value={item.due_date ?? ""} onChange={(e) => void setDueDate(e.target.value)} />
            </label>
            {showAssignee && item.assignee_id && (
              <div style={{ alignSelf: "flex-end", padding: "8px 0" }}>
                <span className="label-caps">Assignee</span>
                <div className="body-md">{users.get(item.assignee_id) ?? "—"}</div>
              </div>
            )}
          </div>
        )}
      </section>

      <section>
        <h2 className="h3" style={{ fontSize: 18 }}>Checklist ({checklist.filter(c => c.is_checked).length}/{checklist.length})</h2>
        <div style={{ display: "grid", gap: 6, marginBottom: 8 }}>
          {checklist.map((c) => (
            <label key={c.id} style={{ display: "flex", alignItems: "center", gap: 8, margin: 0 }}>
              <input type="checkbox" checked={c.is_checked} onChange={() => void toggleChecklist(c)} style={{ width: "auto" }} />
              <span style={{ textDecoration: c.is_checked ? "line-through" : "none", color: c.is_checked ? "var(--on-surface-variant)" : "inherit" }}>{c.label}</span>
            </label>
          ))}
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          <input value={newChecklist} onChange={(e) => setNewChecklist(e.target.value)} placeholder="New checklist item" onKeyDown={(e) => { if (e.key === "Enter") void addChecklist(); }} />
          <button type="button" onClick={() => void addChecklist()}>Add</button>
        </div>
      </section>

      <section>
        <h2 className="h3" style={{ fontSize: 18 }}>External links</h2>
        {links.length > 0 && (
          <ul style={{ listStyle: "none", padding: 0, margin: "0 0 8px" }}>
            {links.map((l) => (
              <li key={l.id} style={{ padding: "6px 0", borderBottom: "1px solid var(--outline-variant)" }}>
                <a href={l.url} target="_blank" rel="noopener noreferrer" style={{ color: "var(--primary)" }}>
                  <span className="icon sm">open_in_new</span> {l.label}
                </a>
              </li>
            ))}
          </ul>
        )}
        <form onSubmit={addLink} style={{ display: "flex", gap: 8 }}>
          <input value={newLinkLabel} onChange={(e) => setNewLinkLabel(e.target.value)} placeholder="Label (e.g., Design doc)" style={{ flex: "0 0 200px" }} />
          <input value={newLinkUrl} onChange={(e) => setNewLinkUrl(e.target.value)} placeholder="https://…" type="url" />
          <button type="submit">Add link</button>
        </form>
      </section>

      <section>
        <h2 className="h3" style={{ fontSize: 18 }}>Comments ({comments.length})</h2>
        <div style={{ display: "grid", gap: 8, marginBottom: 12 }}>
          {comments.map((c) => (
            <div key={c.id} className="card-surface" style={{ padding: 12 }}>
              <div className="muted small" style={{ marginBottom: 4 }}>
                {users.get(c.user_id) ?? "—"} · {new Date(c.created_at).toLocaleString()}
              </div>
              <div style={{ whiteSpace: "pre-wrap" }}>{c.body}</div>
            </div>
          ))}
        </div>
        <form onSubmit={addComment} style={{ display: "flex", gap: 8, alignItems: "flex-end" }}>
          <textarea value={newComment} onChange={(e) => setNewComment(e.target.value)} placeholder="Add a comment…" rows={2} />
          <button type="submit" className="primary">Post</button>
        </form>
      </section>
    </div>
  );
}
