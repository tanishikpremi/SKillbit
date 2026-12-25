from datetime import date
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy.orm import Session

from auth import get_current_user, get_db
from models import (
    Certification,
    Education,
    Experience,
    Profile,
    ProfileSkill,
    Project,
    Skill,
    User,
)

router = APIRouter(prefix="/profile", tags=["Candidate Profile"])


class PersonalDetailsRequest(BaseModel):
    full_name: Optional[str] = None
    headline: Optional[str] = None
    summary: Optional[str] = None
    phone: Optional[str] = None
    location: Optional[str] = None
    linkedin_url: Optional[str] = None
    github_url: Optional[str] = None
    portfolio_url: Optional[str] = None


class EducationRequest(BaseModel):
    institution: str
    degree: str
    field_of_study: Optional[str] = None
    start_date: Optional[date] = None
    end_date: Optional[date] = None
    is_current: bool = False
    gpa: Optional[str] = None
    description: Optional[str] = None


class ExperienceRequest(BaseModel):
    company: str
    job_title: str
    location: Optional[str] = None
    start_date: Optional[date] = None
    end_date: Optional[date] = None
    is_current: bool = False
    description: Optional[str] = None
    highlights: Optional[list[str]] = None


class ProjectRequest(BaseModel):
    name: str
    role: Optional[str] = None
    description: Optional[str] = None
    tech_stack: Optional[list[str]] = None
    project_url: Optional[str] = None
    repo_url: Optional[str] = None
    start_date: Optional[date] = None
    end_date: Optional[date] = None


class SkillRequest(BaseModel):
    name: str
    category: Optional[str] = None
    proficiency: Optional[str] = None
    years_experience: Optional[float] = None


class CertificationRequest(BaseModel):
    name: str
    issuer: Optional[str] = None
    issue_date: Optional[date] = None
    expiry_date: Optional[date] = None
    credential_url: Optional[str] = None


@router.get("")
def get_profile(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    profile = db.query(Profile).filter(Profile.user_id == current_user.id).first()
    if profile is None:
        profile = Profile(user_id=current_user.id)
        db.add(profile)
        db.commit()
        db.refresh(profile)

    educations = []
    for item in profile.educations:
        educations.append({
            "id": item.id,
            "institution": item.institution,
            "degree": item.degree,
            "field_of_study": item.field_of_study,
            "start_date": item.start_date.isoformat() if item.start_date else None,
            "end_date": item.end_date.isoformat() if item.end_date else None,
            "is_current": item.is_current,
            "gpa": item.gpa,
            "description": item.description,
        })

    experiences = []
    for item in profile.experiences:
        experiences.append({
            "id": item.id,
            "company": item.company,
            "job_title": item.job_title,
            "location": item.location,
            "start_date": item.start_date.isoformat() if item.start_date else None,
            "end_date": item.end_date.isoformat() if item.end_date else None,
            "is_current": item.is_current,
            "description": item.description,
            "highlights": item.highlights or [],
        })

    projects = []
    for item in profile.projects:
        projects.append({
            "id": item.id,
            "name": item.name,
            "role": item.role,
            "description": item.description,
            "tech_stack": item.tech_stack or [],
            "project_url": item.project_url,
            "repo_url": item.repo_url,
            "start_date": item.start_date.isoformat() if item.start_date else None,
            "end_date": item.end_date.isoformat() if item.end_date else None,
        })

    skills = []
    for item in profile.profile_skills:
        skills.append({
            "id": item.id,
            "skill_id": item.skill_id,
            "name": item.skill.name,
            "category": item.skill.category,
            "proficiency": item.proficiency,
            "years_experience": item.years_experience,
        })

    certifications = []
    for item in profile.certifications:
        certifications.append({
            "id": item.id,
            "name": item.name,
            "issuer": item.issuer,
            "issue_date": item.issue_date.isoformat() if item.issue_date else None,
            "expiry_date": item.expiry_date.isoformat() if item.expiry_date else None,
            "credential_url": item.credential_url,
        })

    return {
        "id": profile.id,
        "user_id": current_user.id,
        "full_name": current_user.full_name,
        "email": current_user.email,
        "headline": profile.headline,
        "summary": profile.summary,
        "phone": profile.phone,
        "location": profile.location,
        "linkedin_url": profile.linkedin_url,
        "github_url": profile.github_url,
        "portfolio_url": profile.portfolio_url,
        "educations": educations,
        "experiences": experiences,
        "projects": projects,
        "skills": skills,
        "certifications": certifications,
    }


@router.put("")
def update_personal_details(
    body: PersonalDetailsRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    profile = db.query(Profile).filter(Profile.user_id == current_user.id).first()
    if profile is None:
        profile = Profile(user_id=current_user.id)
        db.add(profile)
        db.commit()
        db.refresh(profile)

    if body.full_name is not None and body.full_name.strip():
        current_user.full_name = body.full_name.strip()

    profile.headline = body.headline
    profile.summary = body.summary
    profile.phone = body.phone
    profile.location = body.location
    profile.linkedin_url = body.linkedin_url
    profile.github_url = body.github_url
    profile.portfolio_url = body.portfolio_url

    db.commit()
    return {"message": "Personal details saved"}


@router.post("/education")
def add_education(
    body: EducationRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    profile = db.query(Profile).filter(Profile.user_id == current_user.id).first()
    if profile is None:
        profile = Profile(user_id=current_user.id)
        db.add(profile)
        db.commit()
        db.refresh(profile)

    education = Education(
        profile_id=profile.id,
        institution=body.institution.strip(),
        degree=body.degree.strip(),
        field_of_study=body.field_of_study,
        start_date=body.start_date,
        end_date=None if body.is_current else body.end_date,
        is_current=body.is_current,
        gpa=body.gpa,
        description=body.description,
    )
    db.add(education)
    db.commit()
    db.refresh(education)
    return {"id": education.id, "message": "Education added"}


@router.put("/education/{education_id}")
def update_education(
    education_id: int,
    body: EducationRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    profile = db.query(Profile).filter(Profile.user_id == current_user.id).first()
    if profile is None:
        raise HTTPException(status_code=404, detail="Profile not found")

    education = (
        db.query(Education)
        .filter(Education.id == education_id, Education.profile_id == profile.id)
        .first()
    )
    if education is None:
        raise HTTPException(status_code=404, detail="Education entry not found")

    education.institution = body.institution.strip()
    education.degree = body.degree.strip()
    education.field_of_study = body.field_of_study
    education.start_date = body.start_date
    education.end_date = None if body.is_current else body.end_date
    education.is_current = body.is_current
    education.gpa = body.gpa
    education.description = body.description

    db.commit()
    return {"id": education.id, "message": "Education updated"}


@router.delete("/education/{education_id}")
def delete_education(
    education_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    profile = db.query(Profile).filter(Profile.user_id == current_user.id).first()
    if profile is None:
        raise HTTPException(status_code=404, detail="Profile not found")

    education = (
        db.query(Education)
        .filter(Education.id == education_id, Education.profile_id == profile.id)
        .first()
    )
    if education is None:
        raise HTTPException(status_code=404, detail="Education entry not found")

    db.delete(education)
    db.commit()
    return {"message": "Education deleted"}


@router.post("/experience")
def add_experience(
    body: ExperienceRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    profile = db.query(Profile).filter(Profile.user_id == current_user.id).first()
    if profile is None:
        profile = Profile(user_id=current_user.id)
        db.add(profile)
        db.commit()
        db.refresh(profile)

    experience = Experience(
        profile_id=profile.id,
        company=body.company.strip(),
        job_title=body.job_title.strip(),
        location=body.location,
        start_date=body.start_date,
        end_date=None if body.is_current else body.end_date,
        is_current=body.is_current,
        description=body.description,
        highlights=body.highlights or [],
    )
    db.add(experience)
    db.commit()
    db.refresh(experience)
    return {"id": experience.id, "message": "Experience added"}


@router.put("/experience/{experience_id}")
def update_experience(
    experience_id: int,
    body: ExperienceRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    profile = db.query(Profile).filter(Profile.user_id == current_user.id).first()
    if profile is None:
        raise HTTPException(status_code=404, detail="Profile not found")

    experience = (
        db.query(Experience)
        .filter(Experience.id == experience_id, Experience.profile_id == profile.id)
        .first()
    )
    if experience is None:
        raise HTTPException(status_code=404, detail="Experience entry not found")

    experience.company = body.company.strip()
    experience.job_title = body.job_title.strip()
    experience.location = body.location
    experience.start_date = body.start_date
    experience.end_date = None if body.is_current else body.end_date
    experience.is_current = body.is_current
    experience.description = body.description
    experience.highlights = body.highlights or []

    db.commit()
    return {"id": experience.id, "message": "Experience updated"}


@router.delete("/experience/{experience_id}")
def delete_experience(
    experience_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    profile = db.query(Profile).filter(Profile.user_id == current_user.id).first()
    if profile is None:
        raise HTTPException(status_code=404, detail="Profile not found")

    experience = (
        db.query(Experience)
        .filter(Experience.id == experience_id, Experience.profile_id == profile.id)
        .first()
    )
    if experience is None:
        raise HTTPException(status_code=404, detail="Experience entry not found")

    db.delete(experience)
    db.commit()
    return {"message": "Experience deleted"}


@router.post("/projects")
def add_project(
    body: ProjectRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    profile = db.query(Profile).filter(Profile.user_id == current_user.id).first()
    if profile is None:
        profile = Profile(user_id=current_user.id)
        db.add(profile)
        db.commit()
        db.refresh(profile)

    project = Project(
        profile_id=profile.id,
        name=body.name.strip(),
        role=body.role,
        description=body.description,
        tech_stack=body.tech_stack or [],
        project_url=body.project_url,
        repo_url=body.repo_url,
        start_date=body.start_date,
        end_date=body.end_date,
    )
    db.add(project)
    db.commit()
    db.refresh(project)
    return {"id": project.id, "message": "Project added"}


@router.put("/projects/{project_id}")
def update_project(
    project_id: int,
    body: ProjectRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    profile = db.query(Profile).filter(Profile.user_id == current_user.id).first()
    if profile is None:
        raise HTTPException(status_code=404, detail="Profile not found")

    project = (
        db.query(Project)
        .filter(Project.id == project_id, Project.profile_id == profile.id)
        .first()
    )
    if project is None:
        raise HTTPException(status_code=404, detail="Project entry not found")

    project.name = body.name.strip()
    project.role = body.role
    project.description = body.description
    project.tech_stack = body.tech_stack or []
    project.project_url = body.project_url
    project.repo_url = body.repo_url
    project.start_date = body.start_date
    project.end_date = body.end_date

    db.commit()
    return {"id": project.id, "message": "Project updated"}


@router.delete("/projects/{project_id}")
def delete_project(
    project_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    profile = db.query(Profile).filter(Profile.user_id == current_user.id).first()
    if profile is None:
        raise HTTPException(status_code=404, detail="Profile not found")

    project = (
        db.query(Project)
        .filter(Project.id == project_id, Project.profile_id == profile.id)
        .first()
    )
    if project is None:
        raise HTTPException(status_code=404, detail="Project entry not found")

    db.delete(project)
    db.commit()
    return {"message": "Project deleted"}


@router.post("/skills")
def add_skill(
    body: SkillRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    skill_name = body.name.strip()
    if not skill_name:
        raise HTTPException(status_code=400, detail="Skill name is required")

    profile = db.query(Profile).filter(Profile.user_id == current_user.id).first()
    if profile is None:
        profile = Profile(user_id=current_user.id)
        db.add(profile)
        db.commit()
        db.refresh(profile)

    normalized_name = skill_name.lower()
    skill = db.query(Skill).filter(Skill.normalized_name == normalized_name).first()
    if skill is None:
        skill = Skill(
            name=skill_name,
            normalized_name=normalized_name,
            category=body.category.strip() if body.category else None,
        )
        db.add(skill)
        db.commit()
        db.refresh(skill)
    elif not skill.category and body.category and body.category.strip():
        skill.category = body.category.strip()
        db.commit()

    existing_link = (
        db.query(ProfileSkill)
        .filter(ProfileSkill.profile_id == profile.id, ProfileSkill.skill_id == skill.id)
        .first()
    )
    if existing_link is not None:
        raise HTTPException(status_code=400, detail="Skill already added to profile")

    profile_skill = ProfileSkill(
        profile_id=profile.id,
        skill_id=skill.id,
        proficiency=body.proficiency,
        years_experience=body.years_experience,
    )
    db.add(profile_skill)
    db.commit()
    db.refresh(profile_skill)
    return {"id": profile_skill.id, "skill_name": skill.name, "message": "Skill added"}


@router.delete("/skills/{profile_skill_id}")
def delete_skill(
    profile_skill_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    profile = db.query(Profile).filter(Profile.user_id == current_user.id).first()
    if profile is None:
        raise HTTPException(status_code=404, detail="Profile not found")

    profile_skill = (
        db.query(ProfileSkill)
        .filter(ProfileSkill.id == profile_skill_id, ProfileSkill.profile_id == profile.id)
        .first()
    )
    if profile_skill is None:
        raise HTTPException(status_code=404, detail="Skill entry not found")

    db.delete(profile_skill)
    db.commit()
    return {"message": "Skill deleted"}


@router.post("/certifications")
def add_certification(
    body: CertificationRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    profile = db.query(Profile).filter(Profile.user_id == current_user.id).first()
    if profile is None:
        profile = Profile(user_id=current_user.id)
        db.add(profile)
        db.commit()
        db.refresh(profile)

    certification = Certification(
        profile_id=profile.id,
        name=body.name.strip(),
        issuer=body.issuer,
        issue_date=body.issue_date,
        expiry_date=body.expiry_date,
        credential_url=body.credential_url,
    )
    db.add(certification)
    db.commit()
    db.refresh(certification)
    return {"id": certification.id, "message": "Certification added"}


@router.put("/certifications/{certification_id}")
def update_certification(
    certification_id: int,
    body: CertificationRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    profile = db.query(Profile).filter(Profile.user_id == current_user.id).first()
    if profile is None:
        raise HTTPException(status_code=404, detail="Profile not found")

    certification = (
        db.query(Certification)
        .filter(Certification.id == certification_id, Certification.profile_id == profile.id)
        .first()
    )
    if certification is None:
        raise HTTPException(status_code=404, detail="Certification entry not found")

    certification.name = body.name.strip()
    certification.issuer = body.issuer
    certification.issue_date = body.issue_date
    certification.expiry_date = body.expiry_date
    certification.credential_url = body.credential_url

    db.commit()
    return {"id": certification.id, "message": "Certification updated"}


@router.delete("/certifications/{certification_id}")
def delete_certification(
    certification_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    profile = db.query(Profile).filter(Profile.user_id == current_user.id).first()
    if profile is None:
        raise HTTPException(status_code=404, detail="Profile not found")

    certification = (
        db.query(Certification)
        .filter(Certification.id == certification_id, Certification.profile_id == profile.id)
        .first()
    )
    if certification is None:
        raise HTTPException(status_code=404, detail="Certification entry not found")

    db.delete(certification)
    db.commit()
    return {"message": "Certification deleted"}
