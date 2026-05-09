import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth, homeForRole } from "../lib/auth";

export function LoginPage() {
  const { signIn, session, profile, loading } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    console.log("[login] effect", { loading, hasSession: !!session, profile });
    if (loading) return;
    if (session && profile) {
      if (!profile.is_active) {
        navigate("/inactive", { replace: true });
      } else {
        navigate(homeForRole(profile.role), { replace: true });
      }
    }
  }, [loading, session, profile, navigate]);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await signIn(email, password);
      console.log("[login] signIn resolved");
    } catch (err) {
      console.error("[login] signIn failed", err);
      setError(err instanceof Error ? err.message : "Sign-in failed");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="auth-shell">
      <form className="auth-card" onSubmit={onSubmit}>
        <div className="auth-brand">
          <div className="logo">
            <span className="icon fill">schedule</span>
          </div>
          <h1>TimeLog</h1>
          <p>Internal time tracking portal</p>
        </div>

        <label>
          <span>Email address</span>
          <div className="input-icon">
            <span className="icon">mail</span>
            <input
              type="email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="name@company.com"
              required
            />
          </div>
        </label>

        <label>
          <span>Password</span>
          <div className="input-icon">
            <span className="icon">lock</span>
            <input
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              required
            />
          </div>
        </label>

        {error && <div className="error">{error}</div>}

        <button type="submit" disabled={submitting} style={{ width: "100%", justifyContent: "center", padding: "12px 16px" }}>
          {submitting ? "Signing in…" : "Sign in"}
        </button>

        <div className="auth-foot">
          <span className="info-chip">
            <span className="icon">info</span>
            Authorized access only — contact your admin for credentials.
          </span>
        </div>
      </form>
    </div>
  );
}
