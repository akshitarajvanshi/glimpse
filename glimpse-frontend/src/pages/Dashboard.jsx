import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../lib/api";

const VISIBILITY = [
  { id: "private", label: "Private", detail: "Only you can see this space until you share a guest link." },
  { id: "public", label: "Public", detail: "Anyone can browse the album without signing in." },
];

export default function Dashboard() {
  const [events, setEvents] = useState(null);
  const [error, setError] = useState("");
  const [showForm, setShowForm] = useState(false);

  const [name, setName] = useState("");
  const [eventDate, setEventDate] = useState("");
  const [privacyMode, setPrivacyMode] = useState("private");
  const [creating, setCreating] = useState(false);
  const baseUrl = window.location.origin;

  const loadEvents = async () => {
    try {
      setEvents(await api.listEvents());
    } catch (err) {
      setError(err.message);
    }
  };

  useEffect(() => {
    loadEvents();
  }, []);

  const onCreate = async (e) => {
    e.preventDefault();
    setCreating(true);
    setError("");
    try {
      await api.createEvent({
        name,
        event_date: eventDate ? new Date(eventDate).toISOString() : null,
        storage_tier: "celebration",
        privacy_mode: privacyMode,
      });
      setName("");
      setEventDate("");
      setPrivacyMode("private");
      setShowForm(false);
      await loadEvents();
    } catch (err) {
      setError(err.message);
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="page-frame mx-auto max-w-6xl px-6 py-10">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="eyebrow mb-2">Your events</p>
          <h1 className="section-title">Dashboard</h1>
        </div>
        <button onClick={() => setShowForm((s) => !s)} className="btn-primary">
          {showForm ? "Cancel" : "+ New event"}
        </button>
      </div>

      {showForm && (
        <form onSubmit={onCreate} className="card mt-8 space-y-4">
          <div>
            <label className="mb-1.5 block font-body text-sm font-medium text-ink">Event name</label>
            <input
              className="input-field bg-white"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Riya & Arjun's Wedding"
            />
          </div>
          <div>
            <label className="mb-1.5 block font-body text-sm font-medium text-ink">Event date</label>
            <input
              type="date"
              className="input-field bg-white"
              value={eventDate}
              onChange={(e) => setEventDate(e.target.value)}
            />
          </div>
          <div>
            <label className="mb-2 block font-body text-sm font-medium text-ink">Visibility</label>
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {VISIBILITY.map((v) => (
                <button
                  type="button"
                  key={v.id}
                  onClick={() => setPrivacyMode(v.id)}
                  className={`rounded-xl border p-4 text-left transition ${
                    privacyMode === v.id ? "border-pink bg-white ring-1 ring-pink" : "border-ink/10 bg-white/60"
                  }`}
                >
                  <p className="font-body font-semibold text-ink">{v.label}</p>
                  <p className="mt-1 font-body text-xs text-muted">{v.detail}</p>
                </button>
              ))}
            </div>
          </div>

          {error && <p className="font-body text-sm text-pink-dark">{error}</p>}

          <button type="submit" disabled={creating} className="btn-primary">
            {creating ? "Creating…" : "Create event"}
          </button>
        </form>
      )}

      <div className="mt-10 grid grid-cols-1 gap-5 md:grid-cols-2">
        {events === null && !error && <p className="font-body text-muted">Loading events…</p>}
        {error && !showForm && <p className="font-body text-sm text-pink-dark">{error}</p>}
        {events?.length === 0 && (
          <div className="card md:col-span-2">
            <p className="font-body text-muted">
              No events yet. Create your first one to get an invite link.
            </p>
          </div>
        )}
        {events?.map((ev) => (
          <Link
            to={`/events/${ev.id}`}
            key={ev.id}
            className="card block transition hover:-translate-y-1 hover:shadow-[0_24px_80px_rgba(27,18,53,0.14)]"
          >
            <p className="font-display text-xl font-semibold text-ink">{ev.name}</p>
            <p className="mt-1 font-body text-sm text-muted">
              {ev.event_date ? new Date(ev.event_date).toLocaleDateString() : "No date set"} ·{" "}
              {ev.privacy_mode === "public" ? "Public" : "Private"}
            </p>
            <p className="mt-3 font-mono text-xs text-pink">{baseUrl}/join/{ev.invite_slug}</p>
          </Link>
        ))}
      </div>
    </div>
  );
}
