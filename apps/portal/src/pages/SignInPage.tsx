// The one place to sign in or create an account for all of My Portal (the hosted
// version). On your own computer the local demo signs in by itself and this page
// is not shown.
import { useState, type FormEvent } from "react";
import { useAuth, type AuthConfig } from "../lib/auth";

export function SignInPage({ config }: { config: AuthConfig }) {
  const { signIn, signUp } = useAuth();
  const [mode, setMode] = useState<"in" | "up">("in");
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const creating = mode === "up" && config.signUp;

  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const email = String(f.get("email") || "").trim();
    const password = String(f.get("password") || "");
    setError(undefined);
    setBusy(true);
    try {
      if (creating) await signUp({ email, password, firstName: String(f.get("firstName") || "").trim(), lastName: String(f.get("lastName") || "").trim() });
      else await signIn(email, password);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="signin">
      <form className="card signin-card" onSubmit={submit}>
        <div className="brand"><span className="brand-mark" aria-hidden="true">◎</span><span>My Portal</span></div>
        <h1>{creating ? "Create your account" : "Sign in"}</h1>
        <p className="muted small">One account for every space: wellbeing, education, careers, projects, goals, lifestyle and Personal Finance.</p>
        {creating && (
          <div className="form-grid">
            <label>First name<input name="firstName" required autoComplete="given-name" /></label>
            <label>Last name<input name="lastName" required minLength={2} autoComplete="family-name" /></label>
          </div>
        )}
        <label>Email<input name="email" type="email" required autoComplete="email" /></label>
        <label>Password<input name="password" type="password" required autoComplete={creating ? "new-password" : "current-password"} /></label>
        {error && <p className="error" role="alert">{error}</p>}
        <button className="btn" type="submit" disabled={busy}>{busy ? "…" : creating ? "Create account" : "Sign in"}</button>
        {config.signUp && (
          <p className="small">
            {creating ? "Already have an account? " : "New here? "}
            <button type="button" className="link-btn" onClick={() => { setMode(creating ? "in" : "up"); setError(undefined); }}>
              {creating ? "Sign in" : "Create an account"}
            </button>
          </p>
        )}
      </form>
    </div>
  );
}
