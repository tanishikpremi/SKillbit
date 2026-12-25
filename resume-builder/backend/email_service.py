import os
import smtplib
from email.message import EmailMessage
from dotenv import load_dotenv

load_dotenv(override=True)

SMTP_HOST = os.getenv("SMTP_HOST", "smtp.gmail.com")
SMTP_PORT = int(os.getenv("SMTP_PORT", "587"))
SMTP_USER = os.getenv("SMTP_USER", "")
SMTP_PASSWORD = os.getenv("SMTP_PASSWORD", "")
SMTP_FROM_EMAIL = os.getenv("SMTP_FROM_EMAIL", SMTP_USER)
FRONTEND_URL = os.getenv("FRONTEND_URL", "http://localhost:5173").rstrip("/")


def send_email(to_email: str, subject: str, body: str) -> None:
    """Send a plain-text email using SMTP (falls back to printing in dev)."""
    # If SMTP credentials aren't filled in yet, print the email so you can still test locally.
    if (
        not SMTP_USER
        or not SMTP_PASSWORD
        or not SMTP_FROM_EMAIL
        or "your_" in SMTP_USER.lower()
        or "your_" in SMTP_PASSWORD.lower()
        or "your_" in SMTP_FROM_EMAIL.lower()
    ):
        print("\n========== DEV EMAIL (SMTP not configured) ==========")
        print(f"To: {to_email}")
        print(f"Subject: {subject}")
        print(body)
        print("=====================================================\n")
        return

    msg = EmailMessage()
    msg["Subject"] = subject
    msg["From"] = SMTP_FROM_EMAIL
    msg["To"] = to_email
    msg.set_content(body)

    try:
        with smtplib.SMTP(SMTP_HOST, SMTP_PORT, timeout=10) as server:
            server.starttls()
            server.login(SMTP_USER, SMTP_PASSWORD)
            server.send_message(msg)
    except Exception as err:
        print(f"\n[SMTP ERROR] Failed to send email to {to_email}: {err}\n")


def send_verification_email(to_email: str, token: str) -> None:
    link = f"{FRONTEND_URL}/verify-email?token={token}"
    subject = "Verify your email - Resume Builder"
    body = (
        "Welcome to Resume Builder!\n\n"
        "Please click the link below to verify your email address:\n"
        f"{link}\n\n"
        "This link will expire in 24 hours.\n"
        "If you did not create an account, you can ignore this email."
    )
    send_email(to_email, subject, body)


def send_otp_email(to_email: str, otp: str) -> None:
    subject = "Your verification OTP - Resume Builder"
    body = (
        "Welcome to Resume Builder!\n\n"
        f"Your 6-digit verification code is: {otp}\n\n"
        "This code will expire in 10 minutes.\n"
        "If you did not try to register, you can ignore this email."
    )
    send_email(to_email, subject, body)


def send_reset_password_email(to_email: str, token: str) -> None:
    link = f"{FRONTEND_URL}/reset-password?token={token}"
    subject = "Reset your password - Resume Builder"
    body = (
        "We received a request to reset your Resume Builder password.\n\n"
        "Click the link below to set a new password:\n"
        f"{link}\n\n"
        "This link will expire in 30 minutes.\n"
        "If you did not request a password reset, you can ignore this email."
    )
    send_email(to_email, subject, body)
