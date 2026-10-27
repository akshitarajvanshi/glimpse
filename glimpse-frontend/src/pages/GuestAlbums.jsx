import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";

export default function GuestAlbums() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const email = user.email;
  const [albums, setAlbums] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const loadAlbums = async (value) => {
    const trimmed = value.trim();
    if (!trimmed) {
      setAlbums([]);
      return;
    }

    try {
      setLoading(true);
      setError("");
      const results = await api.listGuestAlbumsByEmail(trimmed);
      setAlbums(results);
    } catch (err) {
      setAlbums([]);
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (email) {
      loadAlbums(email);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const onSubmit = async (event) => {
    event.preventDefault();
    await loadAlbums(email);
  };

  return (
    <div className="page-frame mx-auto max-w-6xl px-6 py-10">
      <div className="grid gap-8 lg:grid-cols-[0.95fr_1.05fr] lg:items-start">
        <section className="surface-dark p-8 md:p-10">
          <p className="eyebrow mb-3 text-pink-200">Guest albums</p>
          <h1 className="hero-display">Open your invited albums without the link.</h1>
          <p className="hero-copy mt-4">
            Use the same email you entered when you first joined. We’ll show the albums already tied to that address so you can come back later from any device.
          </p>

          <form onSubmit={onSubmit} className="mt-8 space-y-4">
            <label className="block text-sm font-medium text-white/80" htmlFor="guest-albums-email">
              Email address
            </label>
            <input
              id="guest-albums-email"
              type="email"
              value={email}
              readOnly
              placeholder="you@example.com"
              className="input-field border-white/20 bg-white/95 text-ink placeholder:text-slate-400"
            />
            <button type="submit" className="btn-primary w-full justify-center">
              {loading ? "Loading albums..." : "Find my albums"}
            </button>
          </form>

          <div className="mt-6 rounded-[24px] border border-white/10 bg-white/10 p-5 text-sm text-white/80">
            <p className="font-semibold text-white">How it works</p>
            <p className="mt-2 leading-7">
              Join once with the invite link, then save the same email here later to reopen your albums directly.
            </p>
          </div>

          <div className="mt-6 flex flex-wrap gap-3">
            <Link to="/guest-login" className="btn-secondary !border-white/20 !bg-white/10 !text-white">
              Back to guest login
            </Link>
            <Link to="/" className="btn-secondary !border-white/20 !bg-white/10 !text-white">
              Home
            </Link>
          </div>
        </section>

        <section className="card">
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="eyebrow mb-2">Saved access</p>
              <h2 className="section-title text-3xl">Your invited albums</h2>
            </div>
            <span className="chip">{albums.length} found</span>
          </div>

          {error ? <p className="mt-4 text-sm text-pink-dark">{error}</p> : null}

          {!error && !loading && albums.length === 0 ? (
            <div className="mt-6 rounded-[24px] border border-dashed border-ink/15 bg-white/60 p-6 text-sm text-muted">
              No albums are linked to this email yet. Try the invite link once so we can save it here for next time.
            </div>
          ) : null}

          <div className="mt-6 space-y-4">
            {albums.map((album) => (
              <button
                key={`${album.event_id}-${album.guest_id}`}
                type="button"
                onClick={() => navigate(`/join/${album.invite_slug}/gallery/${album.guest_id}`)}
                className="card-soft w-full text-left transition hover:-translate-y-0.5 hover:shadow-[0_20px_60px_rgba(27,18,53,0.12)]"
              >
                <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <p className="font-display text-2xl font-semibold text-ink">{album.event_name}</p>
                    <p className="mt-1 text-sm text-muted">
                      {album.display_name ? `${album.display_name} · ` : ""}
                      {album.photo_count} photo{album.photo_count === 1 ? "" : "s"}
                      {album.event_date ? ` · ${new Date(album.event_date).toLocaleDateString()}` : ""}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="chip">Open album</span>
                    <span className={`chip ${album.has_face_encoding ? "" : "border-amber-200 bg-amber-50 text-amber-700"}`}>
                      {album.has_face_encoding ? "Face scan saved" : "Complete selfie scan first"}
                    </span>
                  </div>
                </div>
              </button>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
