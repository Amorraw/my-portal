// "Change password" section for Profile & Settings. Needs the current password,
// and the server refuses any of the last 5 passwords. Not shown for the shared
// demo login, whose password is public and must keep working.
import { useState } from "react";
import { api } from "../api";

const MIN_LENGTH = 8;

export default function ChangePasswordForm() {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setDone(false);

    if (next.length < MIN_LENGTH) return setError(`New password must be at least ${MIN_LENGTH} characters`);
    if (next !== confirm) return setError("The new passwords do not match");
    if (next === current) return setError("Your new password must be different from your current one");

    setBusy(true);
    try {
      await api("/auth/change-password", {
        method: "POST",
        body: JSON.stringify({ currentPassword: current, newPassword: next }),
      });
      setDone(true);
      setCurrent("");
      setNext("");
      setConfirm("");
    } catch (err: any) {
      setError(err.message || "Couldn't change your password. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="settings-section" aria-label="Change password">
      <h3>Change Password</h3>
      <p className="settings-intro" style={{ marginTop: 0 }}>
        At least {MIN_LENGTH} characters. You can't reuse any of your last 5 passwords.
      </p>

      <div className="form-group">
        <label htmlFor="cp-current">Current password</label>
        <input id="cp-current" type="password" autoComplete="current-password" value={current} onChange={e => setCurrent(e.target.value)} required />
      </div>
      <div className="form-group">
        <label htmlFor="cp-new">New password</label>
        <input id="cp-new" type="password" autoComplete="new-password" value={next} onChange={e => setNext(e.target.value)} required />
      </div>
      <div className="form-group">
        <label htmlFor="cp-confirm">Confirm new password</label>
        <input id="cp-confirm" type="password" autoComplete="new-password" value={confirm} onChange={e => setConfirm(e.target.value)} required />
      </div>

      {error && <p className="error-msg" role="alert">{error}</p>}
      {done && <p className="success-msg" role="status">Password changed.</p>}

      <button type="submit" className="btn btn-primary" disabled={busy}>
        {busy ? "Changing…" : "Change Password"}
      </button>
    </form>
  );
}
