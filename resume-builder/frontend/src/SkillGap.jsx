import { useEffect, useState } from "react";
import api from "./api";
import { Badge, Button, Card, Field } from "./components";

function SkillGap() {
  const [mode, setMode] = useState("upload");
  const [resumes, setResumes] = useState([]);
  const [reports, setReports] = useState([]);

  // Upload mode state
  const [resumeFile, setResumeFile] = useState(null);
  const [uploadJobTitle, setUploadJobTitle] = useState("");
  const [uploadJdText, setUploadJdText] = useState("");

  // Quick compare mode state
  const [selectedResumeId, setSelectedResumeId] = useState("");
  const [quickJobTitle, setQuickJobTitle] = useState("");
  const [quickJobSkills, setQuickJobSkills] = useState("");

  const [activeReport, setActiveReport] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function loadData() {
    try {
      const [resumeRes, reportRes] = await Promise.all([
        api.get("/resumes"),
        api.get("/skill-gap"),
      ]);
      setResumes(resumeRes.data);
      setReports(reportRes.data);
    } catch {
      setError("Failed to load skill gap data.");
    }
  }

  useEffect(() => {
    loadData();
  }, []);

  async function runFileAnalysis(e) {
    e.preventDefault();
    setError("");

    if (!resumeFile) {
      setError("Please upload a PDF or DOCX resume.");
      return;
    }
    if (!uploadJdText.trim()) {
      setError("Please enter the job description.");
      return;
    }

    const formData = new FormData();
    formData.append("resume_file", resumeFile);
    formData.append("job_title", uploadJobTitle.trim() || "Untitled Job");
    formData.append("job_description", uploadJdText.trim());

    setLoading(true);
    try {
      const res = await api.post("/skill-gap/analyze-file", formData, {
        headers: { "Content-Type": "multipart/form-data" },
      });
      setActiveReport(res.data);
      loadData();
    } catch (err) {
      setError(err.response?.data?.detail || "Resume analysis failed.");
    } finally {
      setLoading(false);
    }
  }

  async function runQuickAnalysis(e) {
    e.preventDefault();
    setError("");

    const jobSkills = quickJobSkills
      .split(",")
      .map((s) => s.trim())
      .filter((s) => s !== "");

    if (jobSkills.length === 0) {
      setError("Enter at least one job skill (comma-separated).");
      return;
    }

    setLoading(true);
    try {
      const payload = {
        job_title: quickJobTitle.trim() || "Untitled Job",
        job_skills: jobSkills,
      };
      if (selectedResumeId) {
        payload.resume_id = Number(selectedResumeId);
      }
      const res = await api.post("/skill-gap/analyze", payload);
      setActiveReport(res.data);
      loadData();
    } catch (err) {
      setError(err.response?.data?.detail || "Analysis failed.");
    } finally {
      setLoading(false);
    }
  }

  async function viewReport(analysisId) {
    setError("");
    try {
      const res = await api.get(`/skill-gap/${analysisId}`);
      setActiveReport(res.data);
    } catch {
      setError("Could not load report.");
    }
  }

  function skillLabel(item) {
    if (typeof item === "string") return item;
    return `${item.name} · ${item.is_required ? "Required" : "Preferred"}`;
  }

  function priorityTone(priority) {
    if (priority === "high") return "coral";
    if (priority === "medium") return "amber";
    return "muted";
  }

  return (
    <div>
      <header className="page-header">
        <h1>Resume Analyzer</h1>
        <p>
          Compare your resume against a job description using exact matching, semantic AI
          (all-MiniLM-L6-v2), and rule-based scoring.
        </p>
      </header>

      {error && <div className="error-msg">{error}</div>}

      <div className="mode-tabs">
        <button
          type="button"
          className={`nav-tab ${mode === "upload" ? "nav-tab-active" : ""}`}
          onClick={() => setMode("upload")}
        >
          Upload Resume
        </button>
        <button
          type="button"
          className={`nav-tab ${mode === "quick" ? "nav-tab-active" : ""}`}
          onClick={() => setMode("quick")}
        >
          Quick Compare
        </button>
      </div>

      {mode === "upload" ? (
        <Card
          title="Analyze Uploaded Resume"
          subtitle="Upload a PDF or DOCX file and paste the target job description."
        >
          <form onSubmit={runFileAnalysis} className="form-stack">
            <Field label="Resume file (PDF or DOCX)">
              <input
                type="file"
                accept=".pdf,.docx"
                className="input-file"
                onChange={(e) => setResumeFile(e.target.files?.[0] || null)}
              />
            </Field>
            <Field label="Job Title">
              <input
                className="input"
                placeholder="e.g. Python Backend Engineer"
                value={uploadJobTitle}
                onChange={(e) => setUploadJobTitle(e.target.value)}
              />
            </Field>
            <Field label="Job Description">
              <textarea
                className="textarea"
                placeholder="Paste the job description here (Required and Preferred sections are detected automatically)."
                rows={6}
                value={uploadJdText}
                onChange={(e) => setUploadJdText(e.target.value)}
              />
            </Field>
            <div>
              <Button type="submit" disabled={loading}>
                {loading ? "Analyzing resume..." : "Analyze Resume"}
              </Button>
            </div>
          </form>
        </Card>
      ) : (
        <Card
          title="Quick Compare"
          subtitle="Compare your profile or a saved resume against a comma-separated list of skills."
        >
          <form onSubmit={runQuickAnalysis} className="form-stack">
            <Field label="Candidate skills source">
              <select
                className="select"
                value={selectedResumeId}
                onChange={(e) => setSelectedResumeId(e.target.value)}
              >
                <option value="">Candidate Profile skills</option>
                {resumes.map((r) => (
                  <option key={r.id} value={r.id}>
                    Resume: {r.title}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Job Title">
              <input
                className="input"
                placeholder="e.g. Backend Engineer"
                value={quickJobTitle}
                onChange={(e) => setQuickJobTitle(e.target.value)}
              />
            </Field>
            <Field label="Job Skills">
              <textarea
                className="textarea"
                placeholder="e.g. Python, FastAPI, PostgreSQL, Docker, AWS"
                rows={3}
                value={quickJobSkills}
                onChange={(e) => setQuickJobSkills(e.target.value)}
              />
            </Field>
            <div>
              <Button type="submit" disabled={loading}>
                {loading ? "Analyzing..." : "Analyze Skill Gap"}
              </Button>
            </div>
          </form>
        </Card>
      )}

      {activeReport && (
        <Card title={`Report: ${activeReport.job_title}`}>
          <div className="score-hero">
            <div className="score-value">{activeReport.match_percentage}%</div>
            <div className="score-label">Overall weighted job match score</div>
          </div>

          <div className="stats-row">
            <div className="stat-box">
              <div className="stat-box-label">Matched skills</div>
              <div className="stat-box-value">{activeReport.matched_count}</div>
            </div>
            <div className="stat-box">
              <div className="stat-box-label">Missing skills</div>
              <div className="stat-box-value">{activeReport.missing_count}</div>
            </div>
            <div className="stat-box">
              <div className="stat-box-label">Related skills</div>
              <div className="stat-box-value">{activeReport.related_count || 0}</div>
            </div>
          </div>

          <div className="formula-box">
            <strong>Scoring formula:</strong> {activeReport.formula}
            {activeReport.scoring_breakdown?.semantic_note && (
              <div>{activeReport.scoring_breakdown.semantic_note}</div>
            )}
          </div>

          <div className="report-section">
            <h4>Matched Skills ({activeReport.matched_count})</h4>
            {activeReport.matched_skills.length > 0 ? (
              <div className="pill-row">
                {activeReport.matched_skills.map((item, idx) => (
                  <Badge key={idx} tone="lime">
                    {skillLabel(item)}
                  </Badge>
                ))}
              </div>
            ) : (
              <p>None</p>
            )}
          </div>

          <div className="report-section">
            <h4>Related Skills ({activeReport.related_count || 0})</h4>
            {(activeReport.related_skills || []).length > 0 ? (
              <ul className="report-list">
                {activeReport.related_skills.map((item, idx) => (
                  <li key={idx}>
                    <Badge tone="amber">{skillLabel(item)}</Badge>{" "}
                    {item.evidence ||
                      `Related to ${item.related_to} (similarity: ${item.similarity})`}
                  </li>
                ))}
              </ul>
            ) : (
              <p>None</p>
            )}
          </div>

          <div className="report-section">
            <h4>Missing Skills ({activeReport.missing_count})</h4>
            {activeReport.missing_skills.length > 0 ? (
              <div className="pill-row">
                {activeReport.missing_skills.map((item, idx) => (
                  <Badge key={idx} tone="coral">
                    {skillLabel(item)}
                  </Badge>
                ))}
              </div>
            ) : (
              <p>None</p>
            )}
          </div>

          <hr className="section-divider" />

          <div className="report-section">
            <h4>Strengths</h4>
            <ul className="report-list">
              {(activeReport.strengths || []).map((text, idx) => (
                <li key={idx}>{text}</li>
              ))}
            </ul>
          </div>

          <div className="report-section">
            <h4>Recommended Projects &amp; Learning Resources</h4>
            {(activeReport.recommendations || []).length > 0 ? (
              <ul className="report-list">
                {activeReport.recommendations.map((rec, idx) => (
                  <li key={idx}>
                    <Badge tone={priorityTone(rec.priority)}>{rec.priority}</Badge>{" "}
                    <strong>{rec.title}</strong>
                    <div>Suggested project: {rec.description}</div>
                    {rec.suggested_resources?.resource && (
                      <div>Resource: {rec.suggested_resources.resource}</div>
                    )}
                  </li>
                ))}
              </ul>
            ) : (
              <p>No gaps found.</p>
            )}
          </div>

          <div className="report-section">
            <h4>Resume Improvements</h4>
            <ul className="report-list">
              {(activeReport.resume_improvements || []).map((tip, idx) => (
                <li key={idx}>{tip}</li>
              ))}
            </ul>
          </div>
        </Card>
      )}

      <Card title="Saved Reports">
        {reports.length === 0 && <p>No reports yet. Run an analysis above to save your first report.</p>}
        {reports.map((report) => (
          <div key={report.analysis_id} className="list-row">
            <div>
              <strong>{report.job_title || "Untitled Job"}</strong>
              <div className="list-row-meta">
                {report.match_percentage}% match
                {report.matched_count !== null && report.matched_count !== undefined
                  ? ` — ${report.matched_count} matched, ${report.related_count || 0} related, ${report.missing_count} missing`
                  : ""}
              </div>
            </div>
            <Button variant="secondary" size="sm" onClick={() => viewReport(report.analysis_id)}>
              View Report
            </Button>
          </div>
        ))}
      </Card>
    </div>
  );
}

export default SkillGap;
