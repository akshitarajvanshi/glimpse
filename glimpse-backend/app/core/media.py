"""Short-lived media capabilities. Never expose the upload directory."""
import datetime as dt
from .security import _encode_jwt


def signed_media_url(path: str) -> str:
    if path.startswith("/media?"):
        return path
    token = _encode_jwt({"type": "media", "path": path, "exp": dt.datetime.utcnow() + dt.timedelta(minutes=30)})
    return f"/media?token={token}"
