import { useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../lib/api";

export default function ForgotPassword() {
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");

  const submit = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      await api.forgotPassword(email.trim());
      setSent(true);
    } catch (err) {
      setError(err.message || "Unable to send a reset link right now.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="page-frame px-6 py-12">
      <div className="mx-auto flex min-h-[70vh] max-w-xl flex-col justify-center">
        <div className="card p-8 md:p-10">
          <div className="mb-7 flex h-14 w-14 items-center justify-center rounded-2xl bg-pink/10 text-2xl text-pink" aria-hidden="true">✉</div>
          <p className="eyebrow mb-3">Account recovery</p>
          <h1 className="section-title">Forgot your password?</h1>
          <p className="section-copy mt-4">{sent ? `If ${email} has a Glimpse account, a reset link is on its way. Check your inbox and spam folder.` : "Enter your account email and we’ll send you a secure link to set a new password."}</p>

          {!sent && (
            <form onSubmit={submit} className="mt-7 space-y-4">
              <div>
                <label htmlFor="recovery-email" className="mb-1.5 block text-sm font-medium text-ink">Email address</label>
                <input id="recovery-email" type="email" required autoComplete="email" className="input-field" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="you@example.com" />
              </div>
              {error ? <p role="alert" className="text-sm text-pink-dark">{error}</p> : null}
              <button type="submit" disabled={busy} className="btn-primary w-full">{busy ? "Sending…" : "Send reset link"}</button>
            </form>
          )}

          <Link to="/login" className="mt-7 inline-flex text-sm font-semibold text-pink hover:text-pink-dark">← Back to sign in</Link>
        </div>
      </div>
    </div>
  );
}
