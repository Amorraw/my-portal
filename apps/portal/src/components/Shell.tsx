import { useEffect, useState, type FormEvent } from "react";
import { NavLink, Outlet, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { LogOut, Moon, Search, Settings, SunMedium, Wallet } from "lucide-react";
import { SPACES } from "@my-portal/core";
import { displayName, useAuth } from "../lib/auth";
import { spacePath } from "../lib/search";
import { SpaceIcon } from "./Icon";

type Theme = "light" | "dark";
const initialTheme = (): Theme =>
  (localStorage.getItem("portal:theme") as Theme) ||
  (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");

export function Shell() {
  const [theme, setTheme] = useState<Theme>(initialTheme);
  const [params] = useSearchParams();
  const loc = useLocation();
  const [q, setQ] = useState(loc.pathname === "/search" ? params.get("q") || "" : "");
  const navigate = useNavigate();
  const { state: auth, signOut } = useAuth();

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem("portal:theme", theme);
  }, [theme]);

  // "/" focuses search from anywhere, unless you are typing.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (e.key === "/" && !/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) && !t.isContentEditable) {
        e.preventDefault();
        document.getElementById("portal-search")?.focus();
      }
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, []);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (q.trim()) navigate(`/search?q=${encodeURIComponent(q.trim())}`);
  };

  return (
    <div className="shell">
      <aside className="sidebar" aria-label="Spaces">
        <div className="brand">
          <span className="brand-mark" aria-hidden="true">◎</span>
          <span>My Portal</span>
        </div>
        <nav className="nav">
          {SPACES.map(s => (
            <div key={s.id}>
              <NavLink to={spacePath(s.id)} end={s.id === "home" || s.id === "lifestyle"}
                className={({ isActive }) => "nav-item" + (isActive ? " active" : "")}
                style={{ ["--space" as string]: s.accent }}>
                <SpaceIcon name={s.icon} size={18} />
                <span>{s.title}</span>
              </NavLink>
              {s.id === "lifestyle" && (
                <NavLink to="/lifestyle/finance" className={({ isActive }) => "nav-item sub" + (isActive ? " active" : "")}
                  style={{ ["--space" as string]: s.accent }}>
                  <Wallet size={16} aria-hidden="true" />
                  <span>Personal Finance</span>
                </NavLink>
              )}
            </div>
          ))}
        </nav>
        <div className="nav-foot">
          <NavLink to="/settings" className={({ isActive }) => "nav-item" + (isActive ? " active" : "")}>
            <Settings size={18} aria-hidden="true" /><span>Sources & settings</span>
          </NavLink>
        </div>
      </aside>
      <div className="main">
        <header className="topbar">
          <form className="search" role="search" onSubmit={submit}>
            <Search size={16} aria-hidden="true" />
            <input id="portal-search" type="search" placeholder="Search spaces, projects, ideas…  ( / )"
              value={q} onChange={e => setQ(e.target.value)} aria-label="Search My Portal" />
          </form>
          {__PORTAL_PROFILE__ === "public" && (
            <span className="profile-badge" title="Started with npm run dev:public. Sample data only; changes are discarded on the next start.">
              Public preview
            </span>
          )}
          {auth.status === "signed-in" && auth.config.localDemo && (
            <span className="account-chip" title="Local demo: signed in automatically, generated demo data only">Demo account</span>
          )}
          {auth.status === "signed-in" && !auth.config.localDemo && (
            <>
              <span className="account-chip" title={auth.user.email}>{displayName(auth.user)}</span>
              <button className="icon-btn" onClick={() => void signOut()} aria-label="Sign out" title="Sign out"><LogOut size={18} /></button>
            </>
          )}
          {auth.status === "offline" && (
            <span className="account-chip muted" title="Start it with npm run dev">Account service offline</span>
          )}
          <button className="icon-btn" onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
            aria-label={theme === "dark" ? "Switch to light theme" : "Switch to dark theme"} title="Theme">
            {theme === "dark" ? <SunMedium size={18} /> : <Moon size={18} />}
          </button>
        </header>
        <main className="content">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
