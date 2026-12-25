import { useEffect, useState } from "react";
import api, { getApiErrorMessage } from "./api";
import { Badge, Button, Card, Field } from "./components";

function Profile() {
  const [profile, setProfile] = useState(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  // Personal details form
  const [fullName, setFullName] = useState("");
  const [headline, setHeadline] = useState("");
  const [summary, setSummary] = useState("");
  const [phone, setPhone] = useState("");
  const [location, setLocation] = useState("");
  const [linkedinUrl, setLinkedinUrl] = useState("");
  const [githubUrl, setGithubUrl] = useState("");
  const [portfolioUrl, setPortfolioUrl] = useState("");

  // Skill form
  const [skillName, setSkillName] = useState("");
  const [skillCategory, setSkillCategory] = useState("");
  const [skillProficiency, setSkillProficiency] = useState("");
  const [skillYears, setSkillYears] = useState("");

  // Education form
  const [eduInstitution, setEduInstitution] = useState("");
  const [eduDegree, setEduDegree] = useState("");
  const [eduField, setEduField] = useState("");
  const [eduStartDate, setEduStartDate] = useState("");
  const [eduEndDate, setEduEndDate] = useState("");
  const [eduIsCurrent, setEduIsCurrent] = useState(false);
  const [eduGpa, setEduGpa] = useState("");
  const [eduDescription, setEduDescription] = useState("");

  // Experience form
  const [expCompany, setExpCompany] = useState("");
  const [expTitle, setExpTitle] = useState("");
  const [expLocation, setExpLocation] = useState("");
  const [expStartDate, setExpStartDate] = useState("");
  const [expEndDate, setExpEndDate] = useState("");
  const [expIsCurrent, setExpIsCurrent] = useState(false);
  const [expDescription, setExpDescription] = useState("");
  const [expHighlights, setExpHighlights] = useState("");

  // Project form
  const [projName, setProjName] = useState("");
  const [projRole, setProjRole] = useState("");
  const [projTech, setProjTech] = useState("");
  const [projStartDate, setProjStartDate] = useState("");
  const [projEndDate, setProjEndDate] = useState("");
  const [projUrl, setProjUrl] = useState("");
  const [projRepoUrl, setProjRepoUrl] = useState("");
  const [projDescription, setProjDescription] = useState("");

  // Certification form
  const [certName, setCertName] = useState("");
  const [certIssuer, setCertIssuer] = useState("");
  const [certIssueDate, setCertIssueDate] = useState("");
  const [certExpiryDate, setCertExpiryDate] = useState("");
  const [certUrl, setCertUrl] = useState("");

  async function loadProfile() {
    try {
      const response = await api.get("/profile");
      const data = response.data;
      setProfile(data);
      setFullName(data.full_name || "");
      setHeadline(data.headline || "");
      setSummary(data.summary || "");
      setPhone(data.phone || "");
      setLocation(data.location || "");
      setLinkedinUrl(data.linkedin_url || "");
      setGithubUrl(data.github_url || "");
      setPortfolioUrl(data.portfolio_url || "");
    } catch (err) {
      setError(getApiErrorMessage(err, "Failed to load profile."));
    }
  }

  useEffect(() => {
    loadProfile();
  }, []);

  async function savePersonalDetails(event) {
    event.preventDefault();
    setMessage("");
    setError("");
    try {
      await api.put("/profile", {
        full_name: fullName.trim() || null,
        headline: headline.trim() || null,
        summary: summary.trim() || null,
        phone: phone.trim() || null,
        location: location.trim() || null,
        linkedin_url: linkedinUrl.trim() || null,
        github_url: githubUrl.trim() || null,
        portfolio_url: portfolioUrl.trim() || null,
      });
      setMessage("Personal details saved.");
      loadProfile();
    } catch (err) {
      setError(getApiErrorMessage(err, "Could not save personal details."));
    }
  }

  async function addSkill(event) {
    event.preventDefault();
    if (!skillName.trim()) return;
    setMessage("");
    setError("");

    let parsedYears = null;
    if (skillYears.trim() !== "") {
      parsedYears = Number(skillYears);
      if (Number.isNaN(parsedYears) || parsedYears < 0) {
        setError("Years of experience must be a valid non-negative number.");
        return;
      }
    }

    try {
      await api.post("/profile/skills", {
        name: skillName.trim(),
        category: skillCategory.trim() || null,
        proficiency: skillProficiency.trim() || null,
        years_experience: parsedYears,
      });
      setSkillName("");
      setSkillCategory("");
      setSkillProficiency("");
      setSkillYears("");
      loadProfile();
    } catch (err) {
      setError(getApiErrorMessage(err, "Could not add skill."));
    }
  }

  async function deleteSkill(id) {
    try {
      await api.delete(`/profile/skills/${id}`);
      loadProfile();
    } catch (err) {
      setError(getApiErrorMessage(err, "Could not delete skill."));
    }
  }

  async function addEducation(event) {
    event.preventDefault();
    if (!eduInstitution.trim() || !eduDegree.trim()) {
      setError("Institution and degree are required.");
      return;
    }
    setMessage("");
    setError("");
    try {
      await api.post("/profile/education", {
        institution: eduInstitution.trim(),
        degree: eduDegree.trim(),
        field_of_study: eduField.trim() || null,
        start_date: eduStartDate || null,
        end_date: eduIsCurrent ? null : (eduEndDate || null),
        is_current: eduIsCurrent,
        gpa: eduGpa.trim() || null,
        description: eduDescription.trim() || null,
      });
      setEduInstitution("");
      setEduDegree("");
      setEduField("");
      setEduStartDate("");
      setEduEndDate("");
      setEduIsCurrent(false);
      setEduGpa("");
      setEduDescription("");
      setMessage("Education added.");
      loadProfile();
    } catch (err) {
      setError(getApiErrorMessage(err, "Could not add education."));
    }
  }

  async function deleteEducation(id) {
    try {
      await api.delete(`/profile/education/${id}`);
      loadProfile();
    } catch (err) {
      setError(getApiErrorMessage(err, "Could not delete education."));
    }
  }

  async function addExperience(event) {
    event.preventDefault();
    if (!expCompany.trim() || !expTitle.trim()) {
      setError("Company and job title are required.");
      return;
    }
    setMessage("");
    setError("");

    const highlightsList = [];
    for (const rawLine of expHighlights.split("\n")) {
      const cleanedLine = rawLine.trim();
      if (cleanedLine) {
        highlightsList.push(cleanedLine);
      }
    }

    try {
      await api.post("/profile/experience", {
        company: expCompany.trim(),
        job_title: expTitle.trim(),
        location: expLocation.trim() || null,
        start_date: expStartDate || null,
        end_date: expIsCurrent ? null : (expEndDate || null),
        is_current: expIsCurrent,
        description: expDescription.trim() || null,
        highlights: highlightsList,
      });
      setExpCompany("");
      setExpTitle("");
      setExpLocation("");
      setExpStartDate("");
      setExpEndDate("");
      setExpIsCurrent(false);
      setExpDescription("");
      setExpHighlights("");
      setMessage("Experience added.");
      loadProfile();
    } catch (err) {
      setError(getApiErrorMessage(err, "Could not add experience."));
    }
  }

  async function deleteExperience(id) {
    try {
      await api.delete(`/profile/experience/${id}`);
      loadProfile();
    } catch (err) {
      setError(getApiErrorMessage(err, "Could not delete experience."));
    }
  }

  async function addProject(event) {
    event.preventDefault();
    if (!projName.trim()) {
      setError("Project name is required.");
      return;
    }
    setMessage("");
    setError("");

    const techList = [];
    for (const rawTech of projTech.split(",")) {
      const cleanedTech = rawTech.trim();
      if (cleanedTech) {
        techList.push(cleanedTech);
      }
    }

    try {
      await api.post("/profile/projects", {
        name: projName.trim(),
        role: projRole.trim() || null,
        tech_stack: techList,
        start_date: projStartDate || null,
        end_date: projEndDate || null,
        project_url: projUrl.trim() || null,
        repo_url: projRepoUrl.trim() || null,
        description: projDescription.trim() || null,
      });
      setProjName("");
      setProjRole("");
      setProjTech("");
      setProjStartDate("");
      setProjEndDate("");
      setProjUrl("");
      setProjRepoUrl("");
      setProjDescription("");
      setMessage("Project added.");
      loadProfile();
    } catch (err) {
      setError(getApiErrorMessage(err, "Could not add project."));
    }
  }

  async function deleteProject(id) {
    try {
      await api.delete(`/profile/projects/${id}`);
      loadProfile();
    } catch (err) {
      setError(getApiErrorMessage(err, "Could not delete project."));
    }
  }

  async function addCertification(event) {
    event.preventDefault();
    if (!certName.trim()) {
      setError("Certification name is required.");
      return;
    }
    setMessage("");
    setError("");
    try {
      await api.post("/profile/certifications", {
        name: certName.trim(),
        issuer: certIssuer.trim() || null,
        issue_date: certIssueDate || null,
        expiry_date: certExpiryDate || null,
        credential_url: certUrl.trim() || null,
      });
      setCertName("");
      setCertIssuer("");
      setCertIssueDate("");
      setCertExpiryDate("");
      setCertUrl("");
      setMessage("Certification added.");
      loadProfile();
    } catch (err) {
      setError(getApiErrorMessage(err, "Could not add certification."));
    }
  }

  async function deleteCertification(id) {
    try {
      await api.delete(`/profile/certifications/${id}`);
      loadProfile();
    } catch (err) {
      setError(getApiErrorMessage(err, "Could not delete certification."));
    }
  }

  if (!profile) {
    return <p>Loading profile...</p>;
  }

  return (
    <div>
      <header className="page-header">
        <h1>Candidate Profile</h1>
        <p>
          {profile.full_name} — {profile.email}
        </p>
      </header>

      {message && <div className="status-msg">{message}</div>}
      {error && <div className="error-msg">{error}</div>}

      <Card title="Personal Details" subtitle="Shown on resumes generated from your profile.">
        <form onSubmit={savePersonalDetails} className="form-stack">
          <div className="form-grid">
            <Field label="Full Name">
              <input
                className="input"
                placeholder="Your full name"
                value={fullName}
                onChange={(event) => setFullName(event.target.value)}
              />
            </Field>
            <Field label="Headline">
              <input
                className="input"
                placeholder="e.g. Full-Stack Software Engineer"
                value={headline}
                onChange={(event) => setHeadline(event.target.value)}
              />
            </Field>
            <Field label="Location">
              <input
                className="input"
                placeholder="City, Country"
                value={location}
                onChange={(event) => setLocation(event.target.value)}
              />
            </Field>
            <Field label="Phone">
              <input
                className="input"
                placeholder="+91 ..."
                value={phone}
                onChange={(event) => setPhone(event.target.value)}
              />
            </Field>
            <Field label="LinkedIn URL">
              <input
                className="input"
                placeholder="https://linkedin.com/in/..."
                value={linkedinUrl}
                onChange={(event) => setLinkedinUrl(event.target.value)}
              />
            </Field>
            <Field label="GitHub URL">
              <input
                className="input"
                placeholder="https://github.com/..."
                value={githubUrl}
                onChange={(event) => setGithubUrl(event.target.value)}
              />
            </Field>
          </div>
          <Field label="Portfolio URL">
            <input
              className="input"
              placeholder="https://..."
              value={portfolioUrl}
              onChange={(event) => setPortfolioUrl(event.target.value)}
            />
          </Field>
          <Field label="Professional Summary">
            <textarea
              className="textarea"
              placeholder="Write a 2–4 sentence summary of your experience, core stack, and key achievements"
              rows={4}
              value={summary}
              onChange={(event) => setSummary(event.target.value)}
            />
          </Field>
          <div>
            <Button type="submit">Save Personal Details</Button>
          </div>
        </form>
      </Card>

      <Card title="Skills" subtitle="Used for skill-gap analysis and grouped on imported resumes.">
        <form onSubmit={addSkill} className="form-stack">
          <div className="form-grid">
            <Field label="Skill name">
              <input
                className="input"
                placeholder="e.g. Python"
                value={skillName}
                onChange={(event) => setSkillName(event.target.value)}
              />
            </Field>
            <Field label="Category">
              <input
                className="input"
                placeholder="e.g. Languages, Frameworks, Databases, Cloud"
                value={skillCategory}
                onChange={(event) => setSkillCategory(event.target.value)}
              />
            </Field>
            <Field label="Proficiency">
              <select
                className="select"
                value={skillProficiency}
                onChange={(event) => setSkillProficiency(event.target.value)}
              >
                <option value="">Select proficiency (optional)</option>
                <option value="Beginner">Beginner</option>
                <option value="Intermediate">Intermediate</option>
                <option value="Advanced">Advanced</option>
                <option value="Expert">Expert</option>
              </select>
            </Field>
            <Field label="Years of experience">
              <input
                type="number"
                step="0.5"
                min="0"
                className="input"
                placeholder="e.g. 2.5"
                value={skillYears}
                onChange={(event) => setSkillYears(event.target.value)}
              />
            </Field>
          </div>
          <div>
            <Button type="submit">Add Skill</Button>
          </div>
        </form>
        {profile.skills.length > 0 && (
          <div className="pill-row">
            {profile.skills.map((skillItem) => {
              const details = [];
              if (skillItem.category) details.push(skillItem.category);
              if (skillItem.proficiency) details.push(skillItem.proficiency);
              if (skillItem.years_experience !== null && skillItem.years_experience !== undefined) {
                details.push(`${skillItem.years_experience}y`);
              }
              return (
                <Badge key={skillItem.id} tone="lime">
                  {skillItem.name}
                  {details.length > 0 ? ` (${details.join(" · ")})` : ""}
                  <button
                    type="button"
                    className="badge-remove"
                    aria-label={`Remove ${skillItem.name}`}
                    onClick={() => deleteSkill(skillItem.id)}
                  >
                    ×
                  </button>
                </Badge>
              );
            })}
          </div>
        )}
      </Card>

      <Card title="Education">
        <form onSubmit={addEducation} className="form-stack">
          <div className="form-grid">
            <Field label="Institution">
              <input
                className="input"
                placeholder="University or College"
                value={eduInstitution}
                onChange={(event) => setEduInstitution(event.target.value)}
              />
            </Field>
            <Field label="Degree">
              <input
                className="input"
                placeholder="e.g. B.Tech / MCA"
                value={eduDegree}
                onChange={(event) => setEduDegree(event.target.value)}
              />
            </Field>
            <Field label="Field of study">
              <input
                className="input"
                placeholder="e.g. Computer Science"
                value={eduField}
                onChange={(event) => setEduField(event.target.value)}
              />
            </Field>
            <Field label="GPA / Percentage">
              <input
                className="input"
                placeholder="e.g. 8.7 / 10.0"
                value={eduGpa}
                onChange={(event) => setEduGpa(event.target.value)}
              />
            </Field>
            <Field label="Start date">
              <input
                type="date"
                className="input"
                value={eduStartDate}
                onChange={(event) => setEduStartDate(event.target.value)}
              />
            </Field>
            <Field label="End date">
              <input
                type="date"
                className="input"
                value={eduIsCurrent ? "" : eduEndDate}
                disabled={eduIsCurrent}
                onChange={(event) => setEduEndDate(event.target.value)}
              />
            </Field>
          </div>
          <label className="checkbox-row">
            <input
              type="checkbox"
              checked={eduIsCurrent}
              onChange={(event) => setEduIsCurrent(event.target.checked)}
            />
            <span>Currently studying here</span>
          </label>
          <Field label="Description / Relevant Coursework">
            <textarea
              className="textarea"
              placeholder="e.g. Relevant coursework, honors, thesis, or clubs"
              rows={2}
              value={eduDescription}
              onChange={(event) => setEduDescription(event.target.value)}
            />
          </Field>
          <div>
            <Button type="submit" variant="secondary">Add Education</Button>
          </div>
        </form>
        {profile.educations.map((edu) => {
          const endLabel = edu.is_current ? "Present" : edu.end_date;
          let dateRange = "";
          if (edu.start_date && endLabel) {
            dateRange = `${edu.start_date} – ${endLabel}`;
          } else if (edu.start_date) {
            dateRange = edu.start_date;
          } else if (endLabel) {
            dateRange = endLabel;
          }
          return (
            <div key={edu.id} className="list-row">
              <div>
                <strong>{edu.degree}</strong>
                {edu.field_of_study ? ` in ${edu.field_of_study}` : ""}
                <div className="list-row-meta">
                  {edu.institution}
                  {dateRange ? ` • ${dateRange}` : ""}
                  {edu.gpa ? ` • GPA: ${edu.gpa}` : ""}
                </div>
                {edu.description && <div className="list-row-meta">{edu.description}</div>}
              </div>
              <Button variant="danger" size="sm" onClick={() => deleteEducation(edu.id)}>
                Delete
              </Button>
            </div>
          );
        })}
      </Card>

      <Card title="Experience">
        <form onSubmit={addExperience} className="form-stack">
          <div className="form-grid">
            <Field label="Company">
              <input
                className="input"
                placeholder="Company name"
                value={expCompany}
                onChange={(event) => setExpCompany(event.target.value)}
              />
            </Field>
            <Field label="Job Title">
              <input
                className="input"
                placeholder="e.g. Full-Stack Developer"
                value={expTitle}
                onChange={(event) => setExpTitle(event.target.value)}
              />
            </Field>
            <Field label="Location">
              <input
                className="input"
                placeholder="e.g. Bengaluru, India (Remote)"
                value={expLocation}
                onChange={(event) => setExpLocation(event.target.value)}
              />
            </Field>
            <Field label="Start date">
              <input
                type="date"
                className="input"
                value={expStartDate}
                onChange={(event) => setExpStartDate(event.target.value)}
              />
            </Field>
            <Field label="End date">
              <input
                type="date"
                className="input"
                value={expIsCurrent ? "" : expEndDate}
                disabled={expIsCurrent}
                onChange={(event) => setExpEndDate(event.target.value)}
              />
            </Field>
          </div>
          <label className="checkbox-row">
            <input
              type="checkbox"
              checked={expIsCurrent}
              onChange={(event) => setExpIsCurrent(event.target.checked)}
            />
            <span>Currently working here</span>
          </label>
          <Field label="Role Summary">
            <textarea
              className="textarea"
              placeholder="Brief overview of your role and team"
              rows={2}
              value={expDescription}
              onChange={(event) => setExpDescription(event.target.value)}
            />
          </Field>
          <Field label="Key Achievements / Bullet Points (one per line)">
            <textarea
              className="textarea"
              placeholder={"Built REST APIs using FastAPI handling 10k+ daily requests\nReduced page load time by 35% through query optimization"}
              rows={3}
              value={expHighlights}
              onChange={(event) => setExpHighlights(event.target.value)}
            />
          </Field>
          <div>
            <Button type="submit" variant="secondary">Add Experience</Button>
          </div>
        </form>
        {profile.experiences.map((exp) => {
          const endLabel = exp.is_current ? "Present" : exp.end_date;
          let dateRange = "";
          if (exp.start_date && endLabel) {
            dateRange = `${exp.start_date} – ${endLabel}`;
          } else if (exp.start_date) {
            dateRange = exp.start_date;
          } else if (endLabel) {
            dateRange = endLabel;
          }
          return (
            <div key={exp.id} className="list-row">
              <div>
                <strong>{exp.job_title}</strong>
                <div className="list-row-meta">
                  {exp.company}
                  {exp.location ? `, ${exp.location}` : ""}
                  {dateRange ? ` • ${dateRange}` : ""}
                </div>
                {exp.description && <div className="list-row-meta">{exp.description}</div>}
                {exp.highlights && exp.highlights.length > 0 && (
                  <ul className="profile-bullet-list">
                    {exp.highlights.map((bullet, idx) => (
                      <li key={idx}>{bullet}</li>
                    ))}
                  </ul>
                )}
              </div>
              <Button variant="danger" size="sm" onClick={() => deleteExperience(exp.id)}>
                Delete
              </Button>
            </div>
          );
        })}
      </Card>

      <Card title="Projects">
        <form onSubmit={addProject} className="form-stack">
          <div className="form-grid">
            <Field label="Project Name">
              <input
                className="input"
                placeholder="Project name"
                value={projName}
                onChange={(event) => setProjName(event.target.value)}
              />
            </Field>
            <Field label="Role">
              <input
                className="input"
                placeholder="e.g. Full-stack developer"
                value={projRole}
                onChange={(event) => setProjRole(event.target.value)}
              />
            </Field>
            <Field label="Start date">
              <input
                type="date"
                className="input"
                value={projStartDate}
                onChange={(event) => setProjStartDate(event.target.value)}
              />
            </Field>
            <Field label="End date">
              <input
                type="date"
                className="input"
                value={projEndDate}
                onChange={(event) => setProjEndDate(event.target.value)}
              />
            </Field>
            <Field label="Live / Project URL">
              <input
                className="input"
                placeholder="https://..."
                value={projUrl}
                onChange={(event) => setProjUrl(event.target.value)}
              />
            </Field>
            <Field label="GitHub / Repo URL">
              <input
                className="input"
                placeholder="https://github.com/..."
                value={projRepoUrl}
                onChange={(event) => setProjRepoUrl(event.target.value)}
              />
            </Field>
          </div>
          <Field label="Tech stack">
            <input
              className="input"
              placeholder="Comma-separated (e.g. FastAPI, React, PostgreSQL)"
              value={projTech}
              onChange={(event) => setProjTech(event.target.value)}
            />
          </Field>
          <Field label="Description">
            <textarea
              className="textarea"
              placeholder="What you built, how it works, and measurable impact"
              rows={3}
              value={projDescription}
              onChange={(event) => setProjDescription(event.target.value)}
            />
          </Field>
          <div>
            <Button type="submit" variant="secondary">Add Project</Button>
          </div>
        </form>
        {profile.projects.map((proj) => {
          let dateRange = "";
          if (proj.start_date && proj.end_date) {
            dateRange = `${proj.start_date} – ${proj.end_date}`;
          } else if (proj.start_date) {
            dateRange = proj.start_date;
          } else if (proj.end_date) {
            dateRange = proj.end_date;
          }
          return (
            <div key={proj.id} className="list-row">
              <div>
                <strong>{proj.name}</strong>
                {proj.role ? ` — ${proj.role}` : ""}
                {dateRange ? ` • ${dateRange}` : ""}
                {proj.tech_stack && proj.tech_stack.length > 0 && (
                  <div className="list-row-meta">Tech: {proj.tech_stack.join(", ")}</div>
                )}
                {proj.description && <div className="list-row-meta">{proj.description}</div>}
                {(proj.project_url || proj.repo_url) && (
                  <div className="list-row-meta">
                    {proj.project_url ? `Live: ${proj.project_url}` : ""}
                    {proj.project_url && proj.repo_url ? " • " : ""}
                    {proj.repo_url ? `Repo: ${proj.repo_url}` : ""}
                  </div>
                )}
              </div>
              <Button variant="danger" size="sm" onClick={() => deleteProject(proj.id)}>
                Delete
              </Button>
            </div>
          );
        })}
      </Card>

      <Card title="Certifications">
        <form onSubmit={addCertification} className="form-stack">
          <div className="form-grid">
            <Field label="Certification Name">
              <input
                className="input"
                placeholder="e.g. AWS Cloud Practitioner"
                value={certName}
                onChange={(event) => setCertName(event.target.value)}
              />
            </Field>
            <Field label="Issuer">
              <input
                className="input"
                placeholder="e.g. Amazon Web Services"
                value={certIssuer}
                onChange={(event) => setCertIssuer(event.target.value)}
              />
            </Field>
            <Field label="Issue date">
              <input
                type="date"
                className="input"
                value={certIssueDate}
                onChange={(event) => setCertIssueDate(event.target.value)}
              />
            </Field>
            <Field label="Expiry date (optional)">
              <input
                type="date"
                className="input"
                value={certExpiryDate}
                onChange={(event) => setCertExpiryDate(event.target.value)}
              />
            </Field>
          </div>
          <Field label="Credential URL (optional)">
            <input
              className="input"
              placeholder="https://..."
              value={certUrl}
              onChange={(event) => setCertUrl(event.target.value)}
            />
          </Field>
          <div>
            <Button type="submit" variant="secondary">Add Certification</Button>
          </div>
        </form>
        {profile.certifications.map((cert) => (
          <div key={cert.id} className="list-row">
            <div>
              <strong>{cert.name}</strong>
              <div className="list-row-meta">
                {cert.issuer || ""}
                {cert.issue_date ? ` • Issued: ${cert.issue_date}` : ""}
                {cert.expiry_date ? ` • Expires: ${cert.expiry_date}` : ""}
              </div>
              {cert.credential_url && (
                <div className="list-row-meta">Credential: {cert.credential_url}</div>
              )}
            </div>
            <Button variant="danger" size="sm" onClick={() => deleteCertification(cert.id)}>
              Delete
            </Button>
          </div>
        ))}
      </Card>
    </div>
  );
}

export default Profile;
