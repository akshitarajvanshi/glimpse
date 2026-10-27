"""Validate image content without changing a single original byte."""
import os
import threading
import warnings
from pathlib import Path
from PIL import Image, ImageFile, UnidentifiedImageError
from fastapi import HTTPException, UploadFile
from starlette.concurrency import run_in_threadpool
import cv2
import numpy as np

MAX_IMAGE_BYTES = 30 * 1024 * 1024
FORMATS = {"JPEG": ".jpg", "MPO": ".jpg", "PNG": ".png", "WEBP": ".webp"}
JPEG_FORMATS = {"JPEG", "MPO"}
_jpeg_recovery_lock = threading.Lock()


def _header_format(path: Path) -> str:
    with path.open("rb") as image_file:
        header = image_file.read(16)
    if header.startswith(b"\xff\xd8\xff"):
        return "JPEG"
    if header.startswith(b"\x89PNG\r\n\x1a\n"):
        return "PNG"
    if header.startswith(b"RIFF") and header[8:12] == b"WEBP":
        return "WebP"
    if len(header) >= 12 and header[4:8] == b"ftyp":
        brand = header[8:12].decode("ascii", errors="ignore").lower()
        if brand in {"heic", "heix", "hevc", "hevx", "mif1", "msf1", "avif", "avis"}:
            return "HEIC/AVIF"
    prefix = header.lstrip().lower()
    if prefix.startswith((b"<!doctype html", b"<html")):
        return "HTML response, not an image"
    if prefix.startswith((b"{", b"[")):
        return "JSON response, not an image"
    return "unrecognized/corrupt image data"


def _opencv_can_decode(path: Path) -> bool:
    image_bytes = np.fromfile(path, dtype=np.uint8)
    decoded = cv2.imdecode(image_bytes, cv2.IMREAD_UNCHANGED)
    return decoded is not None and decoded.size > 0


def _pillow_can_decode_truncated_jpeg(path: Path) -> bool:
    with _jpeg_recovery_lock:
        previous_setting = ImageFile.LOAD_TRUNCATED_IMAGES
        ImageFile.LOAD_TRUNCATED_IMAGES = True
        try:
            with Image.open(path) as image:
                if image.format != "JPEG" or getattr(image, "n_frames", 1) != 1:
                    return False
                image.load()
            return True
        except (OSError, ValueError, UnidentifiedImageError):
            return False
        finally:
            ImageFile.LOAD_TRUNCATED_IMAGES = previous_setting


def _jpeg_fallback_can_decode(path: Path) -> bool:
    try:
        if _opencv_can_decode(path):
            return True
    except cv2.error:
        pass
    return _pillow_can_decode_truncated_jpeg(path)


def _validate_jpeg_fallback(path: Path) -> bool:
    try:
        if _jpeg_fallback_can_decode(path):
            return True
    except (OSError, ValueError, cv2.error) as exc:
        raise ValueError(f"JPEG decoder failed: {type(exc).__name__}: {exc}") from exc
    return False


def inspect_image(path):
    with warnings.catch_warnings():
        warnings.simplefilter("error", Image.DecompressionBombWarning)
        try:
            with Image.open(path) as image:
                if image.format not in FORMATS:
                    raise ValueError("Use a still JPEG, PNG, or WebP image.")
                if image.format not in JPEG_FORMATS and getattr(image, "n_frames", 1) != 1:
                    raise ValueError("Use a still JPEG, PNG, or WebP image.")
                extension = FORMATS[image.format]
                try:
                    image.load()
                except (OSError, ValueError):
                    if image.format not in JPEG_FORMATS or not _validate_jpeg_fallback(Path(path)):
                        raise
                return extension
        except UnidentifiedImageError:
            if _header_format(Path(path)) == "JPEG" and _validate_jpeg_fallback(Path(path)):
                return FORMATS["JPEG"]
            raise


async def save_image(upload: UploadFile, directory: str, identifier: str) -> str:
    Path(directory).mkdir(parents=True, exist_ok=True)
    temporary = Path(directory) / f"{identifier}.upload"
    size = 0
    try:
        with temporary.open("xb") as destination:
            while chunk := await upload.read(1024 * 1024):
                size += len(chunk)
                if size > MAX_IMAGE_BYTES:
                    raise HTTPException(413, "Each image must be 30 MB or smaller.")
                destination.write(chunk)
        extension = await run_in_threadpool(inspect_image, temporary)
        final = temporary.with_suffix(extension)
        os.replace(temporary, final)
        return str(final)
    except (UnidentifiedImageError, OSError, ValueError, Image.DecompressionBombError, Image.DecompressionBombWarning) as exc:
        filename = Path(upload.filename or "unnamed file").name
        content_type = upload.content_type or "unknown content type"
        try:
            detected_format = _header_format(temporary)
        except OSError:
            detected_format = "unavailable image data"
        reason = str(exc)
        if isinstance(exc, (Image.DecompressionBombError, Image.DecompressionBombWarning)):
            reason = "Image exceeds the safe pixel-count limit"
        elif not reason:
            reason = type(exc).__name__
        raise HTTPException(
            400,
            f"Could not read {filename} ({content_type}); file contents look like {detected_format}. "
            f"Decoder reason: {reason}. "
            "Use a still JPEG, PNG, or WebP image no larger than 30 MB.",
        ) from exc
    finally:
        temporary.unlink(missing_ok=True)
        await upload.close()
