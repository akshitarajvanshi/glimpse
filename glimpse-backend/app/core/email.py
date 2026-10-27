import os
import smtplib
import ssl
from email.message import EmailMessage
from html import escape

API_URL = os.getenv("VITE_API_URL") or os.getenv("API_URL") or "http://127.0.0.1:8000"
FRONTEND_URL = (os.getenv("FRONTEND_URL") or "http://127.0.0.1:5173").rstrip("/")

SMTP_HOST = os.getenv("SMTP_HOST")
SMTP_PORT = int(os.getenv("SMTP_PORT", "0")) if os.getenv("SMTP_PORT") else None
SMTP_USER = os.getenv("SMTP_USER")
SMTP_PASS = os.getenv("SMTP_PASS")
FROM_EMAIL = os.getenv("FROM_EMAIL") or "no-reply@localhost"
SMTP_USE_SSL = os.getenv("SMTP_USE_SSL", "false").lower() == "true"
SMTP_USE_STARTTLS = os.getenv("SMTP_USE_STARTTLS", "true").lower() == "true"
SMTP_TIMEOUT = int(os.getenv("SMTP_TIMEOUT", "10"))
EMAIL_FALLBACK_TO_CONSOLE = os.getenv("EMAIL_FALLBACK_TO_CONSOLE", "false").lower() == "true"


def _smtp_ready() -> bool:
    return bool(SMTP_HOST and SMTP_PORT)


def _send_smtp(to_email: str, subject: str, body: str, html_body: str = None):
    msg = EmailMessage()
    msg["Subject"] = subject
    msg["From"] = FROM_EMAIL
    msg["To"] = to_email
    msg.set_content(body)
    if html_body:
        msg.add_alternative(html_body, subtype="html")

    if _smtp_ready():
        try:
            if SMTP_USE_SSL:
                with smtplib.SMTP_SSL(SMTP_HOST, SMTP_PORT, timeout=SMTP_TIMEOUT, context=ssl.create_default_context()) as s:
                    if SMTP_USER and SMTP_PASS:
                        s.login(SMTP_USER, SMTP_PASS)
                    s.send_message(msg)
                    return True

            with smtplib.SMTP(SMTP_HOST, SMTP_PORT, timeout=SMTP_TIMEOUT) as s:
                s.ehlo()
                if SMTP_USE_STARTTLS:
                    s.starttls(context=ssl.create_default_context())
                    s.ehlo()
                if SMTP_USER and SMTP_PASS:
                    s.login(SMTP_USER, SMTP_PASS)
                s.send_message(msg)
                return True
        except Exception as exc:
            raise RuntimeError(f"Failed to send email via SMTP: {exc}") from exc

    # Fallback: print verification link to logs so developers can click it locally.
    if not EMAIL_FALLBACK_TO_CONSOLE:
        raise RuntimeError("SMTP is not configured and console fallback is disabled.")

    print("--- Email fallback (SMTP not configured). Message below: ---")
    print("To:", to_email)
    print("Subject:", subject)
    print(body)
    print("--- End email fallback ---")
    return False


def build_verification_url(token: str) -> str:
    return f"{FRONTEND_URL}/verify?token={token}"


def send_verification_email(to_email: str, token: str):
    verify_url = f"{API_URL}/auth/verify?token={token}"
    # Also include frontend link for UX
    frontend_link = build_verification_url(token)
    subject = "Verify your Glimpse account"
    body = (
        f"Hi,\n\nPlease verify your Glimpse account by clicking the link below:\n\n{verify_url}\n\nIf that link doesn't work, open this page in your browser:\n{frontend_link}\n\nIf you did not request this, you can ignore this email.\n\nThanks,\nGlimpse\n"
    )
    return _send_smtp(to_email, subject, body)


def _branded_html(title: str, message: str, action: str, url: str = "", code: str = "") -> str:
    action_html = (
        f'<a href="{escape(url, quote=True)}" style="display:inline-block;background:#ec4c82;color:#fff;'
        f'padding:14px 24px;border-radius:999px;text-decoration:none;font-weight:700">{escape(action)}</a>'
        if url else
        f'<div style="font-size:34px;letter-spacing:8px;font-weight:700;color:#1b1235">{escape(code)}</div>'
    )
    return (
        '<div style="background:#f7f2fb;padding:36px 16px;font-family:Arial,sans-serif;color:#1b1235">'
        '<div style="max-width:520px;margin:auto;background:#fff;border-radius:24px;padding:36px">'
        '<div style="font-size:20px;font-weight:800;color:#ec4c82;margin-bottom:28px">Glimpse</div>'
        f'<h1 style="font-size:26px;line-height:1.2;margin:0 0 16px">{escape(title)}</h1>'
        f'<p style="line-height:1.7;color:#6b6485;margin:0 0 28px">{escape(message)}</p>'
        f'{action_html}'
        '<p style="color:#827b99;font-size:13px;line-height:1.6;margin-top:32px">'
        'If you did not request this, you can safely ignore this email.</p>'
        '</div></div>'
    )


def send_email_code(to_email: str, code: str, purpose: str):
    if purpose == "signup":
        title = "Verify your email"
        message = "Enter this six-digit code to finish setting up your Glimpse account. It expires in 10 minutes."
    else:
        title = "Your sign-in code"
        message = "Enter this six-digit code to complete your Glimpse sign-in. It expires in 10 minutes."
    body = f"{title}\n\n{message}\n\n{code}\n\nIf you did not request this, ignore this email.\n"
    return _send_smtp(to_email, f"{code} is your Glimpse code", body, _branded_html(title, message, "", code=code))


def send_password_reset_email(to_email: str, token: str):
    url = f"{FRONTEND_URL}/reset-password?token={token}"
    title = "Reset your password"
    message = "Use the button below to set a new Glimpse password. This link expires in 30 minutes."
    body = f"{title}\n\n{message}\n\n{url}\n\nIf you did not request this, ignore this email.\n"
    return _send_smtp(to_email, title, body, _branded_html(title, message, "Reset password", url=url))
