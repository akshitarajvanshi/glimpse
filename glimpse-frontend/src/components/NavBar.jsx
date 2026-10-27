import { useState } from "react";
import { Link, NavLink, useNavigate } from "react-router-dom";
import { useAuth } from "../lib/auth";

export default function NavBar() {
  const { user, logout } = useAuth();
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();
  const signOut = async () => { try { await logout(); } finally { setOpen(false); navigate("/login"); } };
  return <header className="site-header">
    <Link to="/" className="wordmark" aria-label="Glimpse home">glimpse<span>®</span></Link>
    <button className="menu-toggle" aria-expanded={open} aria-controls="main-nav" onClick={() => setOpen(!open)}>{open ? "Close −" : "Menu +"}</button>
    <nav id="main-nav" className={`main-nav ${open ? "is-open" : ""}`} aria-label="Main navigation">
      <NavLink to="/sample-galleries" onClick={() => setOpen(false)}>The galleries</NavLink>
      <NavLink to="/guest-login" onClick={() => setOpen(false)}>Find my photos</NavLink>
      {user ? <><NavLink to="/dashboard" onClick={() => setOpen(false)}>My studio</NavLink><button onClick={signOut} className="nav-signout">Sign out</button></> : <><NavLink to="/login" onClick={() => setOpen(false)}>Sign in</NavLink><Link className="btn-primary" to="/register" onClick={() => setOpen(false)}>Start your story <span aria-hidden="true">↗</span></Link></>}
    </nav>
  </header>;
}
