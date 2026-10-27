"""Landmark-aligned YuNet detection and trained SFace identity embeddings."""
import os
import threading
from pathlib import Path
from typing import Any, Dict, List, Optional

import cv2
import numpy as np

ENCODING_TYPE = "sface-2021dec-yunet-2023mar-v1"
ENCODING_SIZE = 128
DISTANCE_METRIC = "euclidean"
MODEL_DIR = Path(os.getenv("FACE_MODEL_DIR", str(Path(__file__).resolve().parent.parent / "models")))
_state = threading.local()


def _get_models():
    # OpenCV networks have mutable inference buffers; never share them between
    # the upload request thread and background indexing thread.
    if not hasattr(_state, "models"):
        detector_path = MODEL_DIR / "face_detection_yunet_2023mar.onnx"
        recognizer_path = MODEL_DIR / "face_recognition_sface_2021dec.onnx"
        if not detector_path.is_file() or not recognizer_path.is_file():
            raise RuntimeError("Face models are missing. Run python scripts/setup_face_models.py first.")
        _state.models = (
            cv2.FaceDetectorYN.create(str(detector_path), "", (320, 320), 0.9, 0.3, 5000),
            cv2.FaceRecognizerSF.create(str(recognizer_path), ""),
        )
    return _state.models


def extract_face_embeddings(image_path: str) -> List[Dict[str, Any]]:
    # IMREAD_COLOR applies EXIF rotation, including phone portrait selfies.
    image = cv2.imread(image_path, cv2.IMREAD_COLOR)
    if image is None:
        raise ValueError("Could not read image for face detection.")
    detector, recognizer = _get_models()
    height, width = image.shape[:2]
    scale = min(1.0, 1600.0 / max(height, width))
    detection_image = cv2.resize(image, (round(width * scale), round(height * scale))) if scale < 1 else image
    detector.setInputSize((detection_image.shape[1], detection_image.shape[0]))
    _, detections = detector.detect(detection_image)
    if detections is None:
        return []

    faces = []
    for detection in detections:
        face = detection.copy()
        face[:14:2] *= width / detection_image.shape[1]
        face[1:14:2] *= height / detection_image.shape[0]
        x, y, w, h = face[:4]
        if min(w, h) < 40:
            continue
        aligned = recognizer.alignCrop(image, face)
        embedding = recognizer.feature(aligned).reshape(-1).astype(np.float64)
        norm = float(np.linalg.norm(embedding))
        if embedding.size != ENCODING_SIZE or not np.isfinite(embedding).all() or norm < 1e-12:
            continue
        embedding /= norm
        faces.append({
            "embedding": embedding.tolist(),
            "facial_area": {"x": int(x), "y": int(y), "w": int(w), "h": int(h)},
            "face_confidence": float(face[14]),
        })
    return faces


def extract_single_face_embedding(image_path: str) -> Optional[List[float]]:
    faces = extract_face_embeddings(image_path)
    if not faces:
        return None
    if len(faces) > 1:
        raise ValueError("Please upload a photo with only one clear face.")
    return faces[0]["embedding"]
