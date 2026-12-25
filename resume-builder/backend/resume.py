import io
from typing import Any, Optional
from xml.sax.saxutils import escape

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import Response
from pydantic import BaseModel
from reportlab.lib import colors
from reportlab.lib.pagesizes import letter
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.platypus import HRFlowable, Paragraph, SimpleDocTemplate, Spacer
from sqlalchemy.orm import Session

from auth import get_current_user, get_db
from models import Profile, Resume, User

router = APIRouter(prefix="/resumes", tags=["Resume Builder"])


class ResumeUpdateRequest(BaseModel):
    title: str
    content_snapshot: dict[str, Any]
    is_primary: Optional[bool] = None


@router.post("/from-profile")
def create_resume_from_profile(
    title: str = "My Resume",
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    profile = db.query(Profile).filter(Profile.user_id == current_user.id).first()
    if profile is None:
        raise HTTPException(status_code=404, detail="Create your candidate profile first")

    educations = []
    for item in profile.educations:
        educations.append({
            "institution": item.institution,
            "degree": item.degree,
            "field_of_study": item.field_of_study or "",
            "start_date": item.start_date.isoformat() if item.start_date else "",
            "end_date": "Present" if item.is_current else (item.end_date.isoformat() if item.end_date else ""),
            "gpa": item.gpa or "",
            "description": item.description or "",
        })

    experiences = []
    for item in profile.experiences:
        experiences.append({
            "company": item.company,
            "job_title": item.job_title,
            "location": item.location or "",
            "start_date": item.start_date.isoformat() if item.start_date else "",
            "end_date": "Present" if item.is_current else (item.end_date.isoformat() if item.end_date else ""),
            "description": item.description or "",
            "highlights": item.highlights or [],
        })

    projects = []
    for item in profile.projects:
        projects.append({
            "name": item.name,
            "role": item.role or "",
            "description": item.description or "",
            "tech_stack": item.tech_stack or [],
            "project_url": item.project_url or "",
            "repo_url": item.repo_url or "",
        })

    skills = []
    for item in profile.profile_skills:
        skills.append(item.skill.name)

    certifications = []
    for item in profile.certifications:
        certifications.append({
            "name": item.name,
            "issuer": item.issuer or "",
            "issue_date": item.issue_date.isoformat() if item.issue_date else "",
            "credential_url": item.credential_url or "",
        })

    snapshot = {
        "full_name": current_user.full_name,
        "email": current_user.email,
        "headline": profile.headline or "",
        "summary": profile.summary or "",
        "phone": profile.phone or "",
        "location": profile.location or "",
        "linkedin_url": profile.linkedin_url or "",
        "github_url": profile.github_url or "",
        "portfolio_url": profile.portfolio_url or "",
        "educations": educations,
        "experiences": experiences,
        "projects": projects,
        "skills": skills,
        "certifications": certifications,
    }

    resume = Resume(
        user_id=current_user.id,
        profile_id=profile.id,
        title=title.strip() or "My Resume",
        template_name="classic",
        content_snapshot=snapshot,
        is_primary=False,
    )
    db.add(resume)
    db.commit()
    db.refresh(resume)

    return {
        "id": resume.id,
        "title": resume.title,
        "template_name": resume.template_name,
        "content_snapshot": resume.content_snapshot,
    }


@router.get("")
def list_resumes(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    resumes = (
        db.query(Resume)
        .filter(Resume.user_id == current_user.id)
        .order_by(Resume.updated_at.desc())
        .all()
    )

    items = []
    for resume in resumes:
        items.append({
            "id": resume.id,
            "title": resume.title,
            "template_name": resume.template_name,
            "is_primary": resume.is_primary,
            "content_snapshot": resume.content_snapshot,
            "updated_at": resume.updated_at.isoformat() if resume.updated_at else None,
        })
    return items


@router.get("/{resume_id}")
def get_resume(
    resume_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    resume = (
        db.query(Resume)
        .filter(Resume.id == resume_id, Resume.user_id == current_user.id)
        .first()
    )
    if resume is None:
        raise HTTPException(status_code=404, detail="Resume not found")

    return {
        "id": resume.id,
        "title": resume.title,
        "template_name": resume.template_name,
        "is_primary": resume.is_primary,
        "content_snapshot": resume.content_snapshot,
        "updated_at": resume.updated_at.isoformat() if resume.updated_at else None,
    }


@router.put("/{resume_id}")
def update_resume(
    resume_id: int,
    body: ResumeUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    resume = (
        db.query(Resume)
        .filter(Resume.id == resume_id, Resume.user_id == current_user.id)
        .first()
    )
    if resume is None:
        raise HTTPException(status_code=404, detail="Resume not found")

    resume.title = body.title.strip() or resume.title
    resume.content_snapshot = body.content_snapshot
    if body.is_primary is not None:
        resume.is_primary = body.is_primary

    db.commit()
    db.refresh(resume)
    return {
        "id": resume.id,
        "title": resume.title,
        "content_snapshot": resume.content_snapshot,
        "message": "Resume saved",
    }


@router.delete("/{resume_id}")
def delete_resume(
    resume_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    resume = (
        db.query(Resume)
        .filter(Resume.id == resume_id, Resume.user_id == current_user.id)
        .first()
    )
    if resume is None:
        raise HTTPException(status_code=404, detail="Resume not found")

    db.delete(resume)
    db.commit()
    return {"message": "Resume deleted"}


@router.get("/{resume_id}/export-pdf")
def export_resume_pdf(
    resume_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    resume = (
        db.query(Resume)
        .filter(Resume.id == resume_id, Resume.user_id == current_user.id)
        .first()
    )
    if resume is None:
        raise HTTPException(status_code=404, detail="Resume not found")

    content = resume.content_snapshot or {}
    buffer = io.BytesIO()
    doc = SimpleDocTemplate(
        buffer,
        pagesize=letter,
        leftMargin=40,
        rightMargin=40,
        topMargin=36,
        bottomMargin=36,
    )

    styles = getSampleStyleSheet()
    name_style = ParagraphStyle(
        "ResumeName",
        parent=styles["Heading1"],
        fontSize=18,
        leading=22,
        spaceAfter=2,
        textColor=colors.HexColor("#111827"),
    )
    headline_style = ParagraphStyle(
        "ResumeHeadline",
        parent=styles["Normal"],
        fontSize=10,
        leading=13,
        spaceAfter=4,
        textColor=colors.HexColor("#374151"),
    )
    contact_style = ParagraphStyle(
        "ResumeContact",
        parent=styles["Normal"],
        fontSize=9,
        leading=12,
        spaceAfter=8,
        textColor=colors.HexColor("#4B5563"),
    )
    section_style = ParagraphStyle(
        "ResumeSection",
        parent=styles["Heading2"],
        fontSize=10,
        leading=13,
        spaceBefore=10,
        spaceAfter=3,
        textColor=colors.HexColor("#1F2937"),
    )
    body_style = ParagraphStyle(
        "ResumeBody",
        parent=styles["Normal"],
        fontSize=9.5,
        leading=13,
        spaceAfter=3,
        textColor=colors.HexColor("#111827"),
    )

    story = []

    full_name = escape(str(content.get("full_name") or current_user.full_name))
    story.append(Paragraph(full_name, name_style))

    if content.get("headline"):
        story.append(Paragraph(escape(str(content["headline"])), headline_style))

    contact_parts = []
    for key in ["email", "phone", "location", "linkedin_url", "github_url", "portfolio_url"]:
        value = content.get(key)
        if value:
            contact_parts.append(escape(str(value)))
    if contact_parts:
        story.append(Paragraph(" | ".join(contact_parts), contact_style))

    if content.get("summary"):
        story.append(Paragraph("SUMMARY", section_style))
        story.append(HRFlowable(width="100%", thickness=0.6, color=colors.HexColor("#9CA3AF")))
        story.append(Spacer(1, 3))
        story.append(Paragraph(escape(str(content["summary"])), body_style))

    skills = content.get("skills") or []
    if skills:
        story.append(Paragraph("SKILLS", section_style))
        story.append(HRFlowable(width="100%", thickness=0.6, color=colors.HexColor("#9CA3AF")))
        story.append(Spacer(1, 3))
        story.append(Paragraph(escape(", ".join(str(s) for s in skills)), body_style))

    experiences = content.get("experiences") or []
    if experiences:
        story.append(Paragraph("EXPERIENCE", section_style))
        story.append(HRFlowable(width="100%", thickness=0.6, color=colors.HexColor("#9CA3AF")))
        story.append(Spacer(1, 3))
        for exp in experiences:
            title_line = f"<b>{escape(str(exp.get('job_title', '')))}</b> - {escape(str(exp.get('company', '')))}"
            date_range = " to ".join(
                [p for p in [exp.get("start_date"), exp.get("end_date")] if p]
            )
            if date_range:
                title_line += f" ({escape(date_range)})"
            story.append(Paragraph(title_line, body_style))
            if exp.get("description"):
                story.append(Paragraph(escape(str(exp["description"])), body_style))
            for bullet in exp.get("highlights") or []:
                if str(bullet).strip():
                    story.append(Paragraph(f"&bull; {escape(str(bullet))}", body_style))
            story.append(Spacer(1, 4))

    projects = content.get("projects") or []
    if projects:
        story.append(Paragraph("PROJECTS", section_style))
        story.append(HRFlowable(width="100%", thickness=0.6, color=colors.HexColor("#9CA3AF")))
        story.append(Spacer(1, 3))
        for proj in projects:
            proj_line = f"<b>{escape(str(proj.get('name', '')))}</b>"
            if proj.get("role"):
                proj_line += f" - {escape(str(proj['role']))}"
            stack = proj.get("tech_stack") or []
            if stack:
                proj_line += f" [{escape(', '.join(str(t) for t in stack))}]"
            story.append(Paragraph(proj_line, body_style))
            if proj.get("description"):
                story.append(Paragraph(escape(str(proj["description"])), body_style))
            story.append(Spacer(1, 4))

    educations = content.get("educations") or []
    if educations:
        story.append(Paragraph("EDUCATION", section_style))
        story.append(HRFlowable(width="100%", thickness=0.6, color=colors.HexColor("#9CA3AF")))
        story.append(Spacer(1, 3))
        for edu in educations:
            edu_line = f"<b>{escape(str(edu.get('degree', '')))}</b>"
            if edu.get("field_of_study"):
                edu_line += f" in {escape(str(edu['field_of_study']))}"
            edu_line += f" - {escape(str(edu.get('institution', '')))}"
            date_range = " to ".join(
                [p for p in [edu.get("start_date"), edu.get("end_date")] if p]
            )
            if date_range:
                edu_line += f" ({escape(date_range)})"
            if edu.get("gpa"):
                edu_line += f" | GPA: {escape(str(edu['gpa']))}"
            story.append(Paragraph(edu_line, body_style))
            story.append(Spacer(1, 3))

    certifications = content.get("certifications") or []
    if certifications:
        story.append(Paragraph("CERTIFICATIONS", section_style))
        story.append(HRFlowable(width="100%", thickness=0.6, color=colors.HexColor("#9CA3AF")))
        story.append(Spacer(1, 3))
        for cert in certifications:
            cert_line = f"&bull; <b>{escape(str(cert.get('name', '')))}</b>"
            if cert.get("issuer"):
                cert_line += f" - {escape(str(cert['issuer']))}"
            if cert.get("issue_date"):
                cert_line += f" ({escape(str(cert['issue_date']))})"
            story.append(Paragraph(cert_line, body_style))

    doc.build(story)
    buffer.seek(0)

    safe_title = resume.title.replace(" ", "_")
    return Response(
        content=buffer.getvalue(),
        media_type="application/pdf",
        headers={
            "Content-Disposition": f'attachment; filename="{safe_title}.pdf"'
        },
    )
