import os
from pathlib import Path
from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session
from ..core.security import decode_token
from ..database import get_db
from ..models import Photo

router = APIRouter(tags=["media"])


@router.get("/media")
def photo_media(token: str, db: Session = Depends(get_db)):
    payload = decode_token(token)
    if not payload or payload.get("type") != "media":
        raise HTTPException(403, "This photo link has expired. Refresh the gallery.")
    photo = db.query(Photo).filter(Photo.file_path == payload.get("path")).first()
    if not photo:
        raise HTTPException(404, "Photo not found")
    root = Path(os.getenv("UPLOAD_DIR", "uploads")).resolve()
    path = Path(photo.file_path).resolve()
    if not path.is_relative_to(root) or not path.is_file():
        raise HTTPException(404, "Photo not found")
    return FileResponse(path, headers={"Cache-Control": "private, no-store"})
