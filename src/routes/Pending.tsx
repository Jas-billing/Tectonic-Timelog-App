import { useAuth } from "../lib/auth";

export function PendingPage() {
  const { signOut, session } = useAuth();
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
        <button type="button" onClick={() => void signOut()} style={{ width: "100%", justifyContent: "center" }}>
          Sign out
        </button>
      </div>
    </div>
  );
}
