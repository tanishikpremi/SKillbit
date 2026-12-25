import io
from html import escape as html_escape
from html.parser import HTMLParser
from typing import Any, Optional
from xml.sax.saxutils import escape

import pymupdf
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

ALLOWED_TAGS = {
    "div", "p", "span", "br", "hr",
    "h1", "h2", "h3", "h4",
    "b", "strong", "i", "em", "u", "s", "strike", "del",
    "ul", "ol", "li", "blockquote", "a",
    "table", "thead", "tbody", "tr", "th", "td",
    "font",
}
VOID_TAGS = {"br", "hr"}
DROP_SUBTREE_TAGS = {"script", "style", "iframe", "object", "embed", "svg", "math"}
BLOCK_TEXT_TAGS = {"p", "div", "h1", "h2", "h3", "h4", "li", "tr", "br", "hr"}
ALLOWED_CSS_PROPS = {
    "font-family", "font-size", "font-weight", "font-style",
    "text-decoration", "text-align", "text-indent", "text-transform",
    "color", "background-color",
    "line-height", "letter-spacing", "white-space",
    "margin", "margin-top", "margin-bottom", "margin-left", "margin-right",
    "padding", "padding-top", "padding-bottom", "padding-left", "padding-right",
    "border", "border-top", "border-bottom", "border-left", "border-right",
    "border-collapse", "width", "vertical-align",
}
LEGACY_FONT_SIZES = {
    "1": "8pt",
    "2": "9.5pt",
    "3": "10.5pt",
    "4": "12pt",
    "5": "14pt",
    "6": "18pt",
    "7": "24pt",
}
MARGIN_PRESETS_PT = {
    "narrow": (28, 32),   # vertical, horizontal (pt)
    "normal": (40, 44),
    "wide": (52, 58),
}
PDF_FONT_STACKS = {
    "Arial": "Helvetica, Arial, sans-serif",
    "Calibri": "Helvetica, Arial, sans-serif",
    "Helvetica": "Helvetica, Arial, sans-serif",
    "Verdana": "Helvetica, Arial, sans-serif",
    "Georgia": "Georgia, 'Times New Roman', serif",
    "Times New Roman": "'Times New Roman', Georgia, serif",
    "Garamond": "Georgia, 'Times New Roman', serif",
    "Courier New": "'Courier New', Courier, monospace",
}


# Python's built-in HTMLParser requires subclassing to filter tags and attributes safely
class SafeResumeHtmlParser(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.html_parts: list[str] = []
        self.text_parts: list[str] = []
        self.open_tags: list[str] = []
        self.skip_depth = 0

    def handle_starttag(self, tag: str, attrs: list[tuple[str, Optional[str]]]):
        tag = tag.lower()
        if tag in DROP_SUBTREE_TAGS:
            self.skip_depth += 1
            return
        if self.skip_depth > 0 or tag not in ALLOWED_TAGS:
            return
        if tag in BLOCK_TEXT_TAGS:
            self.text_parts.append("\n")

        attr_map: dict[str, str] = {}
        for attr_name, attr_val in attrs:
            attr_map[attr_name.lower()] = attr_val or ""

        # Convert legacy <font> tags to <span> so PyMuPDF preserves font size and face
        output_tag = "span" if tag == "font" else tag
        style_items: list[str] = []

        if tag == "font":
            if attr_map.get("color"):
                style_items.append(f"color: {attr_map['color']}")
            if attr_map.get("face"):
                style_items.append(f"font-family: {attr_map['face']}")
            legacy_size = attr_map.get("size", "").strip()
            if legacy_size in LEGACY_FONT_SIZES:
                style_items.append(f"font-size: {LEGACY_FONT_SIZES[legacy_size]}")

        if attr_map.get("style"):
            style_items.append(attr_map["style"])

        align_value = attr_map.get("align", "").strip().lower()
        if align_value in {"left", "center", "right", "justify"}:
            style_items.append(f"text-align: {align_value}")

        safe_styles: list[str] = []
        for declaration in "; ".join(style_items).split(";"):
            if ":" not in declaration:
                continue
            prop, val = declaration.split(":", 1)
            prop = prop.strip().lower()
            val = val.strip()
            if prop not in ALLOWED_CSS_PROPS or not val:
                continue
            lower_val = val.lower()
            if "url(" in lower_val or "expression(" in lower_val or "javascript:" in lower_val:
                continue
            if "@import" in lower_val or "<" in lower_val or ">" in lower_val:
                continue
            safe_val = val.replace('"', "'")
            safe_styles.append(f"{prop}: {safe_val}")

        output_attrs: list[str] = []
        if safe_styles:
            style_text = "; ".join(safe_styles)
            output_attrs.append(f'style="{html_escape(style_text, quote=True)}"')

        if output_tag == "a":
            href = attr_map.get("href", "").strip()
            if href.lower().startswith(("http://", "https://", "mailto:")):
                output_attrs.append(f'href="{html_escape(href, quote=True)}"')

        attr_text = f" {' '.join(output_attrs)}" if output_attrs else ""
        if output_tag in VOID_TAGS:
            self.html_parts.append(f"<{output_tag}{attr_text} />")
            return

        self.html_parts.append(f"<{output_tag}{attr_text}>")
        self.open_tags.append(output_tag)

    def handle_startendtag(self, tag: str, attrs: list[tuple[str, Optional[str]]]):
        if tag.lower() in VOID_TAGS and self.skip_depth == 0:
            self.handle_starttag(tag, attrs)

    def handle_endtag(self, tag: str):
        tag = tag.lower()
        if tag in DROP_SUBTREE_TAGS:
            if self.skip_depth > 0:
                self.skip_depth -= 1
            return
        if self.skip_depth > 0 or tag not in ALLOWED_TAGS:
            return
        if tag in BLOCK_TEXT_TAGS:
            self.text_parts.append("\n")

        output_tag = "span" if tag == "font" else tag
        if output_tag in VOID_TAGS or output_tag not in self.open_tags:
            return

        while self.open_tags:
            closed_tag = self.open_tags.pop()
            self.html_parts.append(f"</{closed_tag}>")
            if closed_tag == output_tag:
                break

    def handle_data(self, data: str):
        if self.skip_depth == 0:
            self.html_parts.append(html_escape(data, quote=False))
            self.text_parts.append(data)

    def finish(self) -> tuple[str, str]:
        while self.open_tags:
            self.html_parts.append(f"</{self.open_tags.pop()}>")

        plain_lines: list[str] = []
        for raw_line in "".join(self.text_parts).splitlines():
            clean_line = " ".join(raw_line.split())
            if clean_line:
                plain_lines.append(clean_line)

        return "".join(self.html_parts), "\n".join(plain_lines)


class ResumeCreateRequest(BaseModel):
    title: str = "My Resume"
    content_snapshot: dict[str, Any] = {}
    template_name: Optional[str] = "document"
    is_primary: bool = False


class ResumeUpdateRequest(BaseModel):
    title: str
    content_snapshot: dict[str, Any]
    is_primary: Optional[bool] = None


@router.post("")
def create_resume(
    body: ResumeCreateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    profile = db.query(Profile).filter(Profile.user_id == current_user.id).first()
    snapshot = body.content_snapshot or {}

    plain_pages: list[str] = []
    document_pages = snapshot.get("document_pages")
    if isinstance(document_pages, list):
        for page_html in document_pages:
            if not isinstance(page_html, str) or not page_html.strip():
                continue
            parser = SafeResumeHtmlParser()
            parser.feed(page_html)
            parser.close()
            _, page_text = parser.finish()
            if page_text:
                plain_pages.append(page_text)

    resume = Resume(
        user_id=current_user.id,
        profile_id=profile.id if profile else None,
        title=body.title.strip() or "My Resume",
        template_name=(body.template_name or "document").strip(),
        content_snapshot=snapshot,
        raw_text="\n\n".join(plain_pages) if plain_pages else None,
        is_primary=body.is_primary,
    )
    db.add(resume)
    db.commit()
    db.refresh(resume)

    return {
        "id": resume.id,
        "title": resume.title,
        "template_name": resume.template_name,
        "is_primary": resume.is_primary,
        "content_snapshot": resume.content_snapshot,
        "updated_at": resume.updated_at.isoformat() if resume.updated_at else None,
    }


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
            "is_current": item.is_current,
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
            "is_current": item.is_current,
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
            "start_date": item.start_date.isoformat() if item.start_date else "",
            "end_date": item.end_date.isoformat() if item.end_date else "",
        })

    skills = []
    skill_details = []
    for item in profile.profile_skills:
        skills.append(item.skill.name)
        skill_details.append({
            "name": item.skill.name,
            "category": item.skill.category or "",
            "proficiency": item.proficiency or "",
            "years_experience": item.years_experience,
        })

    certifications = []
    for item in profile.certifications:
        certifications.append({
            "name": item.name,
            "issuer": item.issuer or "",
            "issue_date": item.issue_date.isoformat() if item.issue_date else "",
            "expiry_date": item.expiry_date.isoformat() if item.expiry_date else "",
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
        "skill_details": skill_details,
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

    document_pages = body.content_snapshot.get("document_pages")
    if isinstance(document_pages, list):
        plain_pages: list[str] = []
        for page_html in document_pages:
            if not isinstance(page_html, str) or not page_html.strip():
                continue
            parser = SafeResumeHtmlParser()
            parser.feed(page_html)
            parser.close()
            _, page_text = parser.finish()
            if page_text:
                plain_pages.append(page_text)
        resume.raw_text = "\n\n".join(plain_pages) if plain_pages else None

    if body.is_primary is not None:
        resume.is_primary = body.is_primary

    db.commit()
    db.refresh(resume)
    return {
        "id": resume.id,
        "title": resume.title,
        "content_snapshot": resume.content_snapshot,
        "updated_at": resume.updated_at.isoformat() if resume.updated_at else None,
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

    filename_chars: list[str] = []
    for char in (resume.title or "resume").strip():
        if char.isalnum() or char in {".", "_", "-"}:
            filename_chars.append(char)
        else:
            filename_chars.append("_")
    safe_title = "".join(filename_chars).strip("_") or "resume"

    # Direct HTML-to-PDF export for Word-style edited pages
    document_pages = content.get("document_pages")
    if isinstance(document_pages, list) and len(document_pages) > 0:
        settings = content.get("document_settings") or {}
        page_size_key = str(settings.get("pageSize", "letter")).lower()
        paper_name = "a4" if page_size_key == "a4" else "letter"
        mediabox = pymupdf.paper_rect(paper_name)

        margin_key = str(settings.get("marginPreset", "normal")).lower()
        margin_v, margin_h = MARGIN_PRESETS_PT.get(margin_key, MARGIN_PRESETS_PT["normal"])
        content_rect = mediabox + (margin_h, margin_v, -margin_h, -margin_v)

        font_label = str(settings.get("fontFamily", "Arial"))
        font_css = PDF_FONT_STACKS.get(font_label, "Helvetica, Arial, sans-serif")

        try:
            base_font_size = float(settings.get("fontSize", 10))
        except (TypeError, ValueError):
            base_font_size = 10.0
        if base_font_size < 7.0:
            base_font_size = 7.0
        if base_font_size > 18.0:
            base_font_size = 18.0

        try:
            line_height = float(settings.get("lineHeight", 1.3))
        except (TypeError, ValueError):
            line_height = 1.3
        if line_height < 1.0:
            line_height = 1.0
        if line_height > 2.4:
            line_height = 2.4

        accent_color = str(settings.get("accentColor", "#1f2937")).strip()
        is_hex_color = accent_color.startswith("#") and len(accent_color) in {4, 7}
        if is_hex_color:
            for hex_char in accent_color[1:]:
                if hex_char not in "0123456789abcdefABCDEF":
                    is_hex_color = False
                    break
        if not is_hex_color:
            accent_color = "#1f2937"

        user_css = f"""
        html, body {{
            margin: 0;
            padding: 0;
            font-family: {font_css};
            font-size: {base_font_size}pt;
            line-height: {line_height};
            color: #111827;
        }}
        p {{ margin: 0 0 4pt 0; }}
        h1 {{ font-size: 20pt; font-weight: bold; line-height: 1.15; margin: 0 0 2pt 0; color: #111827; }}
        h2 {{
            font-size: 10pt;
            font-weight: bold;
            text-transform: uppercase;
            letter-spacing: 0.6pt;
            color: {accent_color};
            border-bottom: 1pt solid {accent_color};
            padding-bottom: 2pt;
            margin: 10pt 0 4pt 0;
        }}
        h3 {{ font-size: 10pt; font-weight: bold; margin: 5pt 0 1pt 0; color: #111827; }}
        ul, ol {{ margin: 2pt 0 4pt 0; padding-left: 16pt; }}
        li {{ margin: 1.5pt 0; }}
        table {{ width: 100%; border-collapse: collapse; margin: 4pt 0 1pt 0; }}
        td, th {{ padding: 0; vertical-align: baseline; }}
        hr {{ border: none; border-top: 0.75pt solid #9ca3af; margin: 6pt 0; }}
        a {{ color: {accent_color}; text-decoration: underline; }}
        blockquote {{ margin: 2pt 0 2pt 18pt; padding: 0; }}
        .resume-page-break {{ page-break-before: always; }}
        """

        page_blocks: list[str] = []
        for index, raw_page in enumerate(document_pages):
            parser = SafeResumeHtmlParser()
            parser.feed(str(raw_page or ""))
            parser.close()
            clean_html, _ = parser.finish()
            if not clean_html.strip():
                clean_html = "<p>&nbsp;</p>"
            if index > 0:
                page_blocks.append(f'<div class="resume-page-break">{clean_html}</div>')
            else:
                page_blocks.append(f"<div>{clean_html}</div>")

        story = pymupdf.Story(
            html=f"<html><body>{''.join(page_blocks)}</body></html>",
            user_css=user_css,
        )
        pdf_buffer = io.BytesIO()
        writer = pymupdf.DocumentWriter(pdf_buffer)
        has_more = 1
        while has_more:
            device = writer.begin_page(mediabox)
            has_more, _ = story.place(content_rect)
            story.draw(device)
            writer.end_page()
        writer.close()

        return Response(
            content=pdf_buffer.getvalue(),
            media_type="application/pdf",
            headers={"Content-Disposition": f'attachment; filename="{safe_title}.pdf"'},
        )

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

    return Response(
        content=buffer.getvalue(),
        media_type="application/pdf",
        headers={
            "Content-Disposition": f'attachment; filename="{safe_title}.pdf"'
        },
    )
