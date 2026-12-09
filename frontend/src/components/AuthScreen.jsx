import { useState } from "react";
import { ArrowRight, Check, LockKeyhole, MessageCircle, Sparkles } from "lucide-react";

export default function AuthScreen({ onLogin, onRegister }) {
  const [mode, setMode] = useState("login");
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const submit = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    try {
      if (mode === "register") {
        await onRegister({ username: username.trim(), email: email.trim(), password });
        setMode("login");
        setPassword("");
        setNotice("Account created. Sign in with your email and password.");
      } else {
        await onLogin({ email: email.trim(), password });
      }
    } catch (submitError) {
      setError(submitError.message || "Something went wrong. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  const changeMode = (nextMode) => {
    setMode(nextMode);
    setError("");
    setNotice("");
  };

  return (
    <main className="auth-screen">
      <div className="auth-card">
        <div className="auth-brand">
          <span className="auth-brand-mark"><MessageCircle size={22} strokeWidth={2.3} /><Sparkles size={9} fill="currentColor" /></span>
          <span>Still</span>
        </div>
        <div className="auth-intro">
          <p className="auth-eyebrow"><span /> A quieter kind of chat</p>
          <h1>{mode === "register" ? "Make space for good conversations." : "Good to have you back."}</h1>
          <p>{mode === "register" ? "Create an account to start talking with your people." : "Sign in to pick up where you left off."}</p>
        </div>

        <form onSubmit={submit} className="auth-form">
          {mode === "register" && <label className="auth-label">
            Your name
            <input autoComplete="name" value={username} onChange={(event) => setUsername(event.target.value)} placeholder="Jamie Rivera" minLength={2} maxLength={60} required />
          </label>}
          <label className="auth-label">
            Email address
            <input type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="you@example.com" required />
          </label>
          <label className="auth-label">
            Password
            <input type="password" autoComplete={mode === "register" ? "new-password" : "current-password"} value={password} onChange={(event) => setPassword(event.target.value)} placeholder={mode === "register" ? "At least 8 characters" : "Your password"} minLength={mode === "register" ? 8 : undefined} required />
          </label>
          {error && <p className="auth-alert" role="alert">{error}</p>}
          {notice && <p className="auth-notice" role="status"><Check size={14} />{notice}</p>}
          <button className="auth-submit focus-ring" disabled={busy} type="submit">
            {busy ? "Please wait…" : mode === "register" ? "Create account" : "Sign in"}
            {!busy && <ArrowRight size={16} />}
          </button>
        </form>

        <p className="auth-switch">
          {mode === "register" ? "Already have an account?" : "New to Still?"}{" "}
          <button className="focus-ring" onClick={() => changeMode(mode === "register" ? "login" : "register")}>
            {mode === "register" ? "Sign in" : "Create an account"}
          </button>
        </p>
        <div className="auth-footnote"><LockKeyhole size={13} /> Sign in connects to your Still chat server.</div>
      </div>
      <div className="auth-side-note"><span>Make room</span><span>for what matters.</span></div>
    </main>
  );
}
