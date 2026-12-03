// Middleware that blocks unauthenticated (or non-admin) requests
import { Request, Response, NextFunction } from "express";

// Gate route access on Passport's isAuthenticated check
export function requireLogin(req: Request, res: Response, next: NextFunction) {
   if (req.isAuthenticated && req.isAuthenticated()) {
    return next();
  }
  return res.status(401).json({ message: "Not authenticated" });
}

// Export as requireAuth as well for convenience
export const requireAuth = requireLogin;

/**
 * Gate route access on the "admin" role. Always chain after requireLogin
 * (`router.get("/x", requireLogin, requireAdmin, handler)`) — this only checks
 * the role on req.user, it does not check that req.user exists.
 */
export function requireAdmin(req: Request, res: Response, next: NextFunction) {
  const role = (req.user as any)?.role;
  if (role === "admin") return next();
  return res.status(403).json({ message: "Admin access required" });
}
