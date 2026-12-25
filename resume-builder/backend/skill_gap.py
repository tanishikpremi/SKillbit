import io
import json
from pathlib import Path
from typing import Optional

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from pydantic import BaseModel
from sqlalchemy.orm import Session

from auth import get_current_user, get_db
from models import (
    Analysis,
    AnalysisResult,
    JobDescription,
    JobSkill,
    Profile,
    Recommendation,
    Resume,
    Skill,
    User,
)

router = APIRouter(prefix="/skill-gap", tags=["Skill Gap Analysis"])

BASE_DIR = Path(__file__).resolve().parent
TAXONOMY_PATH = BASE_DIR / "skills_taxonomy.json"
RECOMMENDATIONS_PATH = BASE_DIR / "recommendations_db.json"

REQUIRED_WEIGHT = 2.0
PREFERRED_WEIGHT = 1.0
RELATED_CREDIT = 0.5
SEMANTIC_THRESHOLD = 0.55

# ---------------------------------------------------------
# 1. Load custom skill taxonomy and recommendations database
# ---------------------------------------------------------
with open(TAXONOMY_PATH, "r", encoding="utf-8") as f:
    SKILL_TAXONOMY = json.load(f)

alias_to_skill = {}
skill_to_category = {}
for entry in SKILL_TAXONOMY:
    canonical = entry["name"]
    category = entry.get("category", "General")
    skill_to_category[canonical.lower()] = category
    alias_to_skill[canonical.lower()] = canonical
    for alias in entry.get("aliases", []):
        alias_to_skill[alias.strip().lower()] = canonical

with open(RECOMMENDATIONS_PATH, "r", encoding="utf-8") as f:
    RECOMMENDATIONS_DB = json.load(f)

# Lazy-loaded NLP tools so FastAPI startup stays instant
_nlp = None
_matcher = None
_embedder = None
_embedder_failed = False


def get_spacy_matcher():
    global _nlp, _matcher
    if _nlp is not None and _matcher is not None:
        return _nlp, _matcher

    import spacy
    from spacy.matcher import PhraseMatcher

    nlp = spacy.blank("en")
    matcher = PhraseMatcher(nlp.vocab, attr="LOWER")

    patterns = []
    for phrase in alias_to_skill.keys():
        if phrase:
            patterns.append(nlp.make_doc(phrase))
    matcher.add("TECH_SKILLS", patterns)

    _nlp = nlp
    _matcher = matcher
    return _nlp, _matcher


def get_embedder():
    global _embedder, _embedder_failed
    if _embedder is not None:
        return _embedder
    if _embedder_failed:
        return None

    try:
        from sentence_transformers import SentenceTransformer

        _embedder = SentenceTransformer("all-MiniLM-L6-v2")
        return _embedder
    except Exception:
        _embedder_failed = True
        return None


def clean_text(raw_text: str) -> str:
    text = raw_text.replace("\r", "\n").replace("\t", " ")
    text = text.replace("•", "\n").replace("·", "\n")
    lines = []
    for line in text.split("\n"):
        cleaned = " ".join(line.split())
        if cleaned:
            lines.append(cleaned)
    return "\n".join(lines)


def extract_skills_from_text(text: str) -> list[str]:
    nlp, matcher = get_spacy_matcher()
    doc = nlp(text)
    found = []
    seen = set()

    for _, start, end in matcher(doc):
        matched_phrase = doc[start:end].text.strip().lower()
        canonical = alias_to_skill.get(matched_phrase)
        if canonical and canonical.lower() not in seen:
            seen.add(canonical.lower())
            found.append(canonical)
    return found


def extract_jd_skills_with_requirements(jd_text: str) -> list[dict]:
    preferred_markers = [
        "preferred",
        "nice to have",
        "nice-to-have",
        "bonus",
        "good to have",
        "plus",
        "optional",
    ]
    required_markers = [
        "required",
        "requirements",
        "must have",
        "must-have",
        "qualifications",
        "responsibilities",
    ]

    in_preferred_section = False
    skills_by_key = {}

    for line in jd_text.split("\n"):
        lower_line = line.lower()

        if any(marker in lower_line for marker in preferred_markers):
            in_preferred_section = True
        elif any(marker in lower_line for marker in required_markers):
            in_preferred_section = False

        line_is_preferred = in_preferred_section or any(
            marker in lower_line for marker in preferred_markers
        )
        line_skills = extract_skills_from_text(line)

        for skill_name in line_skills:
            key = skill_name.lower()
            is_required = not line_is_preferred
            # If a skill appears in both required and preferred lines, treat it as required
            if key not in skills_by_key:
                skills_by_key[key] = {
                    "name": skill_name,
                    "category": skill_to_category.get(key, "General"),
                    "is_required": is_required,
                }
            elif is_required:
                skills_by_key[key]["is_required"] = True

    return list(skills_by_key.values())


def get_or_create_skill(db: Session, skill_name: str) -> Skill:
    normalized = skill_name.strip().lower()
    skill = db.query(Skill).filter(Skill.normalized_name == normalized).first()
    if skill is None:
        skill = Skill(
            name=skill_name.strip(),
            normalized_name=normalized,
            category=skill_to_category.get(normalized, "General"),
        )
        db.add(skill)
        db.flush()
    return skill


def build_and_save_report(
    db: Session,
    current_user: User,
    resume_id: Optional[int],
    job_description: JobDescription,
    job_skill_rows: list[JobSkill],
    candidate_skills: dict[str, str],
    candidate_source: str,
    resume_text: str,
):
    # ---------------------------------------------------------
    # A. Exact matching with Python sets and dictionaries
    # ---------------------------------------------------------
    matched_skills = []
    unmatched_job_skills = []
    result_rows = []

    for job_skill in job_skill_rows:
        skill = job_skill.skill
        normalized = skill.normalized_name.strip().lower()
        category = skill.category or skill_to_category.get(normalized, "General")

        if normalized in candidate_skills:
            matched_skills.append(
                {
                    "name": skill.name,
                    "category": category,
                    "is_required": job_skill.is_required,
                }
            )
            result_rows.append(
                {
                    "skill_id": skill.id,
                    "match_status": "matched",
                    "is_required": job_skill.is_required,
                    "confidence_score": 1.0,
                    "evidence": f"Exact match found in candidate {candidate_source}",
                }
            )
        else:
            unmatched_job_skills.append(job_skill)

    # ---------------------------------------------------------
    # B. Semantic matching for unmatched JD skills only
    # ---------------------------------------------------------
    related_skills = []
    missing_skills = []
    semantic_note = "Semantic matching active (all-MiniLM-L6-v2)"

    candidate_names = list(candidate_skills.values())
    embedder = get_embedder() if (unmatched_job_skills and candidate_names) else None

    if unmatched_job_skills and candidate_names and embedder is None:
        semantic_note = "Semantic matching unavailable; using exact matching only."

    if embedder is not None and unmatched_job_skills and candidate_names:
        from sentence_transformers import util

        jd_names = [js.skill.name for js in unmatched_job_skills]
        jd_embeddings = embedder.encode(jd_names, convert_to_tensor=True)
        cand_embeddings = embedder.encode(candidate_names, convert_to_tensor=True)
        similarity_matrix = util.cos_sim(jd_embeddings, cand_embeddings)

        for idx, job_skill in enumerate(unmatched_job_skills):
            skill = job_skill.skill
            normalized = skill.normalized_name.strip().lower()
            category = skill.category or skill_to_category.get(normalized, "General")

            best_score = -1.0
            best_candidate = ""
            for c_idx, cand_name in enumerate(candidate_names):
                score = float(similarity_matrix[idx][c_idx])
                if score > best_score:
                    best_score = score
                    best_candidate = cand_name

            if best_score >= SEMANTIC_THRESHOLD:
                rounded_score = round(best_score, 2)
                related_skills.append(
                    {
                        "name": skill.name,
                        "category": category,
                        "is_required": job_skill.is_required,
                        "related_to": best_candidate,
                        "similarity": rounded_score,
                    }
                )
                result_rows.append(
                    {
                        "skill_id": skill.id,
                        "match_status": "related",
                        "is_required": job_skill.is_required,
                        "confidence_score": rounded_score,
                        "evidence": (
                            f"Semantically related to '{best_candidate}' "
                            f"(cosine similarity: {rounded_score})"
                        ),
                    }
                )
            else:
                missing_skills.append(
                    {
                        "name": skill.name,
                        "category": category,
                        "is_required": job_skill.is_required,
                    }
                )
                result_rows.append(
                    {
                        "skill_id": skill.id,
                        "match_status": "missing",
                        "is_required": job_skill.is_required,
                        "confidence_score": 0.0,
                        "evidence": f"Not found in candidate {candidate_source}",
                    }
                )
    else:
        for job_skill in unmatched_job_skills:
            skill = job_skill.skill
            normalized = skill.normalized_name.strip().lower()
            category = skill.category or skill_to_category.get(normalized, "General")
            missing_skills.append(
                {
                    "name": skill.name,
                    "category": category,
                    "is_required": job_skill.is_required,
                }
            )
            result_rows.append(
                {
                    "skill_id": skill.id,
                    "match_status": "missing",
                    "is_required": job_skill.is_required,
                    "confidence_score": 0.0,
                    "evidence": f"Not found in candidate {candidate_source}",
                }
            )

    # ---------------------------------------------------------
    # C. Weighted rule-based scoring engine
    # ---------------------------------------------------------
    total_weight = 0.0
    earned_weight = 0.0
    required_total = 0
    required_matched = 0
    preferred_total = 0
    preferred_matched = 0

    for item in matched_skills:
        weight = REQUIRED_WEIGHT if item["is_required"] else PREFERRED_WEIGHT
        total_weight += weight
        earned_weight += weight * 1.0
        if item["is_required"]:
            required_total += 1
            required_matched += 1
        else:
            preferred_total += 1
            preferred_matched += 1

    for item in related_skills:
        weight = REQUIRED_WEIGHT if item["is_required"] else PREFERRED_WEIGHT
        total_weight += weight
        earned_weight += weight * RELATED_CREDIT
        if item["is_required"]:
            required_total += 1
        else:
            preferred_total += 1

    for item in missing_skills:
        weight = REQUIRED_WEIGHT if item["is_required"] else PREFERRED_WEIGHT
        total_weight += weight
        if item["is_required"]:
            required_total += 1
        else:
            preferred_total += 1

    match_percentage = round((earned_weight / total_weight) * 100, 2) if total_weight > 0 else 0.0
    formula = (
        f"({earned_weight:.1f} earned / {total_weight:.1f} total weight) * 100 = "
        f"{match_percentage}%  [Required={REQUIRED_WEIGHT}, Preferred={PREFERRED_WEIGHT}, "
        f"Related={RELATED_CREDIT}x]"
    )
    summary = (
        f"Matched {len(matched_skills)} exact, {len(related_skills)} related, and missed "
        f"{len(missing_skills)} of {len(job_skill_rows)} job skills ({match_percentage}%)."
    )

    # ---------------------------------------------------------
    # D. Rule-based recommendation engine (no external LLM)
    # ---------------------------------------------------------
    strengths = []
    category_counts = {}
    for item in matched_skills:
        cat = item["category"]
        if cat not in category_counts:
            category_counts[cat] = []
        category_counts[cat].append(item["name"])

    for cat, names in category_counts.items():
        strengths.append(f"Good foundation in {cat} ({', '.join(names)}).")

    if not strengths:
        strengths.append("Add core technical skills matching the job description to build strengths.")

    recommendations_list = []
    resume_improvements = []

    for item in missing_skills:
        skill_name = item["name"]
        priority = "high" if item["is_required"] else "medium"
        rec_info = RECOMMENDATIONS_DB.get(skill_name)
        if rec_info:
            project = rec_info["project"]
            resource = rec_info["resource"]
            resume_tip = rec_info["resume_tip"]
        else:
            project = f"Build a small portfolio project that demonstrates practical {skill_name} usage."
            resource = f"Official {skill_name} documentation and beginner hands-on tutorials."
            resume_tip = f"Add concrete project bullets showing where and how you used {skill_name}."

        recommendations_list.append(
            {
                "skill_name": skill_name,
                "category": "skill_gap",
                "priority": priority,
                "title": f"Learn {skill_name} ({'Required' if item['is_required'] else 'Preferred'})",
                "description": project,
                "suggested_resources": {"resource": resource, "resume_tip": resume_tip},
            }
        )
        resume_improvements.append(resume_tip)

    for item in related_skills:
        skill_name = item["name"]
        recommendations_list.append(
            {
                "skill_name": skill_name,
                "category": "related_skill",
                "priority": "low",
                "title": f"Bridge gap from {item['related_to']} to {skill_name}",
                "description": (
                    f"Your resume shows {item['related_to']}, which is related to {skill_name} "
                    f"(similarity {item['similarity']}). Highlight transferable experience or build a short demo."
                ),
                "suggested_resources": {
                    "resource": f"Quickstart guide for {skill_name}.",
                    "resume_tip": f"Explicitly mention {skill_name} only after gaining hands-on experience.",
                },
            }
        )

    # Check resume text for measurable outcomes (numbers / %)
    if resume_text:
        has_numbers = any(char.isdigit() for char in resume_text)
        has_percent = "%" in resume_text
        if not has_percent or not has_numbers:
            resume_improvements.append(
                "Add measurable project outcomes (e.g., latency reduced by 30%, users served, or test coverage %)."
            )
    else:
        resume_improvements.append(
            "Add measurable project outcomes and deployment experience to strengthen your resume."
        )

    if len(missing_skills) > 0:
        missing_names = ", ".join([m["name"] for m in missing_skills[:4]])
        resume_improvements.append(
            f"Priority missing skills to address: {missing_names}."
        )

    # ---------------------------------------------------------
    # E. Store Analysis, AnalysisResult, and Recommendation rows
    # ---------------------------------------------------------
    scoring_breakdown = {
        "required_matched": required_matched,
        "required_total": required_total,
        "preferred_matched": preferred_matched,
        "preferred_total": preferred_total,
        "earned_weight": round(earned_weight, 2),
        "total_weight": round(total_weight, 2),
        "semantic_note": semantic_note,
    }

    analysis = Analysis(
        user_id=current_user.id,
        resume_id=resume_id,
        job_description_id=job_description.id,
        match_score=match_percentage,
        summary=summary,
        ai_metadata={
            "formula": formula,
            "candidate_source": candidate_source,
            "total_job_skills": len(job_skill_rows),
            "matched_count": len(matched_skills),
            "related_count": len(related_skills),
            "missing_count": len(missing_skills),
            "scoring_breakdown": scoring_breakdown,
            "strengths": strengths,
            "resume_improvements": resume_improvements,
        },
        status="completed",
    )
    db.add(analysis)
    db.flush()

    for row in result_rows:
        db.add(
            AnalysisResult(
                analysis_id=analysis.id,
                skill_id=row["skill_id"],
                match_status=row["match_status"],
                is_required=row["is_required"],
                confidence_score=row["confidence_score"],
                evidence=row["evidence"],
            )
        )

    for rec in recommendations_list:
        skill = get_or_create_skill(db, rec["skill_name"])
        db.add(
            Recommendation(
                analysis_id=analysis.id,
                skill_id=skill.id,
                category=rec["category"],
                priority=rec["priority"],
                title=rec["title"],
                description=rec["description"],
                suggested_resources=rec["suggested_resources"],
            )
        )

    db.commit()
    db.refresh(analysis)

    return {
        "analysis_id": analysis.id,
        "job_description_id": job_description.id,
        "job_title": job_description.title,
        "resume_id": analysis.resume_id,
        "candidate_source": candidate_source,
        "match_percentage": match_percentage,
        "formula": formula,
        "scoring_breakdown": scoring_breakdown,
        "total_job_skills": len(job_skill_rows),
        "matched_count": len(matched_skills),
        "related_count": len(related_skills),
        "missing_count": len(missing_skills),
        "matched_skills": matched_skills,
        "related_skills": related_skills,
        "missing_skills": missing_skills,
        "strengths": strengths,
        "recommendations": recommendations_list,
        "resume_improvements": resume_improvements,
        "summary": summary,
        "created_at": analysis.created_at.isoformat() if analysis.created_at else None,
    }


class SkillGapRequest(BaseModel):
    job_description_id: Optional[int] = None
    resume_id: Optional[int] = None
    job_title: Optional[str] = None
    job_skills: Optional[list[str]] = None
    job_description: Optional[str] = None


@router.post("/analyze-file")
async def analyze_uploaded_resume(
    resume_file: UploadFile = File(...),
    job_description: str = Form(...),
    job_title: str = Form("Untitled Job"),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    filename = (resume_file.filename or "").lower()
    file_bytes = await resume_file.read()

    if not file_bytes:
        raise HTTPException(status_code=400, detail="Uploaded file is empty")

    # Extract text from PDF (PyMuPDF) or DOCX (python-docx)
    if filename.endswith(".pdf"):
        import pymupdf

        doc = pymupdf.open(stream=file_bytes, filetype="pdf")
        pages_text = []
        for page in doc:
            pages_text.append(page.get_text("text"))
        raw_resume_text = "\n".join(pages_text)
        doc.close()
    elif filename.endswith(".docx"):
        from docx import Document

        doc = Document(io.BytesIO(file_bytes))
        parts = []
        for paragraph in doc.paragraphs:
            if paragraph.text.strip():
                parts.append(paragraph.text)
        for table in doc.tables:
            for row in table.rows:
                for cell in row.cells:
                    if cell.text.strip():
                        parts.append(cell.text)
        raw_resume_text = "\n".join(parts)
    else:
        raise HTTPException(
            status_code=400,
            detail="Unsupported file format. Please upload a PDF or DOCX resume.",
        )

    cleaned_resume_text = clean_text(raw_resume_text)
    if not cleaned_resume_text:
        raise HTTPException(
            status_code=400,
            detail="Could not extract text from the uploaded resume.",
        )

    cleaned_jd_text = clean_text(job_description)
    if not cleaned_jd_text:
        raise HTTPException(
            status_code=400,
            detail="Please enter a job description.",
        )

    # Extract normalized skills from resume and JD using spaCy PhraseMatcher
    extracted_resume_skills = extract_skills_from_text(cleaned_resume_text)
    candidate_skills = {}
    for skill_name in extracted_resume_skills:
        candidate_skills[skill_name.lower()] = skill_name

    jd_skill_items = extract_jd_skills_with_requirements(cleaned_jd_text)
    if not jd_skill_items:
        raise HTTPException(
            status_code=400,
            detail="No known technical skills were found in the job description.",
        )

    # Store uploaded resume snapshot in PostgreSQL
    resume = Resume(
        user_id=current_user.id,
        title=resume_file.filename or "Uploaded Resume",
        template_name="uploaded",
        content_snapshot={"skills": extracted_resume_skills},
        raw_text=cleaned_resume_text,
        is_primary=False,
    )
    db.add(resume)
    db.flush()

    # Store job description and extracted job skills
    jd_row = JobDescription(
        user_id=current_user.id,
        title=job_title.strip() or "Untitled Job",
        raw_text=cleaned_jd_text,
        parsed_data={"skills": jd_skill_items},
    )
    db.add(jd_row)
    db.flush()

    job_skill_rows = []
    for item in jd_skill_items:
        skill = get_or_create_skill(db, item["name"])
        weight = REQUIRED_WEIGHT if item["is_required"] else PREFERRED_WEIGHT
        job_skill = JobSkill(
            job_description_id=jd_row.id,
            skill_id=skill.id,
            is_required=item["is_required"],
            importance_weight=weight,
        )
        db.add(job_skill)
        db.flush()
        job_skill_rows.append(job_skill)

    return build_and_save_report(
        db=db,
        current_user=current_user,
        resume_id=resume.id,
        job_description=jd_row,
        job_skill_rows=job_skill_rows,
        candidate_skills=candidate_skills,
        candidate_source="uploaded_resume",
        resume_text=cleaned_resume_text,
    )


@router.post("/analyze")
def run_skill_gap_analysis(
    body: SkillGapRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    candidate_skills = {}
    candidate_source = "profile"
    resume_text = ""

    if body.resume_id is not None:
        resume = (
            db.query(Resume)
            .filter(Resume.id == body.resume_id, Resume.user_id == current_user.id)
            .first()
        )
        if resume is None:
            raise HTTPException(status_code=404, detail="Resume not found")

        candidate_source = "resume"
        resume_text = resume.raw_text or ""
        raw_skills = (resume.content_snapshot or {}).get("skills") or []
        for item in raw_skills:
            clean_name = str(item).strip()
            if clean_name:
                canonical = alias_to_skill.get(clean_name.lower(), clean_name)
                candidate_skills[canonical.lower()] = canonical
    else:
        profile = db.query(Profile).filter(Profile.user_id == current_user.id).first()
        if profile is None:
            raise HTTPException(status_code=404, detail="Create your candidate profile first")

        for profile_skill in profile.profile_skills:
            skill_name = profile_skill.skill.name.strip()
            if skill_name:
                canonical = alias_to_skill.get(skill_name.lower(), skill_name)
                candidate_skills[canonical.lower()] = canonical

    job_description = None
    job_skill_rows = []

    if body.job_description_id is not None:
        job_description = (
            db.query(JobDescription)
            .filter(
                JobDescription.id == body.job_description_id,
                JobDescription.user_id == current_user.id,
            )
            .first()
        )
        if job_description is None:
            raise HTTPException(status_code=404, detail="Job description not found")
        job_skill_rows = job_description.job_skills
    elif body.job_description:
        cleaned_jd_text = clean_text(body.job_description)
        jd_skill_items = extract_jd_skills_with_requirements(cleaned_jd_text)
        if not jd_skill_items:
            raise HTTPException(
                status_code=400,
                detail="No known technical skills were found in the job description.",
            )

        job_description = JobDescription(
            user_id=current_user.id,
            title=(body.job_title or "Untitled Job").strip() or "Untitled Job",
            raw_text=cleaned_jd_text,
            parsed_data={"skills": jd_skill_items},
        )
        db.add(job_description)
        db.flush()

        for item in jd_skill_items:
            skill = get_or_create_skill(db, item["name"])
            weight = REQUIRED_WEIGHT if item["is_required"] else PREFERRED_WEIGHT
            job_skill = JobSkill(
                job_description_id=job_description.id,
                skill_id=skill.id,
                is_required=item["is_required"],
                importance_weight=weight,
            )
            db.add(job_skill)
            db.flush()
            job_skill_rows.append(job_skill)
    elif body.job_skills:
        seen_names = set()
        clean_job_skills = []
        for raw_name in body.job_skills:
            clean_name = raw_name.strip()
            if not clean_name:
                continue
            canonical = alias_to_skill.get(clean_name.lower(), clean_name)
            normalized = canonical.lower()
            if normalized in seen_names:
                continue
            seen_names.add(normalized)
            clean_job_skills.append(canonical)

        if not clean_job_skills:
            raise HTTPException(status_code=400, detail="Provide at least one valid job skill")

        job_description = JobDescription(
            user_id=current_user.id,
            title=(body.job_title or "Untitled Job").strip() or "Untitled Job",
            raw_text=", ".join(clean_job_skills),
        )
        db.add(job_description)
        db.flush()

        for skill_name in clean_job_skills:
            skill = get_or_create_skill(db, skill_name)
            job_skill = JobSkill(
                job_description_id=job_description.id,
                skill_id=skill.id,
                is_required=True,
                importance_weight=REQUIRED_WEIGHT,
            )
            db.add(job_skill)
            db.flush()
            job_skill_rows.append(job_skill)
    else:
        raise HTTPException(
            status_code=400,
            detail="Provide job_description_id, job_description text, or job_skills list",
        )

    if not job_skill_rows:
        raise HTTPException(
            status_code=400,
            detail="Selected job description has no skills to compare",
        )

    return build_and_save_report(
        db=db,
        current_user=current_user,
        resume_id=body.resume_id,
        job_description=job_description,
        job_skill_rows=job_skill_rows,
        candidate_skills=candidate_skills,
        candidate_source=candidate_source,
        resume_text=resume_text,
    )


@router.get("")
def list_skill_gap_reports(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    analyses = (
        db.query(Analysis)
        .filter(Analysis.user_id == current_user.id)
        .order_by(Analysis.created_at.desc())
        .all()
    )

    items = []
    for analysis in analyses:
        metadata = analysis.ai_metadata or {}
        items.append(
            {
                "analysis_id": analysis.id,
                "job_description_id": analysis.job_description_id,
                "job_title": analysis.job_description.title if analysis.job_description else None,
                "resume_id": analysis.resume_id,
                "match_percentage": analysis.match_score,
                "matched_count": metadata.get("matched_count"),
                "related_count": metadata.get("related_count", 0),
                "missing_count": metadata.get("missing_count"),
                "summary": analysis.summary,
                "status": analysis.status,
                "created_at": analysis.created_at.isoformat() if analysis.created_at else None,
            }
        )
    return items


@router.get("/{analysis_id}")
def get_skill_gap_report(
    analysis_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    analysis = (
        db.query(Analysis)
        .filter(Analysis.id == analysis_id, Analysis.user_id == current_user.id)
        .first()
    )
    if analysis is None:
        raise HTTPException(status_code=404, detail="Skill gap report not found")

    matched_skills = []
    related_skills = []
    missing_skills = []

    for result in analysis.results:
        entry = {
            "name": result.skill.name,
            "category": result.skill.category or "General",
            "is_required": result.is_required,
        }
        if result.match_status == "matched":
            matched_skills.append(entry)
        elif result.match_status == "related":
            entry["similarity"] = result.confidence_score
            entry["evidence"] = result.evidence
            related_skills.append(entry)
        else:
            missing_skills.append(entry)

    recommendations_list = []
    for rec in analysis.recommendations:
        recommendations_list.append(
            {
                "skill_name": rec.skill.name if rec.skill else None,
                "category": rec.category,
                "priority": rec.priority,
                "title": rec.title,
                "description": rec.description,
                "suggested_resources": rec.suggested_resources or {},
            }
        )

    metadata = analysis.ai_metadata or {}
    total_job_skills = len(matched_skills) + len(related_skills) + len(missing_skills)
    match_percentage = analysis.match_score or 0.0

    return {
        "analysis_id": analysis.id,
        "job_description_id": analysis.job_description_id,
        "job_title": analysis.job_description.title if analysis.job_description else None,
        "resume_id": analysis.resume_id,
        "candidate_source": metadata.get("candidate_source"),
        "match_percentage": match_percentage,
        "formula": metadata.get("formula", ""),
        "scoring_breakdown": metadata.get("scoring_breakdown", {}),
        "total_job_skills": total_job_skills,
        "matched_count": len(matched_skills),
        "related_count": len(related_skills),
        "missing_count": len(missing_skills),
        "matched_skills": matched_skills,
        "related_skills": related_skills,
        "missing_skills": missing_skills,
        "strengths": metadata.get("strengths", []),
        "recommendations": recommendations_list,
        "resume_improvements": metadata.get("resume_improvements", []),
        "summary": analysis.summary,
        "created_at": analysis.created_at.isoformat() if analysis.created_at else None,
    }
