# Glimpse — Backend (Base Model)

A working FastAPI backend for **Glimpse** event photography and face matching.

## What's actually implemented

- **Auth**: email OTP on sign-up and every password sign-in, single-use
  password reset links, JWT sessions, and hashed passwords. Google OAuth
  is still a stub.
- **Events**: organisers create events, get a shareable invite slug
  (`glimpse.app/<slug>`), set a storage tier (Pop-Up / Celebration / Festival).
- **Guests**: join an event via invite link with no account needed,
  upload a selfie, and get their matched gallery.
- **Photos**: organisers bulk-upload event photos.
- **Privacy controls**: guests can delete their selfie + face data
  at any time (`DELETE /events/{slug}/guests/{guest_id}`).

The upload path preserves original files and runs face detection afterward.

## Face matching

The backend uses OpenCV YuNet detection, landmark alignment, and SFace's
128-dimensional trained identity embeddings. Recognition runs locally.
Install the checksum-verified model weights before starting:

```bash
python scripts/setup_face_models.py
```

`SFACE_MATCH_THRESHOLD=1.0` is the default maximum normalized L2 distance
(cosine similarity at least 0.5). This is stricter than OpenCV's example
threshold of 1.128. The old `FACE_MATCH_THRESHOLD` setting is intentionally
ignored because LBP distances are not comparable. Tune only against labeled
same-person and different-person examples from your actual event conditions;
no threshold guarantees perfect accuracy. Tiny faces under 40 pixels are skipped.

Model identity is stored with each embedding. Legacy or malformed embeddings
are never matched. On startup, old photos and saved selfies are reprocessed in
the background, including photos that previously had no detected faces. Guests
without a usable saved selfie must upload another one. Missing model files fail
explicitly; the app never falls back to texture matching.

Model sources and licenses: [YuNet](https://github.com/opencv/opencv_zoo/tree/main/models/face_detection_yunet)
and [SFace](https://github.com/opencv/opencv_zoo/tree/main/models/face_recognition_sface).
OpenCV's [recognition tutorial](https://docs.opencv.org/4.11.0/d0/dd4/tutorial_dnn_face.html)
describes alignment and distance thresholds.

## Project structure

```
app/
  main.py           # FastAPI app, CORS, static file serving
  database.py       # SQLAlchemy engine/session (SQLite by default)
  models.py         # User, Event, Guest, Photo, PhotoFace, Favorite
  schemas.py        # Pydantic request/response models
  auth.py           # JWT + bcrypt helpers, get_current_user dependency
  matching.py       # Face descriptor distance/threshold logic
  routers/
    auth.py         # /auth/register, /auth/login, /auth/me
    events.py       # /events (create/list/get), /events/join/{slug}
    guests.py       # guest join, selfie, encoding, gallery, favorites, delete
    photos.py       # organiser bulk photo upload, face submission
```

## Running it locally

```bash
cd glimpse-backend
pip install -r requirements.txt
python scripts/setup_face_models.py
cp .env.example .env   # edit SECRET_KEY at minimum
uvicorn app.main:app --reload
```

Then open **http://localhost:8000/docs** — full interactive Swagger UI
for every endpoint, ready to try immediately.

## Email verification setup

By default, sign-up codes, login codes, and reset links appear in the backend
terminal during local development. To send real emails:

1. Add SMTP credentials to `.env`.
2. Restart the backend.
3. Register, sign in, or request a password reset.

Recommended environment values:

```bash
FRONTEND_URL=http://127.0.0.1:5173
SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_USER=your-email@gmail.com
SMTP_PASS=your-app-password
FROM_EMAIL=your-email@gmail.com
SMTP_USE_SSL=false
SMTP_USE_STARTTLS=true
EMAIL_FALLBACK_TO_CONSOLE=false
```

If you use Gmail, create an app password first. The normal account
password will usually be rejected.

Sign-up and login codes expire after 10 minutes, allow five attempts, and
can be used only once. Reset links expire after 30 minutes and can be used
only once. Password resets invalidate existing sessions. The API does not
return codes or reset links in its responses.

## A note on the `bcrypt` dependency

`passlib==1.7.4` is incompatible with `bcrypt>=4.0` (a known upstream bug —
it throws `password cannot be longer than 72 bytes` on *every* password,
not just long ones). This repo pins `bcrypt==3.2.2` to avoid it. If you
upgrade passlib later, re-check this.

## What's NOT built yet (on purpose — this is the base, not the whole app)

- **Frontend** — no React app yet. Every endpoint above is ready for one
  to call. (Natural next part to build — happy to do this next.)
- **Google OAuth** — stubbed, not wired to real Google verification.
- **S3/Cloudinary storage** — currently saves photos to a local `uploads/`
  folder. Swapping this in means changing `photos.py`/`guests.py` file-write
  calls to upload calls instead; the DB schema (`file_path`) doesn't need
  to change if you store the resulting URL there.
- **Postgres/Redis** — SQLite works fine for dev; `DATABASE_URL` in `.env`
  is the only thing to change to point at Postgres. Redis (sessions/caching)
  isn't used yet since JWT is stateless.
- **Storage quota enforcement** per tier (20GB/100GB/500GB) — the tiers are
  stored but not yet enforced on upload.
- **Payments/billing** for the pricing tiers.

## Suggested next steps, in order

1. **Frontend** (React + Tailwind) — organiser dashboard + guest
   join/gallery flow, calling the endpoints above.
2. **Real cloud storage** (S3) once you're past local dev.
3. **Google OAuth**.
4. **Storage quota + billing.**
