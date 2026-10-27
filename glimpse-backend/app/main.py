import os

from dotenv import load_dotenv
from fastapi import FastAPI, Request, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, FileResponse
from fastapi.staticfiles import StaticFiles
from slowapi.errors import RateLimitExceeded
from slowapi.middleware import SlowAPIMiddleware
from sqlalchemy import inspect, text

load_dotenv(os.path.join(os.path.dirname(os.path.dirname(__file__)), ".env.local"))
load_dotenv()

from .core.rate_limit import limiter
from .database import engine, Base
from .routers import auth as auth_router
from .routers import events as events_router
from .routers import guests as guests_router
from .routers import photos as photos_router

# Creates tables on startup if they don't exist yet. For real migrations
# once the schema stabilizes, switch to Alembic instead of relying on this.
Base.metadata.create_all(bind=engine)


def _ensure_guest_email_column():
    inspector = inspect(engine)
    if "guests" not in inspector.get_table_names():
        return

    columns = {column["name"] for column in inspector.get_columns("guests")}
    if "email" in columns:
        return

    with engine.begin() as connection:
        connection.execute(text("ALTER TABLE guests ADD COLUMN email VARCHAR"))
        connection.execute(text("CREATE INDEX IF NOT EXISTS ix_guests_email ON guests (email)"))


_ensure_guest_email_column()


def _ensure_guest_account_user_column():
    inspector = inspect(engine)
    if "guests" not in inspector.get_table_names():
        return

    columns = {column["name"] for column in inspector.get_columns("guests")}
    if "account_user_id" not in columns:
        with engine.begin() as connection:
            connection.execute(text("ALTER TABLE guests ADD COLUMN account_user_id VARCHAR REFERENCES users(id)"))
            connection.execute(text("CREATE INDEX IF NOT EXISTS ix_guests_account_user_id ON guests (account_user_id)"))


_ensure_guest_account_user_column()


def _ensure_user_auth_version_column():
    inspector = inspect(engine)
    if "users" not in inspector.get_table_names():
        return
    columns = {column["name"] for column in inspector.get_columns("users")}
    if "auth_version" not in columns:
        with engine.begin() as connection:
            connection.execute(text("ALTER TABLE users ADD COLUMN auth_version INTEGER NOT NULL DEFAULT 0"))


_ensure_user_auth_version_column()

with engine.begin() as connection:
    if "indexing_status" not in {c["name"] for c in inspect(engine).get_columns("photos")}:
        connection.execute(text("ALTER TABLE photos ADD COLUMN indexing_status VARCHAR NOT NULL DEFAULT 'pending'"))

with engine.begin() as connection:
    if "face_encoding_type" not in {c["name"] for c in inspect(engine).get_columns("photos")}:
        connection.execute(text("ALTER TABLE photos ADD COLUMN face_encoding_type VARCHAR"))

app = FastAPI(
    title="Glimpse API",
    description="AI-powered face matching for event photography.",
    version="0.1.0",
)


def rate_limit_exceeded_handler(request: Request, exc: RateLimitExceeded):
    return JSONResponse(status_code=429, content={"detail": "Rate limit exceeded"})


app.state.limiter = limiter
app.add_exception_handler(RateLimitExceeded, rate_limit_exceeded_handler)
app.add_middleware(SlowAPIMiddleware)

app.add_middleware(
    CORSMiddleware,
    allow_origins=os.getenv(
        "CORS_ORIGINS",
        "http://localhost:5173,http://127.0.0.1:5173,http://localhost:5180,http://127.0.0.1:5180",
    ).split(","),
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

UPLOAD_DIR = os.getenv("UPLOAD_DIR", "uploads")
os.makedirs(UPLOAD_DIR, exist_ok=True)
from .routers.media import router as media_router
app.include_router(media_router)


@app.middleware("http")
async def security_headers(request: Request, call_next):
    response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Referrer-Policy"] = "no-referrer"
    response.headers["Permissions-Policy"] = "camera=(self), microphone=(), geolocation=()"
    if request.url.path.startswith(("/auth", "/guest-access", "/events", "/media")):
        response.headers["Cache-Control"] = "no-store"
    return response

app.include_router(auth_router.router)
app.include_router(events_router.router)
app.include_router(guests_router.router)
app.include_router(guests_router.access_router)
app.include_router(photos_router.router)


@app.on_event("startup")
def resume_face_indexing():
    from .face_jobs import resume_pending
    resume_pending()


@app.get("/health")
def health_check():
    return {"status": "ok"}


# Serve built frontend (if present). Set FRONTEND_DIST to change the folder.
FRONTEND_DIST = os.getenv("FRONTEND_DIST", "../glimpse-frontend/dist")
# Resolve relative to the backend package location
BASE_DIR = os.path.dirname(os.path.dirname(__file__))
frontend_path = os.path.abspath(os.path.join(BASE_DIR, FRONTEND_DIST))
if os.path.isdir(frontend_path):
    # Serve individual built files (assets) when they exist, otherwise
    # return index.html so client-side routes work (SPA fallback).
    @app.get("/")
    def spa_index():
        index = os.path.join(frontend_path, "index.html")
        if os.path.exists(index):
            return FileResponse(index, media_type="text/html")
        raise HTTPException(status_code=404, detail="Not Found")

    @app.get("/{full_path:path}")
    def spa_files(full_path: str):
        candidate = os.path.realpath(os.path.join(frontend_path, full_path))
        if os.path.commonpath([os.path.realpath(frontend_path), candidate]) != os.path.realpath(frontend_path) or full_path.startswith(("files/", "media/", "auth/", "events/", "guest-access/")):
            raise HTTPException(status_code=404, detail="Not Found")
        if os.path.isfile(candidate):
            # serve static file directly
            return FileResponse(candidate)
        # fallback to index.html for client-side routing
        index = os.path.join(frontend_path, "index.html")
        if os.path.exists(index):
            return FileResponse(index, media_type="text/html")
        raise HTTPException(status_code=404, detail="Not Found")
