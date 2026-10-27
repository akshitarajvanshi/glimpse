import { useEffect, useRef, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";
import Viewfinder from "../components/Viewfinder";
import SelfieStudio from "../components/SelfieStudio";

const STEPS = {
  LOADING: "loading",
  NOT_FOUND: "not_found",
  JOIN: "join",
  SELFIE: "selfie",
  SCANNING: "scanning",
  NO_FACE: "no_face",
};

export default function GuestJoin() {
  const { user } = useAuth();
  const { slug } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const [step, setStep] = useState(STEPS.LOADING);
  const [event, setEvent] = useState(null);
  const [name, setName] = useState("");
  const [email, setEmail] = useState(user?.email || "");
  const [consent, setConsent] = useState(false);
  const [error, setError] = useState("");
  const [guestId, setGuestId] = useState(null);
  const [previewUrl, setPreviewUrl] = useState(null);
  const previewUrlRef = useRef(null);

  useEffect(() => {
    return () => {
      if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
    };
  }, []);

  useEffect(() => {
    api
      .getEventByInvite(slug)
      .then((ev) => {
        setEvent(ev);
        if (location.state?.guestName) {
          setName(location.state.guestName);
        }
        setStep(STEPS.JOIN);
      })
      .catch(() => setStep(STEPS.NOT_FOUND));
  }, [slug, location.state]);

  const onJoin = async (e) => {
    e.preventDefault();
    setError("");
    try {
      const guest = await api.joinEvent(slug, {
        email: email.trim() || undefined,
        display_name: name,
        consent_given: consent,
      });
      setGuestId(guest.id);
      setStep(STEPS.SELFIE);
    } catch (err) {
      setError(err.message);
    }
  };

  const handleSelfie = async ({ file, previewUrl: nextPreviewUrl }) => {
    if (!file) return;
    setError("");
    if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
    previewUrlRef.current = nextPreviewUrl;
    setPreviewUrl(nextPreviewUrl);
    setStep(STEPS.SCANNING);

    try {
      await api.uploadSelfie(slug, guestId, file);
      navigate(`/join/${slug}/gallery/${guestId}`);
    } catch (err) {
      setError(err.message);
      if (String(err.message || "").toLowerCase().includes("face")) {
        setStep(STEPS.NO_FACE);
      } else {
        setStep(STEPS.SELFIE);
      }
    }
  };

  if (step === STEPS.LOADING) {
    return <div className="page-frame mx-auto max-w-md px-6 py-24 text-center font-body text-muted">Loading event...</div>;
  }

  if (step === STEPS.NOT_FOUND) {
    return (
      <div className="page-frame mx-auto max-w-md px-6 py-24 text-center">
        <div className="card">
          <p className="section-title">Invite link not found</p>
          <p className="mt-2 font-body text-muted">
          This event may have ended, or the link was typed incorrectly.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="page-frame mx-auto flex min-h-[75vh] max-w-6xl flex-col justify-center px-6 py-10">
      {step === STEPS.JOIN && (
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-[0.95fr_1.05fr] lg:items-start">
          <div className="surface-dark p-8">
            <p className="eyebrow mb-3 text-pink-200">Viewer access</p>
            <h1 className="hero-display">{event.name}</h1>
            <p className="hero-copy mt-4">
              Join with this link to find every photo of you from this event. Take or upload one clear selfie to begin.
            </p>
            <div className="mt-6 space-y-3">
              <div className="panel-tight !bg-white/10 !border-white/10 !text-white">
                <p className="font-semibold">Selfie scan</p>
                <p className="mt-1 text-sm text-white/70">Your selfie is scanned securely on the server.</p>
              </div>
              <div className="panel-tight !bg-white/10 !border-white/10 !text-white">
                <p className="font-semibold">Delete anytime</p>
                <p className="mt-1 text-sm text-white/70">You can remove your selfie and face data later.</p>
              </div>
            </div>
          </div>

          <div className="card">
            <form onSubmit={onJoin} className="space-y-4">
              <div>
                <label className="mb-1.5 block font-body text-sm font-medium text-ink">Your name</label>
                <input
                  className="input-field"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Aanya"
                />
              </div>
              <div>
                <label className="mb-1.5 block font-body text-sm font-medium text-ink">Email address</label>
                <input
                  className="input-field"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                />
                <p className="mt-2 text-xs text-muted">
                  Contact email for this event. Your matches remain linked to your signed-in account.
                </p>
              </div>
              <label className="flex items-start gap-3 rounded-2xl border border-ink/10 bg-mist/70 p-4 font-body text-sm text-muted">
                <input
                  type="checkbox"
                  checked={consent}
                  onChange={(e) => setConsent(e.target.checked)}
                  className="mt-0.5"
                />
                I agree to a server-side face scan so Glimpse can find my photos. I can delete this anytime.
              </label>
              {error && <p className="font-body text-sm text-pink-dark">{error}</p>}

              <button type="submit" disabled={!consent} className="btn-primary w-full">
                Continue
              </button>
            </form>
          </div>
        </div>
      )}

      {(step === STEPS.SELFIE || step === STEPS.NO_FACE) && (
        <div className="text-center">
          <p className="eyebrow mb-3">Step 2 of 2</p>
          <h1 className="section-title">Take or upload a selfie</h1>
          <p className="section-copy mx-auto">
            One clear shot of your face is all it takes. You can crop it before the server scans it.
          </p>

          <div className="mx-auto mt-8 max-w-3xl">
            <SelfieStudio onConfirm={handleSelfie} />
          </div>

          {step === STEPS.NO_FACE && (
            <p className="mt-4 font-body text-sm text-pink-dark">
              We couldn't find one clear face in that photo. Try again with better lighting and face the camera directly.
            </p>
          )}
          {error && <p className="mt-4 font-body text-sm text-pink-dark">{error}</p>}
        </div>
      )}

      {step === STEPS.SCANNING && (
        <div className="text-center">
          <p className="eyebrow mb-3">Just a moment</p>
          <h1 className="section-title">Reading your face...</h1>
          <div className="mt-8 flex justify-center">
            <Viewfinder color="text-pink" active className="rounded-[28px]">
              <div className="h-56 w-56 overflow-hidden rounded-[28px] bg-white shadow-[0_18px_60px_rgba(27,18,53,0.08)]">
                {previewUrl && <img src={previewUrl} alt="Your selfie" className="h-full w-full object-cover" />}
              </div>
            </Viewfinder>
          </div>
          <p className="mt-6 font-body text-sm text-muted">Your selfie is checked on the server, then your matches are opened.</p>
        </div>
      )}

    </div>
  );
}
