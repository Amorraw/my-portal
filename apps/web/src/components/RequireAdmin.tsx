// Route guard for the /admin area. Used inside App.tsx's authenticated branch,
// so `user` is already known to be signed in here — this only checks the role.
// A non-admin is sent to the dashboard rather than shown a 403 page: the admin
// area isn't something a regular user needs to know exists.
import { Navigate } from "react-router-dom";
import type { ReactNode } from "react";
import type { User } from "../types";

export default function RequireAdmin({ user, children }: { user: User | null; children: ReactNode }) {
  if (user?.role !== "admin") return <Navigate to="/" replace />;
  return <>{children}</>;
}
