import { BrowserRouter, Routes, Route, Navigate, useLocation } from "react-router-dom";
import { AuthProvider, useAuth } from "./lib/auth";
import NavBar from "./components/NavBar";
import Landing from "./pages/Landing";
import Login from "./pages/Login";
import Register from "./pages/Register";
import ForgotPassword from "./pages/ForgotPassword";
import ResetPassword from "./pages/ResetPassword";
import Dashboard from "./pages/Dashboard";
import EventDetail from "./pages/EventDetail";
import GuestJoin from "./pages/GuestJoin";
import GuestGallery from "./pages/GuestGallery";
import GuestLogin from "./pages/GuestLogin";
import GuestAlbums from "./pages/GuestAlbums";
import SampleGalleries from "./pages/SampleGalleries";
import PublicGalleries from "./pages/PublicGalleries";
import PublicAlbum from "./pages/PublicAlbum";

function RequireAuth({ children }) {
  const { user, loading } = useAuth();
  const location = useLocation();
  if (loading) return <div className="mx-auto max-w-5xl px-6 py-14 font-body text-muted">Loading…</div>;
  if (!user) {
    sessionStorage.setItem("glimpse_return_to", location.pathname + location.search);
    return <Navigate to="/login" replace />;
  }
  return children;
}

function Layout({ children }) {
  return (
    <div className="app-shell min-h-screen">
      <NavBar />
      <a href="#main-content" className="skip-link">Skip to content</a>
      <main id="main-content" className="page-frame">{children}</main>
      <footer className="site-footer"><a href="/" className="wordmark">glimpse<span>®</span></a><span>Made for the moments worth keeping.</span><span>Originals stay original.</span></footer>
    </div>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Routes>
          {/* Organiser-facing (with nav) */}
          <Route path="/" element={<Layout><Landing /></Layout>} />
          <Route path="/login" element={<Layout><Login /></Layout>} />
          <Route path="/register" element={<Layout><Register /></Layout>} />
          <Route path="/sample-galleries" element={<Layout><SampleGalleries /></Layout>} />
          <Route path="/verify" element={<Navigate to="/login" replace />} />
          <Route path="/verify-sent" element={<Navigate to="/login" replace />} />
          <Route path="/forgot-password" element={<Layout><ForgotPassword /></Layout>} />
          <Route path="/reset-password" element={<Layout><ResetPassword /></Layout>} />
          <Route
            path="/public-galleries"
            element={
              <Layout>
                <RequireAuth>
                  <PublicGalleries />
                </RequireAuth>
              </Layout>
            }
          />
          <Route
            path="/album/:slug"
            element={
              <Layout>
                <RequireAuth>
                  <PublicAlbum />
                </RequireAuth>
              </Layout>
            }
          />
          <Route
            path="/dashboard"
            element={
              <Layout>
                <RequireAuth>
                  <Dashboard />
                </RequireAuth>
              </Layout>
            }
          />
          <Route
            path="/events/:eventId"
            element={
              <Layout>
                <RequireAuth>
                  <EventDetail />
                </RequireAuth>
              </Layout>
            }
          />

          {/* Guest-facing (no nav — full-bleed, no account needed) */}
          <Route path="/join/:slug" element={<Layout><RequireAuth><GuestJoin /></RequireAuth></Layout>} />
          <Route path="/join/:slug/gallery/:guestId" element={<Layout><RequireAuth><GuestGallery /></RequireAuth></Layout>} />
          <Route path="/guest-login" element={<Layout><GuestLogin /></Layout>} />
          <Route path="/guest-albums" element={<Layout><RequireAuth><GuestAlbums /></RequireAuth></Layout>} />

          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </AuthProvider>
    </BrowserRouter>
  );
}
