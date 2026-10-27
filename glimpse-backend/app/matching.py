"""Versioned SFace embeddings and normalized Euclidean identity matching."""

import os
import json
from typing import List
import math

from .face_engine import DISTANCE_METRIC, ENCODING_TYPE, ENCODING_SIZE

# Lower distance = more similar. Keep this fairly strict so the app
# favors precision over false positives.
DEFAULT_MATCH_THRESHOLD = float(
    os.getenv(
        "SFACE_MATCH_THRESHOLD",
        "1.0",
    )
)

if not math.isfinite(DEFAULT_MATCH_THRESHOLD) or not 0 < DEFAULT_MATCH_THRESHOLD <= 1.128:
    raise ValueError("SFACE_MATCH_THRESHOLD must be between 0 and 1.128.")


def euclidean_distance(a: List[float], b: List[float]) -> float:
    if len(a) != len(b):
        raise ValueError("Encoding length mismatch — are these from the same model?")
    if not a:
        raise ValueError("Cannot compare empty face encodings.")
    if not all(math.isfinite(x) for x in a) or not all(math.isfinite(x) for x in b):
        raise ValueError("Face encodings must contain only finite numbers.")
    return math.sqrt(math.fsum((x - y) ** 2 for x, y in zip(a, b)))


def _validate_embedding(encoding):
    if len(encoding) != ENCODING_SIZE or not all(math.isfinite(v) for v in encoding):
        raise ValueError("Invalid face encoding; reindex with the current model.")
    norm = math.sqrt(math.fsum(v * v for v in encoding))
    if abs(norm - 1.0) > 0.001:
        raise ValueError("Face embeddings must be normalized.")
    return encoding


def encoding_to_str(encoding: List[float]) -> str:
    _validate_embedding(encoding)
    return json.dumps({"model": ENCODING_TYPE, "embedding": encoding}, separators=(",", ":"))


def str_to_encoding(s: str) -> List[float]:
    try:
        data = json.loads(s)
        if not isinstance(data, dict) or data.get("model") != ENCODING_TYPE:
            raise ValueError("Outdated face encoding; reindex with the current model.")
        return _validate_embedding([float(v) for v in data["embedding"]])
    except (TypeError, KeyError, OverflowError, ValueError) as exc:
        raise ValueError("Invalid or outdated face encoding; reindex with the current model.") from exc


def has_current_encoding(s: str) -> bool:
    try:
        str_to_encoding(s)
        return True
    except ValueError:
        return False


def is_match(distance: float, threshold: float = DEFAULT_MATCH_THRESHOLD) -> bool:
    return math.isfinite(distance) and math.isfinite(threshold) and 0 <= distance <= threshold


def best_photo_match_distance(photo_encodings: List[List[float]], guest_encoding: List[float]):
    distances = []
    for encoding in photo_encodings:
        try:
            distances.append(euclidean_distance(guest_encoding, encoding))
        except ValueError:
            continue

    if not distances:
        return None, None

    distances.sort()
    best = distances[0]
    second_best = distances[1] if len(distances) > 1 else None
    return best, second_best


def photo_has_match(
    photo_encodings: List[List[float]],
    guest_encoding: List[float],
    threshold: float = DEFAULT_MATCH_THRESHOLD,
    margin: float = 0.08,
) -> bool:
    # A photo may contain several different people. A close second face in the
    # same photo is not evidence against the best face, so ambiguity within a
    # group shot must not veto a valid identity match.
    best, _ = best_photo_match_distance(photo_encodings, guest_encoding)
    return best is not None and is_match(best, threshold)
