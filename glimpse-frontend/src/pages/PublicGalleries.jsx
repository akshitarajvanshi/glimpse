import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api, fileUrl } from "../lib/api";

export default function PublicGalleries() {
  const navigate = useNavigate();
  const [galleries, setGalleries] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;

    const load = async () => {
      try {
        const data = await api.listPublicGalleries();
        if (active) setGalleries(data);
      } catch (err) {
        if (active) setError(err.message);
      } finally {
        if (active) setLoading(false);
      }
    };

    load();
    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="page-frame mx-auto max-w-6xl px-6 py-10">
      <div className="panel-accent overflow-hidden p-8 text-white">
        <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
          <div className="max-w-2xl">
            <p className="eyebrow mb-3 text-pink-200">Signed-in sample galleries</p>
            <h1 className="hero-display">Explore real creator uploads that were made public on the site.</h1>
            <p className="hero-copy mt-4">
              These galleries are pulled from actual creator events that were shared publicly. Create an account, then browse them from your dashboard.
            </p>
          </div>
          <div className="space-y-3 text-sm text-white/75">
            <p>Shows real uploaded photos only.</p>
            <p>
              Need your own event?{" "}
              <Link to="/dashboard" className="font-semibold text-pink-200 hover:text-white">
                Open the dashboard
              </Link>
              .
            </p>
          </div>
        </div>
      </div>

      {loading ? (
        <div className="mt-8 grid gap-6 lg:grid-cols-3">
          {[0, 1, 2].map((index) => (
            <div key={index} className="h-96 animate-pulse rounded-[28px] border border-white/70 bg-white/70" />
          ))}
        </div>
      ) : galleries.length > 0 ? (
        <div className="mt-8 grid gap-6 lg:grid-cols-3">
          {galleries.map((gallery) => (
            <article
              key={gallery.invite_slug}
              className="group overflow-hidden rounded-[28px] border border-white/70 bg-white/80 shadow-[0_18px_60px_rgba(27,18,53,0.08)] transition duration-300 hover:-translate-y-1 hover:shadow-[0_24px_80px_rgba(27,18,53,0.14)]"
            >
              <div className="h-44 overflow-hidden bg-gradient-to-br from-pink-500 via-fuchsia-500 to-amber-400">
                {gallery.cover_photo_path ? (
                  <img
                    src={fileUrl(`/files/${gallery.cover_photo_path}`)}
                    alt={gallery.name}
                    className="h-full w-full object-cover transition duration-500 group-hover:scale-105"
                  />
                ) : null}
              </div>
              <div className="p-6">
                <p className="eyebrow">Public library</p>
                <h2 className="mt-2 font-display text-2xl font-semibold text-ink">{gallery.name}</h2>
                <p className="mt-1 text-sm font-medium text-indigo-600">Shared by {gallery.organiser_name || "Creator"}</p>
                <p className="mt-3 text-sm text-muted">{gallery.photo_count} real uploaded photo{gallery.photo_count === 1 ? "" : "s"}</p>
                <button onClick={() => navigate(`/album/${gallery.invite_slug}`)} className="btn-primary mt-6">
                  Explore photos
                </button>
              </div>
            </article>
          ))}
        </div>
      ) : (
        <div className="card mt-8 text-center">
          <p className="section-title text-3xl">No public galleries yet</p>
          <p className="section-copy mt-4">
            Public galleries will appear here once a creator marks an event public and uploads photos.
          </p>
          <Link to="/dashboard" className="btn-primary mt-6 inline-flex">
            Create a public event
          </Link>
        </div>
      )}

      {error ? (
        <div className="card mt-8 text-center">
          <p className="section-title text-3xl">Could not load public galleries</p>
          <p className="section-copy mt-4">{error}</p>
        </div>
      ) : null}
    </div>
  );
}
