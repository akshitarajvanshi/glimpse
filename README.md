# Glimpse

Glimpse is a two-part web app for event photo sharing and face-based photo matching.

- `glimpse-backend` is a FastAPI service for accounts, events, guest flows, uploads, and photo matching.
- `glimpse-frontend` is a React + Vite + Tailwind app for organisers and guests.

The backend uses OpenCV for face detection and Glimpse's spatial LBP descriptor for basic face matching. This prototype is less reliable than a trained face-recognition model, especially across lighting and pose changes. Reindex existing photos and ask guests to upload selfies again after switching descriptor engines.

## Project layout

```text
glimpse-backend/
  app/                  # FastAPI application and backend services
  requirements.txt      # Backend dependencies
glimpse-frontend/
  src/                  # React app, pages, components, and API helpers
  package.json          # Frontend scripts and dependencies
run_all.sh              # Builds the frontend and starts the backend
```

## Local setup

Run both applications from the repository root:

```bash
bash run_all.sh
```

The combined app is served at `http://127.0.0.1:8000`.

For separate development servers, see the READMEs in `glimpse-backend` and `glimpse-frontend`.

## Face matching

Photo and selfie descriptors are generated locally by the backend using OpenCV and the in-project spatial LBP implementation. Descriptors created by a different engine are not compatible; reindex photos and have guests upload new selfies after an engine change.
