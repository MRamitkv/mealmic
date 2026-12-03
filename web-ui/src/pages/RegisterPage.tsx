import { useState, type FormEvent } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import { errorMessage } from "../api";
import { useAuth } from "../auth";
import FormError from "../components/FormError";

// Mirrors auth-service: password 8-72 bytes in UTF-8, display name 1-100 characters after trimming.
function validate(password: string, displayName: string): string | null {
  const bytes = new TextEncoder().encode(password).length;
  if (bytes < 8) return "Password must be at least 8 characters.";
  if (bytes > 72) return "Password is too long (maximum 72 bytes).";
  const name = displayName.trim();
  if (name.length < 1 || name.length > 100) return "Display name must be 1-100 characters.";
  return null;
}

export default function RegisterPage() {
  const { user, register } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (user) return <Navigate to="/today" replace />;

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const problem = validate(password, displayName);
    if (problem) {
      setError(problem);
      return;
    }
    setError(null);
    setBusy(true);
    try {
      await register(email.trim(), password, displayName.trim());
      // New users have no profile yet, and targets need one.
      navigate("/profile", { replace: true });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="auth">
      <h1>Create your MealMic account</h1>
      <form onSubmit={onSubmit} className="card">
        <label>
          Name
          <input
            autoComplete="nickname"
            required
            maxLength={100}
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
          />
        </label>
        <label>
          Email
          <input type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        </label>
        <label>
          Password
          <input
            type="password"
            autoComplete="new-password"
            required
            minLength={8}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
          <span className="hint">At least 8 characters.</span>
        </label>
        <FormError message={error} />
        <button type="submit" disabled={busy}>
          {busy ? "Creating account..." : "Create account"}
        </button>
      </form>
      <p className="muted">
        Already have an account? <Link to="/login">Sign in</Link>
      </p>
    </main>
  );
}
