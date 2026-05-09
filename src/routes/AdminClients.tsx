import { useCallback, useEffect, useState } from "react";
import { supabase } from "../lib/supabase";
import { useToast } from "../lib/toast";
import type { Database } from "../lib/database.types";

type Client = Database["public"]["Tables"]["clients"]["Row"];

export function AdminClients() {
  const toast = useToast();
  const [clients, setClients] = useState<Client[]>([]);
  const [editing, setEditing] = useState<Client | null>(null);
  const [showAdd, setShowAdd] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const { data, error: e } = await supabase
      .from("clients")
      .select("*")
      .order("name");
    if (e) setError(e.message);
    setClients(data ?? []);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function deactivate(c: Client) {
    if (!window.confirm(`Deactivate ${c.name}? Active timers for this client will be force-stopped.`)) return;
    const { data, error: e } = await supabase.rpc("admin_deactivate_client", {
      p_client_id: c.id,
    });
    if (e) {
      toast.show(e.message, "error");
      return;
    }
    toast.show(`Deactivated ${c.name}. ${data ?? 0} session(s) force-stopped.`, "success");
    await load();
  }

  async function activate(c: Client) {
    const { error: e } = await supabase
      .from("clients")
      .update({ is_active: true })
      .eq("id", c.id);
    if (e) {
      toast.show(e.message, "error");
      return;
    }
    toast.show(`Activated ${c.name}.`, "success");
    await load();
  }

  return (
    <>
      <header className="topbar">
        <h1>Clients</h1>
        <button type="button" className="primary" onClick={() => setShowAdd(true)}>
          <span className="icon sm">add</span>Add client
        </button>
      </header>
      {error && <div className="error">{error}</div>}
      {clients.length === 0 ? (
        <div className="empty">No clients yet. Add one to get started.</div>
      ) : (
        <table className="log-table">
          <thead>
            <tr>
              <th>Name</th>
              <th>Code</th>
              <th>Status</th>
              <th>Action</th>
            </tr>
          </thead>
          <tbody>
            {clients.map((c) => (
              <tr key={c.id}>
                <td>{c.name}</td>
                <td className="mono">{c.code}</td>
                <td>{c.is_active ? "Active" : "Inactive"}</td>
                <td className="row-actions">
                  <button type="button" onClick={() => setEditing(c)}>Edit</button>
                  {c.is_active ? (
                    <button type="button" className="danger" onClick={() => void deactivate(c)}>Deactivate</button>
                  ) : (
                    <button type="button" onClick={() => void activate(c)}>Activate</button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {showAdd && (
        <ClientForm
          onClose={(saved) => {
            setShowAdd(false);
            if (saved) void load();
          }}
        />
      )}
      {editing && (
        <ClientForm
          existing={editing}
          onClose={(saved) => {
            setEditing(null);
            if (saved) void load();
          }}
        />
      )}
    </>
  );
}

function ClientForm({
  existing,
  onClose,
}: {
  existing?: Client;
  onClose: (saved: boolean) => void;
}) {
  const [name, setName] = useState(existing?.name ?? "");
  const [code, setCode] = useState(existing?.code ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    if (existing) {
      const { error: e2 } = await supabase
        .from("clients")
        .update({ name: name.trim(), code: code.trim() })
        .eq("id", existing.id);
      setBusy(false);
      if (e2) {
        setError(e2.message);
        return;
      }
    } else {
      const { error: e2 } = await supabase
        .from("clients")
        .insert({ name: name.trim(), code: code.trim() });
      setBusy(false);
      if (e2) {
        setError(e2.message);
        return;
      }
    }
    onClose(true);
  }

  return (
    <div className="modal-backdrop" onClick={() => onClose(false)}>
      <form className="modal" onClick={(e) => e.stopPropagation()} onSubmit={submit}>
        <h2>{existing ? "Edit client" : "Add client"}</h2>
        <label>
          <span>Name</span>
          <input value={name} onChange={(e) => setName(e.target.value)} required />
        </label>
        <label>
          <span>Code (unique short identifier)</span>
          <input value={code} onChange={(e) => setCode(e.target.value)} required />
        </label>
        {error && <div className="error">{error}</div>}
        <div className="modal-actions">
          <button type="button" onClick={() => onClose(false)} disabled={busy}>Cancel</button>
          <button type="submit" disabled={busy}>{busy ? "Saving…" : "Save"}</button>
        </div>
      </form>
    </div>
  );
}
