import { useEffect, useState } from "react";
import api from "./api";
import { Button, Card, Field } from "./components";

function ResumeBuilder() {
  const [resumes, setResumes] = useState([]);
  const [newTitle, setNewTitle] = useState("My Resume");
  const [selectedResume, setSelectedResume] = useState(null);
  const [editTitle, setEditTitle] = useState("");
  const [editHeadline, setEditHeadline] = useState("");
  const [editSummary, setEditSummary] = useState("");
  const [editPhone, setEditPhone] = useState("");
  const [editLocation, setEditLocation] = useState("");
  const [editSkills, setEditSkills] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  async function loadResumes() {
    try {
      const res = await api.get("/resumes");
      setResumes(res.data);
    } catch {
      setError("Failed to load resumes.");
    }
  }

  useEffect(() => {
    loadResumes();
  }, []);

  function selectResume(resume) {
    const content = resume.content_snapshot || {};
    setSelectedResume(resume);
    setEditTitle(resume.title || "");
    setEditHeadline(content.headline || "");
    setEditSummary(content.summary || "");
    setEditPhone(content.phone || "");
    setEditLocation(content.location || "");
    setEditSkills((content.skills || []).join(", "));
    setMessage("");
    setError("");
  }

  async function createFromProfile(e) {
    e.preventDefault();
    setMessage("");
    setError("");
    try {
      const res = await api.post(
        `/resumes/from-profile?title=${encodeURIComponent(newTitle || "My Resume")}`
      );
      setMessage("Resume created from profile.");
      await loadResumes();
      selectResume(res.data);
    } catch (err) {
      setError(err.response?.data?.detail || "Could not create resume.");
    }
  }

  async function saveResume(e) {
    e.preventDefault();
    if (!selectedResume) return;
    setMessage("");
    setError("");

    const skillsList = editSkills
      .split(",")
      .map((s) => s.trim())
      .filter((s) => s !== "");

    const updatedSnapshot = {
      ...(selectedResume.content_snapshot || {}),
      headline: editHeadline,
      summary: editSummary,
      phone: editPhone,
      location: editLocation,
      skills: skillsList,
    };

    try {
      const res = await api.put(`/resumes/${selectedResume.id}`, {
        title: editTitle,
        content_snapshot: updatedSnapshot,
      });
      setMessage("Resume saved.");
      setSelectedResume({
        ...selectedResume,
        title: res.data.title,
        content_snapshot: res.data.content_snapshot,
      });
      loadResumes();
    } catch {
      setError("Could not save resume.");
    }
  }

  async function deleteResume(id) {
    await api.delete(`/resumes/${id}`);
    if (selectedResume && selectedResume.id === id) {
      setSelectedResume(null);
    }
    loadResumes();
  }

  async function exportPdf(resume) {
    try {
      const res = await api.get(`/resumes/${resume.id}/export-pdf`, {
        responseType: "blob",
      });
      const url = window.URL.createObjectURL(new Blob([res.data]));
      const link = document.createElement("a");
      link.href = url;
      link.setAttribute("download", `${resume.title.replace(/\s+/g, "_")}.pdf`);
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
    } catch {
      setError("Could not export PDF.");
    }
  }

  return (
    <div>
      <header className="page-header">
        <h1>Resume Builder</h1>
        <p>Create tailored resumes from your profile, edit details, and export to PDF.</p>
      </header>

      {message && <div className="status-msg">{message}</div>}
      {error && <div className="error-msg">{error}</div>}

      <Card title="Create Resume from Profile">
        <form onSubmit={createFromProfile} className="inline-row">
          <Field label="Resume title">
            <input
              className="input"
              placeholder="e.g. Backend Engineer Resume"
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
            />
          </Field>
          <Button type="submit">Create from Profile</Button>
        </form>
      </Card>

      <Card title="Your Resumes">
        {resumes.length === 0 && <p>No resumes yet. Create one above to get started.</p>}
        {resumes.map((r) => (
          <div key={r.id} className="list-row">
            <div>
              <strong>{r.title}</strong>
              {r.template_name && <div className="list-row-meta">Source: {r.template_name}</div>}
            </div>
            <div className="action-group">
              <Button variant="secondary" size="sm" onClick={() => selectResume(r)}>
                Edit
              </Button>
              <Button variant="secondary" size="sm" onClick={() => exportPdf(r)}>
                Export PDF
              </Button>
              <Button variant="danger" size="sm" onClick={() => deleteResume(r.id)}>
                Delete
              </Button>
            </div>
          </div>
        ))}
      </Card>

      {selectedResume && (
        <Card title={`Edit: ${selectedResume.title}`}>
          <form onSubmit={saveResume} className="form-stack">
            <div className="form-grid">
              <Field label="Resume Title">
                <input
                  className="input"
                  value={editTitle}
                  onChange={(e) => setEditTitle(e.target.value)}
                />
              </Field>
              <Field label="Headline">
                <input
                  className="input"
                  value={editHeadline}
                  onChange={(e) => setEditHeadline(e.target.value)}
                />
              </Field>
              <Field label="Phone">
                <input
                  className="input"
                  value={editPhone}
                  onChange={(e) => setEditPhone(e.target.value)}
                />
              </Field>
              <Field label="Location">
                <input
                  className="input"
                  value={editLocation}
                  onChange={(e) => setEditLocation(e.target.value)}
                />
              </Field>
            </div>
            <Field label="Summary">
              <textarea
                className="textarea"
                rows={3}
                value={editSummary}
                onChange={(e) => setEditSummary(e.target.value)}
              />
            </Field>
            <Field label="Skills (comma-separated)">
              <input
                className="input"
                value={editSkills}
                onChange={(e) => setEditSkills(e.target.value)}
              />
            </Field>
            <div className="action-group">
              <Button type="submit">Save Resume</Button>
              <Button variant="secondary" onClick={() => exportPdf(selectedResume)}>
                Export PDF
              </Button>
            </div>
          </form>
        </Card>
      )}
    </div>
  );
}

export default ResumeBuilder;
