# SKillbit — Resume Builder & Skill Gap Analyzer

A full-stack web application for managing candidate profiles, building PDF resumes, and analyzing skill gaps against job descriptions using NLP and semantic matching.

## Features

- **Authentication**: Registration with email OTP verification, email verification links, JWT-based login, and forgot/reset password flow via SMTP.
- **Candidate Profile**: Manage personal details, education, work experience, projects, skills, and certifications.
- **Resume Builder**: Generate structured resumes directly from your candidate profile, edit snapshots, mark a primary resume, and export clean PDFs using ReportLab.
- **Skill Gap Analysis**: Upload PDF/DOCX resumes or use saved resumes/profiles, compare against job descriptions with spaCy `PhraseMatcher` and `sentence-transformers` semantic similarity, and view prioritized learning recommendations.

## Tech Stack

- **Backend**: FastAPI, SQLAlchemy, PostgreSQL (`psycopg`), Pydantic, PyJWT, pwdlib (Argon2), ReportLab, PyMuPDF, python-docx, spaCy, Sentence-Transformers
- **Frontend**: React 19, Vite 8, Axios, Oxlint

## Project Structure

```text
.
├── resume-builder/
│   ├── backend/
│   │   ├── main.py                    # FastAPI app entry point & CORS config
│   │   ├── database.py                # SQLAlchemy engine & session setup
│   │   ├── models.py                  # Database models
│   │   ├── auth.py                    # Authentication & OTP routes (/auth)
│   │   ├── email_service.py           # SMTP email helper
│   │   ├── candidate_profile.py       # Profile CRUD routes (/profile)
│   │   ├── resume.py                  # Resume builder & PDF export (/resumes)
│   │   ├── skill_gap.py               # Skill gap analysis & NLP (/skill-gap)
│   │   ├── skills_taxonomy.json       # Canonical skills & aliases
│   │   ├── recommendations_db.json    # Learning resource recommendations
│   │   ├── requirements.txt           # Python dependencies
│   │   └── .env.example               # Environment variable template
│   └── frontend/
│       ├── index.html
│       ├── package.json
│       ├── vite.config.js
│       └── src/                       # React components & API client
└── .gitignore
```

## Prerequisites

- Python 3.10+
- Node.js 18+
- PostgreSQL running locally (or accessible via `DATABASE_URL`)

## Getting Started

### 1. Backend Setup

```bash
cd resume-builder/backend
python -m venv ../../venv
```

Activate the virtual environment:

- **Windows (PowerShell)**: `..\..\venv\Scripts\Activate.ps1`
- **macOS / Linux**: `source ../../venv/bin/activate`

Install dependencies and configure environment variables:

```bash
pip install -r requirements.txt
cp .env.example .env
```

Edit `.env` with your PostgreSQL connection string, JWT secret key, and SMTP credentials.

Start the FastAPI server:

```bash
uvicorn main:app --reload
```

The API will be available at `http://127.0.0.1:8000` (interactive docs at `/docs`).

### 2. Frontend Setup

```bash
cd resume-builder/frontend
npm install
npm run dev
```

The frontend runs at `http://localhost:5173`.

## API Overview

| Prefix | Tag | Key Endpoints |
| :--- | :--- | :--- |
| `/` | Health | `GET /`, `GET /test-db` |
| `/auth` | Authentication | `POST /register`, `POST /verify-registration-otp`, `POST /resend-otp`, `GET /verify-email`, `POST /resend-verification`, `POST /forgot-password`, `POST /reset-password`, `POST /login`, `POST /token`, `GET /me` |
| `/profile` | Candidate Profile | `GET/PUT ""`, CRUD for `/education`, `/experience`, `/projects`, `/skills`, `/certifications` |
| `/resumes` | Resume Builder | `POST /from-profile`, `GET ""`, `GET/PUT/DELETE /{resume_id}`, `GET /{resume_id}/export-pdf` |
| `/skill-gap` | Skill Gap Analysis | `POST /analyze-file`, `POST /analyze`, `GET ""`, `GET /{analysis_id}` |

## Environment Variables

See [resume-builder/backend/.env.example](resume-builder/backend/.env.example) for all required configuration keys. Never commit your real `.env` file.
