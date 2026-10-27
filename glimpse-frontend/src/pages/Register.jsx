import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import Viewfinder from "../components/Viewfinder";
import { useAuth } from "../lib/auth";

export default function Register() {
  const { register } = useAuth();
  const navigate = useNavigate();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const canSubmit = Boolean(name.trim() && email.trim() && password && confirmPassword && password === confirmPassword && !busy);

  const onSubmit = async (e) => {
    e.preventDefault();
    setError("");

    if (!name.trim()) {
      setError("Please enter your name.");
      return;
    }

    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    setBusy(true);
    try {
      await register(email.trim(), password, name.trim());
      navigate("/dashboard");
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="page-frame px-6 py-10">
      <div className="mx-auto grid max-w-6xl grid-cols-1 gap-8 lg:grid-cols-[1fr_1.02fr] lg:items-start">
        <section className="surface-dark overflow-hidden p-8 md:p-10">
          <div className="max-w-xl">
            <p className="eyebrow mb-3 text-pink-200">Your story starts here</p>
            <h1 className="hero-display">Make a home<br />for your moments.</h1>
            <p className="hero-copy mt-4">
              Set up once, then keep your events, galleries, and guest tools organized in one place.
            </p>
          </div>

          <div className="mt-8 grid gap-4 sm:grid-cols-3">
            {[
              ["Simple", "Email and password"],
              ["Private", "Creator access only"],
              ["Ready", "Dashboard-first flow"],
            ].map(([label, detail]) => (
              <div key={label} className="rounded-[22px] border border-white/10 bg-white/10 p-4">
                <p className="font-semibold text-white">{label}</p>
                <p className="mt-1 text-sm text-white/72">{detail}</p>
              </div>
            ))}
          </div>

          <div className="mt-8 rounded-[28px] border border-white/10 bg-white/8 p-5 backdrop-blur-xl">
            <Viewfinder color="text-amber" className="mx-auto w-fit rounded-[28px]">
              <div className="flex h-56 w-full max-w-[22rem] items-center justify-center rounded-[28px] bg-gradient-to-br from-ink-soft to-ink/80 p-8">
                <div className="grid gap-3 text-center">
                  <div className="mx-auto h-16 w-16 rounded-full bg-gradient-to-br from-pink to-amber" />
                  <p className="font-display text-2xl font-semibold text-white">Creator signup</p>
                  <p className="text-sm leading-6 text-white/72">
                    A clean organiser account lets you publish, review, and manage galleries without extra steps.
                  </p>
                </div>
              </div>
            </Viewfinder>
          </div>
        </section>

        <div className="card self-start">
          <div className="mb-6 flex items-end justify-between gap-4">
            <div>
              <p className="eyebrow mb-3">Register</p>
              <h2 className="section-title text-3xl">Set up your account</h2>
            </div>
            <Link
              to="/login"
              className="rounded-full border border-ink/10 px-4 py-2 text-sm font-medium text-muted transition hover:border-pink hover:text-pink"
            >
              Log in
            </Link>
          </div>

          <form onSubmit={onSubmit} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block font-body text-sm font-medium text-ink">Full name</label>
                <input
                  type="text"
                  required
                  autoComplete="name"
                  className="input-field"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Riya Sharma"
                />
              </div>
              <div>
                <label className="mb-1.5 block font-body text-sm font-medium text-ink">Email</label>
                <input
                  type="email"
                  required
                  autoComplete="email"
                  className="input-field"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                />
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block font-body text-sm font-medium text-ink">Password</label>
                <input
                  type="password"
                  required
                  autoComplete="new-password"
                  className="input-field"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Create a strong password"
                />
                <p className="mt-2 text-sm text-muted">At least 8 characters, with uppercase, lowercase, and a number.</p>
              </div>
              <div>
                <label className="mb-1.5 block font-body text-sm font-medium text-ink">Confirm password</label>
                <input
                  type="password"
                  required
                  autoComplete="new-password"
                  className="input-field"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Repeat password"
                />
              </div>
            </div>

            {error ? <p className="font-body text-sm text-pink-dark">{error}</p> : null}

            <button type="submit" disabled={!canSubmit} className="btn-primary w-full">
              {busy ? "Creating account…" : "Create account"}
            </button>
          </form>

          <p className="mt-6 text-center font-body text-sm text-muted">
            Already have an account?{" "}
            <Link to="/login" className="font-medium text-pink hover:text-pink-dark">
              Log in
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
