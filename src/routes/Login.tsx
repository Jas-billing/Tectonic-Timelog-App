import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth, homeForRole } from "../lib/auth";
import { supabase } from "../lib/supabase";

type Mode = "password" | "magic-link";

export function LoginPage() {
  const { signIn, session, profile, loading } = useAuth();
  const navigate = useNavigate();
  const [mode, setMode] = useState<Mode>("password");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [magicLinkSent, setMagicLinkSent] = useState(false);

  // Surface ?error= / #error= params left behind by a failed magic-link click.
  useEffect(() => {
    const queryError = new URLSearchParams(window.location.search).get("error_description");
    const hashError = new URLSearchParams(window.location.hash.slice(1)).get("error_description");
    const msg = queryError ?? hashError;
    if (msg) {
      const decoded = decodeURIComponent(msg.replace(/\+/g, " "));
      setError(`${decoded}. Request a fresh magic link below.`);
      // Clear the broken URL so a refresh doesn't keep showing the error.
      window.history.replaceState({}, "", window.location.pathname);
    }
  }, []);

  useEffect(() => {
    if (loading) return;
    // Authenticated user with no profile → pending approval.
    if (session && !profile) {
      navigate("/pending", { replace: true });
      return;
    }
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
      if (mode === "password") {
        await signIn(email, password);
      } else {
        // Land on /login so supabase-js can consume the `?code=` query param
        // before any router redirect strips the URL.
        const redirectTo = `${window.location.origin}/login`;
        const { error: e2 } = await supabase.auth.signInWithOtp({
          email,
          options: { emailRedirectTo: redirectTo, shouldCreateUser: true },
        });
        if (e2) throw e2;
        setMagicLinkSent(true);
      }
    } catch (err) {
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

        <div className="seg-tabs">
          <button
            type="button"
            className={mode === "password" ? "active" : ""}
            onClick={() => { setMode("password"); setError(null); setMagicLinkSent(false); }}
          >
            Password
          </button>
          <button
            type="button"
            className={mode === "magic-link" ? "active" : ""}
            onClick={() => { setMode("magic-link"); setError(null); }}
          >
            Magic link
          </button>
        </div>

        {magicLinkSent ? (
          <div className="auth-empty">
            <span className="icon xl fill" style={{ color: "var(--secondary)" }}>mark_email_read</span>
            <h3 style={{ marginTop: 12 }}>Check your email</h3>
            <p className="muted small" style={{ textTransform: "none", letterSpacing: 0 }}>
              We sent a sign-in link to <strong>{email}</strong>. Click it to continue.
              First-time users will land on a "pending approval" page until an admin assigns them a role.
            </p>
            <button type="button" onClick={() => setMagicLinkSent(false)} style={{ marginTop: 12 }}>
              Use a different email
            </button>
          </div>
        ) : (
          <>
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

            {mode === "password" && (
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
            )}

            {error && <div className="error">{error}</div>}

            <button type="submit" disabled={submitting} style={{ width: "100%", justifyContent: "center", padding: "12px 16px" }}>
              {submitting
                ? mode === "password" ? "Signing in…" : "Sending link…"
                : mode === "password" ? "Sign in" : "Send magic link"}
            </button>

            {mode === "magic-link" && (
              <p className="muted small" style={{ textAlign: "center", marginTop: 12, textTransform: "none", letterSpacing: 0 }}>
                New here? Just enter your email — we'll send a link to sign in.
                Your account will wait for admin approval before you can access the app.
              </p>
            )}
          </>
        )}
      </form>
    </div>
  );
}
