# Glimpse — Frontend

React + Tailwind app for **Glimpse**. Pairs with the `glimpse-backend`
FastAPI project — both together give you the full organiser + guest flow
from the pitch deck, working end to end.

Verified: `npm run build` succeeds, every page module compiles cleanly
under Vite, and the app was run against a live instance of the backend
during development (register -> create event -> upload photos -> guest
joins -> gallery). Basic face detection and descriptor matching run locally
on the backend with OpenCV and Glimpse's spatial LBP implementation.

## What's actually built

- **Organiser side**: register/login, dashboard (create + list events,
  pick a storage tier), event detail page with a shareable invite link,
  drag-and-drop bulk photo upload.
- **Account security**: six-digit email codes for registration and login,
  plus email-link password recovery.
- **Guest side**: no-account join via invite link, selfie capture/upload,
  matched gallery, full-album browsing, download, and a "delete my data" control.
- **Face matching**: an OpenCV frontal-face detector and an in-project
  spatial LBP descriptor process original-quality event photos and selfies.
  This prototype is less reliable than a trained face-recognition model.
- **The signature visual**: a reusable `<Viewfinder>` component — camera
  corner-brackets — wraps the hero graphic, the upload dropzone, the
  selfie capture box, and every matched photo. It's the one motif that
  ties the whole app together (see `src/components/Viewfinder.jsx`).
- **Design tokens**: deep ink/plum + pink/amber palette pulled from your
  deck, `Fraunces` (display serif) + `Inter` (body) + `IBM Plex Mono`
  (invite codes, technical bits) — all in `tailwind.config.js`.
- **Original-quality uploads**: select up to 100 photos per upload from your
  device. Files are sent in batches of 20 without resizing or recompression.

## Running it

```bash
npm install
cp .env.example .env   # point VITE_API_URL at your backend if not localhost:8000
npm run dev
```

Open http://localhost:5173. Make sure `glimpse-backend` is running on
port 8000 (or update `VITE_API_URL`), and that its `CORS_ORIGINS` includes
`http://localhost:5173` (it does, by default).

## Project structure

```
src/
  main.jsx, App.jsx        # entrypoint + all routing
  index.css                # Tailwind + design tokens + the .viewfinder motif
  lib/
    api.js                 # fetch wrapper for every backend endpoint
    imageUpload.js         # bounded concurrency without quality loss
    auth.jsx               # organiser auth context (JWT in sessionStorage)
  components/
    NavBar.jsx
    Viewfinder.jsx          # the corner-bracket signature component
  pages/
    Landing.jsx             # marketing page
    Login.jsx / Register.jsx
    Dashboard.jsx            # organiser: list/create events
    EventDetail.jsx          # organiser: upload and server-side detection
    GuestJoin.jsx             # guest: join, consent, and selfie capture
    GuestGallery.jsx          # guest: matches, browse, download
    ForgotPassword.jsx        # request an email reset link
    ResetPassword.jsx         # set a new password from that link
```

## Face matching

The frontend captures a selfie and the backend uses its local face engine to
build the guest's matched gallery. No pretrained recognition weights are used.

## Known simplifications (base model, not final product)

- **Un-favoriting** isn't wired to the backend (there's no `DELETE
  /favorites` endpoint yet) — the heart button only adds, it doesn't
  toggle off.
- **No pagination** on the photo grid or gallery — fine for an MVP's
  photo counts, will matter at "Festival" tier (500GB+, unlimited photos).
- **No Google OAuth button** yet — the backend stub exists, but there's no
  frontend UI for it.
- **No loading skeletons** — pages show plain "Loading…" text.

## Suggested next steps, in order

1. **Evaluate the local descriptor with consented event photos** and tune matching thresholds.
2. **Wire up un-favorite** and add pagination once photo counts grow.
3. **Google OAuth button** on Login/Register.
