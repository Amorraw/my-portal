// Minimal shell for the /admin area: a simple top bar with two tabs, no
// financial-order-of-operations sidebar — admin is a different surface from
// the personal-finance app, so it gets its own, much smaller, chrome.
import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import { Link, useLocation } from "react-router-dom";
import { api } from "../../api";
import "./AdminLayout.css";

export default function AdminLayout({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  const [unread, setUnread] = useState(0);

  // Unread contact messages, shown as a badge on the inbox tab. Refreshed when
  // you move between admin pages, and straight away when the inbox changes a
  // message (it fires "admin:summary-changed").
  useEffect(() => {
    let cancelled = false;
    const load = () => {
      api("/admin/summary")
        .then((s: { newMessages?: number }) => { if (!cancelled) setUnread(s.newMessages ?? 0); })
        .catch(() => { /* the badge is a convenience; never break the page over it */ });
    };
    load();
    window.addEventListener("admin:summary-changed", load);
    return () => { cancelled = true; window.removeEventListener("admin:summary-changed", load); };
  }, [pathname]);

  return (
    <div className="admin-shell">
      <header className="admin-bar">
        <span className="admin-bar-title">Admin</span>
        <nav className="admin-bar-nav">
          <Link to="/admin" className={pathname === "/admin" ? "active" : ""}>
            Contact inbox
            {unread > 0 && (
              <span className="admin-badge" aria-label={`${unread} unread message${unread === 1 ? "" : "s"}`}>
                {unread > 99 ? "99+" : unread}
              </span>
            )}
          </Link>
          <Link to="/admin/users" className={pathname === "/admin/users" ? "active" : ""}>Users</Link>
        </nav>
        <Link to="/" className="admin-bar-exit">← Back to app</Link>
      </header>
      <main className="admin-content">{children}</main>
    </div>
  );
}
