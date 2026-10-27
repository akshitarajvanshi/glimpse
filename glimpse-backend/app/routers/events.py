import datetime as dt
from typing import List

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from .. import models, schemas
from ..database import get_db
from ..auth import get_current_user

router = APIRouter(prefix="/events", tags=["events"])

# storage tier -> (label, GB) just for reference / future quota enforcement
STORAGE_TIERS = {
    "pop-up": 20,
    "celebration": 100,
    "festival": 500,
}

PUBLIC_PRIVACY_MODES = {"public", "public-link"}
PRIVATE_PRIVACY_MODES = {"private", "guests-only"}


def _normalize_privacy_mode(value: str) -> str:
    mode = (value or "").strip().lower()
    if mode in PUBLIC_PRIVACY_MODES:
        return "public"
    if mode in PRIVATE_PRIVACY_MODES:
        return "private"
    raise HTTPException(status_code=400, detail="privacy_mode must be 'private' or 'public'.")


def _is_public_event(event: models.Event) -> bool:
    return _normalize_privacy_mode(event.privacy_mode) == "public"


@router.post("", response_model=schemas.EventOut, status_code=status.HTTP_201_CREATED)
def create_event(
    payload: schemas.EventCreate,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    if payload.storage_tier not in STORAGE_TIERS:
        raise HTTPException(status_code=400, detail=f"storage_tier must be one of {list(STORAGE_TIERS)}")

    event = models.Event(
        organiser_id=current_user.id,
        name=payload.name,
        event_date=payload.event_date,
        storage_tier=payload.storage_tier,
        privacy_mode=_normalize_privacy_mode(payload.privacy_mode),
    )
    db.add(event)
    db.commit()
    db.refresh(event)
    return event


@router.get("", response_model=List[schemas.EventOut])
def list_my_events(
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    return db.query(models.Event).filter(models.Event.organiser_id == current_user.id).all()


@router.get("/join/{invite_slug}", response_model=schemas.EventOut)
def get_event_by_invite(invite_slug: str, db: Session = Depends(get_db)):
    """Public endpoint — guests hit this when they open glimpse.app/<slug>."""
    event = db.query(models.Event).filter(models.Event.invite_slug == invite_slug).first()
    if not event:
        raise HTTPException(status_code=404, detail="Invite link not found or event has ended.")
    return event


@router.get("/public/{invite_slug}", response_model=schemas.EventOut)
def get_public_event(invite_slug: str, db: Session = Depends(get_db)):
    event = db.query(models.Event).filter(models.Event.invite_slug == invite_slug).first()
    if not event or not _is_public_event(event):
        raise HTTPException(status_code=404, detail="Public album not found.")
    return event


@router.get("/public/{invite_slug}/photos", response_model=List[schemas.PhotoOut])
def list_public_photos(invite_slug: str, db: Session = Depends(get_db)):
    event = db.query(models.Event).filter(models.Event.invite_slug == invite_slug).first()
    if not event or not _is_public_event(event):
        raise HTTPException(status_code=404, detail="Public album not found.")
    return event.photos


@router.get("/public", response_model=List[schemas.PublicGalleryOut])
def list_public_galleries(
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    public_events = (
        db.query(models.Event)
        .filter(models.Event.privacy_mode.in_(PUBLIC_PRIVACY_MODES))
        .order_by(models.Event.created_at.desc())
        .all()
    )

    galleries = []
    for event in public_events:
        cover_photo = max(event.photos, key=lambda photo: photo.uploaded_at or dt.datetime.min) if event.photos else None
        galleries.append(
            {
                "invite_slug": event.invite_slug,
                "name": event.name,
                "organiser_name": event.organiser.name or "Glimpse creator",
                "photo_count": len(event.photos),
                "cover_photo_path": cover_photo.file_path if cover_photo else None,
                "created_at": event.created_at,
            }
        )
    return galleries


@router.get("/{event_id}", response_model=schemas.EventOut)
def get_event(
    event_id: str,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    event = _get_owned_event(db, event_id, current_user.id)
    return event


@router.patch("/{event_id}", response_model=schemas.EventOut)
def update_event(
    event_id: str,
    payload: schemas.EventPrivacyUpdate,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    event = _get_owned_event(db, event_id, current_user.id)
    event.privacy_mode = _normalize_privacy_mode(payload.privacy_mode)
    db.commit()
    db.refresh(event)
    return event


def _get_owned_event(db: Session, event_id: str, organiser_id: str) -> models.Event:
    event = db.query(models.Event).filter(models.Event.id == event_id, models.Event.organiser_id == organiser_id).first()
    if not event:
        raise HTTPException(status_code=404, detail="Event not found.")
    return event
