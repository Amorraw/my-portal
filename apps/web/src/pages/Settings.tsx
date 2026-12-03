// User profile settings — province selection drives all combined tax-rate calculations
import { useState, useEffect } from "react";
import ChangePasswordForm from "../components/ChangePasswordForm";
import AssistantSettings from "../components/AssistantSettings";
import { isDemoEmail } from "../utils/adminUsers";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../AuthContext";
import { api } from "../api";
import { PROVINCES, clean, describeMissing, needsProfile, profileErrors } from "../utils/profile";
import type { ProfileField } from "../utils/profile";
import { resolveRedirectTarget } from "../utils/authRedirect";
import './Settings.css';

const YEAR_OPTIONS = [1, 3, 5, 7] as const;

function isDemoUser(email: string | undefined): boolean {
  return !!email && /^user_test\d+@demo\.com$/.test(email);
}

/** The province the account actually chose: empty while it is still missing. */
function provinceFor(user: { province?: string; missing?: string[] } | null | undefined): string {
  if (!user || user.missing?.includes("province")) return "";
  return user.province ?? "";
}

// Renders name and province fields; province persists to auth context
export default function Settings() {
  const { user, updateProfile } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  // A new (or incomplete) account is sent here and can't use the rest of the app
  // until first name, last name and province are all filled in.
  const forced = needsProfile(user);
  const [firstName, setFirstName] = useState(user?.firstName ?? "");
  const [lastName, setLastName]   = useState(user?.lastName  ?? "");
  // Province starts EMPTY when the account never chose one (the server reads "ON" for
  // tax defaults, but that is not a choice the user made).
  const [province, setProvince]   = useState(provinceFor(user));
  const [saving, setSaving]       = useState(false);
  const [saved, setSaved]         = useState(false);
  const [error, setError]         = useState("");
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<ProfileField, string>>>({});

  const [demoYears, setDemoYears] = useState<typeof YEAR_OPTIONS[number]>(3);
  const [demoBusy, setDemoBusy]   = useState<"regenerate" | "reset" | "clear" | null>(null);
  const [demoMsg, setDemoMsg]     = useState<string | null>(null);

  useEffect(() => {
    if (user) {
      setFirstName(user.firstName ?? "");
      setLastName(user.lastName   ?? "");
      setProvince(provinceFor(user));
    }
  }, [user]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setSaved(false);

    // Check first, and say exactly which field is the problem.
    const problems = profileErrors({ firstName, lastName, province });
    setFieldErrors(problems);
    if (Object.keys(problems).length > 0) return;

    const wasForced = forced;
    setSaving(true);
    try {
      const savedUser = await updateProfile({ firstName: clean(firstName), lastName: clean(lastName), province });
      setSaved(true);
      setTimeout(() => setSaved(false), 3000);
      // Profile finished: carry on to where they were headed (or the dashboard / admin).
      if (wasForced && savedUser.profileComplete) {
        const from = (location.state as { from?: string } | null)?.from;
        const target = resolveRedirectTarget(from, savedUser.role === "admin" ? "/admin" : "/");
        navigate(target === "/settings" ? "/" : target, { replace: true });
      }
    } catch (err: any) {
      setError(err.message || "Failed to save profile. Please try again.");
    } finally {
      setSaving(false);
    }
  };

  const handleDemoAction = async (action: "regenerate" | "reset" | "clear") => {
    const confirmMsg =
      action === "regenerate"
        ? `Regenerate a fresh ${demoYears}-year dataset for your current demo profile? This replaces your current data.`
        : action === "reset"
        ? "Restore data to your last Regenerated state? This undoes any edits since then."
        : "Clear ALL data? This cannot be undone.";
    if (!window.confirm(confirmMsg)) return;

    setDemoBusy(action);
    setDemoMsg(null);
    try {
      const body = action === "regenerate" ? { years: demoYears } : {};
      const data = await api(`/demo/${action}`, { method: "POST", body: JSON.stringify(body) });
      setDemoMsg(data.message ?? "Done.");
      setTimeout(() => window.location.reload(), 1200);
    } catch (err: any) {
      setDemoMsg(err.message ?? "Something went wrong. Please try again.");
    } finally {
      setDemoBusy(null);
    }
  };

  return (
    <div className="settings-container">
      <h1>Profile &amp; Settings</h1>
      {forced && (
        <div className="settings-required-banner" role="status">
          <strong>Almost there.</strong> Before you can use the app, please complete your profile:{" "}
          {describeMissing(user?.missing)}.
        </div>
      )}
      <p className="settings-intro">
        Your province of residence is used to calculate accurate federal + provincial
        combined marginal tax rates across all tax tools.
      </p>

      <form onSubmit={handleSave} noValidate>
        <section className="settings-section">
          <h3>Personal Information</h3>
          <div className="form-group">
            <label htmlFor="pf-first">First Name <span className="required-mark" aria-hidden="true">*</span></label>
            <input
              id="pf-first"
              type="text"
              value={firstName}
              onChange={(e) => setFirstName(e.target.value)}
              placeholder="First name"
              maxLength={100}
              autoComplete="given-name"
              aria-required="true"
              aria-invalid={!!fieldErrors.firstName}
            />
            {fieldErrors.firstName && <small className="field-error" role="alert">{fieldErrors.firstName}</small>}
          </div>
          <div className="form-group">
            <label htmlFor="pf-last">Last Name <span className="required-mark" aria-hidden="true">*</span></label>
            <input
              id="pf-last"
              type="text"
              value={lastName}
              onChange={(e) => setLastName(e.target.value)}
              placeholder="Last name (at least 2 characters)"
              maxLength={100}
              autoComplete="family-name"
              aria-required="true"
              aria-invalid={!!fieldErrors.lastName}
            />
            {fieldErrors.lastName && <small className="field-error" role="alert">{fieldErrors.lastName}</small>}
          </div>
          <div className="form-group">
            <label>Email</label>
            <input type="email" value={user?.email ?? ""} disabled style={{ opacity: 0.6 }} />
          </div>
        </section>

        <section className="settings-section">
          <h3>Tax Settings</h3>
          <div className="form-group">
            <label htmlFor="pf-province">Province / Territory of Residence <span className="required-mark" aria-hidden="true">*</span></label>
            <select
              id="pf-province"
              value={province}
              onChange={(e) => setProvince(e.target.value)}
              aria-required="true"
              aria-invalid={!!fieldErrors.province}
            >
              <option value="" disabled>Select your province or territory…</option>
              {PROVINCES.map((p) => (
                <option key={p.code} value={p.code}>
                  {p.name} ({p.code})
                </option>
              ))}
            </select>
            {fieldErrors.province && <small className="field-error" role="alert">{fieldErrors.province}</small>}
            <small className="form-hint">
              Used to calculate your combined federal + provincial marginal tax rate in all tax tools.
            </small>
          </div>
        </section>

        {error && <p className="error-msg">{error}</p>}
        {saved && <p className="success-msg">Profile saved successfully.</p>}

        <button type="submit" className="btn btn-primary" disabled={saving}>
          {saving ? "Saving…" : "Save Profile"}
        </button>
      </form>

      {!isDemoUser(user?.email) && !isDemoEmail(user?.email) && <ChangePasswordForm />}

      <AssistantSettings />

      {isDemoUser(user?.email) && (
        <section className="settings-section">
          <h3>Demo Data</h3>
          <p className="settings-intro" style={{ marginTop: 0 }}>
            Active profile: <strong>{user?.firstName} {user?.lastName}</strong> ({user?.email}).
            Manage the seeded data for this demo account, or load a different profile from{" "}
            <Link to="/demo-profiles">Demo Profiles</Link>.
          </p>
          <div className="form-group">
            <label>Years of history (used by Regenerate)</label>
            <select
              value={demoYears}
              onChange={(e) => setDemoYears(Number(e.target.value) as typeof YEAR_OPTIONS[number])}
            >
              {YEAR_OPTIONS.map((y) => (
                <option key={y} value={y}>{y} year{y === 1 ? "" : "s"}</option>
              ))}
            </select>
            <small className="form-hint">
              Regenerate wipes your current data and creates a fresh, differently-randomized dataset for this many years.
            </small>
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 8 }}>
            <button type="button" className="btn btn-secondary" disabled={!!demoBusy} onClick={() => handleDemoAction("regenerate")}>
              {demoBusy === "regenerate" ? "Regenerating…" : "Regenerate Data"}
            </button>
            <button type="button" className="btn btn-secondary" disabled={!!demoBusy} onClick={() => handleDemoAction("reset")}>
              {demoBusy === "reset" ? "Resetting…" : "Reset to Last Snapshot"}
            </button>
            <button type="button" className="btn btn-danger" disabled={!!demoBusy} onClick={() => handleDemoAction("clear")}>
              {demoBusy === "clear" ? "Clearing…" : "Clear All Data"}
            </button>
          </div>
          {demoMsg && <p className="success-msg">{demoMsg}</p>}
        </section>
      )}
    </div>
  );
}
