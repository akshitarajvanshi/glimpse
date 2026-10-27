import datetime as dt
from typing import Optional, List

from pydantic import BaseModel, EmailStr, Field, field_validator
from .core.media import signed_media_url


# ---------- Auth ----------

class UserCreate(BaseModel):
    email: EmailStr
    password: str = Field(max_length=128)
    name: Optional[str] = Field(default=None, max_length=100)


class UserLogin(BaseModel):
    email: EmailStr
    password: str


class UserOut(BaseModel):
    id: str
    email: EmailStr
    name: Optional[str] = None

    class Config:
        from_attributes = True


class UserEmail(BaseModel):
    email: EmailStr


class EmailCodeVerify(BaseModel):
    email: EmailStr
    code: str = Field(pattern=r"^\d{6}$")


class LoginCodeVerify(BaseModel):
    challenge_id: str
    code: str = Field(pattern=r"^\d{6}$")


class LoginCodeResend(BaseModel):
    challenge_id: str


class PasswordResetConfirm(BaseModel):
    token: str = Field(max_length=256)
    password: str = Field(max_length=128)


class Token(BaseModel):
    access_token: str
    token_type: str = "bearer"


# ---------- Events ----------

class EventCreate(BaseModel):
    name: str = Field(min_length=1, max_length=160)
    event_date: Optional[dt.datetime] = None
    storage_tier: str = "celebration"
    privacy_mode: str = "private"


class EventPrivacyUpdate(BaseModel):
    privacy_mode: str


class EventOut(BaseModel):
    id: str
    name: str
    event_date: Optional[dt.datetime]
    invite_slug: str
    storage_tier: str
    privacy_mode: str
    created_at: dt.datetime

    class Config:
        from_attributes = True


class PublicGalleryOut(BaseModel):
    invite_slug: str
    name: str
    organiser_name: Optional[str] = None
    photo_count: int
    cover_photo_path: Optional[str] = None
    created_at: dt.datetime

    @field_validator("cover_photo_path")
    @classmethod
    def secure_cover(cls, value):
        return signed_media_url(value.removeprefix("/files/")) if value else None

    class Config:
        from_attributes = True


# ---------- Guests ----------

class GuestJoin(BaseModel):
    email: Optional[EmailStr] = None
    display_name: Optional[str] = None
    consent_given: bool = False


class GuestOut(BaseModel):
    id: str
    event_id: str
    email: Optional[EmailStr] = None
    display_name: Optional[str]
    consent_given: bool = False

    class Config:
        from_attributes = True


class GuestMatchOut(BaseModel):
    id: str
    display_name: Optional[str] = None
    initials: str


class FaceEncodingIn(BaseModel):
    """Legacy helper for clients that send embeddings directly."""
    encoding: List[float]


class GuestAlbumOut(BaseModel):
    guest_id: str
    event_id: str
    invite_slug: str
    event_name: str
    event_date: Optional[dt.datetime] = None
    email: Optional[EmailStr] = None
    display_name: Optional[str] = None
    has_face_encoding: bool = False
    consent_given: bool = False
    photo_count: int = 0



# ---------- Photos ----------

class PhotoOut(BaseModel):
    id: str
    event_id: str
    file_path: str
    original_filename: Optional[str]
    uploaded_at: dt.datetime
    indexing_status: str = "ready"

    @field_validator("file_path")
    @classmethod
    def secure_photo(cls, value):
        return signed_media_url(value)

    class Config:
        from_attributes = True


class PhotoWithGuestsOut(PhotoOut):
    matched_guests: List[GuestMatchOut] = []


class PhotoFaceIn(BaseModel):
    photo_id: str
    encoding: List[float]
    box_x: Optional[float] = None
    box_y: Optional[float] = None
    box_w: Optional[float] = None
    box_h: Optional[float] = None


class GuestConsentUpdate(BaseModel):
    consent_given: bool


class MatchResult(BaseModel):
    photo_id: str
    file_url: str
    distance: float
