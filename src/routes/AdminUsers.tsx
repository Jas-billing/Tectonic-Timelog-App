import { useCallback, useEffect, useMemo, useState } from "react";
import { supabase } from "../lib/supabase";
import { useToast } from "../lib/toast";
import type { Database } from "../lib/database.types";

type Client = Database["public"]["Tables"]["clients"]["Row"];
type User = Database["public"]["Tables"]["users"]["Row"];
type Role = "admin" | "developer" | "client";
type PendingUser = { id: string; email: string | null; created_at: string };

export function AdminUsers() {
  const toast = useToast();
  const [users, setUsers] = useState<User[]>([]);
  const [clients, setClients] = useState<Client[]>([]);
  const [showAdd, setShowAdd] = useState(false);
  const [editing, setEditing] = useState<User | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<PendingUser[]>([]);
  const [pendingLoading, setPendingLoading] = useState(true);
  const [provisioning, setProvisioning] = useState<PendingUser | null>(null);

  const load = useCallback(async () => {
    const [{ data: us, error: e }, { data: cs }] = await Promise.all([
      supabase.from("users").select("*").order("display_name"),
      supabase.from("clients").select("*").order("name"),
    ]);
    if (e) setError(e.message);
    setUsers(us ?? []);
    setClients(cs ?? []);
  }, []);

  const loadPending = useCallback(async () => {
    setPendingLoading(true);
    const { data: sessionData } = await supabase.auth.getSession();
    const token = sessionData.session?.access_token;
    const url = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/list-pending-users`;
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        let msg = `Failed (${res.status})`;
        try { const body = await res.json(); if (body?.error) msg = body.error; } catch (_e) { /* ignore */ }
        toast.show(`Pending users: ${msg}`, "error");
        setPending([]);
      } else {
        const body = await res.json();
        setPending(body.pending ?? []);
      }
    } catch (err) {
      toast.show(err instanceof Error ? err.message : "Failed to load pending users", "error");
    } finally {
      setPendingLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    void load();
    void loadPending();
  }, [load, loadPending]);

  // Re-poll pending users every 30s so new magic-link signups appear without
  // a manual refresh.
  useEffect(() => {
    const id = window.setInterval(() => void loadPending(), 30_000);
    return () => window.clearInterval(id);
  }, [loadPending]);

  const clientById = useMemo(() => {
    const m = new Map<string, Client>();
    for (const c of clients) m.set(c.id, c);
    return m;
  }, [clients]);

  async function setActive(u: User, active: boolean) {
    const { error: e } = await supabase
      .from("users")
      .update({ is_active: active })
      .eq("id", u.id);
    if (e) {
      toast.show(e.message, "error");
      return;
    }
    toast.show(`${active ? "Activated" : "Deactivated"} ${u.display_name}.`, "success");
    await load();
  }

  return (
    <>
      <header className="topbar">
        <h1>Users</h1>
        <button type="button" className="primary" onClick={() => setShowAdd(true)}>
          <span className="icon sm">person_add</span>Add user
        </button>
      </header>

      <section>
        <div className="section-head">
          <h2>Pending approval ({pending.length})</h2>
          <button type="button" className="ghost" onClick={() => void loadPending()}>
            <span className="icon sm">refresh</span>
            Refresh
          </button>
        </div>
        <p className="muted small" style={{ textTransform: "none", letterSpacing: 0, marginTop: -4 }}>
          Users who signed up via magic link but haven't been assigned a role yet.
        </p>
        {pendingLoading ? (
          <div className="empty">Loading pending users…</div>
        ) : pending.length === 0 ? (
          <div className="empty">No pending users.</div>
        ) : (
          <table className="log-table">
            <thead>
              <tr>
                <th>Email</th>
                <th>Signed up</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {pending.map((p) => (
                <tr key={p.id}>
                  <td>{p.email ?? "—"}</td>
                  <td className="muted small">{new Date(p.created_at).toLocaleString()}</td>
                  <td className="row-actions">
                    <button type="button" className="primary" onClick={() => setProvisioning(p)}>
                      <span className="icon sm">person_add</span>
                      Provision
                    </button>
                    <button
                      type="button"
                      className="danger"
                      onClick={async () => {
                        if (!window.confirm(
                          `Delete the sign-up request for ${p.email}? Their auth account will be removed and they can request a new magic link.`,
                        )) return;
                        const { data: sessionData } = await supabase.auth.getSession();
                        const token = sessionData.session?.access_token;
                        const url = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/delete-pending-user`;
                        const res = await fetch(url, {
                          method: "POST",
                          headers: {
                            "Content-Type": "application/json",
                            Authorization: `Bearer ${token}`,
                          },
                          body: JSON.stringify({ user_id: p.id }),
                        });
                        if (!res.ok) {
                          let msg = `Failed (${res.status})`;
                          try { const body = await res.json(); if (body?.error) msg = body.error; } catch (_e) { /* ignore */ }
                          toast.show(`Delete failed: ${msg}`, "error");
                          return;
                        }
                        toast.show(`Removed ${p.email}. They can sign up again.`, "success");
                        void loadPending();
                      }}
                      title="Delete this pending request"
                    >
                      <span className="icon sm">delete</span>
                      Delete
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
      {error && <div className="error">{error}</div>}
      {users.length === 0 ? (
        <div className="empty">No users yet.</div>
      ) : (
        <table className="log-table">
          <thead>
            <tr>
              <th>Name</th>
              <th>Email</th>
              <th>Role</th>
              <th>Linked client</th>
              <th>Status</th>
              <th>Action</th>
            </tr>
          </thead>
          <tbody>
            {users.map((u) => (
              <tr key={u.id}>
                <td>{u.display_name}</td>
                <td className="muted small">{u.email}</td>
                <td>{u.role}</td>
                <td>{u.client_id ? clientById.get(u.client_id)?.name ?? "—" : "—"}</td>
                <td>{u.is_active ? "Active" : "Inactive"}</td>
                <td className="row-actions">
                  <button type="button" onClick={() => setEditing(u)}>Edit</button>
                  {u.is_active ? (
                    <button type="button" className="danger" onClick={() => void setActive(u, false)}>Deactivate</button>
                  ) : (
                    <button type="button" onClick={() => void setActive(u, true)}>Activate</button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {provisioning && (
        <ProvisionModal
          pending={provisioning}
          clients={clients}
          onClose={(saved) => {
            setProvisioning(null);
            if (saved) {
              void load();
              void loadPending();
            }
          }}
        />
      )}

      {showAdd && (
        <CreateUserModal
          clients={clients}
          onClose={(saved) => {
            setShowAdd(false);
            if (saved) void load();
          }}
        />
      )}
      {editing && (
        <EditUserModal
          user={editing}
          clients={clients}
          onClose={(saved) => {
            setEditing(null);
            if (saved) void load();
          }}
        />
      )}
    </>
  );
}

function CreateUserModal({
  clients,
  onClose,
}: {
  clients: Client[];
  onClose: (saved: boolean) => void;
}) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [username, setUsername] = useState("");
  const [role, setRole] = useState<Role>("developer");
  const [clientId, setClientId] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (role === "client" && !clientId) {
      setError("Linked client is required for client role.");
      return;
    }
    if (password.length < 8) {
      setError("Password must be at least 8 characters.");
      return;
    }
    setBusy(true);
    const { data: sessionData } = await supabase.auth.getSession();
    const token = sessionData.session?.access_token;
    const url = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/admin-create-user`;
    const res = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        email,
        password,
        display_name: displayName,
        username: username || null,
        role,
        client_id: role === "client" ? clientId : null,
      }),
    });
    setBusy(false);
    if (!res.ok) {
      let msg = `Failed (${res.status})`;
      try {
        const body = await res.json();
        if (body?.error) msg = body.error;
      } catch {
        /* ignore */
      }
      setError(msg);
      return;
    }
    onClose(true);
  }

  return (
    <div className="modal-backdrop" onClick={() => onClose(false)}>
      <form className="modal" onClick={(e) => e.stopPropagation()} onSubmit={submit}>
        <h2>Add user</h2>
        <label>
          <span>Display name</span>
          <input value={displayName} onChange={(e) => setDisplayName(e.target.value)} required />
        </label>
        <label>
          <span>Email</span>
          <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
        </label>
        <label>
          <span>Temporary password (≥ 8 chars)</span>
          <input type="text" value={password} onChange={(e) => setPassword(e.target.value)} required minLength={8} />
        </label>
        <label>
          <span>Username (optional)</span>
          <input value={username} onChange={(e) => setUsername(e.target.value)} />
        </label>
        <label>
          <span>Role</span>
          <select value={role} onChange={(e) => setRole(e.target.value as Role)}>
            <option value="developer">developer</option>
            <option value="admin">admin</option>
            <option value="client">client</option>
          </select>
        </label>
        {role === "client" && (
          <label>
            <span>Linked client</span>
            <select value={clientId} onChange={(e) => setClientId(e.target.value)} required>
              <option value="">Select…</option>
              {clients.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </label>
        )}
        {error && <div className="error">{error}</div>}
        <div className="modal-actions">
          <button type="button" onClick={() => onClose(false)} disabled={busy}>Cancel</button>
          <button type="submit" disabled={busy}>{busy ? "Creating…" : "Create user"}</button>
        </div>
      </form>
    </div>
  );
}

function EditUserModal({
  user,
  clients,
  onClose,
}: {
  user: User;
  clients: Client[];
  onClose: (saved: boolean) => void;
}) {
  const [displayName, setDisplayName] = useState(user.display_name);
  const [username, setUsername] = useState(user.username ?? "");
  const [role, setRole] = useState<Role>(user.role as Role);
  const [clientId, setClientId] = useState(user.client_id ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (role === "client" && !clientId) {
      setError("Linked client is required for client role.");
      return;
    }
    setBusy(true);
    setError(null);
    const { error: e2 } = await supabase
      .from("users")
      .update({
        display_name: displayName,
        username: username || null,
        role,
        client_id: role === "client" ? clientId : null,
      })
      .eq("id", user.id);
    setBusy(false);
    if (e2) {
      setError(e2.message);
      return;
    }
    onClose(true);
  }

  return (
    <div className="modal-backdrop" onClick={() => onClose(false)}>
      <form className="modal" onClick={(e) => e.stopPropagation()} onSubmit={submit}>
        <h2>Edit user</h2>
        <p className="muted small">{user.email}</p>
        <label>
          <span>Display name</span>
          <input value={displayName} onChange={(e) => setDisplayName(e.target.value)} required />
        </label>
        <label>
          <span>Username</span>
          <input value={username} onChange={(e) => setUsername(e.target.value)} />
        </label>
        <label>
          <span>Role</span>
          <select value={role} onChange={(e) => setRole(e.target.value as Role)}>
            <option value="developer">developer</option>
            <option value="admin">admin</option>
            <option value="client">client</option>
          </select>
        </label>
        {role === "client" && (
          <label>
            <span>Linked client</span>
            <select value={clientId} onChange={(e) => setClientId(e.target.value)} required>
              <option value="">Select…</option>
              {clients.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </label>
        )}
        {error && <div className="error">{error}</div>}
        <div className="modal-actions">
          <button type="button" onClick={() => onClose(false)} disabled={busy}>Cancel</button>
          <button type="submit" disabled={busy}>{busy ? "Saving…" : "Save"}</button>
        </div>
      </form>
    </div>
  );
}

function ProvisionModal({
  pending,
  clients,
  onClose,
}: {
  pending: PendingUser;
  clients: Client[];
  onClose: (saved: boolean) => void;
}) {
  const [displayName, setDisplayName] = useState(pending.email?.split("@")[0] ?? "");
  const [username, setUsername] = useState("");
  const [role, setRole] = useState<Role>("developer");
  const [clientId, setClientId] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (role === "client" && !clientId) {
      setError("Linked client is required for client role.");
      return;
    }
    setBusy(true);
    const { data: sessionData } = await supabase.auth.getSession();
    const token = sessionData.session?.access_token;
    const url = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/provision-user-profile`;
    const res = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        user_id: pending.id,
        display_name: displayName,
        username: username || null,
        role,
        client_id: role === "client" ? clientId : null,
      }),
    });
    setBusy(false);
    if (!res.ok) {
      let msg = `Failed (${res.status})`;
      try { const body = await res.json(); if (body?.error) msg = body.error; } catch (_e) { /* ignore */ }
      setError(msg);
      return;
    }
    onClose(true);
  }

  return (
    <div className="modal-backdrop" onClick={() => onClose(false)}>
      <form className="modal" onClick={(e) => e.stopPropagation()} onSubmit={submit}>
        <h2>Provision user</h2>
        <p className="muted small" style={{ marginTop: -8 }}>
          Assigning a role to <strong>{pending.email}</strong>
        </p>
        <label>
          <span>Display name</span>
          <input value={displayName} onChange={(e) => setDisplayName(e.target.value)} required />
        </label>
        <label>
          <span>Username (optional)</span>
          <input value={username} onChange={(e) => setUsername(e.target.value)} />
        </label>
        <label>
          <span>Role</span>
          <select value={role} onChange={(e) => setRole(e.target.value as Role)}>
            <option value="developer">developer</option>
            <option value="admin">admin</option>
            <option value="client">client</option>
          </select>
        </label>
        {role === "client" && (
          <label>
            <span>Linked client</span>
            <select value={clientId} onChange={(e) => setClientId(e.target.value)} required>
              <option value="">Select…</option>
              {clients.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </label>
        )}
        {error && <div className="error">{error}</div>}
        <div className="modal-actions">
          <button type="button" onClick={() => onClose(false)} disabled={busy}>Cancel</button>
          <button type="submit" className="primary" disabled={busy}>
            <span className="icon sm">check</span>
            {busy ? "Provisioning…" : "Provision"}
          </button>
        </div>
      </form>
    </div>
  );
}
