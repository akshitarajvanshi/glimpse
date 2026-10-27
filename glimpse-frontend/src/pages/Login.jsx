import { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import Viewfinder from "../components/Viewfinder";
import { useAuth } from "../lib/auth";

export default function Login() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const { state } = useLocation();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const onSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      await login(email, password);
      const destination = sessionStorage.getItem("glimpse_return_to");
      sessionStorage.removeItem("glimpse_return_to");
      navigate(destination?.startsWith("/") && !destination.startsWith("//") ? destination : "/dashboard");
    } catch (err) {
      setError(err.message || "Unable to sign in right now.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="page-frame px-6 py-10">
      <div className="mx-auto grid max-w-6xl grid-cols-1 gap-8 lg:grid-cols-[1fr_1.02fr] lg:items-start">
        <section className="surface-dark overflow-hidden p-8 md:p-10">
          <div className="max-w-xl">
            <p className="eyebrow mb-4 text-pink-200">Your private photo space</p>
            <h1 className="hero-display">Good to see<br />you again.</h1>
            <p className="hero-copy mt-4">
              Your events. Your people. Your favourite moments. Sign in to pick up where you left off.
            </p>
          </div>

          <div className="mt-8 grid gap-4 sm:grid-cols-3">
            {[
              ["Simple", "Email and password"],
              ["Private", "Your own account"],
              ["Organised", "Everything in one place"],
            ].map(([label, detail]) => (
              <div key={label} className="rounded-[22px] border border-white/10 bg-white/10 p-4">
                <p className="font-semibold text-white">{label}</p>
                <p className="mt-1 text-sm text-white/72">{detail}</p>
              </div>
            ))}
          </div>

          <div className="mt-8 rounded-[28px] border border-white/10 bg-white/8 p-5 backdrop-blur-xl">
            <Viewfinder color="text-pink" className="mx-auto w-fit rounded-[28px]">
              <div className="flex h-56 w-full max-w-[22rem] items-center justify-center rounded-[28px] bg-gradient-to-br from-ink-soft to-ink/80 p-8">
                <div className="grid gap-3 text-center">
                  <div className="mx-auto h-16 w-16 rounded-full bg-gradient-to-br from-pink to-amber" />
                  <p className="font-display text-2xl font-semibold text-white">A little extra peace of mind.</p>
                  <p className="text-sm leading-6 text-white/72">
                    Sign in with your email and password to open your dashboard.
                  </p>
                </div>
              </div>
            </Viewfinder>
          </div>
        </section>

        <div className="card self-start">
          <div className="flex items-end justify-between gap-4">
            <div>
              <p className="eyebrow mb-4">Email sign in</p>
              <h2 className="section-title text-3xl">Welcome back.</h2>
            </div>
            <Link to="/sample-galleries" className="rounded-full border border-ink/10 px-4 py-2 text-sm font-medium text-muted transition hover:border-pink hover:text-pink">
              Sample galleries
            </Link>
          </div>
          {state?.notice ? <p role="status" className="mt-5 rounded-2xl bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{state.notice}</p> : null}
          <form onSubmit={onSubmit} className="space-y-4">
            <label className="block text-sm font-medium text-ink" htmlFor="creator-email">
              Email address
            </label>
            <input
              id="creator-email"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              className="input-field"
            />

            <label className="block text-sm font-medium text-ink" htmlFor="creator-password">
              Password
            </label>
            <input
              id="creator-password"
              type="password"
              required
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className="input-field"
            />

            <div className="text-right">
              <Link to="/forgot-password" className="text-sm font-medium text-pink hover:text-pink-dark">Forgot password?</Link>
            </div>

            {error ? <p className="text-sm text-pink-dark">{error}</p> : null}

            <button type="submit" disabled={busy} className="btn-primary w-full justify-center">
              {busy ? "Signing in…" : "Log in with email"}
            </button>
          </form>

          <p className="mt-6 text-center font-body text-sm text-muted">
            New here?{" "}
            <Link to="/register" className="font-medium text-pink hover:text-pink-dark">
              Create an account
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
