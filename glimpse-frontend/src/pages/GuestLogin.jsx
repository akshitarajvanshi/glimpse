import { useState } from "react";
import { useNavigate, Link } from "react-router-dom";

export default function GuestLogin() {
  const navigate = useNavigate();
  const [invite, setInvite] = useState("");
  const [error, setError] = useState("");
  function submit(event) {
    event.preventDefault();
    let slug = invite.trim();
    try { slug = new URL(slug).pathname.match(/\/join\/([^/]+)/)?.[1] || ""; } catch { /* Invite codes need no URL. */ }
    if (!/^[a-zA-Z0-9_-]{6,80}$/.test(slug)) { setError("Enter a valid event invite link or code."); return; }
    navigate(`/join/${slug}`);
  }
  return <div className="auth-editorial mx-auto max-w-6xl px-6 py-16">
    <section className="surface-dark p-8 md:p-12"><p className="eyebrow text-white/70">For the people in the frame</p><h1 className="hero-display mt-8">You were there.<br /><em>Find your moment.</em></h1><p className="hero-copy mt-6">One invite. One selfie. A personal collection of the moments you’re in.</p><p className="mt-16 font-mono text-xs text-white/60">01 / SIGN IN &nbsp; 02 / JOIN &nbsp; 03 / FIND YOUR PHOTOS</p></section>
    <section className="card p-8 md:p-12"><p className="eyebrow">Guest check-in</p><h2 className="section-title mt-4">Your invitation starts here.</h2><p className="section-copy">Use the link your photographer shared. We’ll ask you to verify your email before opening private albums.</p><form onSubmit={submit} className="mt-8 space-y-4"><label htmlFor="invite" className="block text-sm font-medium">Event invite link or code</label><input id="invite" className="input-field" placeholder="Paste your invitation…" required value={invite} onChange={e => setInvite(e.target.value)} />{error && <p role="alert" className="text-sm text-pink-dark">{error}</p>}<button className="btn-primary w-full">Find my event ↗</button></form><div className="mt-10 border-t border-ink/15 pt-8"><p className="text-sm text-muted mb-4">Already joined an event?</p><Link to="/guest-albums" className="btn-secondary w-full">Open my invited albums</Link></div></section>
  </div>;
}
