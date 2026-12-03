// Header + footer shell for every public (signed-out-reachable) page: the
// landing page, About, Contact, Privacy and Terms. Deliberately separate from
// the authenticated app's sidebar Layout in App.tsx — a marketing/info site
// has nothing to do with the financial order-of-operations sidebar.
import type { ReactNode } from "react";
import { Link, useLocation } from "react-router-dom";
import { useAuth } from "../../AuthContext";
import { useTheme } from "../../contexts/ThemeContext";
import Icon from "../../components/Icon";
import "./PublicLayout.css";

export default function PublicLayout({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const location = useLocation();

  // A router <Link to="/"> is a no-op when you're already on "/" — nothing
  // re-mounts, so the landing page's carousel (if "See how it works" opened
  // it) would just sit there. Clicking the brand name is supposed to behave
  // like a fresh visit to the landing page, so from "/" itself this reloads
  // the page instead, which resets it to exactly its first-load state. From
  // any other public page, the normal fast client-side navigation is enough,
  // since Landing then mounts brand new anyway.
  const handleBrandClick = (e: React.MouseEvent) => {
    if (location.pathname === "/") {
      e.preventDefault();
      window.location.reload();
    }
  };

  return (
    <div className="public-site">
      <header className="public-header">
        <div className="public-header-inner">
          <Link to="/" className="public-brand" onClick={handleBrandClick}>My Personal Finance Web App</Link>
          <nav className="public-nav">
            <Link to="/about">About</Link>
            <Link to="/contact">Contact</Link>
          </nav>
          <div className="public-header-actions">
            <button
              className="public-theme-toggle"
              onClick={toggleTheme}
              title={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
              aria-label="Toggle colour theme"
            >
              <Icon name={theme === "dark" ? "Sun" : "Moon"} size={16} />
            </button>
            {user ? (
              <Link to="/" className="public-cta">Go to dashboard</Link>
            ) : (
              <>
                <Link to="/login" className="public-login-link">Log in</Link>
                <Link to="/login?mode=register" className="public-cta">Sign up</Link>
              </>
            )}
          </div>
        </div>
      </header>

      <main className="public-main">{children}</main>

      <footer className="public-footer">
        <div className="public-footer-inner">
          <span>&copy; {new Date().getFullYear()} My Personal Finance Web App</span>
          <nav className="public-footer-nav">
            <Link to="/about">About</Link>
            <Link to="/contact">Contact</Link>
            <Link to="/privacy">Privacy</Link>
            <Link to="/terms">Terms</Link>
          </nav>
        </div>
      </footer>
    </div>
  );
}
