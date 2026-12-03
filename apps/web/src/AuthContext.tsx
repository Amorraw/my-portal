// Provides session-based auth state (user, login, register, logout) to the app
import { createContext, useContext, useState, useEffect } from "react";
import type { ReactNode } from "react";
import { api } from "./api";
import type { User } from "./types";

interface AuthContextType {
  user: User | null;
  loading: boolean;
  /** The local demo (`npm run dev`): signed in automatically, demo data only. */
  localDemo: boolean;
  /** Whether new accounts can be created (off in the local demo). */
  signUpEnabled: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (email: string, password: string, firstName?: string, lastName?: string) => Promise<void>;
  logout: () => Promise<void>;
  updateProfile: (fields: { firstName?: string; lastName?: string; province?: string }) => Promise<User>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

// Fetches current session on mount and exposes auth actions to children
export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [config, setConfig] = useState({ localDemo: false, signUp: true });

  useEffect(() => {
    checkAuth();
  }, []);

  const checkAuth = async () => {
    // What this server offers. An older server without /auth/config is a normal one.
    const cfg = await api("/auth/config").catch(() => ({ localDemo: false, signUp: true }));
    setConfig(cfg);
    try {
      const data = await api("/auth/me");
      setUser(data.user);
    } catch (err: any) {
      // 401 is expected when not logged in - don't treat as error
      if (err.status !== 401) {
        console.error("Auth check error:", err);
      }
      setUser(null);
      // The local demo signs this computer in by itself. The session is shared
      // with My Portal, so signing in once covers every part of it.
      if (err.status === 401 && cfg.localDemo) {
        try { setUser((await api("/auth/local-session", { method: "POST" })).user); }
        catch (e) { console.error("Local demo sign-in failed:", e); }
      }
    } finally {
      setLoading(false);
    }
  };

  const login = async (email: string, password: string) => {
    const data = await api("/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password })
    });
    setUser(data.user);
  };

  const register = async (email: string, password: string, firstName?: string, lastName?: string) => {
    const data = await api("/auth/register", {
      method: "POST",
      body: JSON.stringify({ email, password, firstName, lastName })
    });
    // Session is already established by the server via req.login()
    setUser(data.user);
  };

  const logout = async () => {
    await api("/auth/logout", { method: "POST" });
    setUser(null);
  };

  const updateProfile = async (fields: { firstName?: string; lastName?: string; province?: string }) => {
    const data = await api("/auth/profile", {
      method: "PUT",
      body: JSON.stringify(fields),
    });
    setUser(data.user);
    return data.user as User;
  };

  return (
    <AuthContext.Provider value={{ user, loading, localDemo: config.localDemo, signUpEnabled: config.signUp, login, register, logout, updateProfile }}>
      {children}
    </AuthContext.Provider>
  );
}

// Throws if called outside AuthProvider to catch wiring mistakes early
export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used within AuthProvider");
  }
  return context;
}
