
from datetime import datetime, timedelta, timezone
import hashlib
import os
import secrets

import jwt
from pwdlib import PasswordHash
from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, status
from fastapi.security import OAuth2PasswordBearer, OAuth2PasswordRequestForm
from sqlalchemy.orm import Session
from pydantic import BaseModel, EmailStr

from database import SessionLocal
from models import PendingRegistration, User
from email_service import (
    is_smtp_configured,
    send_otp_email,
    send_reset_password_email,
    send_verification_email,
)


# Router
router = APIRouter(prefix="/auth", tags=["Authentication"])


# Password hashing
password_hash = PasswordHash.recommended()


def hash_password(password: str) -> str:
    return password_hash.hash(password)


def verify_password(plain_password: str, hashed_password: str) -> bool:
    return password_hash.verify(plain_password, hashed_password)


# JWT configuration
SECRET_KEY = os.getenv("JWT_SECRET_KEY")
ALGORITHM = os.getenv("JWT_ALGORITHM", "HS256")
ACCESS_TOKEN_EXPIRE_MINUTES = int(
    os.getenv("ACCESS_TOKEN_EXPIRE_MINUTES", "30")
)

if not SECRET_KEY:
    raise RuntimeError("JWT_SECRET_KEY is missing from .env")


def hash_token(token: str) -> str:
    """Hash a one-time token with SHA-256 before storing or looking it up."""
    return hashlib.sha256(token.encode()).hexdigest()


def create_access_token(data: dict) -> str:
    to_encode = data.copy()

    expire = datetime.now(timezone.utc) + timedelta(
        minutes=ACCESS_TOKEN_EXPIRE_MINUTES
    )

    to_encode.update({"exp": expire})

    return jwt.encode(to_encode, SECRET_KEY, algorithm=ALGORITHM)


# Database dependency
def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


# Request schemas
class RegisterRequest(BaseModel):
    full_name: str
    email: EmailStr
    password: str


class LoginRequest(BaseModel):
    email: EmailStr
    password: str


class EmailRequest(BaseModel):
    email: EmailStr


class ResetPasswordRequest(BaseModel):
    token: str
    new_password: str


class VerifyOtpRequest(BaseModel):
    email: EmailStr
    otp: str


MAX_OTP_ATTEMPTS = 5
OTP_RESEND_COOLDOWN_SECONDS = 60


# Step 1 of Registration: Validate details, save in pending_registrations table, and email 6-digit OTP
@router.post("/register")
def register(
    user_data: RegisterRequest,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
):
    normalized_email = user_data.email.strip().lower()
    full_name = user_data.full_name.strip()

    if not full_name:
        raise HTTPException(
            status_code=400,
            detail="Full name is required"
        )

    existing_user = db.query(User).filter(User.email == normalized_email).first()
    if existing_user:
        raise HTTPException(status_code=400, detail="Email already registered")

    if len(user_data.password) < 8:
        raise HTTPException(
            status_code=400,
            detail="Password must contain at least 8 characters"
        )

    now = datetime.now(timezone.utc)
    # Remove expired abandoned signups so the table stays clean
    db.query(PendingRegistration).filter(PendingRegistration.expires_at < now).delete()

    pending = (
        db.query(PendingRegistration)
        .filter(PendingRegistration.email == normalized_email)
        .first()
    )

    if pending:
        seconds_since_last = (now - pending.last_sent_at).total_seconds()
        if seconds_since_last < OTP_RESEND_COOLDOWN_SECONDS:
            wait = int(OTP_RESEND_COOLDOWN_SECONDS - seconds_since_last) + 1
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail=f"Please wait {wait} seconds before requesting another OTP."
            )

    otp = f"{secrets.randbelow(900000) + 100000}"

    if pending:
        pending.full_name = full_name
        pending.password_hash = hash_password(user_data.password)
        pending.otp_hash = hash_token(otp)
        pending.attempts = 0
        pending.expires_at = now + timedelta(minutes=10)
        pending.last_sent_at = now
    else:
        pending = PendingRegistration(
            email=normalized_email,
            full_name=full_name,
            password_hash=hash_password(user_data.password),
            otp_hash=hash_token(otp),
            attempts=0,
            expires_at=now + timedelta(minutes=10),
            last_sent_at=now,
        )
        db.add(pending)

    db.commit()

    background_tasks.add_task(send_otp_email, normalized_email, otp)

    if is_smtp_configured():
        message = "OTP sent to your email. Please enter it to complete registration."
    else:
        message = (
            "SMTP is not configured, so the 6-digit OTP was printed to the backend "
            "server console. Enter it below to complete registration."
        )

    return {
        "message": message,
        "email": normalized_email,
        "email_mode": "smtp" if is_smtp_configured() else "console",
    }


# Step 2 of Registration: Verify OTP and ONLY THEN create the User in PostgreSQL
@router.post("/verify-registration-otp", status_code=status.HTTP_201_CREATED)
def verify_registration_otp(data: VerifyOtpRequest, db: Session = Depends(get_db)):
    normalized_email = data.email.strip().lower()
    pending = (
        db.query(PendingRegistration)
        .filter(PendingRegistration.email == normalized_email)
        .first()
    )

    if not pending:
        raise HTTPException(
            status_code=400,
            detail="No pending registration found for this email. Please register again."
        )

    if pending.expires_at < datetime.now(timezone.utc):
        db.delete(pending)
        db.commit()
        raise HTTPException(
            status_code=400,
            detail="OTP has expired. Please register again to get a new code."
        )

    if hash_token(data.otp.strip()) != pending.otp_hash:
        pending.attempts += 1
        if pending.attempts >= MAX_OTP_ATTEMPTS:
            db.delete(pending)
            db.commit()
            raise HTTPException(
                status_code=400,
                detail="Too many wrong OTP attempts. Please register again."
            )
        remaining = MAX_OTP_ATTEMPTS - pending.attempts
        db.commit()
        raise HTTPException(
            status_code=400,
            detail=f"Invalid OTP code. {remaining} attempts remaining."
        )

    # Extra safety check in case email was registered in the meantime
    existing_user = db.query(User).filter(User.email == normalized_email).first()
    if existing_user:
        db.delete(pending)
        db.commit()
        raise HTTPException(status_code=400, detail="Email already registered")

    new_user = User(
        full_name=pending.full_name,
        email=pending.email,
        password_hash=pending.password_hash,
        is_verified=True,
    )

    db.add(new_user)
    db.delete(pending)
    db.commit()
    db.refresh(new_user)

    return {
        "message": "Email verified and account created! You can now log in.",
        "user_id": new_user.id,
        "full_name": new_user.full_name,
        "email": new_user.email,
    }


@router.post("/resend-otp")
def resend_otp(
    data: EmailRequest,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
):
    normalized_email = data.email.strip().lower()
    pending = (
        db.query(PendingRegistration)
        .filter(PendingRegistration.email == normalized_email)
        .first()
    )

    if not pending:
        raise HTTPException(
            status_code=400,
            detail="No pending registration found. Please register again."
        )

    now = datetime.now(timezone.utc)
    seconds_since_last = (now - pending.last_sent_at).total_seconds()
    if seconds_since_last < OTP_RESEND_COOLDOWN_SECONDS:
        wait = int(OTP_RESEND_COOLDOWN_SECONDS - seconds_since_last) + 1
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=f"Please wait {wait} seconds before requesting another OTP."
        )

    otp = f"{secrets.randbelow(900000) + 100000}"
    pending.otp_hash = hash_token(otp)
    pending.attempts = 0
    pending.expires_at = now + timedelta(minutes=10)
    pending.last_sent_at = now
    db.commit()

    background_tasks.add_task(send_otp_email, normalized_email, otp)

    if is_smtp_configured():
        message = "A new OTP has been sent to your email."
    else:
        message = (
            "SMTP is not configured, so the new 6-digit OTP was printed to the backend "
            "server console."
        )

    return {
        "message": message,
        "email_mode": "smtp" if is_smtp_configured() else "console",
    }


@router.get("/verify-email")
def verify_email(token: str, db: Session = Depends(get_db)):
    hashed = hash_token(token)
    user = db.query(User).filter(User.verification_token == hashed).first()

    if not user or not user.verification_token_expires_at:
        raise HTTPException(status_code=400, detail="Invalid verification link")

    if user.verification_token_expires_at < datetime.now(timezone.utc):
        raise HTTPException(status_code=400, detail="Verification link has expired")

    user.is_verified = True
    user.verification_token = None
    user.verification_token_expires_at = None
    db.commit()

    return {"message": "Email verified successfully. You can now log in."}


@router.post("/resend-verification")
def resend_verification(
    data: EmailRequest,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
):
    normalized_email = data.email.strip().lower()
    user = db.query(User).filter(User.email == normalized_email).first()

    if user and not user.is_verified:
        raw_token = secrets.token_urlsafe(32)
        user.verification_token = hash_token(raw_token)
        user.verification_token_expires_at = datetime.now(timezone.utc) + timedelta(hours=24)
        db.commit()
        background_tasks.add_task(send_verification_email, user.email, raw_token)

    return {"message": "If that account exists and is unverified, a verification email has been sent."}


@router.post("/forgot-password")
def forgot_password(
    data: EmailRequest,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
):
    normalized_email = data.email.strip().lower()
    user = db.query(User).filter(User.email == normalized_email).first()

    if user:
        now = datetime.now(timezone.utc)
        # Skip duplicate send if a reset link was issued less than 60 seconds ago
        recently_sent = (
            user.reset_token_expires_at is not None
            and (user.reset_token_expires_at - now).total_seconds() > (30 * 60 - 60)
        )
        if not recently_sent:
            raw_token = secrets.token_urlsafe(32)
            user.reset_token = hash_token(raw_token)
            user.reset_token_expires_at = now + timedelta(minutes=30)
            db.commit()
            background_tasks.add_task(send_reset_password_email, user.email, raw_token)

    return {"message": "If that email exists, a password reset link has been sent."}


@router.post("/reset-password")
def reset_password(data: ResetPasswordRequest, db: Session = Depends(get_db)):
    if len(data.new_password) < 8:
        raise HTTPException(
            status_code=400,
            detail="Password must contain at least 8 characters"
        )

    hashed = hash_token(data.token)
    user = db.query(User).filter(User.reset_token == hashed).first()

    if not user or not user.reset_token_expires_at:
        raise HTTPException(status_code=400, detail="Invalid reset link")

    if user.reset_token_expires_at < datetime.now(timezone.utc):
        raise HTTPException(status_code=400, detail="Reset link has expired")

    user.password_hash = hash_password(data.new_password)
    user.reset_token = None
    user.reset_token_expires_at = None
    db.commit()

    return {"message": "Password reset successfully. You can now log in."}


def authenticate_and_create_token(email: str, password: str, db: Session) -> dict[str, str]:
    """Verify user credentials and return a bearer JWT payload."""
    normalized_email = email.strip().lower()
    user = db.query(User).filter(User.email == normalized_email).first()

    if not user or not verify_password(password, user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password",
            headers={"WWW-Authenticate": "Bearer"}
        )

    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Account is inactive."
        )

    if not user.is_verified:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Please verify your email before logging in."
        )

    access_token = create_access_token(data={"sub": str(user.id)})
    return {
        "access_token": access_token,
        "token_type": "bearer"
    }


# Login API (JSON body for frontend/API clients)
@router.post("/login")
def login(user_data: LoginRequest, db: Session = Depends(get_db)):
    return authenticate_and_create_token(user_data.email, user_data.password, db)


# OAuth2 token endpoint (form-urlencoded for Swagger UI Authorize button)
@router.post("/token")
def login_for_access_token(
    form_data: OAuth2PasswordRequestForm = Depends(),
    db: Session = Depends(get_db),
):
    return authenticate_and_create_token(form_data.username, form_data.password, db)


# JWT authentication dependency
oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/auth/token")


def get_current_user(
    token: str = Depends(oauth2_scheme),
    db: Session = Depends(get_db)
):
    credentials_exception = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Invalid or expired token",
        headers={"WWW-Authenticate": "Bearer"}
    )

    try:
        payload = jwt.decode(
            token,
            SECRET_KEY,
            algorithms=[ALGORITHM]
        )

        user_id = payload.get("sub")

        if user_id is None:
            raise credentials_exception

        user_id = int(user_id)

    except (jwt.InvalidTokenError, ValueError, TypeError):
        raise credentials_exception

    user = db.query(User).filter(User.id == user_id).first()

    if user is None or not user.is_active:
        raise credentials_exception

    return user


@router.get("/me")
def get_me(current_user: User = Depends(get_current_user)):
    return {
        "id": current_user.id,
        "full_name": current_user.full_name,
        "email": current_user.email
    }