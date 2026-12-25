import os
from pathlib import Path
import smtplib
from email.message import EmailMessage
from dotenv import load_dotenv

load_dotenv(Path(__file__).resolve().parent / ".env", override=True)

SMTP_HOST = os.getenv("SMTP_HOST", "smtp.gmail.com").strip()
SMTP_PORT = int((os.getenv("SMTP_PORT") or "587").strip())
SMTP_USER = os.getenv("SMTP_USER", "").strip()
SMTP_PASSWORD = os.getenv("SMTP_PASSWORD", "").strip()
SMTP_FROM_EMAIL = (os.getenv("SMTP_FROM_EMAIL") or SMTP_USER).strip()
FRONTEND_URL = os.getenv("FRONTEND_URL", "http://localhost:5173").rstrip("/")

_PLACEHOLDER_USERS = {
    "",
    "your_email@gmail.com",
    "your_smtp_username",
}
_PLACEHOLDER_PASSWORDS = {
    "",
    "your_brevo_smtp_key",
    "your_smtp_password",
}
_PLACEHOLDER_FROM = {
    "",
    "your_verified_sender_email",
}


def is_smtp_configured() -> bool:
    """Return True when real (non-placeholder) SMTP credentials are configured."""
    return (
        SMTP_USER not in _PLACEHOLDER_USERS
        and SMTP_PASSWORD not in _PLACEHOLDER_PASSWORDS
        and SMTP_FROM_EMAIL not in _PLACEHOLDER_FROM
        and "your_" not in SMTP_USER.lower()
        and "your_" not in SMTP_PASSWORD.lower()
        and "your_" not in SMTP_FROM_EMAIL.lower()
        and bool(SMTP_HOST)
    )


def send_email(to_email: str, subject: str, body: str) -> bool:
    """Send a plain-text email using SMTP (falls back to printing in dev)."""
    # If SMTP credentials aren't filled in yet, print the email so you can still test locally.
    if not is_smtp_configured():
        print("\n========== DEV EMAIL (SMTP not configured) ==========", flush=True)
        print(f"To: {to_email}", flush=True)
        print(f"Subject: {subject}", flush=True)
        print(body, flush=True)
        print("=====================================================\n", flush=True)
        return False

    msg = EmailMessage()
    msg["Subject"] = subject
    msg["From"] = SMTP_FROM_EMAIL
    msg["To"] = to_email
    msg.set_content(body)

    try:
        if SMTP_PORT == 465:
            with smtplib.SMTP_SSL(SMTP_HOST, SMTP_PORT, timeout=15) as server:
                server.login(SMTP_USER, SMTP_PASSWORD)
                server.send_message(msg)
        else:
            with smtplib.SMTP(SMTP_HOST, SMTP_PORT, timeout=15) as server:
                server.starttls()
                server.login(SMTP_USER, SMTP_PASSWORD)
                server.send_message(msg)
        return True
    except (smtplib.SMTPException, OSError) as exc:
        print(
            f"\n[EMAIL ERROR] Failed to send email to {to_email} via {SMTP_HOST}:{SMTP_PORT}: {exc}\n",
            flush=True,
        )
        return False


def send_verification_email(to_email: str, token: str) -> bool:
    link = f"{FRONTEND_URL}/verify-email?token={token}"
    subject = "Verify your email - Resume Builder"
    body = (
        "Welcome to Resume Builder!\n\n"
        "Please click the link below to verify your email address:\n"
        f"{link}\n\n"
        "This link will expire in 24 hours.\n"
        "If you did not create an account, you can ignore this email."
    )
    return send_email(to_email, subject, body)


def send_otp_email(to_email: str, otp: str) -> bool:
    subject = "Your verification OTP - Resume Builder"
    body = (
        "Welcome to Resume Builder!\n\n"
        f"Your 6-digit verification code is: {otp}\n\n"
        "This code will expire in 10 minutes.\n"
        "If you did not try to register, you can ignore this email."
    )
    return send_email(to_email, subject, body)


def send_reset_password_email(to_email: str, token: str) -> bool:
    link = f"{FRONTEND_URL}/reset-password?token={token}"
    subject = "Reset your password - Resume Builder"
    body = (
        "We received a request to reset your Resume Builder password.\n\n"
        "Click the link below to set a new password:\n"
        f"{link}\n\n"
        "This link will expire in 30 minutes.\n"
        "If you did not request a password reset, you can ignore this email."
    )
    return send_email(to_email, subject, body)
