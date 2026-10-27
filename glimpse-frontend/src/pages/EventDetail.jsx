import { useEffect, useRef, useState } from "react";
import { useParams } from "react-router-dom";
import { api, fileUrl } from "../lib/api";
import Viewfinder from "../components/Viewfinder";
import { PHOTO_UPLOAD_BATCH_SIZE, MAX_PHOTOS_PER_UPLOAD } from "../lib/imageUpload";
import { pickGoogleDriveImageFiles, prepareGoogleDrive } from "../lib/googleDrive";

const driveConfig = {
  apiKey: import.meta.env.VITE_GOOGLE_API_KEY,
  clientId: import.meta.env.VITE_GOOGLE_CLIENT_ID,
  appId: import.meta.env.VITE_GOOGLE_APP_ID,
};

export default function EventDetail() {
  const { eventId } = useParams();
  const [event, setEvent] = useState(null);
  const [photos, setPhotos] = useState([]);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [processing, setProcessing] = useState(false);
  const [importingDrive, setImportingDrive] = useState(false);
  const [updatingVisibility, setUpdatingVisibility] = useState(false);
  const [deletingPhotoId, setDeletingPhotoId] = useState("");
  const [copied, setCopied] = useState(false);
  const fileInputRef = useRef(null);

  useEffect(() => {
    if (driveConfig.apiKey && driveConfig.clientId) {
      prepareGoogleDrive().catch(() => {});
    }
  }, []);

  const load = async () => {
    try {
      const [ev, ph] = await Promise.all([api.getEvent(eventId), api.listPhotos(eventId)]);
      setEvent(ev);
      setPhotos(ph);
    } catch (err) {
      setError(err.message);
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [eventId]);

  useEffect(() => {
    if (!photos.some(photo => photo.indexing_status === "pending")) return;
    const timer = setInterval(() => api.listPhotos(eventId).then(setPhotos).catch(() => {}), 5000);
    return () => clearInterval(timer);
  }, [eventId, photos]);

  const inviteUrl = event ? `${window.location.origin}/join/${event.invite_slug}` : "";
  const publicAlbumUrl = event ? `${window.location.origin}/album/${event.invite_slug}` : "";

  const copyInvite = async () => {
    await navigator.clipboard.writeText(inviteUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  const copyPublicAlbum = async () => {
    await navigator.clipboard.writeText(publicAlbumUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  const toggleVisibility = async () => {
    const nextMode = event.privacy_mode === "public" ? "private" : "public";
    setUpdatingVisibility(true);
    setError("");
    try {
      const updated = await api.updateEvent(event.id, { privacy_mode: nextMode });
      setEvent(updated);
    } catch (err) {
      setError(err.message);
    } finally {
      setUpdatingVisibility(false);
    }
  };

  const deletePhoto = async (photoId) => {
    const ok = window.confirm("Delete this photo? This also removes its face data and any favorites.");
    if (!ok) return;

    setDeletingPhotoId(photoId);
    setError("");
    try {
      await api.deletePhoto(eventId, photoId);
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setDeletingPhotoId("");
    }
  };

  const handleFiles = async (fileList) => {
    if (processing) return;
    const files = [...fileList];
    if (!files.length) return;
    if (files.length > MAX_PHOTOS_PER_UPLOAD) {
      setError(`Select up to ${MAX_PHOTOS_PER_UPLOAD} photos at a time.`);
      if (fileInputRef.current) fileInputRef.current.value = "";
      return;
    }
    setError("");
    setProcessing(true);

    try {
      setStatus(`Uploading ${files.length} photo${files.length > 1 ? "s" : ""}...`);
      let done = 0;
      const failures = [];
      for (let start = 0; start < files.length; start += PHOTO_UPLOAD_BATCH_SIZE) {
        const batch = files.slice(start, start + PHOTO_UPLOAD_BATCH_SIZE);
        try {
          await api.uploadPhotos(eventId, batch);
        } catch (err) {
          failures.push(`${batch.length} photo${batch.length === 1 ? "" : "s"} (${batch.map(file => file.name).join(", ")}): ${err.message}`);
        }
        done += batch.length;
        setStatus(`Processed ${done} of ${files.length} photos. Originals preserved.`);
      }
      if (failures.length) setError(`${failures.length} upload(s) failed: ${failures.join(" ")}`);

      setStatus("");
      await load();
    } catch (err) {
      setError(err.message);
      setStatus("");
    } finally {
      setProcessing(false);
    }
  };

  const importFromDrive = async () => {
    if (processing) return;
    setError("");
    setProcessing(true);
    setImportingDrive(true);
    setStatus("Opening Google Drive...");
    try {
      const { imported, failures } = await pickGoogleDriveImageFiles({
        ...driveConfig,
        onProgress: (done, total) => setStatus(`Downloading ${done} of ${total} photos from Google Drive...`),
        onFiles: async (files) => {
          setStatus(`Uploading ${files.length} photos from Google Drive. Originals preserved...`);
          await api.uploadPhotos(eventId, files);
        },
      });
      setStatus(imported ? `Imported ${imported} photo${imported === 1 ? "" : "s"} from Google Drive. Originals preserved.` : "");
      if (failures.length) setError(`Some photos could not be imported: ${failures.join(" ")}`);
    } catch (err) {
      setError(err.message);
      setStatus("");
    } finally {
      await load();
      setProcessing(false);
      setImportingDrive(false);
    }
  };

  if (!event && !error) return <div className="page-frame mx-auto max-w-5xl px-6 py-14 font-body text-muted">Loading...</div>;
  if (error && !event) return <div className="page-frame mx-auto max-w-5xl px-6 py-14 font-body text-pink-dark">{error}</div>;

  return (
    <div className="page-frame mx-auto max-w-6xl px-6 py-10">
      <p className="eyebrow mb-2">Event</p>
      <h1 className="section-title">{event.name}</h1>

      <div className="card mt-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="font-body text-sm text-muted">Share this link so guests can join</p>
          <p className="mt-1 break-all font-mono text-sm text-ink">{inviteUrl}</p>
        </div>
        <div className="flex flex-wrap gap-3">
          <button onClick={copyInvite} className="btn-secondary !bg-white">
            {copied ? "Copied!" : "Copy invite link"}
          </button>
          <button onClick={toggleVisibility} className="btn-secondary !bg-white" disabled={updatingVisibility}>
            {updatingVisibility ? "Updating..." : event.privacy_mode === "public" ? "Make private" : "Make public"}
          </button>
          {event.privacy_mode === "public" && (
            <button onClick={copyPublicAlbum} className="btn-secondary !bg-white">
              Copy public album
            </button>
          )}
        </div>
      </div>

      <div className="mt-4 rounded-2xl border border-white/70 bg-white/80 px-5 py-4 font-body text-sm text-muted shadow-[0_14px_40px_rgba(27,18,53,0.06)] backdrop-blur-xl">
        {event.privacy_mode === "public"
          ? "This album is public. Anyone with the album link can browse the full gallery."
          : "This space is private by default. Only you can see it here until you share the guest invite link."}
      </div>

      <Viewfinder
        color="text-ink/25 hover:text-pink"
        className="mt-10 flex cursor-pointer flex-col items-center justify-center rounded-[28px] border-2 border-dashed border-ink/12 bg-white/80 px-6 py-14 text-center transition hover:border-pink"
        onClick={() => fileInputRef.current?.click()}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          handleFiles(e.dataTransfer.files);
        }}
      >
        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept="image/jpeg,image/png,image/webp"
          disabled={processing}
          className="hidden"
          onChange={(e) => handleFiles(e.target.files)}
        />
        <p className="font-body font-semibold text-ink">
          {processing ? status || "Working..." : "Drag and drop event photos, or click to browse"}
        </p>
        <p className="mt-1 font-body text-sm text-muted">
          Upload up to 100 photos at a time from your device or Google Drive. Original quality is preserved. Maximum 30 MB per photo.
        </p>
      </Viewfinder>

      <div className="mt-5 flex flex-col items-center gap-3 sm:flex-row sm:justify-center">
        <button type="button" disabled={processing} onClick={() => fileInputRef.current?.click()} className="btn-secondary !bg-white">
          Upload from device
        </button>
        <button type="button" disabled={processing} onClick={importFromDrive} className="btn-secondary !bg-white">
          {importingDrive ? "Importing from Google Drive..." : "Upload from Google Drive"}
        </button>
      </div>

      {status && <p role="status" className="mt-4 font-body text-sm text-muted">{status}</p>}
      {error && <p role="alert" className="mt-4 font-body text-sm text-pink-dark">{error}</p>}

      <div className="mt-10">
        <p className="font-body text-sm text-muted">
          {photos.length} photo{photos.length !== 1 ? "s" : ""} uploaded
          {photos.some(p => p.indexing_status === "pending") && " · Face indexing in progress…"}
          {photos.some(p => p.indexing_status === "failed") && " · Some face scans failed. Your originals are safe."}
        </p>
        <div className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4">
          {photos.map((p) => (
            <div key={p.id} className="group relative">
              <div className="aspect-square overflow-hidden rounded-[20px] bg-white shadow-[0_18px_60px_rgba(27,18,53,0.08)]">
                <img
                  src={fileUrl(`/files/${p.file_path}`)}
                  alt={p.original_filename || "Event photo"}
                  className="h-full w-full object-cover"
                  loading="lazy"
                  onError={(e) => (e.currentTarget.style.display = "none")}
                />
              </div>
              <button
                type="button"
                onClick={() => deletePhoto(p.id)}
                disabled={deletingPhotoId === p.id}
                title="Delete photo"
                aria-label="Delete photo"
                className="absolute right-2 top-2 inline-flex h-8 w-8 items-center justify-center rounded-full border border-white/60 bg-black/55 text-white shadow-lg backdrop-blur-sm transition hover:bg-pink hover:text-white disabled:opacity-50"
              >
                {deletingPhotoId === p.id ? <span className="text-[10px] font-semibold">...</span> : <TrashIcon className="h-4 w-4" />}
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function TrashIcon(props) {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" {...props}>
      <path
        d="M9 3.75h6m-8.25 3h10.5m-9 0 .75 12a1.5 1.5 0 001.5 1.5h3a1.5 1.5 0 001.5-1.5l.75-12m-6 0V5.25a1.5 1.5 0 011.5-1.5h1.5a1.5 1.5 0 011.5 1.5V6.75"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
