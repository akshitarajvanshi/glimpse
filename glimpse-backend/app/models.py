import uuid
import datetime as dt

from sqlalchemy import (
    Column, String, DateTime, ForeignKey, Text, Boolean, Integer, Float
)
from sqlalchemy.orm import relationship

from .database import Base


def gen_uuid() -> str:
    return str(uuid.uuid4())


class User(Base):
    """An organiser account. Guests do NOT need a full account — they just
    join an event via invite link + selfie (see Guest below)."""
    __tablename__ = "users"

    id = Column(String, primary_key=True, default=gen_uuid)
    email = Column(String, unique=True, index=True, nullable=False)
    hashed_password = Column(String, nullable=True)  # null if OAuth-only
    google_sub = Column(String, unique=True, nullable=True)  # Google OAuth id
    name = Column(String, nullable=True)
    is_verified = Column(Boolean, default=False)
    auth_version = Column(Integer, default=0, nullable=False)
    created_at = Column(DateTime, default=dt.datetime.utcnow)

    events = relationship("Event", back_populates="organiser", cascade="all, delete-orphan")
    refresh_tokens = relationship("RefreshToken", back_populates="user", cascade="all, delete-orphan")


class RefreshToken(Base):
    __tablename__ = "refresh_tokens"

    id = Column(String, primary_key=True, default=gen_uuid)
    user_id = Column(String, ForeignKey("users.id"), nullable=False, index=True)
    jti = Column(String, unique=True, nullable=False, index=True)
    revoked = Column(Boolean, default=False)
    expires_at = Column(DateTime, nullable=False)
    created_at = Column(DateTime, default=dt.datetime.utcnow)

    user = relationship("User", back_populates="refresh_tokens")


class EmailVerification(Base):
    __tablename__ = "email_verifications"

    id = Column(String, primary_key=True, default=gen_uuid)
    user_id = Column(String, ForeignKey("users.id"), nullable=False, index=True)
    token = Column(String, unique=True, nullable=False, index=True)
    used = Column(Boolean, default=False)
    expires_at = Column(DateTime, nullable=False)
    created_at = Column(DateTime, default=dt.datetime.utcnow)

    user = relationship("User")


class EmailCode(Base):
    """Single-use signup or login code; only its keyed digest is stored."""
    __tablename__ = "email_codes"

    id = Column(String, primary_key=True, default=gen_uuid)
    user_id = Column(String, ForeignKey("users.id"), nullable=False, index=True)
    purpose = Column(String, nullable=False)
    code_hash = Column(String, nullable=False)
    attempts = Column(Integer, default=0, nullable=False)
    used = Column(Boolean, default=False, nullable=False)
    expires_at = Column(DateTime, nullable=False)
    created_at = Column(DateTime, default=dt.datetime.utcnow, nullable=False)


class PasswordReset(Base):
    """Single-use password reset link; only its keyed digest is stored."""
    __tablename__ = "password_resets"

    id = Column(String, primary_key=True, default=gen_uuid)
    user_id = Column(String, ForeignKey("users.id"), nullable=False, index=True)
    token_hash = Column(String, unique=True, nullable=False, index=True)
    used = Column(Boolean, default=False, nullable=False)
    expires_at = Column(DateTime, nullable=False)
    created_at = Column(DateTime, default=dt.datetime.utcnow, nullable=False)


class Event(Base):
    __tablename__ = "events"

    id = Column(String, primary_key=True, default=gen_uuid)
    organiser_id = Column(String, ForeignKey("users.id"), nullable=False)
    name = Column(String, nullable=False)
    event_date = Column(DateTime, nullable=True)
    invite_slug = Column(String, unique=True, index=True, default=lambda: uuid.uuid4().hex[:10])
    storage_tier = Column(String, default="celebration")  # pop-up / celebration / festival
    privacy_mode = Column(String, default="guests-only")  # guests-only / public-link
    gallery_access_days = Column(Integer, default=90)
    created_at = Column(DateTime, default=dt.datetime.utcnow)

    organiser = relationship("User", back_populates="events")
    photos = relationship("Photo", back_populates="event", cascade="all, delete-orphan")
    guests = relationship("Guest", back_populates="event", cascade="all, delete-orphan")


class Guest(Base):
    """A guest who joined an event via invite link and uploaded a selfie."""
    __tablename__ = "guests"

    id = Column(String, primary_key=True, default=gen_uuid)
    event_id = Column(String, ForeignKey("events.id"), nullable=False)
    account_user_id = Column(String, ForeignKey("users.id"), nullable=True, index=True)
    email = Column(String, index=True, nullable=True)
    display_name = Column(String, nullable=True)
    selfie_path = Column(String, nullable=True)
    # Face embedding stored as a comma-separated string of floats.
    # Kept simple/portable — swap for a pgvector column if migrating to
    # Postgres at scale.
    face_encoding = Column(Text, nullable=True)
    consent_given = Column(Boolean, default=False)
    created_at = Column(DateTime, default=dt.datetime.utcnow)

    event = relationship("Event", back_populates="guests")
    favorites = relationship("Favorite", back_populates="guest", cascade="all, delete-orphan")


class Photo(Base):
    __tablename__ = "photos"

    id = Column(String, primary_key=True, default=gen_uuid)
    event_id = Column(String, ForeignKey("events.id"), nullable=False)
    file_path = Column(String, nullable=False)
    original_filename = Column(String, nullable=True)
    indexing_status = Column(String, default="pending", nullable=False)
    face_encoding_type = Column(String, nullable=True)
    uploaded_at = Column(DateTime, default=dt.datetime.utcnow)

    event = relationship("Event", back_populates="photos")
    faces = relationship("PhotoFace", back_populates="photo", cascade="all, delete-orphan")


class PhotoFace(Base):
    """A single detected face within a Photo. One photo can contain many
    faces/guests, so matching happens at the face level, not the photo
    level."""
    __tablename__ = "photo_faces"

    id = Column(String, primary_key=True, default=gen_uuid)
    photo_id = Column(String, ForeignKey("photos.id"), nullable=False)
    face_encoding = Column(Text, nullable=False)  # comma-separated floats
    box_x = Column(Float, nullable=True)
    box_y = Column(Float, nullable=True)
    box_w = Column(Float, nullable=True)
    box_h = Column(Float, nullable=True)

    photo = relationship("Photo", back_populates="faces")


class Favorite(Base):
    __tablename__ = "favorites"

    id = Column(String, primary_key=True, default=gen_uuid)
    guest_id = Column(String, ForeignKey("guests.id"), nullable=False)
    photo_id = Column(String, ForeignKey("photos.id"), nullable=False)
    created_at = Column(DateTime, default=dt.datetime.utcnow)

    guest = relationship("Guest", back_populates="favorites")
