import { useAuth } from "../lib/auth";

export function InactivePage() {
  const { signOut } = useAuth();
  return (
    <div className="auth-shell">
      <div className="auth-card">
        <div className="auth-brand">
          <div className="logo" style={{ background: "var(--error)" }}>
            <span className="icon">block</span>
          </div>
          <h1>Account inactive</h1>
          <p>Your account has been deactivated. Please contact admin.</p>
        </div>
        <button type="button" onClick={() => void signOut()} style={{ width: "100%", justifyContent: "center" }}>
          Sign out
        </button>
      </div>
    </div>
  );
}
