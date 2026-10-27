import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { api } from "../lib/api";

export default function ResetPassword() {
  const [params] = useSearchParams();
  const token = params.get("token");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState("");

  const submit = async (event) => {
    event.preventDefault();
    setError("");
    if (password !== confirm) {
      setError("Passwords do not match.");
      return;
    }
    setBusy(true);
    try {
      await api.resetPassword(token, password);
      setDone(true);
    } catch (err) {
      setError(err.message || "Unable to reset your password.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="page-frame px-6 py-12">
      <div className="mx-auto flex min-h-[70vh] max-w-xl flex-col justify-center">
        <div className="card p-8 md:p-10">
          <div className="mb-7 flex h-14 w-14 items-center justify-center rounded-2xl bg-pink/10 text-2xl text-pink" aria-hidden="true">✧</div>
          <p className="eyebrow mb-3">Account recovery</p>
          <h1 className="section-title">{done ? "Password updated" : "Set a new password"}</h1>
          <p className="section-copy mt-4">{done ? "Your password is ready. Sign in with your new password." : "Choose a strong password to keep your galleries and event tools secure."}</p>

          {!token && <p role="alert" className="mt-6 text-sm text-pink-dark">This reset link is missing its token. Request a new link below.</p>}
          {token && !done && (
            <form onSubmit={submit} className="mt-7 space-y-4">
              <div>
                <label htmlFor="new-password" className="mb-1.5 block text-sm font-medium text-ink">New password</label>
                <input id="new-password" type="password" required autoComplete="new-password" className="input-field" value={password} onChange={(event) => setPassword(event.target.value)} placeholder="Create a strong password" />
                <p className="mt-2 text-xs text-muted">At least 8 characters, with uppercase, lowercase, and a number.</p>
              </div>
              <div>
                <label htmlFor="confirm-password" className="mb-1.5 block text-sm font-medium text-ink">Confirm password</label>
                <input id="confirm-password" type="password" required autoComplete="new-password" className="input-field" value={confirm} onChange={(event) => setConfirm(event.target.value)} placeholder="Repeat your new password" />
              </div>
              {error ? <p role="alert" className="text-sm text-pink-dark">{error}</p> : null}
              <button type="submit" disabled={busy} className="btn-primary w-full">{busy ? "Updating…" : "Update password"}</button>
            </form>
          )}

          <Link to={done ? "/login" : "/forgot-password"} className="mt-7 inline-flex text-sm font-semibold text-pink hover:text-pink-dark">{done ? "Continue to sign in →" : "Request a new link →"}</Link>
        </div>
      </div>
    </div>
  );
}
