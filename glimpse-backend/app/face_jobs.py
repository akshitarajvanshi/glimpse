"""Bounded background indexing; saved originals survive model failures/restarts."""
import logging
from concurrent.futures import ThreadPoolExecutor
from .database import SessionLocal
from .models import Photo, Guest
from .face_engine import ENCODING_TYPE
from .matching import has_current_encoding
from .face_index import reindex_photo_faces, reindex_guest_face

executor = ThreadPoolExecutor(max_workers=1, thread_name_prefix="face-index")
logger = logging.getLogger(__name__)


def index_photo(photo_id):
    with SessionLocal() as db:
        photo = db.get(Photo, photo_id)
        if not photo:
            return
        try:
            reindex_photo_faces(db, photo)
            photo.indexing_status = "ready"
            db.commit()
        except Exception:
            db.rollback()
            photo = db.get(Photo, photo_id)
            if photo:
                photo.indexing_status = "failed"
                db.commit()
            logger.exception("Face indexing failed for photo %s; original preserved", photo_id)


def enqueue_photos(photo_ids):
    for photo_id in photo_ids:
        executor.submit(index_photo, photo_id)


def index_guest(guest_id):
    with SessionLocal() as db:
        guest = db.get(Guest, guest_id)
        if not guest or has_current_encoding(guest.face_encoding):
            return
        try:
            reindex_guest_face(db, guest)
            db.commit()
        except Exception:
            db.rollback()
            logger.exception("Selfie reindex failed for guest %s", guest_id)


def resume_pending():
    with SessionLocal() as db:
        photos = db.query(Photo).filter(
            (Photo.indexing_status == "pending")
            | Photo.face_encoding_type.is_(None)
            | (Photo.face_encoding_type != ENCODING_TYPE)
        ).all()
        ids = [photo.id for photo in photos]
        for photo in photos:
            photo.indexing_status = "pending"
        guest_ids = [guest.id for guest in db.query(Guest).filter(Guest.selfie_path.isnot(None)).all()
                     if not has_current_encoding(guest.face_encoding)]
        db.commit()
    for guest_id in guest_ids:
        executor.submit(index_guest, guest_id)
    enqueue_photos(ids)
