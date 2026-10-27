import os
import hashlib
import hmac
import secrets
from typing import Optional
from uuid import uuid4
import datetime as dt
from urllib.parse import urlparse

from fastapi import APIRouter, Depends, HTTPException, Request, Response, status, BackgroundTasks
from fastapi.responses import JSONResponse, RedirectResponse
from fastapi.security import OAuth2PasswordRequestForm
from sqlalchemy.orm import Session

from .. import models, schemas
from ..database import get_db
from ..auth import get_current_user
from ..core.rate_limit import limiter
from ..core.security import (
    create_access_token,
    create_refresh_token,
    decode_token,
    hash_password,
    verify_password,
    refresh_cookie_settings,
    validate_password_strength,
    REFRESH_TOKEN_COOKIE_NAME,
    REFRESH_TOKEN_EXPIRE_DAYS,
    JWT_SECRET_KEY,
)
from ..core.email import send_password_reset_email
from ..core import email as email_delivery

router = APIRouter(prefix="/auth", tags=["auth"])

RESET_LIFETIME = dt.timedelta(minutes=30)
RESEND_COOLDOWN = dt.timedelta(seconds=60)


def _deliver_email(background: BackgroundTasks, sender, *args) -> None:
    """Surface SMTP failures to the request; keep terminal mail async in dev."""
    if not email_delivery._smtp_ready():
        if not email_delivery.EMAIL_FALLBACK_TO_CONSOLE:
            raise HTTPException(status_code=503, detail="Email delivery is not configured. Please try again later.")
        background.add_task(sender, *args)
        return
    try:
        sender(*args)
    except RuntimeError as exc:
        raise HTTPException(status_code=503, detail="Could not deliver email. Please try again later.") from exc


def _digest(value: str) -> str:
    return hmac.new(JWT_SECRET_KEY.encode(), value.encode(), hashlib.sha256).hexdigest()


def _issue_session(db: Session, user: models.User) -> JSONResponse:
    access_token = create_access_token(subject=user.id, auth_version=user.auth_version)
    refresh_jti = str(uuid4())
    refresh_token = create_refresh_token(subject=user.id, jti=refresh_jti)
    db.add(models.RefreshToken(
        user_id=user.id,
        jti=refresh_jti,
        expires_at=dt.datetime.utcnow() + dt.timedelta(days=REFRESH_TOKEN_EXPIRE_DAYS),
    ))
    db.commit()
    result = JSONResponse(content=schemas.Token(access_token=access_token).dict())
    result.set_cookie(key=REFRESH_TOKEN_COOKIE_NAME, value=refresh_token, **refresh_cookie_settings())
    return result


@router.post("/register", status_code=status.HTTP_201_CREATED)
@limiter.limit("5/minute")
def register(request: Request, payload: schemas.UserCreate, db: Session = Depends(get_db)):
    email = str(payload.email).strip().lower()
    existing = db.query(models.User).filter(models.User.email == email).first()
    if existing:
        raise HTTPException(status_code=400, detail="An account with this email already exists.")

    try:
        validate_password_strength(payload.password)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    user = models.User(
        email=email,
        hashed_password=hash_password(payload.password),
        name=payload.name,
        is_verified=True,
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    result = _issue_session(db, user)
    result.status_code = status.HTTP_201_CREATED
    return result


@router.post("/login")
@limiter.limit("5/minute")
def login(request: Request, form_data: OAuth2PasswordRequestForm = Depends(), db: Session = Depends(get_db)):
    user = db.query(models.User).filter(models.User.email == form_data.username.strip().lower()).first()
    if not user or not user.hashed_password or not verify_password(form_data.password, user.hashed_password):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Incorrect email or password")

    if not user.is_verified:
        user.is_verified = True
        db.commit()
    return _issue_session(db, user)


@router.post("/refresh", response_model=schemas.Token)
@limiter.limit("10/minute")
def refresh_token(request: Request, response: Response, db: Session = Depends(get_db)):
    refresh_token = request.cookies.get(REFRESH_TOKEN_COOKIE_NAME)
    if not refresh_token:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Refresh token is missing")

    token_data = decode_token(refresh_token)
    if not token_data or token_data.get("type") != "refresh":
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid refresh token")

    refresh_record = db.query(models.RefreshToken).filter(models.RefreshToken.jti == token_data["jti"], models.RefreshToken.revoked == False).first()
    if not refresh_record or refresh_record.expires_at < dt.datetime.utcnow():
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Refresh token invalid or expired")

    user = db.query(models.User).filter(models.User.id == token_data["sub"]).first()
    if not user or not user.is_verified:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="User not found")

    consumed = db.query(models.RefreshToken).filter(
        models.RefreshToken.id == refresh_record.id, models.RefreshToken.revoked == False,
    ).update({"revoked": True}, synchronize_session=False)
    if not consumed:
        db.rollback()
        raise HTTPException(401, "Refresh token already used")
    new_jti = str(uuid4())
    new_refresh_token = create_refresh_token(subject=user.id, jti=new_jti)
    refresh_expiry = dt.datetime.utcnow() + dt.timedelta(days=REFRESH_TOKEN_EXPIRE_DAYS)
    db.add(
        models.RefreshToken(
            user_id=user.id,
            jti=new_jti,
            expires_at=refresh_expiry,
        )
    )
    db.commit()

    access_token = create_access_token(subject=user.id, auth_version=user.auth_version)
    response = JSONResponse(content=schemas.Token(access_token=access_token).dict())
    response.set_cookie(
        key=REFRESH_TOKEN_COOKIE_NAME,
        value=new_refresh_token,
        **refresh_cookie_settings(),
    )
    return response


@router.post("/forgot-password")
@limiter.limit("3/minute")
def forgot_password(request: Request, payload: schemas.UserEmail, background: BackgroundTasks, db: Session = Depends(get_db)):
    user = db.query(models.User).filter(models.User.email == str(payload.email).strip().lower()).first()
    if user and user.hashed_password:
        latest = db.query(models.PasswordReset).filter(
            models.PasswordReset.user_id == user.id
        ).order_by(models.PasswordReset.created_at.desc()).first()
        if not latest or latest.created_at <= dt.datetime.utcnow() - RESEND_COOLDOWN:
            db.query(models.PasswordReset).filter(
                models.PasswordReset.user_id == user.id, models.PasswordReset.used == False
            ).update({"used": True}, synchronize_session=False)
            token = secrets.token_urlsafe(32)
            db.add(models.PasswordReset(
                user_id=user.id,
                token_hash=_digest(token),
                expires_at=dt.datetime.utcnow() + RESET_LIFETIME,
            ))
            db.commit()
            _deliver_email(background, send_password_reset_email, user.email, token)
    return {"detail": "If an account exists for that email, a password reset link has been sent."}


@router.post("/reset-password")
@limiter.limit("5/minute")
def reset_password(request: Request, payload: schemas.PasswordResetConfirm, db: Session = Depends(get_db)):
    record = db.query(models.PasswordReset).filter(
        models.PasswordReset.token_hash == _digest(payload.token),
        models.PasswordReset.used == False,
    ).first()
    if not record or record.expires_at < dt.datetime.utcnow():
        raise HTTPException(status_code=400, detail="This reset link is invalid or has expired.")
    try:
        validate_password_strength(payload.password)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    user = db.query(models.User).filter(models.User.id == record.user_id).first()
    if not user:
        raise HTTPException(status_code=400, detail="This reset link is invalid or has expired.")
    consumed = db.query(models.PasswordReset).filter(
        models.PasswordReset.id == record.id, models.PasswordReset.used == False,
        models.PasswordReset.expires_at >= dt.datetime.utcnow(),
    ).update({"used": True}, synchronize_session=False)
    if not consumed:
        db.rollback()
        raise HTTPException(400, "This reset link is invalid or has expired.")
    user.hashed_password = hash_password(payload.password)
    user.auth_version += 1
    db.query(models.EmailCode).filter(models.EmailCode.user_id == user.id).update(
        {"used": True}, synchronize_session=False)
    record.used = True
    db.query(models.PasswordReset).filter(
        models.PasswordReset.user_id == user.id, models.PasswordReset.used == False
    ).update({"used": True}, synchronize_session=False)
    db.query(models.RefreshToken).filter(
        models.RefreshToken.user_id == user.id, models.RefreshToken.revoked == False
    ).update({"revoked": True}, synchronize_session=False)
    db.commit()
    return {"detail": "Password updated. Sign in with your new password."}


@router.post("/logout")
@limiter.limit("10/minute")
def logout(request: Request, response: Response, db: Session = Depends(get_db)):
    refresh_token = request.cookies.get(REFRESH_TOKEN_COOKIE_NAME)
    if refresh_token:
        token_data = decode_token(refresh_token)
        if token_data and token_data.get("type") == "refresh":
            refresh_record = db.query(models.RefreshToken).filter(models.RefreshToken.jti == token_data["jti"]).first()
            if refresh_record:
                refresh_record.revoked = True
                db.commit()

    response = JSONResponse(content={"detail": "Logged out"})
    response.delete_cookie(REFRESH_TOKEN_COOKIE_NAME, path="/auth")
    return response


@router.get("/verify", include_in_schema=False)
def verify_email_disabled():
    raise HTTPException(status_code=410, detail="Email verification is disabled.")


@router.get("/me", response_model=schemas.UserOut)
def read_current_user(current_user: models.User = Depends(get_current_user)):
    return current_user


# NOTE: Google OAuth intentionally left as a stub. Wire this up to
# google-auth / authlib once you register OAuth client credentials —
# the JWT issuing logic above stays exactly the same, you'd just verify
# a Google id_token instead of a password here.
@router.get("/oauth/google", include_in_schema=False)
@router.post("/oauth/google", include_in_schema=False)
def google_oauth_stub(next: Optional[str] = None):
    # Keep the browser on the current frontend origin instead of sending it
    # back to the backend host if OAuth is not configured yet.
    fallback = os.getenv("FRONTEND_URL") or "http://127.0.0.1:5173"
    target = next or fallback
    parsed = urlparse(target)
    if parsed.scheme not in {"http", "https"} or parsed.netloc != urlparse(fallback).netloc:
        target = fallback
    return RedirectResponse(url=target, status_code=status.HTTP_307_TEMPORARY_REDIRECT)


@router.post("/oauth/github", include_in_schema=False)
def github_oauth_stub():
    raise HTTPException(status_code=501, detail="GitHub OAuth not wired up yet — see comment in auth router.")
