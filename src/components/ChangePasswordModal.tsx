import { useState } from "react";
import { supabase } from "../lib/supabase";

export function ChangePasswordModal({
  onClose,
}: {
  onClose: (changed: boolean) => void;
}) {
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (password.length < 8) {
      setError("Password must be at least 8 characters.");
      return;
    }
    if (password !== confirm) {
      setError("Passwords don't match.");
      return;
    }
    setBusy(true);
    const { error: e2 } = await supabase.auth.updateUser({ password });
    setBusy(false);
    if (e2) {
      setError(e2.message);
      return;
    }
    setDone(true);
  }

  return (
    <div className="modal-backdrop" onClick={() => onClose(done)}>
      <form className="modal" onClick={(e) => e.stopPropagation()} onSubmit={submit}>
        <h2>{done ? "Password updated" : "Set / change password"}</h2>
        {done ? (
          <>
            <p className="muted small" style={{ textTransform: "none", letterSpacing: 0 }}>
              You can now sign in with email + password as well as via magic link.
            </p>
            <div className="modal-actions">
              <button type="button" className="primary" onClick={() => onClose(true)}>Done</button>
            </div>
          </>
        ) : (
          <>
            <p className="muted small" style={{ marginTop: -8, textTransform: "none", letterSpacing: 0 }}>
              Pick a password (≥ 8 characters). You'll keep magic-link sign-in as a fallback either way.
            </p>
            <label>
              <span>New password</span>
              <input
                type="password"
                autoComplete="new-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                minLength={8}
                required
              />
            </label>
            <label>
              <span>Confirm password</span>
              <input
                type="password"
                autoComplete="new-password"
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
                minLength={8}
                required
              />
            </label>
            {error && <div className="error">{error}</div>}
            <div className="modal-actions">
              <button type="button" onClick={() => onClose(false)} disabled={busy}>Cancel</button>
              <button type="submit" className="primary" disabled={busy}>
                <span className="icon sm">key</span>
                {busy ? "Saving…" : "Save password"}
              </button>
            </div>
          </>
        )}
      </form>
    </div>
  );
}
