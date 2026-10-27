import os
import logging
import uuid
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, UploadFile, File
from sqlalchemy.orm import Session

from .. import models, schemas
from ..face_engine import extract_single_face_embedding
from ..database import get_db
from ..auth import get_current_user
from ..core.media import signed_media_url
from ..core.uploads import save_image
from starlette.concurrency import run_in_threadpool
from ..matching import (
    DEFAULT_MATCH_THRESHOLD,
    encoding_to_str,
    str_to_encoding,
    euclidean_distance,
    is_match,
    photo_has_match,
    best_photo_match_distance,
)

def require_guest_access(invite_slug: str, guest_id: Optional[str] = None,
                         user: models.User = Depends(get_current_user), db: Session = Depends(get_db)):
    if guest_id:
        guest = db.query(models.Guest).join(models.Event).filter(
            models.Guest.id == guest_id, models.Event.invite_slug == invite_slug,
            (models.Guest.account_user_id == user.id)
            | ((models.Guest.account_user_id.is_(None)) & (models.Guest.email == user.email)),
        ).first()
        if not guest:
            raise HTTPException(404, "Guest not found for this account.")
    return user


router = APIRouter(prefix="/events/{invite_slug}/guests", tags=["guests"], dependencies=[Depends(require_guest_access)])
access_router = APIRouter(prefix="/guest-access", tags=["guest-access"])

UPLOAD_DIR = os.getenv("UPLOAD_DIR", "uploads")
FACE_MATCH_THRESHOLD = DEFAULT_MATCH_THRESHOLD
logger = logging.getLogger(__name__)


def _get_event_or_404(db: Session, invite_slug: str) -> models.Event:
    event = db.query(models.Event).filter(models.Event.invite_slug == invite_slug).first()
    if not event:
        raise HTTPException(status_code=404, detail="Invite link not found or event has ended.")
    return event


def _normalize_email(email: Optional[str]) -> Optional[str]:
    if not email:
        return None
    value = email.strip().lower()
    return value or None


def _serialize_photo(photo: models.Photo, event_name: Optional[str] = None, event_date: Optional[object] = None) -> dict:
    return {
        "id": photo.id,
        "event_id": photo.event_id,
        "file_path": photo.file_path,
        "original_filename": photo.original_filename,
        "uploaded_at": photo.uploaded_at,
        "event_name": event_name,
        "event_date": event_date,
    }


def _encoding_matches(a: str, b: str, threshold: float = FACE_MATCH_THRESHOLD) -> bool:
    try:
        return is_match(euclidean_distance(str_to_encoding(a), str_to_encoding(b)), threshold)
    except ValueError:
        return False


def _guest_initials(name: Optional[str]) -> str:
    raw = (name or "Guest").strip()
    parts = [part for part in raw.split() if part]
    if not parts:
        return "G"
    initials = "".join(part[0] for part in parts[:2]).upper()
    return initials or "G"


def _photo_guest_matches(photo: models.Photo, guests: List[models.Guest], threshold: float) -> List[schemas.GuestMatchOut]:
    matched = []
    seen_guest_ids = set()
    for face in photo.faces:
        for guest in guests:
            if guest.id in seen_guest_ids or not guest.face_encoding:
                continue
            if _encoding_matches(guest.face_encoding, face.face_encoding, threshold):
                seen_guest_ids.add(guest.id)
                matched.append(
                    schemas.GuestMatchOut(
                        id=guest.id,
                        display_name=guest.display_name,
                        initials=_guest_initials(guest.display_name),
                    )
                )
                break
    return matched


@router.post("", response_model=schemas.GuestOut, status_code=201)
def join_event(invite_slug: str, payload: schemas.GuestJoin, db: Session = Depends(get_db), current_user: models.User = Depends(get_current_user)):
    """Step 1 of the guest flow: join via the invite link. No account needed."""
    event = _get_event_or_404(db, invite_slug)

    if not payload.consent_given:
        raise HTTPException(status_code=400, detail="Consent is required to enable face matching.")

    email = _normalize_email(payload.email) or current_user.email
    guest = (
        db.query(models.Guest)
        .filter(
            models.Guest.event_id == event.id,
            (models.Guest.account_user_id == current_user.id)
            | ((models.Guest.account_user_id.is_(None)) & (models.Guest.email == current_user.email)),
        )
        .first()
    )

    if guest:
        guest.account_user_id = current_user.id
        guest.email = email
        if payload.display_name and not guest.display_name:
            guest.display_name = payload.display_name
        guest.consent_given = True
    else:
        guest = models.Guest(
            event_id=event.id,
            account_user_id=current_user.id,
            email=email,
            display_name=payload.display_name,
            consent_given=True,
        )
        db.add(guest)

    db.commit()
    db.refresh(guest)
    return guest


@router.post("/{guest_id}/selfie")
async def upload_selfie(
    invite_slug: str,
    guest_id: str,
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
):
    """Store a selfie and extract its local face descriptor."""
    event = _get_event_or_404(db, invite_slug)
    guest = db.query(models.Guest).filter(models.Guest.id == guest_id, models.Guest.event_id == event.id).first()
    if not guest:
        raise HTTPException(status_code=404, detail="Guest not found for this event.")

    event_dir = os.path.join(UPLOAD_DIR, event.id, "selfies")
    os.makedirs(event_dir, exist_ok=True)
    dest_path = await save_image(file, event_dir, str(uuid.uuid4()))

    try:
        embedding = await run_in_threadpool(extract_single_face_embedding, dest_path)
    except RuntimeError as err:
        if os.path.exists(dest_path):
            os.remove(dest_path)
        raise HTTPException(status_code=503, detail="Face recognition is temporarily unavailable. Please try again later.") from err
    except ValueError as err:
        if os.path.exists(dest_path):
            os.remove(dest_path)
        raise HTTPException(status_code=400, detail=str(err))

    if not embedding:
        if os.path.exists(dest_path):
            os.remove(dest_path)
        raise HTTPException(status_code=400, detail="No clear face found. Please try another selfie.")

    previous_path = guest.selfie_path
    guest.face_encoding = encoding_to_str(embedding)
    guest.selfie_path = dest_path
    db.commit()
    if previous_path and previous_path != dest_path and os.path.isfile(previous_path):
        os.remove(previous_path)
    return {"status": "ok", "face_matching_enabled": True}


@router.get("/{guest_id}/photos", response_model=List[schemas.PhotoOut])
def list_event_photos(
    invite_slug: str,
    guest_id: str,
    db: Session = Depends(get_db),
):
    """Return every photo from the event so the guest can browse more than just the matched set."""
    event = _get_event_or_404(db, invite_slug)
    guest = db.query(models.Guest).filter(models.Guest.id == guest_id, models.Guest.event_id == event.id).first()
    if not guest:
        raise HTTPException(status_code=404, detail="Guest not found for this event.")
    return [_serialize_photo(photo, event_name=event.name, event_date=event.event_date) for photo in event.photos]


@router.get("/{guest_id}/photos/with-guests", response_model=List[schemas.PhotoWithGuestsOut])
def list_event_photos_with_guests(
    invite_slug: str,
    guest_id: str,
    threshold: float = FACE_MATCH_THRESHOLD,
    db: Session = Depends(get_db),
):
    """Return photos where the current guest appears with at least one other
    registered guest from the same event."""
    event = _get_event_or_404(db, invite_slug)
    guest = db.query(models.Guest).filter(models.Guest.id == guest_id, models.Guest.event_id == event.id).first()
    if not guest:
        raise HTTPException(status_code=404, detail="Guest not found for this event.")
    if not guest.face_encoding:
        raise HTTPException(status_code=400, detail="No face encoding on file yet — upload a selfie first.")

    threshold = FACE_MATCH_THRESHOLD
    other_guests = [g for g in event.guests if g.id != guest.id and g.face_encoding and g.consent_given]
    matches = []
    for photo in event.photos:
        current_guest_seen = any(_encoding_matches(guest.face_encoding, face.face_encoding, threshold) for face in photo.faces)
        matched_guests = _photo_guest_matches(photo, other_guests, threshold)

        if current_guest_seen and matched_guests:
            matched_guests = [
                schemas.GuestMatchOut(
                    id=guest.id,
                    display_name="You",
                    initials=_guest_initials(guest.display_name),
                )
            ] + matched_guests
            photo_payload = _serialize_photo(photo, event_name=event.name, event_date=event.event_date)
            photo_payload["matched_guests"] = matched_guests
            matches.append(photo_payload)

    return matches


@router.get("/{guest_id}/gallery", response_model=List[schemas.MatchResult])
def get_guest_gallery(
    invite_slug: str,
    guest_id: str,
    threshold: float = FACE_MATCH_THRESHOLD,
    db: Session = Depends(get_db),
):
    """The core payoff: compare this guest's face against every face
    detected in every event photo and return the matches."""
    event = _get_event_or_404(db, invite_slug)
    guest = db.query(models.Guest).filter(models.Guest.id == guest_id, models.Guest.event_id == event.id).first()
    if not guest:
        raise HTTPException(status_code=404, detail="Guest not found for this event.")
    if not guest.face_encoding:
        raise HTTPException(status_code=400, detail="No face encoding on file yet — upload a selfie first.")

    threshold = FACE_MATCH_THRESHOLD
    try:
        guest_encoding = str_to_encoding(guest.face_encoding)
    except ValueError:
        raise HTTPException(409, "Your selfie needs reprocessing. Please upload it again.")
    matches = []
    seen_photo_ids = set()
    photos = db.query(models.Photo).filter(models.Photo.event_id == event.id).all()
    for photo in photos:
        photo_encodings = []
        for face in photo.faces:
            try:
                photo_encodings.append(str_to_encoding(face.face_encoding))
            except ValueError:
                continue
        best_distance, second_best = best_photo_match_distance(photo_encodings, guest_encoding)
        accepted = photo_has_match(photo_encodings, guest_encoding, threshold)
        logger.debug(
            "guest match photo=%s faces=%s best=%s second_best=%s threshold=%s accepted=%s",
            photo.id,
            len(photo.faces),
            None if best_distance is None else round(best_distance, 4),
            None if second_best is None else round(second_best, 4),
            threshold,
            accepted,
        )
        if accepted and photo.id not in seen_photo_ids:
            seen_photo_ids.add(photo.id)
            matches.append(
                schemas.MatchResult(
                    photo_id=photo.id,
                    file_url=signed_media_url(photo.file_path),
                    distance=round(best_distance, 4),
                )
            )

    matches.sort(key=lambda m: m.distance)
    return matches


@router.patch("/{guest_id}/consent", response_model=schemas.GuestOut)
def update_guest_consent(invite_slug: str, guest_id: str, payload: schemas.GuestConsentUpdate, db: Session = Depends(get_db)):
    """Allow a guest to revoke consent and clear stored biometric data."""
    event = _get_event_or_404(db, invite_slug)
    guest = db.query(models.Guest).filter(models.Guest.id == guest_id, models.Guest.event_id == event.id).first()
    if not guest:
        raise HTTPException(status_code=404, detail="Guest not found.")

    guest.consent_given = payload.consent_given
    if not payload.consent_given:
        if guest.selfie_path and os.path.exists(guest.selfie_path):
            os.remove(guest.selfie_path)
        guest.selfie_path = None
        guest.face_encoding = None

    db.commit()
    db.refresh(guest)
    return guest


@router.post("/{guest_id}/favorites/{photo_id}", status_code=201)
def add_favorite(invite_slug: str, guest_id: str, photo_id: str, db: Session = Depends(get_db)):
    event = _get_event_or_404(db, invite_slug)
    guest = db.query(models.Guest).filter(models.Guest.id == guest_id, models.Guest.event_id == event.id).first()
    photo = db.query(models.Photo).filter(models.Photo.id == photo_id, models.Photo.event_id == event.id).first()
    if not guest or not photo:
        raise HTTPException(status_code=404, detail="Guest or photo not found.")

    existing = db.query(models.Favorite).filter(
        models.Favorite.guest_id == guest_id, models.Favorite.photo_id == photo_id
    ).first()
    if existing:
        return {"status": "already favorited"}

    fav = models.Favorite(guest_id=guest_id, photo_id=photo_id)
    db.add(fav)
    db.commit()
    return {"status": "ok"}


@router.delete("/{guest_id}", status_code=204)
def delete_guest_data(invite_slug: str, guest_id: str, db: Session = Depends(get_db)):
    """Privacy control from the deck: 'Delete Anytime' — guests can
    permanently remove their selfie and face data."""
    event = _get_event_or_404(db, invite_slug)
    guest = db.query(models.Guest).filter(models.Guest.id == guest_id, models.Guest.event_id == event.id).first()
    if not guest:
        raise HTTPException(status_code=404, detail="Guest not found.")

    if guest.selfie_path and os.path.exists(guest.selfie_path):
        os.remove(guest.selfie_path)

    db.delete(guest)
    db.commit()
    return


@access_router.get("/albums", response_model=List[schemas.GuestAlbumOut])
def list_guest_albums(email: str = "", db: Session = Depends(get_db), current_user: models.User = Depends(get_current_user)):
    """Return albums a guest can reopen later using the same email."""
    guests = (
        db.query(models.Guest)
        .join(models.Event, models.Guest.event_id == models.Event.id)
        .filter(
            (models.Guest.account_user_id == current_user.id)
            | ((models.Guest.account_user_id.is_(None)) & (models.Guest.email == current_user.email)),
        )
        .order_by(models.Guest.created_at.desc())
        .all()
    )

    return [
        schemas.GuestAlbumOut(
            guest_id=guest.id,
            event_id=guest.event_id,
            invite_slug=guest.event.invite_slug,
            event_name=guest.event.name,
            event_date=guest.event.event_date,
            email=guest.email,
            display_name=guest.display_name,
            has_face_encoding=bool(guest.face_encoding),
            photo_count=len(guest.event.photos),
        )
        for guest in guests
    ]
