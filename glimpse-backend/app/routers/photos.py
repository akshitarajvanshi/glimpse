import os
import uuid
from typing import List

from fastapi import APIRouter, Depends, HTTPException, UploadFile, File, status
from sqlalchemy.orm import Session

from .. import models, schemas
from ..face_index import reindex_event_faces, reindex_photo_faces
from ..database import get_db
from ..auth import get_current_user
from .events import _get_owned_event
from ..core.uploads import save_image
from ..face_jobs import enqueue_photos

router = APIRouter(prefix="/events/{event_id}/photos", tags=["photos"])

UPLOAD_DIR = os.getenv("UPLOAD_DIR", "uploads")


@router.post("", response_model=List[schemas.PhotoOut], status_code=201)
async def bulk_upload_photos(
    event_id: str,
    files: List[UploadFile] = File(...),
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    """Organiser bulk-uploads event photos.

    Files are saved at their original quality, then the face indexer extracts
    and persists detected face descriptors from the saved file.
    """
    event = _get_owned_event(db, event_id, current_user.id)
    if not files or len(files) > 20:
        raise HTTPException(400, "Upload between 1 and 20 photos per batch.")

    event_dir = os.path.join(UPLOAD_DIR, event.id, "photos")
    os.makedirs(event_dir, exist_ok=True)

    saved = []
    paths = []
    try:
        for file in files:
            paths.append(await save_image(file, event_dir, str(uuid.uuid4())))
    except Exception:
        for path in paths:
            if os.path.isfile(path):
                os.remove(path)
        raise
    for file, dest_path in zip(files, paths):
        # Generate the id up front (rather than relying on the SQLAlchemy
        # column default, which isn't populated until flush) since we need
        # it now to build the file path.
        photo_id = str(uuid.uuid4())
        photo = models.Photo(
            id=photo_id,
            event_id=event.id,
            original_filename=file.filename,
        )
        photo.file_path = dest_path

        db.add(photo)
        db.flush()
        saved.append(photo)

    try:
        db.commit()
    except Exception:
        db.rollback()
        for path in paths:
            if os.path.isfile(path):
                os.remove(path)
        raise
    for p in saved:
        db.refresh(p)
    enqueue_photos([p.id for p in saved])
    return saved


@router.get("", response_model=List[schemas.PhotoOut])
def list_photos(
    event_id: str,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    event = _get_owned_event(db, event_id, current_user.id)
    return event.photos


@router.delete("/{photo_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_photo(
    event_id: str,
    photo_id: str,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    event = _get_owned_event(db, event_id, current_user.id)
    photo = db.query(models.Photo).filter(models.Photo.id == photo_id, models.Photo.event_id == event.id).first()
    if not photo:
        raise HTTPException(status_code=404, detail="Photo not found for this event.")

    if photo.file_path and os.path.exists(photo.file_path):
        os.remove(photo.file_path)

    db.query(models.Favorite).filter(models.Favorite.photo_id == photo.id).delete(synchronize_session=False)
    db.delete(photo)
    db.commit()
    return None


@router.post("/reindex-faces", status_code=200)
def reindex_faces(
    event_id: str,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    """Rebuild all stored embeddings for an event from the uploaded files."""
    event = _get_owned_event(db, event_id, current_user.id)
    photos = db.query(models.Photo).filter(models.Photo.event_id == event.id).all()
    for photo in photos:
        photo.indexing_status = "pending"
    db.commit()
    enqueue_photos([photo.id for photo in photos])
    return {"detail": "Face indexing queued", "photos_queued": len(photos)}
