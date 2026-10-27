import logging
import os
from typing import Any, Dict, Optional

from sqlalchemy.orm import Session

from . import models
from .face_engine import ENCODING_TYPE, extract_face_embeddings, extract_single_face_embedding
from .matching import encoding_to_str

PHOTO_FACE_CONFIDENCE_THRESHOLD = float(os.getenv("PHOTO_FACE_CONFIDENCE_THRESHOLD", "0.85"))


def reindex_photo_faces(db: Session, photo: models.Photo, logger: Optional[logging.Logger] = None) -> int:
    """Rebuild the stored face embeddings for a single photo."""
    logger = logger or logging.getLogger(__name__)
    db.query(models.PhotoFace).filter(models.PhotoFace.photo_id == photo.id).delete(synchronize_session=False)

    if not photo.file_path or not os.path.exists(photo.file_path):
        logger.warning("Skipping photo %s during reindex because the file is missing: %s", photo.id, photo.file_path)
        raise ValueError("Photo file is missing; cannot rebuild face index.")

    faces = extract_face_embeddings(photo.file_path)
    indexed_count = 0
    for face in faces:
        confidence = float(face.get("face_confidence") or 0)
        if not 0 < confidence <= 1 or confidence < PHOTO_FACE_CONFIDENCE_THRESHOLD:
            logger.debug(
                "Skipping low-confidence face for photo %s: confidence=%s threshold=%s",
                photo.id,
                round(confidence, 4),
                PHOTO_FACE_CONFIDENCE_THRESHOLD,
            )
            continue
        indexed_count += 1
        area = face["facial_area"] or {}
        db.add(
            models.PhotoFace(
                photo_id=photo.id,
                face_encoding=encoding_to_str(face["embedding"]),
                box_x=area.get("x"),
                box_y=area.get("y"),
                box_w=area.get("w"),
                box_h=area.get("h"),
            )
        )

    photo.face_encoding_type = ENCODING_TYPE
    photo.indexing_status = "ready"
    logger.info("Reindexed photo %s with %s usable face(s)", photo.id, indexed_count)
    return indexed_count


def reindex_guest_face(db: Session, guest: models.Guest, logger: Optional[logging.Logger] = None) -> bool:
    """Rebuild the stored embedding for a guest selfie if one exists."""
    logger = logger or logging.getLogger(__name__)

    if not guest.selfie_path or not os.path.exists(guest.selfie_path):
        logger.info("Skipping guest %s during reindex because no selfie file exists.", guest.id)
        guest.face_encoding = None
        return False

    try:
        embedding = extract_single_face_embedding(guest.selfie_path)
    except ValueError as err:
        logger.warning("Could not reindex guest %s selfie: %s", guest.id, err)
        guest.face_encoding = None
        return False

    if not embedding:
        logger.warning("Guest %s selfie had no usable face embedding during reindex.", guest.id)
        guest.face_encoding = None
        return False

    guest.face_encoding = encoding_to_str(embedding)
    logger.info("Reindexed guest %s selfie embedding", guest.id)
    return True


def reindex_event_faces(db: Session, event: models.Event, logger: Optional[logging.Logger] = None) -> Dict[str, Any]:
    """Rebuild photo and guest face data for an event."""
    logger = logger or logging.getLogger(__name__)

    photo_count = 0
    face_count = 0
    guest_count = 0
    guest_skipped = 0

    photos = db.query(models.Photo).filter(models.Photo.event_id == event.id).all()
    guests = db.query(models.Guest).filter(models.Guest.event_id == event.id).all()

    if photos:
        photo_ids = [photo.id for photo in photos]
        db.query(models.PhotoFace).filter(models.PhotoFace.photo_id.in_(photo_ids)).delete(synchronize_session=False)

    for photo in photos:
        photo_count += 1
        face_count += reindex_photo_faces(db, photo, logger=logger)

    for guest in guests:
        if guest.selfie_path:
            if reindex_guest_face(db, guest, logger=logger):
                guest_count += 1
            else:
                guest_skipped += 1

    db.commit()
    logger.info(
        "Reindexed event %s: %s photos, %s faces, %s guest selfies updated, %s guest selfies skipped",
        event.id,
        photo_count,
        face_count,
        guest_count,
        guest_skipped,
    )

    return {
        "event_id": event.id,
        "event_name": event.name,
        "photos_scanned": photo_count,
        "faces_indexed": face_count,
        "guest_selfies_reindexed": guest_count,
        "guest_selfies_skipped": guest_skipped,
    }
