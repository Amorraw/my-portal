// Shapes returned by the /api/admin endpoints, shared by the admin pages.

export type UserStatus = "active" | "disabled" | "locked";

export interface AdminUser {
  _id: string;
  email: string;
  firstName?: string;
  lastName?: string;
  role: "user" | "admin";
  /** Derived by the server: disabled beats locked beats active. */
  status: UserStatus;
  createdAt: string;
  lastLoginAt?: string | null;
  lockedUntil?: string | null;
  demoProfileIndex?: number | null;
}

export interface ContactMessage {
  _id: string;
  name: string;
  email: string;
  message: string;
  /** Optional subject the visitor typed; absent on older messages and blanks. */
  title?: string;
  status: "new" | "read" | "replied";
  createdAt: string;
}
