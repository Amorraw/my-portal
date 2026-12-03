// "Manage user" dialog for the admin Users list: role, suspension, unlock, and
// one-time password-reset links. Kept in a dialog (not inline buttons) so the
// table rows stay compact and the destructive actions get a deliberate click.
import { useEffect, useRef, useState } from "react";
import { api } from "../../api";
import type { AdminUser } from "./adminTypes";
import { STATUS_LABEL, displayName, formatLastLogin, isDemoEmail, minutesLeft } from "../../utils/adminUsers";

interface Props {
  user: AdminUser;
  /** True when this is the signed-in admin's own row: the server refuses self-changes. */
  isSelf: boolean;
  onClose: () => void;
  onChange: (updated: AdminUser) => void;
}

interface ResetLink {
  link: string;
  expiresAt: string;
}

export default function UserManageDialog({ user, isSelf, onClose, onChange }: Props) {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [resetLink, setResetLink] = useState<ResetLink | null>(null);
  const [copied, setCopied] = useState(false);
  const closeRef = useRef<HTMLButtonElement>(null);
  const linkRef = useRef<HTMLInputElement>(null);
  const isDemo = isDemoEmail(user.email);

  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  // Run one action; show its error inline instead of failing silently.
  const run = async (key: string, fn: () => Promise<void>) => {
    setBusy(key);
    setError("");
    try {
      await fn();
    } catch (err: any) {
      setError(err.message || "That didn't work. Please try again.");
    } finally {
      setBusy(null);
    }
  };

  const setRole = (role: AdminUser["role"]) =>
    run("role", async () => {
      onChange(await api(`/admin/users/${user._id}/role`, { method: "PATCH", body: JSON.stringify({ role }) }));
    });

  const setDisabled = (disabled: boolean) => {
    if (disabled) {
      const warn = isDemo
        ? "This is the shared demo login from the README. Disabling it breaks the public demo for everyone. Disable it anyway?"
        : `Disable ${user.email}? They will be signed out immediately and cannot log in until you enable the account again.`;
      if (!window.confirm(warn)) return;
    }
    return run("status", async () => {
      onChange(await api(`/admin/users/${user._id}/status`, { method: "PATCH", body: JSON.stringify({ disabled }) }));
    });
  };

  const unlock = () =>
    run("unlock", async () => {
      onChange(await api(`/admin/users/${user._id}/unlock`, { method: "POST" }));
    });

  const createResetLink = () => {
    if (isDemo && !window.confirm("This is the shared demo login from the README. Resetting its password would break the public demo. Continue anyway?")) return;
    return run("link", async () => {
      setCopied(false);
      setResetLink(await api(`/admin/users/${user._id}/reset-link`, { method: "POST" }));
    });
  };

  const copyLink = async () => {
    if (!resetLink) return;
    try {
      await navigator.clipboard.writeText(resetLink.link);
      setCopied(true);
    } catch {
      linkRef.current?.select(); // clipboard blocked: let them copy by hand
    }
  };

  const mins = minutesLeft(user.lockedUntil);

  return (
    <div className="admin-modal-backdrop" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="admin-modal" role="dialog" aria-modal="true" aria-labelledby="manage-user-title">
        <header className="admin-modal-head">
          <h2 id="manage-user-title">Manage user</h2>
          <button ref={closeRef} className="btn-secondary" onClick={onClose} aria-label="Close">✕</button>
        </header>

        <dl className="admin-modal-details">
          <dt>Name</dt><dd>{displayName(user)}</dd>
          <dt>Email</dt><dd>{user.email}</dd>
          <dt>Joined</dt><dd>{new Date(user.createdAt).toLocaleDateString()}</dd>
          <dt>Last login</dt><dd>{formatLastLogin(user.lastLoginAt)}</dd>
          <dt>Role</dt><dd>{user.role}</dd>
          <dt>Status</dt>
          <dd>
            <span className={`admin-status-pill admin-status-${user.status}`}>{STATUS_LABEL[user.status]}</span>
            {user.status === "locked" && mins > 0 && <span className="admin-modal-note"> unlocks in about {mins} min</span>}
          </dd>
        </dl>

        {isDemo && (
          <p className="admin-modal-warning">
            This is the shared demo login shown in the README. Disabling it or resetting its password will break the public demo.
          </p>
        )}

        {error && <div className="contact-error">{error}</div>}

        {isSelf ? (
          <p className="admin-modal-note">
            This is your own account, so role and status changes are disabled here. Change your password from Profile &amp; Settings.
          </p>
        ) : (
          <ul className="admin-modal-actions">
            <li>
              <div>
                <strong>Admin access</strong>
                <span>{user.role === "admin" ? "Can use this admin area." : "A regular user."}</span>
              </div>
              <button
                className="btn-secondary"
                disabled={busy !== null}
                onClick={() => setRole(user.role === "admin" ? "user" : "admin")}
              >
                {user.role === "admin" ? "Remove admin" : "Make admin"}
              </button>
            </li>

            <li>
              <div>
                <strong>Account</strong>
                <span>
                  {user.status === "disabled"
                    ? "Disabled: cannot log in."
                    : "Disabling signs them out at once and blocks login."}
                </span>
              </div>
              <button
                className={user.status === "disabled" ? "btn-secondary" : "btn-danger"}
                disabled={busy !== null}
                onClick={() => setDisabled(user.status !== "disabled")}
              >
                {user.status === "disabled" ? "Enable account" : "Disable account"}
              </button>
            </li>

            {user.status === "locked" && (
              <li>
                <div>
                  <strong>Locked out</strong>
                  <span>Too many wrong passwords. It unlocks by itself; you can unlock it now.</span>
                </div>
                <button className="btn-secondary" disabled={busy !== null} onClick={unlock}>Unlock</button>
              </li>
            )}

            <li>
              <div>
                <strong>Password reset link</strong>
                <span>A one-time link (valid 24 hours) to give this person. Works without email, and clears any lockout.</span>
              </div>
              <button className="btn-secondary" disabled={busy !== null} onClick={createResetLink}>
                {busy === "link" ? "Creating…" : "Create link"}
              </button>
            </li>
          </ul>
        )}

        {resetLink && (
          <div className="admin-reset-link">
            <label htmlFor="reset-link-input">Reset link for {user.email}</label>
            <div className="admin-reset-link-row">
              <input id="reset-link-input" ref={linkRef} readOnly value={resetLink.link} onFocus={e => e.currentTarget.select()} />
              <button className="btn-secondary" onClick={copyLink}>{copied ? "Copied ✓" : "Copy"}</button>
            </div>
            <p className="admin-modal-note">
              Shown once — it can't be retrieved later, only replaced with a new one. Expires {new Date(resetLink.expiresAt).toLocaleString()}.
              Anyone with the link can set this user's password, so send it privately.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
