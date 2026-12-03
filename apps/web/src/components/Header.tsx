// App-wide header: search trigger, theme toggle, notifications badge, and user menu
import { useState, useEffect } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../AuthContext";
import { useTheme } from "../contexts/ThemeContext";
import { ACCOUNT_MENU_ITEMS } from "../nav/stages";
import NavIcon from "./NavIcon";
import Icon from "./Icon";
import { api } from "../api";
import "../styles/Header.css";

const DEMO_PROFILE_TITLES = [
  "The Overwhelmed Graduate",
  "The Over-Leveraged",
  "The Single Parent",
  "The Young Professional",
  "The Average Canadian",
  "The Comfortable Professional",
  "The Power Saver (DINK)",
  "The Business Owner",
  "The Pre-Retiree",
  "The High Net Worth Executive",
];

interface HeaderProps {
  onSearchOpen?: () => void;
  onMenuToggle?: () => void;
}

// Renders top bar with branding, search, dark-mode toggle, and profile dropdown
export default function Header({ onSearchOpen, onMenuToggle }: HeaderProps) {
  const { user, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [showDropdown, setShowDropdown] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [demoAction, setDemoAction] = useState<string | null>(null);

  const hasDemoProfile = !!(user?.demoProfileIndex);
  const demoTitle = hasDemoProfile
    ? DEMO_PROFILE_TITLES[(user!.demoProfileIndex as number) - 1]
    : null;

  async function handleDemoAction(action: "regenerate" | "reset" | "clear") {
    const msgs: Record<string, string> = {
      regenerate: "Generate a completely new random dataset for this profile? Your current data will be replaced.",
      reset:      "Restore data to your last Regenerated state? Any edits you've made since then will be undone.",
      clear:      "Delete ALL data and unlink this profile? This cannot be undone.",
    };
    if (!window.confirm(msgs[action])) return;
    setDemoAction(action);
    try {
      await api(`/demo/${action}`, { method: "POST" });
      window.location.reload();
    } catch (err: any) {
      alert(err.message ?? "Something went wrong.");
      setDemoAction(null);
    }
  }

  // Unread notification count: polled every 5 minutes as a fallback (new
  // alerts can appear on their own, e.g. from the scheduled alert engine),
  // and refreshed straight away whenever the Notifications page reads,
  // dismisses or refreshes anything (it fires "notifications:changed") --
  // otherwise the badge here just sat there, unread, until the next poll,
  // since Header stays mounted across route changes and never re-ran this on
  // its own.
  useEffect(() => {
    const fetchUnread = async () => {
      try {
        const res = await fetch("/api/notifications?unread=true", { credentials: "include" });
        if (res.ok) {
          const data = await res.json();
          setUnreadCount(data.unreadCount ?? 0);
        }
      } catch { /* silently ignore */ }
    };
    fetchUnread();
    const interval = setInterval(fetchUnread, 5 * 60 * 1000);
    window.addEventListener("notifications:changed", fetchUnread);
    return () => {
      clearInterval(interval);
      window.removeEventListener("notifications:changed", fetchUnread);
    };
  }, []);

  const handleLogout = async () => {
    if (window.confirm("Are you sure you want to logout?")) {
      setIsLoggingOut(true);
      setShowDropdown(false);
      try {
        await logout();
        // A hard reload, not a client-side navigate(). Logging out flips
        // `user` to null, which unmounts this whole authenticated shell (the
        // signed-out route set below doesn't recognize whatever page you
        // were on) — that re-render and a client-side navigate("/") were
        // racing, and the signed-out set's own catch-all redirect to
        // "/login" usually won, landing there instead of the landing page
        // from every page except the dashboard. Reloading the browser to
        // "/" sidesteps that race entirely, and leaves no stale state (from
        // Settings, a report, demo data, ...) behind for whoever logs in
        // next in this tab.
        window.location.replace("/");
      } catch (err) {
        console.error("Logout error:", err);
        alert("Logout failed. Please try again.");
        setIsLoggingOut(false);
        setShowDropdown(false);
      }
    }
  };

  return (
    <header className="header">
      <div className="header-content">

        {/* Left — title + mobile hamburger */}
        <div className="header-left">
          <button
            className="hamburger-btn"
            onClick={onMenuToggle}
            aria-label="Toggle menu"
          >
            <Icon name="Menu" size={22} />
          </button>
          <span className="header-title">Your Personal Finance Web App</span>
        </div>

        {/* Centre — search */}
        <button
          className="header-search-btn"
          onClick={onSearchOpen}
          title="Search (Ctrl+K)"
        >
          <Icon name="Search" size={15} />
          <span className="header-search-label">Search pages…</span>
          <kbd className="header-search-kbd">⌘K</kbd>
        </button>

        {/* Right — dark mode, notifications, profile */}
        <div className="header-actions">
          {/* Admins get a way back to the admin portal (contact inbox + users);
              the portal's own bar has the matching "Back to app" link. */}
          {user?.role === "admin" && (
            <Link
              to="/admin"
              title="Back to the admin portal"
              className="header-icon-btn header-admin-link"
            >
              <Icon name="ShieldCheck" size={16} />
              <span className="header-admin-label">Admin portal</span>
            </Link>
          )}

          <button
            className="header-icon-btn"
            onClick={toggleTheme}
            title={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
          >
            <Icon name={theme === "dark" ? "Sun" : "Moon"} size={18} />
          </button>

          <Link
            to="/notifications"
            title="Notifications"
            className="header-icon-btn header-notif"
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
              <path d="M13.73 21a2 2 0 0 1-3.46 0" />
            </svg>
            {unreadCount > 0 && (
              <span className="notif-badge">
                {unreadCount > 99 ? "99+" : unreadCount}
              </span>
            )}
          </Link>

          <div className="user-dropdown">
            <button
              className="user-menu-btn"
              onClick={() => setShowDropdown(!showDropdown)}
              title={user?.email}
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
                <circle cx="12" cy="7" r="4" />
              </svg>
              <span className="user-email-label">{user?.email}</span>
            </button>
            {showDropdown && (
              <div className="dropdown-menu">
                <div className="dropdown-item email">{user?.email}</div>
                <hr />
                {/* Settings, alerts and demo data are not stages of getting your
                    finances in order, so they left the sidebar for the menu
                    users already open looking for them. */}
                {ACCOUNT_MENU_ITEMS.map(({ to, label, icon }) => (
                  <Link
                    key={to}
                    to={to}
                    className="dropdown-item"
                    onClick={() => setShowDropdown(false)}
                  >
                    <span aria-hidden="true" style={{ marginRight: 8, display: "inline-flex", verticalAlign: "middle" }}><NavIcon name={icon} size={14} /></span>
                    {label}
                  </Link>
                ))}
                <hr />
                <button className="dropdown-item logout-btn" onClick={handleLogout} disabled={isLoggingOut}>
                  {isLoggingOut ? "Logging out..." : "Logout"}
                </button>
              </div>
            )}
          </div>
        </div>

      </div>

      {/* Demo profile bar — full-width dark navy strip at the bottom of the header */}
      {hasDemoProfile && (
        <div style={{
          background: "var(--demo-banner-bg)",
          display: "flex",
          alignItems: "center",
          gap: 10,
          padding: "5px 1.25rem",
          flexWrap: "wrap",
          fontSize: "12px",
          fontWeight: 600,
          color: "#fff",
        }}>
          <span style={{
            background: "#fff",
            color: "#0f172a",
            borderRadius: 4,
            padding: "1px 7px",
            fontSize: "11px",
            fontWeight: 800,
            letterSpacing: "0.05em",
            flexShrink: 0,
          }}>
            DEMO ONLY
          </span>
          <span style={{ flexShrink: 0, opacity: 0.9 }}>{demoTitle}</span>
          <div style={{ flex: 1 }} />
          {(["regenerate", "reset", "clear"] as const).map(action => (
            <button
              key={action}
              disabled={!!demoAction}
              onClick={() => handleDemoAction(action)}
              style={{
                padding: "3px 11px",
                borderRadius: 5,
                border: "1.5px solid rgba(255,255,255,0.7)",
                background: demoAction === action ? "rgba(255,255,255,0.3)" : "transparent",
                color: "#fff",
                cursor: demoAction ? "not-allowed" : "pointer",
                fontWeight: 700,
                fontSize: "11px",
                whiteSpace: "nowrap",
                opacity: demoAction && demoAction !== action ? 0.5 : 1,
              }}
            >
              {demoAction === action
                ? "Working…"
                : action === "regenerate" ? "Regenerate"
                : action === "reset"      ? "Reset Data"
                : "Clear Data"}
            </button>
          ))}
          <Link
            to="/demo-profiles"
            style={{ color: "rgba(255,255,255,0.8)", fontSize: "11px", marginLeft: 4, textDecoration: "underline" }}
          >
            Switch Profile
          </Link>
        </div>
      )}

    </header>
  );
}
