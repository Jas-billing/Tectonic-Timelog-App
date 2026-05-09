import { useState } from "react";
import { useAuth } from "../lib/auth";
import { ChangePasswordModal } from "../components/ChangePasswordModal";

export function PendingPage() {
  const { signOut, session } = useAuth();
  const [changingPw, setChangingPw] = useState(false);
  return (
    <div className="auth-shell">
      <div className="auth-card">
        <div className="auth-brand">
          <div className="logo" style={{ background: "var(--secondary)" }}>
            <span className="icon">hourglass_top</span>
          </div>
          <h1>Pending approval</h1>
          <p>
            Your account <strong>{session?.user.email}</strong> is awaiting an admin to assign your role.
            You'll be able to sign in normally once that's done.
          </p>
        </div>
        <div className="info-chip" style={{ marginBottom: 16 }}>
          <span className="icon">info</span>
          You can set a password now so you don't need a fresh magic link every time.
        </div>
        <button type="button" className="primary" onClick={() => setChangingPw(true)} style={{ width: "100%", justifyContent: "center", marginBottom: 8 }}>
          <span className="icon sm">key</span>
          Set a password
        </button>
        <button type="button" onClick={() => void signOut()} style={{ width: "100%", justifyContent: "center" }}>
          Sign out
        </button>
      </div>
      {changingPw && <ChangePasswordModal onClose={() => setChangingPw(false)} />}
    </div>
  );
}
