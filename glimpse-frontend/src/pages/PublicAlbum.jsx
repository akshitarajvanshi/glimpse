import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { api, fileUrl } from "../lib/api";

export default function PublicAlbum() {
  const { slug } = useParams();
  const [event, setEvent] = useState(null);
  const [photos, setPhotos] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;

    const load = async () => {
      try {
        const [ev, ph] = await Promise.all([api.getPublicEvent(slug), api.listPublicPhotos(slug)]);
        if (!active) return;
        setEvent(ev);
        setPhotos(ph);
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
  }, [slug]);

  if (loading) {
    return (
      <div className="page-frame mx-auto max-w-6xl px-6 py-10">
        <div className="h-80 animate-pulse rounded-[32px] bg-white/70" />
      </div>
    );
  }

  if (error || !event) {
    return (
      <div className="page-frame mx-auto max-w-3xl px-6 py-14">
        <div className="card text-center">
          <p className="eyebrow mb-3">Public gallery</p>
          <h1 className="section-title">Gallery not found</h1>
          <p className="section-copy mt-4">
            {error || "That public gallery is unavailable right now."}
          </p>
          <Link to="/public-galleries" className="btn-primary mt-6 inline-flex">
            Back to public galleries
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="page-frame mx-auto max-w-6xl px-6 py-10">
      <div className="panel-accent overflow-hidden p-8 text-white">
        <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
          <div className="max-w-2xl">
            <p className="eyebrow mb-3 text-pink-200">Public sample gallery</p>
            <h1 className="hero-display">{event.name}</h1>
            <p className="hero-copy mt-4">
              This gallery uses real photos uploaded by a creator who chose to make the event public. Sign up to browse more public albums from real uploads on the site.
            </p>
          </div>
          <div className="space-y-3 text-sm text-white/75">
            <p>Shared by <span className="font-semibold text-white">{event.organiser_name || "Creator"}</span></p>
            <p>{photos.length} uploaded photo{photos.length === 1 ? "" : "s"} in this public library.</p>
          </div>
        </div>
        <div className="mt-6 flex flex-wrap gap-3 text-sm">
          <Link to="/public-galleries" className="btn-secondary !border-white/20 !bg-white/10 !text-white">
            Back to samples
          </Link>
          <Link to="/dashboard" className="btn-secondary !border-white/20 !bg-white/10 !text-white">
            Open dashboard
          </Link>
        </div>
      </div>

      <div className="mt-8 grid gap-6 lg:grid-cols-[1.1fr_0.9fr]">
        <div className="grid gap-4 sm:grid-cols-2">
          {photos.length > 0 ? (
            photos.map((photo) => (
              <div
                key={photo.id}
                className="overflow-hidden rounded-[28px] border border-white/70 bg-white/80 shadow-[0_18px_60px_rgba(27,18,53,0.08)]"
              >
                <img src={fileUrl(`/files/${photo.file_path}`)} alt={photo.original_filename || "Public event photo"} className="h-64 w-full object-cover" />
              </div>
            ))
          ) : (
            <div className="card sm:col-span-2">
              <p className="section-title text-3xl">No photos yet</p>
              <p className="section-copy mt-4">
                This public event is available, but its creator has not uploaded photos yet.
              </p>
            </div>
          )}
        </div>

        <div className="card h-fit">
          <p className="eyebrow mb-3">What you can do</p>
          <h2 className="section-title text-3xl">Real uploads, real people</h2>
          <p className="section-copy mt-4">
            Public albums are built from actual creator uploads on the website. After signup, you can browse them and use the guest flow on your own event.
          </p>
          <div className="mt-6 space-y-3">
            {[
              "Browse the full public album",
              "Create an account to keep your preferences",
            ].map((item) => (
              <div key={item} className="panel-tight !border-ink/10 !bg-cream/70">
                <p className="font-semibold text-ink">{item}</p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
