// Combined login / register page that toggles between the two forms
import { useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useAuth } from "../AuthContext";
import { clean, validateFirstName, validateLastName } from "../utils/profile";
import './Login.css';

// Renders login or registration form depending on isLogin toggle state
export default function Login() {
  const navigate = useNavigate();
  const { login, register, signUpEnabled } = useAuth();
  // The public site's "Sign up" links open straight into the register form
  // via ?mode=register, rather than making a visitor click "Register" twice.
  const [searchParams] = useSearchParams();
  const [wantsRegister, setIsLogin] = useState(searchParams.get("mode") !== "register");
  // Where sign-up is off (the local demo), only the login form is offered.
  const isLogin = wantsRegister || !signUpEnabled;
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);

    // A name is mandatory to register (first: 1+ characters, last: 2+), so the
    // site's admin always has a real name to see. The server checks it too.
    if (!isLogin) {
      const nameError = validateFirstName(firstName) || validateLastName(lastName);
      if (nameError) {
        setError(nameError);
        setLoading(false);
        return;
      }
    }

    if (!isLogin && password.length < 8) {
      setError("Password must be at least 8 characters");
      setLoading(false);
      return;
    }

    try {
      if (isLogin) {
        await login(email, password);
      } else {
        // A new account then lands on Profile & Settings to choose its province.
        await register(email, password, clean(firstName), clean(lastName));
      }
    } catch (err: any) {
      setError(err.message || "An error occurred");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="login-container">
      <div className="login-box">
        <h1>My Personal Finance Web App</h1>
        <h2>{isLogin ? "Login" : "Register"}</h2>
        
        {error && <div className="error">{error}</div>}
        
        <form onSubmit={handleSubmit}>
          {/* Always rendered (in both modes) so the card is the same height
              either way — hidden rather than removed in login mode, so it
              still reserves its layout space (see .login-reserved-space in
              Login.css). Removing it outright would make the register card
              taller than the login card and shift the card's on-screen
              position and size when toggling between the two. */}
          <div className={`login-name-row${isLogin ? " login-reserved-space" : ""}`}>
            <input
              type="text"
              placeholder="First Name *"
              aria-label="First name (required)"
              value={firstName}
              onChange={(e) => setFirstName(e.target.value)}
              maxLength={100}
              autoComplete="given-name"
              required={!isLogin}
              tabIndex={isLogin ? -1 : undefined}
            />
            <input
              type="text"
              placeholder="Last Name *"
              aria-label="Last name (required, at least 2 characters)"
              value={lastName}
              onChange={(e) => setLastName(e.target.value)}
              maxLength={100}
              autoComplete="family-name"
              required={!isLogin}
              tabIndex={isLogin ? -1 : undefined}
            />
          </div>
          <input
            type="email"
            placeholder="Email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />
          <input
            type="password"
            placeholder="Password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
          <button type="submit" disabled={loading}>
            {loading ? "Loading..." : isLogin ? "Login" : "Register"}
          </button>
        </form>
        
        {/* Same reasoning as .login-name-row above: always rendered, hidden
            (not removed) in register mode, so this line's space is reserved
            in both modes and doesn't change the card's height. */}
        <p className={isLogin ? undefined : "login-reserved-space"}>
          <button
            className="link-button"
            onClick={() => navigate("/forgot-password")}
            tabIndex={isLogin ? undefined : -1}
          >
            Forgot Password?
          </button>
        </p>

        {signUpEnabled && (
          <p>
            {isLogin ? "Don't have an account? " : "Already have an account? "}
            <button className="link-button" onClick={() => setIsLogin(!isLogin)}>
              {isLogin ? "Register" : "Login"}
            </button>
          </p>
        )}
      </div>
    </div>
  );
}
