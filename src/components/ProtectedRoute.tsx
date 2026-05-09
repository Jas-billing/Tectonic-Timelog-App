import { Navigate, useLocation } from "react-router-dom";
import type { ReactNode } from "react";
import { useAuth, homeForRole } from "../lib/auth";
import type { Role } from "../lib/auth";

export function ProtectedRoute({
  allow,
  children,
}: {
  allow: Role[];
  children: ReactNode;
}) {
  const { loading, session, profile } = useAuth();
  const location = useLocation();

  if (loading) return <div className="page-loading">Loading…</div>;
  if (!session) return <Navigate to="/login" replace state={{ from: location }} />;
  // Signed in but no public.users row yet → waiting for admin to assign a role.
  if (!profile) return <Navigate to="/pending" replace />;
  if (!profile.is_active) return <Navigate to="/inactive" replace />;
  if (!allow.includes(profile.role)) {
    return <Navigate to={homeForRole(profile.role)} replace />;
  }
  return <>{children}</>;
}
