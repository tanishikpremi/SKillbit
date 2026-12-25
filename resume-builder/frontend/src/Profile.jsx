import { useEffect, useState } from "react";
import api from "./api";
import { Badge, Button, Card, Field } from "./components";

function Profile() {
  const [profile, setProfile] = useState(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  // Personal details form
  const [headline, setHeadline] = useState("");
  const [summary, setSummary] = useState("");
  const [phone, setPhone] = useState("");
  const [location, setLocation] = useState("");
  const [linkedinUrl, setLinkedinUrl] = useState("");
  const [githubUrl, setGithubUrl] = useState("");
  const [portfolioUrl, setPortfolioUrl] = useState("");

  // Skill form
  const [skillName, setSkillName] = useState("");
  const [skillProficiency, setSkillProficiency] = useState("");

  // Education form
  const [eduInstitution, setEduInstitution] = useState("");
  const [eduDegree, setEduDegree] = useState("");
  const [eduField, setEduField] = useState("");

  // Experience form
  const [expCompany, setExpCompany] = useState("");
  const [expTitle, setExpTitle] = useState("");
  const [expDescription, setExpDescription] = useState("");

  // Project form
  const [projName, setProjName] = useState("");
  const [projRole, setProjRole] = useState("");
  const [projTech, setProjTech] = useState("");
  const [projDescription, setProjDescription] = useState("");

  // Certification form
  const [certName, setCertName] = useState("");
  const [certIssuer, setCertIssuer] = useState("");

  async function loadProfile() {
    try {
      const res = await api.get("/profile");
      setProfile(res.data);
      setHeadline(res.data.headline || "");
      setSummary(res.data.summary || "");
      setPhone(res.data.phone || "");
      setLocation(res.data.location || "");
      setLinkedinUrl(res.data.linkedin_url || "");
      setGithubUrl(res.data.github_url || "");
      setPortfolioUrl(res.data.portfolio_url || "");
    } catch {
      setError("Failed to load profile.");
    }
  }

  useEffect(() => {
    loadProfile();
  }, []);

  async function savePersonalDetails(e) {
    e.preventDefault();
    setMessage("");
    setError("");
    try {
      await api.put("/profile", {
        headline,
        summary,
        phone,
        location,
        linkedin_url: linkedinUrl,
        github_url: githubUrl,
        portfolio_url: portfolioUrl,
      });
      setMessage("Personal details saved.");
      loadProfile();
    } catch {
      setError("Could not save personal details.");
    }
  }

  async function addSkill(e) {
    e.preventDefault();
    if (!skillName.trim()) return;
    setMessage("");
    setError("");
    try {
      await api.post("/profile/skills", {
        name: skillName.trim(),
        proficiency: skillProficiency.trim() || null,
      });
      setSkillName("");
      setSkillProficiency("");
      loadProfile();
    } catch (err) {
      setError(err.response?.data?.detail || "Could not add skill.");
    }
  }

  async function deleteSkill(id) {
    await api.delete(`/profile/skills/${id}`);
    loadProfile();
  }

  async function addEducation(e) {
    e.preventDefault();
    if (!eduInstitution.trim() || !eduDegree.trim()) return;
    await api.post("/profile/education", {
      institution: eduInstitution.trim(),
      degree: eduDegree.trim(),
      field_of_study: eduField.trim() || null,
    });
    setEduInstitution("");
    setEduDegree("");
    setEduField("");
    loadProfile();
  }

  async function deleteEducation(id) {
    await api.delete(`/profile/education/${id}`);
    loadProfile();
  }

  async function addExperience(e) {
    e.preventDefault();
    if (!expCompany.trim() || !expTitle.trim()) return;
    await api.post("/profile/experience", {
      company: expCompany.trim(),
      job_title: expTitle.trim(),
      description: expDescription.trim() || null,
    });
    setExpCompany("");
    setExpTitle("");
    setExpDescription("");
    loadProfile();
  }

  async function deleteExperience(id) {
    await api.delete(`/profile/experience/${id}`);
    loadProfile();
  }

  async function addProject(e) {
    e.preventDefault();
    if (!projName.trim()) return;
    const techList = projTech
      .split(",")
      .map((t) => t.trim())
      .filter((t) => t !== "");
    await api.post("/profile/projects", {
      name: projName.trim(),
      role: projRole.trim() || null,
      tech_stack: techList,
      description: projDescription.trim() || null,
    });
    setProjName("");
    setProjRole("");
    setProjTech("");
    setProjDescription("");
    loadProfile();
  }

  async function deleteProject(id) {
    await api.delete(`/profile/projects/${id}`);
    loadProfile();
  }

  async function addCertification(e) {
    e.preventDefault();
    if (!certName.trim()) return;
    await api.post("/profile/certifications", {
      name: certName.trim(),
      issuer: certIssuer.trim() || null,
    });
    setCertName("");
    setCertIssuer("");
    loadProfile();
  }

  async function deleteCertification(id) {
    await api.delete(`/profile/certifications/${id}`);
    loadProfile();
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
            <Field label="Headline">
              <input
                className="input"
                placeholder="e.g. Backend Engineer"
                value={headline}
                onChange={(e) => setHeadline(e.target.value)}
              />
            </Field>
            <Field label="Location">
              <input
                className="input"
                placeholder="City, Country"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
              />
            </Field>
            <Field label="Phone">
              <input
                className="input"
                placeholder="+91 ..."
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
              />
            </Field>
            <Field label="LinkedIn URL">
              <input
                className="input"
                placeholder="https://linkedin.com/in/..."
                value={linkedinUrl}
                onChange={(e) => setLinkedinUrl(e.target.value)}
              />
            </Field>
            <Field label="GitHub URL">
              <input
                className="input"
                placeholder="https://github.com/..."
                value={githubUrl}
                onChange={(e) => setGithubUrl(e.target.value)}
              />
            </Field>
            <Field label="Portfolio URL">
              <input
                className="input"
                placeholder="https://..."
                value={portfolioUrl}
                onChange={(e) => setPortfolioUrl(e.target.value)}
              />
            </Field>
          </div>
          <Field label="Summary">
            <textarea
              className="textarea"
              placeholder="Short summary of your experience and goals"
              rows={3}
              value={summary}
              onChange={(e) => setSummary(e.target.value)}
            />
          </Field>
          <div>
            <Button type="submit">Save Personal Details</Button>
          </div>
        </form>
      </Card>

      <Card title="Skills" subtitle="Used for quick skill-gap comparisons and resume generation.">
        <form onSubmit={addSkill} className="inline-row">
          <Field label="Skill name">
            <input
              className="input"
              placeholder="e.g. Python"
              value={skillName}
              onChange={(e) => setSkillName(e.target.value)}
            />
          </Field>
          <Field label="Proficiency">
            <input
              className="input"
              placeholder="Optional (e.g. Intermediate)"
              value={skillProficiency}
              onChange={(e) => setSkillProficiency(e.target.value)}
            />
          </Field>
          <Button type="submit">Add Skill</Button>
        </form>
        {profile.skills.length > 0 && (
          <div className="pill-row">
            {profile.skills.map((s) => (
              <Badge key={s.id} tone="lime">
                {s.name}
                {s.proficiency ? ` (${s.proficiency})` : ""}
                <button
                  type="button"
                  className="badge-remove"
                  aria-label={`Remove ${s.name}`}
                  onClick={() => deleteSkill(s.id)}
                >
                  ×
                </button>
              </Badge>
            ))}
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
                onChange={(e) => setEduInstitution(e.target.value)}
              />
            </Field>
            <Field label="Degree">
              <input
                className="input"
                placeholder="e.g. B.Tech"
                value={eduDegree}
                onChange={(e) => setEduDegree(e.target.value)}
              />
            </Field>
          </div>
          <Field label="Field of study">
            <input
              className="input"
              placeholder="e.g. Computer Science"
              value={eduField}
              onChange={(e) => setEduField(e.target.value)}
            />
          </Field>
          <div>
            <Button type="submit" variant="secondary">Add Education</Button>
          </div>
        </form>
        {profile.educations.map((edu) => (
          <div key={edu.id} className="list-row">
            <div>
              <strong>{edu.degree}</strong>
              {edu.field_of_study ? ` in ${edu.field_of_study}` : ""}
              <div className="list-row-meta">{edu.institution}</div>
            </div>
            <Button variant="danger" size="sm" onClick={() => deleteEducation(edu.id)}>
              Delete
            </Button>
          </div>
        ))}
      </Card>

      <Card title="Experience">
        <form onSubmit={addExperience} className="form-stack">
          <div className="form-grid">
            <Field label="Company">
              <input
                className="input"
                placeholder="Company name"
                value={expCompany}
                onChange={(e) => setExpCompany(e.target.value)}
              />
            </Field>
            <Field label="Job Title">
              <input
                className="input"
                placeholder="e.g. Software Developer Intern"
                value={expTitle}
                onChange={(e) => setExpTitle(e.target.value)}
              />
            </Field>
          </div>
          <Field label="Description">
            <textarea
              className="textarea"
              placeholder="Key work and measurable outcomes"
              rows={2}
              value={expDescription}
              onChange={(e) => setExpDescription(e.target.value)}
            />
          </Field>
          <div>
            <Button type="submit" variant="secondary">Add Experience</Button>
          </div>
        </form>
        {profile.experiences.map((exp) => (
          <div key={exp.id} className="list-row">
            <div>
              <strong>{exp.job_title}</strong>
              <div className="list-row-meta">
                {exp.company}
                {exp.description ? ` — ${exp.description}` : ""}
              </div>
            </div>
            <Button variant="danger" size="sm" onClick={() => deleteExperience(exp.id)}>
              Delete
            </Button>
          </div>
        ))}
      </Card>

      <Card title="Projects">
        <form onSubmit={addProject} className="form-stack">
          <div className="form-grid">
            <Field label="Project Name">
              <input
                className="input"
                placeholder="Project name"
                value={projName}
                onChange={(e) => setProjName(e.target.value)}
              />
            </Field>
            <Field label="Role">
              <input
                className="input"
                placeholder="e.g. Full-stack developer"
                value={projRole}
                onChange={(e) => setProjRole(e.target.value)}
              />
            </Field>
          </div>
          <Field label="Tech stack">
            <input
              className="input"
              placeholder="Comma-separated (e.g. FastAPI, React, PostgreSQL)"
              value={projTech}
              onChange={(e) => setProjTech(e.target.value)}
            />
          </Field>
          <Field label="Description">
            <textarea
              className="textarea"
              placeholder="What you built and the result"
              rows={2}
              value={projDescription}
              onChange={(e) => setProjDescription(e.target.value)}
            />
          </Field>
          <div>
            <Button type="submit" variant="secondary">Add Project</Button>
          </div>
        </form>
        {profile.projects.map((proj) => (
          <div key={proj.id} className="list-row">
            <div>
              <strong>{proj.name}</strong>
              {proj.role ? ` — ${proj.role}` : ""}
              {proj.tech_stack && proj.tech_stack.length > 0 && (
                <div className="list-row-meta">Tech: {proj.tech_stack.join(", ")}</div>
              )}
              {proj.description && <div className="list-row-meta">{proj.description}</div>}
            </div>
            <Button variant="danger" size="sm" onClick={() => deleteProject(proj.id)}>
              Delete
            </Button>
          </div>
        ))}
      </Card>

      <Card title="Certifications">
        <form onSubmit={addCertification} className="inline-row">
          <Field label="Certification Name">
            <input
              className="input"
              placeholder="e.g. AWS Cloud Practitioner"
              value={certName}
              onChange={(e) => setCertName(e.target.value)}
            />
          </Field>
          <Field label="Issuer">
            <input
              className="input"
              placeholder="e.g. Amazon Web Services"
              value={certIssuer}
              onChange={(e) => setCertIssuer(e.target.value)}
            />
          </Field>
          <Button type="submit" variant="secondary">Add Certification</Button>
        </form>
        {profile.certifications.map((cert) => (
          <div key={cert.id} className="list-row">
            <div>
              <strong>{cert.name}</strong>
              {cert.issuer && <div className="list-row-meta">{cert.issuer}</div>}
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
