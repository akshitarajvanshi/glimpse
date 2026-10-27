import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { api, fileUrl } from "../lib/api";
import Viewfinder from "../components/Viewfinder";

const VIEWS = {
  matches: "matches",
  all: "all",
};

export default function GuestGallery() {
  const { slug, guestId } = useParams();
  const [matches, setMatches] = useState(null);
  const [allPhotos, setAllPhotos] = useState(null);
  const [selectedPhoto, setSelectedPhoto] = useState(null);
  const [error, setError] = useState("");
  const [favorites, setFavorites] = useState(new Set());
  const [deleted, setDeleted] = useState(false);
  const [revoked, setRevoked] = useState(false);
  const [view, setView] = useState(VIEWS.matches);
  const [loadingBrowse, setLoadingBrowse] = useState(false);

  useEffect(() => {
    Promise.all([api.getGuestGallery(slug, guestId), api.listGuestPhotos(slug, guestId)])
      .then(([matchedPhotos, photos]) => {
        setMatches(matchedPhotos);
        setAllPhotos(photos);
      })
      .catch((err) => setError(err.message));
  }, [slug, guestId]);

  useEffect(() => {
    const onKeyDown = (event) => {
      if (event.key === "Escape") {
        setSelectedPhoto(null);
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const toggleFavorite = async (photoId) => {
    if (favorites.has(photoId)) return;
    try {
      await api.addFavorite(slug, guestId, photoId);
      setFavorites((prev) => new Set(prev).add(photoId));
    } catch (err) {
      setError(err.message);
    }
  };

  const download = (photo) => {
    const link = document.createElement("a");
    link.href = fileUrl(photo.file_url || photo.file_path || "");
    link.download = `glimpse-${photo.photo_id || photo.id}.jpg`;
    link.target = "_blank";
    link.rel = "noopener";
    link.click();
  };

  const loadAllPhotos = async () => {
    try {
      setLoadingBrowse(true);
      const photos = await api.listGuestPhotos(slug, guestId);
      setAllPhotos(photos);
      setView(VIEWS.all);
      setError("");
    } catch (err) {
      setError(err.message);
    } finally {
      setLoadingBrowse(false);
    }
  };

  const onDeleteData = async () => {
    if (!confirm("This permanently deletes your selfie and face data from this event. Continue?")) return;
    try {
      await api.deleteGuestData(slug, guestId);
      setDeleted(true);
    } catch (err) {
      setError(err.message);
    }
  };

  const onRevokeConsent = async () => {
    if (!confirm("This removes your stored selfie and face encoding from this event. Continue?")) return;
    try {
      await api.updateGuestConsent(slug, guestId, false);
      setRevoked(true);
    } catch (err) {
      setError(err.message);
    }
  };

  if (deleted || revoked) {
    return (
      <div className="page-frame mx-auto max-w-md px-6 py-24 text-center">
        <div className="card">
          <p className="section-title">{deleted ? "Your data has been deleted" : "Face consent has been revoked"}</p>
          <p className="mt-2 font-body text-muted">
            {deleted
              ? "Your selfie and face data are permanently removed from this event."
              : "Your selfie and face data are no longer stored for matching in this event."}
          </p>
        </div>
      </div>
    );
  }

  const currentPhotos = view === VIEWS.all ? allPhotos : matches;

  const title = view === VIEWS.all
    ? "Browse the event photos"
    : matches
      ? `${matches.length} photo${matches.length !== 1 ? "s" : ""} found of you`
      : "Your gallery";

  const subtitle = view === VIEWS.all
    ? "Browse the full event album."
    : "Face matching finds solo shots and group photos where you appear.";

  return (
    <div className="page-frame mx-auto max-w-6xl px-6 py-10">
      <div className="grid gap-8 lg:grid-cols-[1.04fr_0.96fr] lg:items-start">
        <div className="surface-dark p-8 md:p-10">
          <p className="eyebrow mb-3 text-pink-200">Viewer gallery</p>
          <h1 className="font-display text-4xl font-semibold leading-[1.04] tracking-tight text-white md:text-5xl">
            {title}
          </h1>
          <p className="mt-4 max-w-xl font-body text-base leading-7 text-white/82 md:text-lg md:leading-8">
            {subtitle}
          </p>

          <div className="mt-7 grid gap-3 sm:grid-cols-2">
            <button
              onClick={() => setView(VIEWS.matches)}
              className={`rounded-2xl border px-4 py-3 text-left transition ${
                view === VIEWS.matches ? "border-white/30 bg-white/16 text-white" : "border-white/10 bg-white/8 text-white/82"
              }`}
            >
              <p className="font-semibold">My matches</p>
              <p className="mt-1 text-sm text-white/70">Photos matched to your selfie.</p>
            </button>
            <button
              onClick={loadAllPhotos}
              className={`rounded-2xl border px-4 py-3 text-left transition ${
                view === VIEWS.all ? "border-white/30 bg-white/16 text-white" : "border-white/10 bg-white/8 text-white/82"
              }`}
            >
              <p className="font-semibold">Full album</p>
              <p className="mt-1 text-sm text-white/70">{loadingBrowse ? "Loading..." : "See every photo."}</p>
            </button>
          </div>
        </div>

        <div className="card">
          <div className="rounded-[24px] border border-ink/10 bg-surface-2 p-4">
            <p className="font-semibold text-ink">Want to come back without the invite link?</p>
            <p className="mt-1 text-sm text-muted">
              Use the same email from check-in to reopen this and other invited albums later.
            </p>
            <Link to="/guest-albums" className="mt-4 inline-flex text-sm font-semibold text-pink transition hover:text-pink-dark">
              Open saved albums →
            </Link>
          </div>
        </div>
      </div>

      {error && <p className="mt-5 font-body text-sm text-pink-dark">{error}</p>}

      {view === VIEWS.matches && matches?.length === 0 && (
        <p className="mt-6 font-body text-muted">
          No face matches yet—the creator may still be uploading photos. Check back later.
        </p>
      )}

      <div className="mt-8 grid grid-cols-2 gap-4 sm:grid-cols-2 md:grid-cols-4">
        {currentPhotos?.map((photo) => {
          const photoId = photo.photo_id || photo.id;
          const photoUrl = fileUrl(photo.file_url || photo.file_path || "");
          const isMatchPhoto = Boolean(photo.photo_id);
          return (
            <div key={photoId} className="group relative">
              <Viewfinder color="text-amber" className="block">
                <button
                  type="button"
                  onClick={() => setSelectedPhoto(photo)}
                  className="block w-full overflow-hidden rounded-[20px] text-left shadow-[0_18px_60px_rgba(27,18,53,0.08)] outline-none transition hover:scale-[1.01] focus-visible:ring-2 focus-visible:ring-pink"
                >
                  <div className="aspect-square bg-white">
                    <img
                      src={photoUrl}
                      alt={photo.original_filename || "Event photo"}
                      className="h-full w-full object-cover"
                    />
                  </div>
                </button>
              </Viewfinder>
              <div className="mt-2 flex items-center justify-between px-1">
                {isMatchPhoto ? (
                  <button
                    onClick={() => toggleFavorite(photoId)}
                    className={`text-lg transition ${favorites.has(photoId) ? "text-pink" : "text-ink/25 hover:text-pink"}`}
                    aria-label="Favorite"
                  >
                    ♥
                  </button>
                ) : (
                  <span className="text-sm text-muted">Browse</span>
                )}
                <button onClick={() => download(photo)} className="font-body text-xs font-medium text-muted hover:text-ink">
                  Download
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {selectedPhoto && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
          onClick={() => setSelectedPhoto(null)}
          role="presentation"
        >
          <div
            className="relative w-full max-w-5xl overflow-hidden rounded-[28px] bg-white shadow-[0_30px_120px_rgba(0,0,0,0.35)]"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-4 border-b border-ink/10 px-5 py-4">
              <div>
                <p className="eyebrow mb-1">Full photo</p>
                <p className="font-display text-lg font-semibold text-ink">
                  {selectedPhoto.original_filename || "Event photo"}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedPhoto(null)}
                className="rounded-full border border-ink/10 px-4 py-2 text-sm font-medium text-ink transition hover:border-pink hover:text-pink"
              >
                Close
              </button>
            </div>

            <div className="grid gap-0 lg:grid-cols-[1.4fr_0.6fr]">
              <div className="bg-black">
                <img
                  src={fileUrl(selectedPhoto.file_url || selectedPhoto.file_path || "")}
                  alt={selectedPhoto.original_filename || "Event photo"}
                  className="max-h-[80vh] w-full object-contain"
                />
              </div>

              <div className="space-y-4 p-5">
                <div>
                  <p className="font-semibold text-ink">Photo details</p>
                  <p className="mt-1 text-sm text-muted">
                    {selectedPhoto.event_name || "Event photo"} {selectedPhoto.distance ? `· match distance ${selectedPhoto.distance}` : ""}
                  </p>
                </div>

                {selectedPhoto.matched_guests?.length ? (
                  <div>
                    <p className="font-semibold text-ink">Registered guests in this photo</p>
                    <div className="mt-3 flex flex-wrap gap-2">
                      {selectedPhoto.matched_guests.map((guest) => (
                        <div
                          key={guest.id}
                          className="inline-flex items-center gap-2 rounded-full border border-ink/10 bg-surface-2 px-2 py-1"
                        >
                          <span className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-gradient-to-br from-pink to-amber text-[11px] font-semibold text-white">
                            {guest.initials}
                          </span>
                          <span className="max-w-[10rem] truncate text-sm font-medium text-ink">
                            {guest.display_name || "Guest"}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                ) : null}

                <button
                  type="button"
                  onClick={() => download(selectedPhoto)}
                  className="btn-primary w-full justify-center"
                >
                  Download photo
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {allPhotos && (
        <div className="mt-16 border-t border-ink/10 pt-6">
          <div className="flex flex-wrap gap-4">
            <button onClick={onRevokeConsent} className="font-body text-sm text-muted underline hover:text-pink-dark">
              Revoke face consent
            </button>
            <button onClick={onDeleteData} className="font-body text-sm text-muted underline hover:text-pink-dark">
              Delete my selfie and face data
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
