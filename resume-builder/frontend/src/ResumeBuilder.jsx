import { useEffect, useRef, useState } from "react";
import api, { getApiErrorMessage } from "./api";

const FONT_OPTIONS = [
  { label: "Arial", value: "Arial, Helvetica, sans-serif" },
  { label: "Calibri", value: "Calibri, Arial, sans-serif" },
  { label: "Georgia", value: "Georgia, 'Times New Roman', serif" },
  { label: "Times New Roman", value: "'Times New Roman', Georgia, serif" },
  { label: "Garamond", value: "Garamond, Georgia, serif" },
  { label: "Helvetica", value: "Helvetica, Arial, sans-serif" },
  { label: "Verdana", value: "Verdana, Arial, sans-serif" },
  { label: "Courier New", value: "'Courier New', Courier, monospace" },
];

const FONT_SIZE_OPTIONS = [
  8, 9, 9.5, 10, 10.5, 11, 12, 13, 14, 16, 18, 20, 22, 24, 28, 32,
];

const LINE_SPACING_OPTIONS = [
  { label: "1.0", value: 1.0 },
  { label: "1.15", value: 1.15 },
  { label: "1.25", value: 1.25 },
  { label: "1.35", value: 1.35 },
  { label: "1.5", value: 1.5 },
  { label: "1.8", value: 1.8 },
  { label: "2.0", value: 2.0 },
];

const PAGE_SIZES = {
  letter: { label: "Letter (8.5 × 11 in)", widthPx: 816, heightPx: 1056 },
  a4: { label: "A4 (210 × 297 mm)", widthPx: 794, heightPx: 1123 },
};

const MARGIN_PRESETS = {
  narrow: { label: "Narrow", padV: "0.39in", padH: "0.44in" },
  normal: { label: "Normal", padV: "0.55in", padH: "0.61in" },
  wide: { label: "Wide", padV: "0.72in", padH: "0.8in" },
};

const TEXT_COLOR_SWATCHES = ["#111827", "#1f2937", "#374151", "#1e3a8a"];

const HIGHLIGHT_SWATCHES = [
  { label: "None", value: "transparent" },
  { label: "Yellow", value: "#fef08a" },
  { label: "Green", value: "#bbf7d0" },
  { label: "Blue", value: "#bfdbfe" },
  { label: "Pink", value: "#fbcfe8" },
  { label: "Gray", value: "#e5e7eb" },
];

const DEFAULT_SETTINGS = {
  pageSize: "letter",
  marginPreset: "normal",
  fontFamily: "Arial",
  fontSize: 10,
  lineHeight: 1.28,
  accentColor: "#1f2937",
};

const FORMAT_COMMANDS = [
  "bold",
  "italic",
  "underline",
  "strikeThrough",
  "justifyLeft",
  "justifyCenter",
  "justifyRight",
  "justifyFull",
  "insertUnorderedList",
  "insertOrderedList",
];

const ALLOWED_TAGS = new Set([
  "DIV", "P", "SPAN", "BR", "HR",
  "H1", "H2", "H3", "H4",
  "B", "STRONG", "I", "EM", "U", "S", "STRIKE", "DEL",
  "UL", "OL", "LI", "BLOCKQUOTE", "A",
  "TABLE", "THEAD", "TBODY", "TR", "TH", "TD",
  "FONT",
]);

const DROP_TAGS = new Set([
  "SCRIPT", "STYLE", "IFRAME", "OBJECT", "EMBED", "SVG", "MATH",
]);

const ALLOWED_CSS_PROPS = new Set([
  "font-family", "font-size", "font-weight", "font-style",
  "text-decoration", "text-align", "text-indent", "text-transform",
  "color", "background-color",
  "line-height", "letter-spacing", "white-space",
  "margin", "margin-top", "margin-bottom", "margin-left", "margin-right",
  "padding", "padding-top", "padding-bottom", "padding-left", "padding-right",
  "border", "border-top", "border-bottom", "border-left", "border-right",
  "border-collapse", "width", "vertical-align",
]);

const PASTE_STRIP_PROPS = new Set([
  "color", "background-color", "font-family", "font-size", "line-height",
]);

const LEGACY_FONT_SIZES = {
  1: "8pt",
  2: "9.5pt",
  3: "10.5pt",
  4: "12pt",
  5: "14pt",
  6: "18pt",
  7: "24pt",
};

function escapeHtml(text) {
  return String(text ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function getFontCss(fontLabel) {
  for (const option of FONT_OPTIONS) {
    if (option.label === fontLabel) {
      return option.value;
    }
  }
  return FONT_OPTIONS[0].value;
}

function cleanResumeHtml(rawHtml, stripTypography) {
  if (!rawHtml) return "";

  const parser = new DOMParser();
  const parsedDoc = parser.parseFromString(`<div>${rawHtml}</div>`, "text/html");
  const root = parsedDoc.body.firstChild;
  if (!root) return "";

  function cleanNode(node) {
    if (node.nodeType === Node.TEXT_NODE) {
      return document.createTextNode(node.textContent || "");
    }
    if (node.nodeType !== Node.ELEMENT_NODE) {
      return null;
    }

    const tagName = node.tagName.toUpperCase();
    if (DROP_TAGS.has(tagName)) {
      return null;
    }

    if (!ALLOWED_TAGS.has(tagName)) {
      const fragment = document.createDocumentFragment();
      for (const childNode of Array.from(node.childNodes)) {
        const cleanedChild = cleanNode(childNode);
        if (cleanedChild) fragment.appendChild(cleanedChild);
      }
      return fragment;
    }

    const outputTag = tagName === "FONT" ? "span" : tagName.toLowerCase();
    const outputElement = document.createElement(outputTag);
    const styleParts = [];

    if (tagName === "FONT") {
      const color = node.getAttribute("color");
      const face = node.getAttribute("face");
      const size = node.getAttribute("size");
      if (color) styleParts.push(`color: ${color}`);
      if (face) styleParts.push(`font-family: ${face}`);
      if (size && LEGACY_FONT_SIZES[size]) {
        styleParts.push(`font-size: ${LEGACY_FONT_SIZES[size]}`);
      }
    }

    if (node.getAttribute("style")) {
      styleParts.push(node.getAttribute("style"));
    }

    const alignValue = (node.getAttribute("align") || "").toLowerCase();
    if (
      alignValue === "left" ||
      alignValue === "center" ||
      alignValue === "right" ||
      alignValue === "justify"
    ) {
      styleParts.push(`text-align: ${alignValue}`);
    }

    const safeStyles = [];
    for (const declaration of styleParts.join("; ").split(";")) {
      const colonIndex = declaration.indexOf(":");
      if (colonIndex === -1) continue;
      const prop = declaration.slice(0, colonIndex).trim().toLowerCase();
      const val = declaration.slice(colonIndex + 1).trim();
      if (!ALLOWED_CSS_PROPS.has(prop) || !val) continue;
      if (stripTypography && PASTE_STRIP_PROPS.has(prop)) continue;
      const lowerVal = val.toLowerCase();
      if (
        lowerVal.includes("url(") ||
        lowerVal.includes("expression(") ||
        lowerVal.includes("javascript:") ||
        lowerVal.includes("@import")
      ) {
        continue;
      }
      safeStyles.push(`${prop}: ${val.replaceAll('"', "'")}`);
    }

    if (safeStyles.length > 0) {
      outputElement.setAttribute("style", safeStyles.join("; "));
    }

    if (outputTag === "a") {
      const href = (node.getAttribute("href") || "").trim();
      if (/^(https?:\/\/|mailto:)/i.test(href)) {
        outputElement.setAttribute("href", href);
        outputElement.setAttribute("target", "_blank");
        outputElement.setAttribute("rel", "noopener noreferrer");
      }
    }

    for (const childNode of Array.from(node.childNodes)) {
      const cleanedChild = cleanNode(childNode);
      if (cleanedChild) outputElement.appendChild(cleanedChild);
    }

    return outputElement;
  }

  const outputContainer = document.createElement("div");
  for (const childNode of Array.from(root.childNodes)) {
    const cleanedChild = cleanNode(childNode);
    if (cleanedChild) outputContainer.appendChild(cleanedChild);
  }
  return outputContainer.innerHTML;
}

function buildSectionHeadingHtml(title, accentColor) {
  const upperTitle = escapeHtml(String(title || "").toUpperCase());
  return `<h2 style="font-size: 10pt; font-weight: bold; text-transform: uppercase; letter-spacing: 0.6pt; color: ${accentColor}; border-bottom: 1pt solid ${accentColor}; padding-bottom: 2pt; margin: 10pt 0 4pt 0;">${upperTitle}</h2>`;
}

function buildEntryHeaderHtml(leftHtml, rightHtml) {
  return (
    `<table style="width: 100%; border-collapse: collapse; margin: 5pt 0 1pt 0;">` +
    `<tr>` +
    `<td style="text-align: left; padding: 0; vertical-align: baseline;">${leftHtml}</td>` +
    `<td style="text-align: right; padding: 0; vertical-align: baseline; color: #4b5563; font-size: 9pt; white-space: nowrap;">${rightHtml}</td>` +
    `</tr>` +
    `</table>`
  );
}

function formatDateRange(startDate, endDate, isCurrent) {
  const start = String(startDate || "").trim();
  const end = isCurrent ? "Present" : String(endDate || "").trim();
  if (start && end) return `${start} – ${end}`;
  if (start) return start;
  return end;
}

function buildResumeHtml(snapshot, accentColor) {
  const safeSnapshot = snapshot || {};
  const accent = /^#[0-9a-fA-F]{3,6}$/.test(accentColor || "")
    ? accentColor
    : DEFAULT_SETTINGS.accentColor;

  const fullName = String(safeSnapshot.full_name || "").trim() || "Your Full Name";
  const headline = String(safeSnapshot.headline || "").trim();

  const contactParts = [];
  const contactKeys = ["email", "phone", "location", "linkedin_url", "github_url", "portfolio_url"];
  for (const key of contactKeys) {
    const value = String(safeSnapshot[key] || "").trim();
    if (value) contactParts.push(escapeHtml(value));
  }

  const skillNames = [];
  if (Array.isArray(safeSnapshot.skills)) {
    for (const skillItem of safeSnapshot.skills) {
      const name = typeof skillItem === "string" ? skillItem : skillItem?.name || "";
      if (name.trim()) skillNames.push(name.trim());
    }
  }

  const experiences = Array.isArray(safeSnapshot.experiences) ? safeSnapshot.experiences : [];
  const projects = Array.isArray(safeSnapshot.projects) ? safeSnapshot.projects : [];
  const educations = Array.isArray(safeSnapshot.educations) ? safeSnapshot.educations : [];
  const certifications = Array.isArray(safeSnapshot.certifications) ? safeSnapshot.certifications : [];

  const hasData =
    Boolean(safeSnapshot.summary) ||
    skillNames.length > 0 ||
    experiences.length > 0 ||
    projects.length > 0 ||
    educations.length > 0 ||
    certifications.length > 0;

  const parts = [];
  parts.push(
    `<h1 style="font-size: 20pt; font-weight: bold; text-align: center; margin: 0 0 2pt 0; color: #111827;">${escapeHtml(fullName)}</h1>`
  );
  if (headline) {
    parts.push(
      `<p style="font-size: 10.5pt; text-align: center; color: #374151; margin: 0 0 2pt 0;">${escapeHtml(headline)}</p>`
    );
  }
  if (contactParts.length > 0) {
    parts.push(
      `<p style="font-size: 9pt; text-align: center; color: #4b5563; margin: 0 0 8pt 0;">${contactParts.join(" &bull; ")}</p>`
    );
  } else {
    parts.push(
      `<p style="font-size: 9pt; text-align: center; color: #6b7280; margin: 0 0 8pt 0;">email@example.com &bull; (555) 000-0000 &bull; City, Country &bull; linkedin.com/in/yourname</p>`
    );
  }

  if (safeSnapshot.summary) {
    parts.push(buildSectionHeadingHtml("Professional Summary", accent));
    parts.push(`<p style="margin: 0 0 4pt 0;">${escapeHtml(safeSnapshot.summary)}</p>`);
  } else if (!hasData) {
    parts.push(buildSectionHeadingHtml("Professional Summary", accent));
    parts.push(
      `<p style="margin: 0 0 4pt 0;">Results-oriented software engineer with experience building scalable web applications and APIs. Click anywhere on this page to edit your summary directly.</p>`
    );
  }

  if (skillNames.length > 0) {
    parts.push(buildSectionHeadingHtml("Technical Skills", accent));
    const skillDetails = Array.isArray(safeSnapshot.skill_details) ? safeSnapshot.skill_details : [];
    const groupedSkills = {};
    let hasCategories = false;
    for (const detail of skillDetails) {
      const name = String(detail?.name || "").trim();
      if (!name) continue;
      const category = String(detail?.category || "").trim() || "Other";
      if (detail?.category) hasCategories = true;
      if (!groupedSkills[category]) groupedSkills[category] = [];
      groupedSkills[category].push(name);
    }

    if (hasCategories) {
      for (const [category, names] of Object.entries(groupedSkills)) {
        parts.push(
          `<p style="margin: 0 0 2pt 0;"><b>${escapeHtml(category)}:</b> ${escapeHtml(names.join(", "))}</p>`
        );
      }
    } else {
      parts.push(`<p style="margin: 0 0 4pt 0;">${escapeHtml(skillNames.join(", "))}</p>`);
    }
  } else if (!hasData) {
    parts.push(buildSectionHeadingHtml("Technical Skills", accent));
    parts.push(
      `<p style="margin: 0 0 4pt 0;"><b>Languages:</b> Python, JavaScript, SQL &nbsp;&bull;&nbsp; <b>Frameworks:</b> React, FastAPI &nbsp;&bull;&nbsp; <b>Tools:</b> Git, Docker, PostgreSQL</p>`
    );
  }

  if (experiences.length > 0) {
    parts.push(buildSectionHeadingHtml("Experience", accent));
    for (const experience of experiences) {
      let leftHtml = `<b>${escapeHtml(experience.job_title || "Role Title")}</b>`;
      if (experience.company) leftHtml += ` &mdash; <i>${escapeHtml(experience.company)}</i>`;
      if (experience.location) leftHtml += `, ${escapeHtml(experience.location)}`;
      const dates = escapeHtml(
        formatDateRange(experience.start_date, experience.end_date, experience.is_current)
      );
      parts.push(buildEntryHeaderHtml(leftHtml, dates));

      if (experience.description) {
        parts.push(`<p style="margin: 1pt 0 2pt 0;">${escapeHtml(experience.description)}</p>`);
      }

      const bulletItems = [];
      for (const highlight of experience.highlights || []) {
        const text = String(highlight || "").trim();
        if (text) bulletItems.push(`<li>${escapeHtml(text)}</li>`);
      }
      if (bulletItems.length > 0) {
        parts.push(`<ul style="margin: 1pt 0 4pt 0; padding-left: 16pt;">${bulletItems.join("")}</ul>`);
      }
    }
  } else if (!hasData) {
    parts.push(buildSectionHeadingHtml("Experience", accent));
    parts.push(
      buildEntryHeaderHtml(
        `<b>Job Title</b> &mdash; <i>Company Name</i>, Location`,
        `Month Year &ndash; Present`
      )
    );
    parts.push(
      `<ul style="margin: 1pt 0 4pt 0; padding-left: 16pt;">` +
      `<li>Delivered a key feature or system that improved performance by 30%.</li>` +
      `<li>Collaborated with cross-functional teams to ship reliable releases on schedule.</li>` +
      `</ul>`
    );
  }

  if (projects.length > 0) {
    parts.push(buildSectionHeadingHtml("Projects", accent));
    for (const project of projects) {
      let leftHtml = `<b>${escapeHtml(project.name || "Project Name")}</b>`;
      if (project.role) leftHtml += ` &mdash; <i>${escapeHtml(project.role)}</i>`;

      const stackNames = [];
      if (Array.isArray(project.tech_stack)) {
        for (const tech of project.tech_stack) {
          if (String(tech || "").trim()) stackNames.push(String(tech).trim());
        }
      }
      const dates = escapeHtml(formatDateRange(project.start_date, project.end_date, false));
      let rightHtml = dates;
      if (!rightHtml && stackNames.length > 0) {
        rightHtml = escapeHtml(stackNames.join(", "));
      }
      parts.push(buildEntryHeaderHtml(leftHtml, rightHtml));

      if (dates && stackNames.length > 0) {
        parts.push(
          `<p style="margin: 0 0 2pt 0; font-size: 9pt; color: #374151;"><b>Tech:</b> ${escapeHtml(stackNames.join(", "))}</p>`
        );
      }
      if (project.description) {
        parts.push(`<p style="margin: 1pt 0 2pt 0;">${escapeHtml(project.description)}</p>`);
      }

      const linkParts = [];
      const liveUrl = String(project.project_url || "").trim();
      const repoUrl = String(project.repo_url || "").trim();
      if (liveUrl) linkParts.push(`Live: ${escapeHtml(liveUrl)}`);
      if (repoUrl) linkParts.push(`Repo: ${escapeHtml(repoUrl)}`);
      if (linkParts.length > 0) {
        parts.push(
          `<p style="margin: 0 0 3pt 0; font-size: 8.5pt; color: #4b5563;">${linkParts.join(" &bull; ")}</p>`
        );
      }
    }
  } else if (!hasData) {
    parts.push(buildSectionHeadingHtml("Projects", accent));
    parts.push(buildEntryHeaderHtml(`<b>Project Name</b> &mdash; <i>Your Role</i>`, `Tech Stack`));
    parts.push(
      `<ul style="margin: 1pt 0 4pt 0; padding-left: 16pt;">` +
      `<li>Built an application solving a real problem; highlight metrics, scale, or impact.</li>` +
      `</ul>`
    );
  }

  if (educations.length > 0) {
    parts.push(buildSectionHeadingHtml("Education", accent));
    for (const education of educations) {
      let leftHtml = `<b>${escapeHtml(education.degree || "Degree")}`;
      if (education.field_of_study) {
        leftHtml += ` in ${escapeHtml(education.field_of_study)}`;
      }
      leftHtml += `</b>`;
      if (education.institution) {
        leftHtml += ` &mdash; <i>${escapeHtml(education.institution)}</i>`;
      }
      const dates = escapeHtml(
        formatDateRange(education.start_date, education.end_date, education.is_current)
      );
      parts.push(buildEntryHeaderHtml(leftHtml, dates));

      const extraParts = [];
      if (education.gpa) extraParts.push(`GPA: ${escapeHtml(education.gpa)}`);
      if (education.description) extraParts.push(escapeHtml(education.description));
      if (extraParts.length > 0) {
        parts.push(`<p style="margin: 0 0 3pt 0; font-size: 9.5pt;">${extraParts.join(" &bull; ")}</p>`);
      }
    }
  } else if (!hasData) {
    parts.push(buildSectionHeadingHtml("Education", accent));
    parts.push(
      buildEntryHeaderHtml(
        `<b>Bachelor of Science in Computer Science</b> &mdash; <i>University Name</i>`,
        `2020 &ndash; 2024`
      )
    );
    parts.push(`<p style="margin: 0 0 3pt 0; font-size: 9.5pt;">GPA: 3.8 / 4.0</p>`);
  }

  if (certifications.length > 0) {
    parts.push(buildSectionHeadingHtml("Certifications", accent));
    const certItems = [];
    for (const certification of certifications) {
      let itemText = `<b>${escapeHtml(certification.name || "")}</b>`;
      if (certification.issuer) itemText += ` &mdash; ${escapeHtml(certification.issuer)}`;
      if (certification.issue_date && certification.expiry_date) {
        itemText += ` (${escapeHtml(certification.issue_date)} &ndash; ${escapeHtml(certification.expiry_date)})`;
      } else if (certification.issue_date) {
        itemText += ` (${escapeHtml(certification.issue_date)})`;
      } else if (certification.expiry_date) {
        itemText += ` (Expires: ${escapeHtml(certification.expiry_date)})`;
      }
      if (certification.credential_url) {
        itemText += ` &bull; ${escapeHtml(certification.credential_url)}`;
      }
      certItems.push(`<li>${itemText}</li>`);
    }
    parts.push(`<ul style="margin: 1pt 0 4pt 0; padding-left: 16pt;">${certItems.join("")}</ul>`);
  }

  return parts.join("\n");
}

function countWordsInHtmlList(htmlPages) {
  const parser = new DOMParser();
  let totalWords = 0;
  for (const pageHtml of htmlPages) {
    const parsedDoc = parser.parseFromString(pageHtml || "", "text/html");
    const text = (parsedDoc.body.innerText || parsedDoc.body.textContent || "").trim();
    if (!text) continue;
    for (const word of text.split(/\s+/)) {
      if (word) totalWords += 1;
    }
  }
  return totalWords;
}

// Each page keeps its own contentEditable ref so typing on one page never resets the caret on another
function ResumePage({
  page,
  pageIndex,
  totalPages,
  loadNonce,
  settings,
  onContentChange,
  onFocusPage,
  onRemovePage,
  registerRef,
}) {
  const editorRef = useRef(null);
  const lastLoadKeyRef = useRef(null);
  const [overflowing, setOverflowing] = useState(false);

  const pageSize = PAGE_SIZES[settings.pageSize] || PAGE_SIZES.letter;
  const margins = MARGIN_PRESETS[settings.marginPreset] || MARGIN_PRESETS.normal;
  const fontCss = getFontCss(settings.fontFamily);

  useEffect(() => {
    registerRef(page.id, editorRef.current);
    return () => registerRef(page.id, null);
  }, [page.id, registerRef]);

  // Only push initialHtml when a document is loaded, never on normal typing re-renders
  useEffect(() => {
    const pageElement = editorRef.current;
    if (!pageElement) return;
    const loadKey = `${page.id}:${loadNonce}`;
    if (lastLoadKeyRef.current === loadKey) return;
    lastLoadKeyRef.current = loadKey;
    pageElement.innerHTML = cleanResumeHtml(page.initialHtml || "", false);
    const sheetElement = pageElement.parentElement;
    if (sheetElement) {
      setOverflowing(sheetElement.scrollHeight > pageSize.heightPx + 4);
    }
  }, [page.id, loadNonce, page.initialHtml, pageSize.heightPx]);

  useEffect(() => {
    const sheetElement = editorRef.current?.parentElement;
    if (sheetElement) {
      setOverflowing(sheetElement.scrollHeight > pageSize.heightPx + 4);
    }
  }, [settings, pageSize.heightPx]);

  function handleInput() {
    const pageElement = editorRef.current;
    if (!pageElement) return;
    onContentChange(page.id, pageElement.innerHTML);
    const sheetElement = pageElement.parentElement;
    if (sheetElement) {
      setOverflowing(sheetElement.scrollHeight > pageSize.heightPx + 4);
    }
  }

  function handlePaste(event) {
    event.preventDefault();
    const pastedHtml = event.clipboardData?.getData("text/html");
    const pastedText = event.clipboardData?.getData("text/plain") || "";
    if (pastedHtml) {
      document.execCommand("insertHTML", false, cleanResumeHtml(pastedHtml, true));
    } else {
      document.execCommand("insertText", false, pastedText);
    }
    handleInput();
  }

  return (
    <div className="resume-page-wrapper">
      <div className="resume-page-meta">
        <span>
          Page {pageIndex + 1} of {totalPages}
          {overflowing && (
            <span className="resume-overflow-pill">
              Overflowing page — tighten spacing or add a page
            </span>
          )}
        </span>
        {totalPages > 1 && (
          <button
            type="button"
            className="resume-page-remove"
            onClick={() => onRemovePage(page.id, pageIndex)}
          >
            Remove page
          </button>
        )}
      </div>

      <div
        className={`resume-page-sheet ${overflowing ? "resume-page-overflow" : ""}`}
        style={{
          width: `${pageSize.widthPx}px`,
          minHeight: `${pageSize.heightPx}px`,
          padding: `${margins.padV} ${margins.padH}`,
          fontFamily: fontCss,
          fontSize: `${settings.fontSize}pt`,
          lineHeight: settings.lineHeight,
        }}
      >
        <div
          ref={editorRef}
          className="resume-page-editable"
          contentEditable
          suppressContentEditableWarning
          spellCheck
          role="textbox"
          aria-multiline="true"
          aria-label={`Resume page ${pageIndex + 1}`}
          onInput={handleInput}
          onPaste={handlePaste}
          onFocus={() => onFocusPage(page.id)}
          style={{
            minHeight: `calc(${pageSize.heightPx}px - 2 * ${margins.padV})`,
          }}
        />
        {overflowing && (
          <div
            className="resume-overflow-guide"
            style={{ top: `${pageSize.heightPx}px` }}
            aria-hidden="true"
          >
            <span>Page {pageIndex + 1} end</span>
          </div>
        )}
      </div>
    </div>
  );
}

function ResumeBuilder() {
  const [resumes, setResumes] = useState([]);
  const [activeResumeId, setActiveResumeId] = useState(null);
  const [docTitle, setDocTitle] = useState("My Resume");
  const [docSettings, setDocSettings] = useState({ ...DEFAULT_SETTINGS });
  const [pages, setPages] = useState([]);
  const [loadNonce, setLoadNonce] = useState(0);
  const [wordCount, setWordCount] = useState(0);

  const [initializing, setInitializing] = useState(true);
  const [saving, setSaving] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [isDirty, setIsDirty] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const [activeFormats, setActiveFormats] = useState({
    bold: false,
    italic: false,
    underline: false,
    strikeThrough: false,
    justifyLeft: false,
    justifyCenter: false,
    justifyRight: false,
    justifyFull: false,
    insertUnorderedList: false,
    insertOrderedList: false,
  });
  const [selectedFontSize, setSelectedFontSize] = useState(String(DEFAULT_SETTINGS.fontSize));
  const [selectedFontFamily, setSelectedFontFamily] = useState(DEFAULT_SETTINGS.fontFamily);
  const [textColor, setTextColor] = useState("#111827");
  const [highlightColor, setHighlightColor] = useState("#fef08a");

  const pageRefs = useRef({});
  const pagesHtmlRef = useRef({});
  const baseSnapshotRef = useRef({});
  const activePageIdRef = useRef(null);
  const savedRangeRef = useRef(null);
  const wordTimerRef = useRef(null);
  const toastTimerRef = useRef(null);
  const saveActionRef = useRef(null);

  function registerRef(pageId, element) {
    if (element) {
      pageRefs.current[pageId] = element;
    } else {
      delete pageRefs.current[pageId];
    }
  }

  function showStatus(text) {
    setError("");
    setMessage(text);
    window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setMessage(""), 3200);
  }

  function updateWordCountSoon() {
    window.clearTimeout(wordTimerRef.current);
    wordTimerRef.current = window.setTimeout(() => {
      setWordCount(countWordsInHtmlList(Object.values(pagesHtmlRef.current)));
    }, 180);
  }

  function loadPagesIntoEditor(htmlList, nextSettings, nextSnapshot, nextId, nextTitle) {
    const settings = { ...DEFAULT_SETTINGS, ...(nextSettings || {}) };
    const sourcePages = htmlList.length > 0 ? htmlList : [buildResumeHtml({}, settings.accentColor)];

    const nextPages = [];
    const htmlMap = {};
    for (const rawHtml of sourcePages) {
      const pageId = `page-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const cleanedHtml = cleanResumeHtml(rawHtml, false);
      nextPages.push({ id: pageId, initialHtml: cleanedHtml });
      htmlMap[pageId] = cleanedHtml;
    }

    pagesHtmlRef.current = htmlMap;
    baseSnapshotRef.current = nextSnapshot || {};
    activePageIdRef.current = nextPages[0].id;
    savedRangeRef.current = null;

    setActiveResumeId(nextId ?? null);
    setDocTitle(nextTitle || "My Resume");
    setDocSettings(settings);
    setSelectedFontFamily(settings.fontFamily);
    setSelectedFontSize(String(settings.fontSize));
    setPages(nextPages);
    setLoadNonce((previous) => previous + 1);
    setWordCount(countWordsInHtmlList(sourcePages));
    setIsDirty(false);
  }

  function openResumeObject(resumeItem) {
    const snapshot = resumeItem.content_snapshot || {};
    const settings = { ...DEFAULT_SETTINGS, ...(snapshot.document_settings || {}) };
    let htmlPages;
    if (Array.isArray(snapshot.document_pages) && snapshot.document_pages.length > 0) {
      htmlPages = snapshot.document_pages;
    } else {
      htmlPages = [buildResumeHtml(snapshot, settings.accentColor)];
    }
    loadPagesIntoEditor(htmlPages, settings, snapshot, resumeItem.id, resumeItem.title || "My Resume");
  }

  async function fetchProfileSnapshot() {
    const response = await api.get("/profile");
    const profile = response.data || {};

    const educations = [];
    for (const education of profile.educations || []) {
      educations.push({
        institution: education.institution || "",
        degree: education.degree || "",
        field_of_study: education.field_of_study || "",
        start_date: education.start_date || "",
        end_date: education.is_current ? "Present" : education.end_date || "",
        is_current: Boolean(education.is_current),
        gpa: education.gpa || "",
        description: education.description || "",
      });
    }

    const experiences = [];
    for (const experience of profile.experiences || []) {
      experiences.push({
        company: experience.company || "",
        job_title: experience.job_title || "",
        location: experience.location || "",
        start_date: experience.start_date || "",
        end_date: experience.is_current ? "Present" : experience.end_date || "",
        is_current: Boolean(experience.is_current),
        description: experience.description || "",
        highlights: experience.highlights || [],
      });
    }

    const projects = [];
    for (const project of profile.projects || []) {
      projects.push({
        name: project.name || "",
        role: project.role || "",
        description: project.description || "",
        tech_stack: project.tech_stack || [],
        start_date: project.start_date || "",
        end_date: project.end_date || "",
        project_url: project.project_url || "",
        repo_url: project.repo_url || "",
      });
    }

    const skills = [];
    const skillDetails = [];
    for (const skillItem of profile.skills || []) {
      const skillName = typeof skillItem === "string" ? skillItem : skillItem.name;
      if (!skillName) continue;
      skills.push(skillName);
      if (typeof skillItem === "object" && skillItem !== null) {
        skillDetails.push({
          name: skillName,
          category: skillItem.category || "",
          proficiency: skillItem.proficiency || "",
          years_experience: skillItem.years_experience,
        });
      }
    }

    const certifications = [];
    for (const certification of profile.certifications || []) {
      certifications.push({
        name: certification.name || "",
        issuer: certification.issuer || "",
        issue_date: certification.issue_date || "",
        expiry_date: certification.expiry_date || "",
        credential_url: certification.credential_url || "",
      });
    }

    return {
      full_name: profile.full_name || "",
      email: profile.email || "",
      headline: profile.headline || "",
      summary: profile.summary || "",
      phone: profile.phone || "",
      location: profile.location || "",
      linkedin_url: profile.linkedin_url || "",
      github_url: profile.github_url || "",
      portfolio_url: profile.portfolio_url || "",
      educations,
      experiences,
      projects,
      skills,
      skill_details: skillDetails,
      certifications,
    };
  }

  useEffect(() => {
    let cancelled = false;

    async function loadInitialDocument() {
      try {
        const listResponse = await api.get("/resumes");
        const list = listResponse.data || [];
        if (cancelled) return;
        setResumes(list);

        if (list.length > 0) {
          openResumeObject(list[0]);
          return;
        }

        let profileSnapshot = {};
        try {
          profileSnapshot = await fetchProfileSnapshot();
        } catch {
          profileSnapshot = {};
        }
        if (cancelled) return;
        const starterHtml = buildResumeHtml(profileSnapshot, DEFAULT_SETTINGS.accentColor);
        loadPagesIntoEditor([starterHtml], DEFAULT_SETTINGS, profileSnapshot, null, "My Resume");
      } catch (err) {
        if (!cancelled) {
          setError(getApiErrorMessage(err, "Failed to load resumes."));
          const starterHtml = buildResumeHtml({}, DEFAULT_SETTINGS.accentColor);
          loadPagesIntoEditor([starterHtml], DEFAULT_SETTINGS, {}, null, "My Resume");
        }
      } finally {
        if (!cancelled) setInitializing(false);
      }
    }

    loadInitialDocument();
    return () => {
      cancelled = true;
      window.clearTimeout(wordTimerRef.current);
      window.clearTimeout(toastTimerRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Save the current caret/selection inside a page so dropdowns and color pickers apply to it
  useEffect(() => {
    function handleSelectionChange() {
      const selection = window.getSelection();
      if (!selection || selection.rangeCount === 0) return;

      const range = selection.getRangeAt(0);
      const container = range.commonAncestorContainer;
      const nodeElement = container.nodeType === Node.ELEMENT_NODE ? container : container.parentElement;
      if (!nodeElement) return;

      const editable = nodeElement.closest?.(".resume-page-editable");
      if (!editable) return;

      savedRangeRef.current = range.cloneRange();

      for (const [pageId, pageElement] of Object.entries(pageRefs.current)) {
        if (pageElement === editable) {
          activePageIdRef.current = pageId;
          break;
        }
      }

      const nextFormats = {};
      for (const command of FORMAT_COMMANDS) {
        try {
          nextFormats[command] = document.queryCommandState(command);
        } catch {
          nextFormats[command] = false;
        }
      }
      setActiveFormats(nextFormats);

      try {
        const fontPx = parseFloat(window.getComputedStyle(nodeElement).fontSize);
        if (fontPx > 0) {
          const fontPt = Math.round(((fontPx * 72) / 96) * 2) / 2;
          let nearestSize = FONT_SIZE_OPTIONS[0];
          let smallestDiff = Math.abs(nearestSize - fontPt);
          for (const optionPt of FONT_SIZE_OPTIONS) {
            const diff = Math.abs(optionPt - fontPt);
            if (diff < smallestDiff) {
              nearestSize = optionPt;
              smallestDiff = diff;
            }
          }
          setSelectedFontSize(String(nearestSize));
        }
      } catch {
        // Ignore style inspection errors on detached nodes
      }
    }

    document.addEventListener("selectionchange", handleSelectionChange);
    return () => document.removeEventListener("selectionchange", handleSelectionChange);
  }, []);

  function restoreSelection() {
    const selection = window.getSelection();
    if (!selection) return;

    if (savedRangeRef.current) {
      try {
        selection.removeAllRanges();
        selection.addRange(savedRangeRef.current);
        return;
      } catch {
        // Fall back to focusing the active page
      }
    }

    const activeElement =
      pageRefs.current[activePageIdRef.current] || Object.values(pageRefs.current)[0];
    if (activeElement) activeElement.focus();
  }

  function markActivePageDirty() {
    const activeId = activePageIdRef.current;
    const activeElement = pageRefs.current[activeId];
    if (!activeId || !activeElement) return;
    pagesHtmlRef.current[activeId] = activeElement.innerHTML;
    setIsDirty(true);
    updateWordCountSoon();
  }

  function runCommand(command, value = null) {
    restoreSelection();
    try {
      document.execCommand("styleWithCSS", false, false);
    } catch {
      // Ignore if browser rejects styleWithCSS
    }
    document.execCommand(command, false, value);
    markActivePageDirty();
  }

  function handleFontSizeChange(sizePt) {
    const sizeText = String(sizePt);
    setSelectedFontSize(sizeText);

    const hasSavedSelection = savedRangeRef.current && !savedRangeRef.current.collapsed;
    if (!hasSavedSelection) {
      setDocSettings((previous) => ({ ...previous, fontSize: Number(sizeText) }));
      setIsDirty(true);
      return;
    }

    restoreSelection();
    const activeElement = pageRefs.current[activePageIdRef.current];
    if (!activeElement) return;

    document.execCommand("fontSize", false, "7");
    const fontTags = activeElement.querySelectorAll('font[size="7"]');
    let lastSpan = null;
    for (const fontTag of fontTags) {
      const span = document.createElement("span");
      span.style.fontSize = `${sizeText}pt`;
      for (const innerEl of fontTag.querySelectorAll("[style]")) {
        innerEl.style.fontSize = "";
        if (!innerEl.getAttribute("style")?.trim()) innerEl.removeAttribute("style");
      }
      while (fontTag.firstChild) {
        span.appendChild(fontTag.firstChild);
      }
      fontTag.replaceWith(span);
      lastSpan = span;
    }

    if (lastSpan) {
      const selection = window.getSelection();
      const nextRange = document.createRange();
      nextRange.selectNodeContents(lastSpan);
      selection.removeAllRanges();
      selection.addRange(nextRange);
      savedRangeRef.current = nextRange.cloneRange();
    }
    markActivePageDirty();
  }

  function stepFontSize(direction) {
    const currentSize = parseFloat(selectedFontSize) || docSettings.fontSize;
    let targetSize = currentSize;

    if (direction > 0) {
      targetSize = FONT_SIZE_OPTIONS[FONT_SIZE_OPTIONS.length - 1];
      for (const optionPt of FONT_SIZE_OPTIONS) {
        if (optionPt > currentSize) {
          targetSize = optionPt;
          break;
        }
      }
    } else {
      targetSize = FONT_SIZE_OPTIONS[0];
      for (let i = FONT_SIZE_OPTIONS.length - 1; i >= 0; i -= 1) {
        if (FONT_SIZE_OPTIONS[i] < currentSize) {
          targetSize = FONT_SIZE_OPTIONS[i];
          break;
        }
      }
    }

    handleFontSizeChange(targetSize);
  }

  function handleFontFamilyChange(fontLabel) {
    setSelectedFontFamily(fontLabel);

    const hasSavedSelection = savedRangeRef.current && !savedRangeRef.current.collapsed;
    if (!hasSavedSelection) {
      setDocSettings((previous) => ({ ...previous, fontFamily: fontLabel }));
      setIsDirty(true);
      return;
    }

    restoreSelection();
    const activeElement = pageRefs.current[activePageIdRef.current];
    if (!activeElement) return;

    document.execCommand("fontName", false, "__SB_FONT__");
    const fontTags = activeElement.querySelectorAll('font[face="__SB_FONT__"]');
    const cssStack = getFontCss(fontLabel);
    let lastSpan = null;
    for (const fontTag of fontTags) {
      const span = document.createElement("span");
      span.style.fontFamily = cssStack;
      for (const innerEl of fontTag.querySelectorAll("[style]")) {
        innerEl.style.fontFamily = "";
        if (!innerEl.getAttribute("style")?.trim()) innerEl.removeAttribute("style");
      }
      while (fontTag.firstChild) {
        span.appendChild(fontTag.firstChild);
      }
      fontTag.replaceWith(span);
      lastSpan = span;
    }

    if (lastSpan) {
      const selection = window.getSelection();
      const nextRange = document.createRange();
      nextRange.selectNodeContents(lastSpan);
      selection.removeAllRanges();
      selection.addRange(nextRange);
      savedRangeRef.current = nextRange.cloneRange();
    }
    markActivePageDirty();
  }

  function handleBlockStyle(styleKey) {
    if (!styleKey) return;
    restoreSelection();
    const selection = window.getSelection();
    if (!selection || selection.rangeCount === 0) return;

    const tagName = styleKey === "normal" ? "p" : styleKey;
    document.execCommand("formatBlock", false, tagName);

    const anchorNode = selection.anchorNode;
    const anchorElement =
      anchorNode?.nodeType === Node.ELEMENT_NODE ? anchorNode : anchorNode?.parentElement;
    const blockElement = anchorElement?.closest("h1, h2, h3, p");
    if (blockElement) {
      const accent = docSettings.accentColor || DEFAULT_SETTINGS.accentColor;
      if (styleKey === "h1") {
        blockElement.setAttribute(
          "style",
          "font-size: 20pt; font-weight: bold; text-align: center; margin: 0 0 2pt 0; color: #111827;"
        );
      } else if (styleKey === "h2") {
        blockElement.setAttribute(
          "style",
          `font-size: 10pt; font-weight: bold; text-transform: uppercase; letter-spacing: 0.6pt; color: ${accent}; border-bottom: 1pt solid ${accent}; padding-bottom: 2pt; margin: 10pt 0 4pt 0;`
        );
      } else if (styleKey === "h3") {
        blockElement.setAttribute(
          "style",
          "font-size: 10pt; font-weight: bold; margin: 5pt 0 1pt 0; color: #111827;"
        );
      } else {
        blockElement.setAttribute("style", "margin: 0 0 4pt 0;");
      }
    }
    markActivePageDirty();
  }

  function handleTextColor(color) {
    setTextColor(color);
    restoreSelection();
    document.execCommand("foreColor", false, color);
    markActivePageDirty();
  }

  function handleHighlight(color) {
    setHighlightColor(color);
    restoreSelection();
    try {
      document.execCommand("hiliteColor", false, color);
    } catch {
      document.execCommand("backColor", false, color);
    }
    markActivePageDirty();
  }

  function handleInsertLink() {
    restoreSelection();
    const url = window.prompt("Enter link URL (https://... or mailto:...):", "https://");
    if (!url) return;
    const trimmedUrl = url.trim();
    if (!/^(https?:\/\/|mailto:)/i.test(trimmedUrl)) {
      setError("Please enter a valid http://, https://, or mailto: URL.");
      return;
    }
    runCommand("createLink", trimmedUrl);
  }

  function handleInsertEntryRow() {
    restoreSelection();
    const entryHtml =
      buildEntryHeaderHtml(
        `<b>Position or Project Title</b> &mdash; <i>Organization</i>`,
        `Start &ndash; End`
      ) +
      `<ul style="margin: 1pt 0 4pt 0; padding-left: 16pt;"><li>Describe your achievement with a measurable outcome.</li></ul>`;
    document.execCommand("insertHTML", false, entryHtml);
    markActivePageDirty();
  }

  function handleContentChange(pageId, html) {
    pagesHtmlRef.current[pageId] = html;
    setIsDirty(true);
    updateWordCountSoon();
  }

  function handleAddPage() {
    const newPageId = `page-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const starterHtml =
      buildSectionHeadingHtml("Additional Section", docSettings.accentColor) +
      `<p style="margin: 0 0 4pt 0;">Click here to start typing on this page.</p>`;

    pagesHtmlRef.current[newPageId] = starterHtml;
    setPages((previous) => [...previous, { id: newPageId, initialHtml: starterHtml }]);
    activePageIdRef.current = newPageId;
    setIsDirty(true);
    updateWordCountSoon();

    window.setTimeout(() => {
      const pageElement = pageRefs.current[newPageId];
      if (pageElement) {
        pageElement.scrollIntoView({ behavior: "smooth", block: "start" });
        pageElement.focus();
      }
    }, 60);
  }

  function handleRemovePage(pageId, pageIndex) {
    if (pages.length <= 1) return;
    const currentHtml = pageRefs.current[pageId]?.innerHTML || pagesHtmlRef.current[pageId] || "";
    const hasText = currentHtml.replace(/<[^>]+>/g, "").trim().length > 0;
    if (hasText && !window.confirm(`Remove Page ${pageIndex + 1}?`)) {
      return;
    }

    delete pagesHtmlRef.current[pageId];
    setPages((previous) => {
      const remainingPages = previous.filter((pageItem) => pageItem.id !== pageId);
      if (activePageIdRef.current === pageId && remainingPages.length > 0) {
        activePageIdRef.current = remainingPages[0].id;
      }
      return remainingPages;
    });
    setIsDirty(true);
    updateWordCountSoon();
  }

  async function saveResume(silent = false) {
    setSaving(true);
    setError("");

    const cleanedPages = [];
    for (const pageItem of pages) {
      const domElement = pageRefs.current[pageItem.id];
      const rawHtml = domElement
        ? domElement.innerHTML
        : pagesHtmlRef.current[pageItem.id] ?? pageItem.initialHtml ?? "";
      cleanedPages.push(cleanResumeHtml(rawHtml, false));
    }

    const finalTitle = docTitle.trim() || "My Resume";
    const snapshot = {
      ...(baseSnapshotRef.current || {}),
      document_pages: cleanedPages,
      document_settings: docSettings,
    };

    try {
      let savedResume;
      if (activeResumeId) {
        const response = await api.put(`/resumes/${activeResumeId}`, {
          title: finalTitle,
          content_snapshot: snapshot,
        });
        savedResume = response.data;
      } else {
        const response = await api.post("/resumes", {
          title: finalTitle,
          template_name: "document",
          content_snapshot: snapshot,
        });
        savedResume = response.data;
        setActiveResumeId(savedResume.id);
      }

      baseSnapshotRef.current = snapshot;
      setDocTitle(savedResume.title || finalTitle);
      setIsDirty(false);

      const listResponse = await api.get("/resumes");
      setResumes(listResponse.data || []);

      if (!silent) showStatus("Resume saved.");
      return savedResume.id;
    } catch (err) {
      setError(getApiErrorMessage(err, "Could not save resume."));
      return null;
    } finally {
      setSaving(false);
    }
  }

  useEffect(() => {
    saveActionRef.current = saveResume;
  });

  useEffect(() => {
    function handleKeyDown(event) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
        event.preventDefault();
        saveActionRef.current?.(false);
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  async function handleExportPdf() {
    setExporting(true);
    setError("");
    try {
      const savedId = await saveResume(true);
      if (!savedId) return;

      const response = await api.get(`/resumes/${savedId}/export-pdf`, {
        responseType: "blob",
      });
      const pdfUrl = window.URL.createObjectURL(
        new Blob([response.data], { type: "application/pdf" })
      );
      const downloadLink = document.createElement("a");
      downloadLink.href = pdfUrl;
      downloadLink.setAttribute(
        "download",
        `${(docTitle.trim() || "resume").replace(/\s+/g, "_")}.pdf`
      );
      document.body.appendChild(downloadLink);
      downloadLink.click();
      downloadLink.remove();
      window.URL.revokeObjectURL(pdfUrl);
      showStatus("PDF exported.");
    } catch (err) {
      setError(getApiErrorMessage(err, "Could not export PDF."));
    } finally {
      setExporting(false);
    }
  }

  function handleSwitchResume(resumeIdValue) {
    if (!resumeIdValue) return;
    if (isDirty && !window.confirm("Discard unsaved changes and open another resume?")) {
      return;
    }
    for (const resumeItem of resumes) {
      if (String(resumeItem.id) === String(resumeIdValue)) {
        openResumeObject(resumeItem);
        showStatus(`Opened "${resumeItem.title}".`);
        return;
      }
    }
  }

  function handleNewBlank() {
    if (isDirty && !window.confirm("Discard unsaved changes and start a new blank resume?")) {
      return;
    }
    const starterHtml = buildResumeHtml({}, docSettings.accentColor);
    loadPagesIntoEditor([starterHtml], docSettings, {}, null, "Untitled Resume");
    showStatus("Started a new blank resume.");
  }

  async function handleImportFromProfile() {
    if (
      isDirty &&
      !window.confirm("Replace the current page content with data imported from your Profile?")
    ) {
      return;
    }
    try {
      const profileSnapshot = await fetchProfileSnapshot();
      const importedHtml = cleanResumeHtml(
        buildResumeHtml(profileSnapshot, docSettings.accentColor),
        false
      );
      const pageId = `page-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

      pagesHtmlRef.current = { [pageId]: importedHtml };
      baseSnapshotRef.current = {
        ...profileSnapshot,
        document_settings: docSettings,
      };
      activePageIdRef.current = pageId;
      setPages([{ id: pageId, initialHtml: importedHtml }]);
      setLoadNonce((previous) => previous + 1);
      setWordCount(countWordsInHtmlList([importedHtml]));
      setIsDirty(true);
      showStatus("Imported details from your Profile. Review and click Save.");
    } catch (err) {
      setError(getApiErrorMessage(err, "Could not import profile data."));
    }
  }

  async function handleDeleteCurrent() {
    if (!activeResumeId) return;
    if (!window.confirm(`Delete "${docTitle}" permanently?`)) return;
    try {
      await api.delete(`/resumes/${activeResumeId}`);
      const listResponse = await api.get("/resumes");
      const list = listResponse.data || [];
      setResumes(list);

      if (list.length > 0) {
        openResumeObject(list[0]);
      } else {
        const starterHtml = buildResumeHtml({}, DEFAULT_SETTINGS.accentColor);
        loadPagesIntoEditor([starterHtml], DEFAULT_SETTINGS, {}, null, "My Resume");
      }
      showStatus("Resume deleted.");
    } catch (err) {
      setError(getApiErrorMessage(err, "Could not delete resume."));
    }
  }

  let statusText = `${wordCount} words`;
  if (saving) {
    statusText = "Saving...";
  } else if (isDirty) {
    statusText = "Unsaved changes";
  }

  const pageCountLabel = pages.length === 1 ? "page" : "pages";

  if (initializing) {
    return (
      <div className="resume-studio-loading">
        <p>Loading your resume document...</p>
      </div>
    );
  }

  return (
    <div className="resume-studio">
      <div className="resume-editor-topbar">
        <div className="resume-topbar-left">
          <input
            type="text"
            className="resume-title-input"
            value={docTitle}
            onChange={(event) => {
              setDocTitle(event.target.value);
              setIsDirty(true);
            }}
            aria-label="Resume document title"
            placeholder="Resume Title"
          />

          <select
            className="resume-compact-select"
            value={activeResumeId || ""}
            onChange={(event) => handleSwitchResume(event.target.value)}
            aria-label="Open saved resume"
            title="Switch saved resume"
          >
            <option value="" disabled>
              {activeResumeId ? "Switch resume..." : "Unsaved Draft"}
            </option>
            {resumes.map((resumeItem) => (
              <option key={resumeItem.id} value={resumeItem.id}>
                {resumeItem.title}
              </option>
            ))}
          </select>

          <button
            type="button"
            className="resume-bar-btn"
            onClick={handleImportFromProfile}
            title="Import latest details from your Candidate Profile"
          >
            Import Profile
          </button>

          <button
            type="button"
            className="resume-bar-btn"
            onClick={handleNewBlank}
            title="Start a new single-page resume"
          >
            + New
          </button>

          {activeResumeId && (
            <button
              type="button"
              className="resume-bar-btn resume-bar-btn-danger"
              onClick={handleDeleteCurrent}
              title="Delete current resume"
            >
              Delete
            </button>
          )}
        </div>

        <div className="resume-topbar-right">
          <span className="resume-save-status">{statusText}</span>

          <button
            type="button"
            className="resume-bar-btn"
            onClick={() => saveResume(false)}
            disabled={saving}
            title="Save resume (Ctrl+S)"
          >
            Save
          </button>

          <button
            type="button"
            className="resume-bar-btn"
            onClick={() => window.print()}
            title="Print or Save PDF via browser"
          >
            Print
          </button>

          <button
            type="button"
            className="resume-export-btn"
            onClick={handleExportPdf}
            disabled={exporting || saving}
            title="Save and download as PDF"
          >
            {exporting ? "Exporting..." : "Export PDF"}
          </button>
        </div>
      </div>

      {message && <div className="status-msg resume-toast">{message}</div>}
      {error && <div className="error-msg resume-toast">{error}</div>}

      <div className="resume-toolbar" role="toolbar" aria-label="Resume formatting toolbar">
        <div className="tb-group">
          <button
            type="button"
            className="tb-btn"
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => runCommand("undo")}
            title="Undo (Ctrl+Z)"
            aria-label="Undo"
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M9 14L4 9l5-5" />
              <path d="M20 20v-7a4 4 0 0 0-4-4H4" />
            </svg>
          </button>
          <button
            type="button"
            className="tb-btn"
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => runCommand("redo")}
            title="Redo (Ctrl+Y)"
            aria-label="Redo"
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M15 14l5-5-5-5" />
              <path d="M4 20v-7a4 4 0 0 1 4-4h12" />
            </svg>
          </button>
        </div>

        <span className="tb-sep" />

        <div className="tb-group">
          <select
            className="tb-select"
            defaultValue=""
            onChange={(event) => {
              handleBlockStyle(event.target.value);
              event.target.value = "";
            }}
            aria-label="Text style"
            title="Heading / Paragraph style"
          >
            <option value="">Style</option>
            <option value="normal">Normal Text</option>
            <option value="h1">Name / Title (H1)</option>
            <option value="h2">Section Heading (H2)</option>
            <option value="h3">Subheading (H3)</option>
          </select>

          <select
            className="tb-select tb-select-font"
            value={selectedFontFamily}
            onChange={(event) => handleFontFamilyChange(event.target.value)}
            aria-label="Font family"
            title="Font family (select text or change document default)"
          >
            {FONT_OPTIONS.map((fontOption) => (
              <option key={fontOption.label} value={fontOption.label}>
                {fontOption.label}
              </option>
            ))}
          </select>

          <div className="tb-size-stepper">
            <button
              type="button"
              className="tb-btn tb-btn-sm"
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => stepFontSize(-1)}
              title="Decrease font size"
              aria-label="Decrease font size"
            >
              −
            </button>
            <select
              className="tb-select tb-select-size"
              value={selectedFontSize}
              onChange={(event) => handleFontSizeChange(event.target.value)}
              aria-label="Font size (pt)"
              title="Font size (pt)"
            >
              {FONT_SIZE_OPTIONS.map((fontSizePt) => (
                <option key={fontSizePt} value={String(fontSizePt)}>
                  {fontSizePt}
                </option>
              ))}
            </select>
            <button
              type="button"
              className="tb-btn tb-btn-sm"
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => stepFontSize(1)}
              title="Increase font size"
              aria-label="Increase font size"
            >
              +
            </button>
          </div>
        </div>

        <span className="tb-sep" />

        <div className="tb-group">
          <button
            type="button"
            className={`tb-btn tb-btn-text ${activeFormats.bold ? "tb-btn-active" : ""}`}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => runCommand("bold")}
            title="Bold (Ctrl+B)"
            aria-label="Bold"
            aria-pressed={activeFormats.bold}
          >
            <strong>B</strong>
          </button>
          <button
            type="button"
            className={`tb-btn tb-btn-text ${activeFormats.italic ? "tb-btn-active" : ""}`}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => runCommand("italic")}
            title="Italic (Ctrl+I)"
            aria-label="Italic"
            aria-pressed={activeFormats.italic}
          >
            <em>I</em>
          </button>
          <button
            type="button"
            className={`tb-btn tb-btn-text ${activeFormats.underline ? "tb-btn-active" : ""}`}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => runCommand("underline")}
            title="Underline (Ctrl+U)"
            aria-label="Underline"
            aria-pressed={activeFormats.underline}
          >
            <span style={{ textDecoration: "underline" }}>U</span>
          </button>
          <button
            type="button"
            className={`tb-btn tb-btn-text ${activeFormats.strikeThrough ? "tb-btn-active" : ""}`}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => runCommand("strikeThrough")}
            title="Strikethrough"
            aria-label="Strikethrough"
            aria-pressed={activeFormats.strikeThrough}
          >
            <span style={{ textDecoration: "line-through" }}>S</span>
          </button>

          <label className="tb-color-picker" title="Text color">
            <span className="tb-color-label">
              A
              <span className="tb-color-bar" style={{ backgroundColor: textColor }} />
            </span>
            <input
              type="color"
              value={textColor}
              onChange={(event) => handleTextColor(event.target.value)}
              aria-label="Text color"
            />
          </label>

          <label className="tb-color-picker" title="Highlight color">
            <span className="tb-color-label">
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M9 11l-6 6v3h9l3-3" />
                <path d="M22 12l-4.6 4.6a2 2 0 0 1-2.8 0l-5.2-5.2a2 2 0 0 1 0-2.8L14 4" />
              </svg>
              <span className="tb-color-bar" style={{ backgroundColor: highlightColor }} />
            </span>
            <select
              className="tb-color-overlay-select"
              value={highlightColor}
              onChange={(event) => handleHighlight(event.target.value)}
              aria-label="Highlight color"
            >
              {HIGHLIGHT_SWATCHES.map((swatch) => (
                <option key={swatch.label} value={swatch.value}>
                  {swatch.label}
                </option>
              ))}
            </select>
          </label>

          <button
            type="button"
            className="tb-btn tb-btn-text"
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => runCommand("removeFormat")}
            title="Clear formatting"
            aria-label="Clear formatting"
          >
            T<span className="tb-clear-x">×</span>
          </button>
        </div>

        <span className="tb-sep" />

        <div className="tb-group">
          <button
            type="button"
            className={`tb-btn ${activeFormats.justifyLeft ? "tb-btn-active" : ""}`}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => runCommand("justifyLeft")}
            title="Align Left"
            aria-label="Align Left"
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              <line x1="3" y1="6" x2="21" y2="6" />
              <line x1="3" y1="12" x2="15" y2="12" />
              <line x1="3" y1="18" x2="18" y2="18" />
            </svg>
          </button>
          <button
            type="button"
            className={`tb-btn ${activeFormats.justifyCenter ? "tb-btn-active" : ""}`}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => runCommand("justifyCenter")}
            title="Align Center"
            aria-label="Align Center"
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              <line x1="3" y1="6" x2="21" y2="6" />
              <line x1="6" y1="12" x2="18" y2="12" />
              <line x1="4" y1="18" x2="20" y2="18" />
            </svg>
          </button>
          <button
            type="button"
            className={`tb-btn ${activeFormats.justifyRight ? "tb-btn-active" : ""}`}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => runCommand("justifyRight")}
            title="Align Right"
            aria-label="Align Right"
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              <line x1="3" y1="6" x2="21" y2="6" />
              <line x1="9" y1="12" x2="21" y2="12" />
              <line x1="6" y1="18" x2="21" y2="18" />
            </svg>
          </button>
          <button
            type="button"
            className={`tb-btn ${activeFormats.justifyFull ? "tb-btn-active" : ""}`}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => runCommand("justifyFull")}
            title="Justify"
            aria-label="Justify"
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              <line x1="3" y1="6" x2="21" y2="6" />
              <line x1="3" y1="12" x2="21" y2="12" />
              <line x1="3" y1="18" x2="21" y2="18" />
            </svg>
          </button>
        </div>

        <span className="tb-sep" />

        <div className="tb-group">
          <button
            type="button"
            className={`tb-btn ${activeFormats.insertUnorderedList ? "tb-btn-active" : ""}`}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => runCommand("insertUnorderedList")}
            title="Bullet List"
            aria-label="Bullet List"
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              <line x1="9" y1="6" x2="20" y2="6" />
              <line x1="9" y1="12" x2="20" y2="12" />
              <line x1="9" y1="18" x2="20" y2="18" />
              <circle cx="4.5" cy="6" r="1.2" fill="currentColor" />
              <circle cx="4.5" cy="12" r="1.2" fill="currentColor" />
              <circle cx="4.5" cy="18" r="1.2" fill="currentColor" />
            </svg>
          </button>
          <button
            type="button"
            className={`tb-btn ${activeFormats.insertOrderedList ? "tb-btn-active" : ""}`}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => runCommand("insertOrderedList")}
            title="Numbered List"
            aria-label="Numbered List"
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              <line x1="10" y1="6" x2="20" y2="6" />
              <line x1="10" y1="12" x2="20" y2="12" />
              <line x1="10" y1="18" x2="20" y2="18" />
              <text x="3" y="8" fontSize="6" fill="currentColor" stroke="none">1</text>
              <text x="3" y="14" fontSize="6" fill="currentColor" stroke="none">2</text>
              <text x="3" y="20" fontSize="6" fill="currentColor" stroke="none">3</text>
            </svg>
          </button>
          <button
            type="button"
            className="tb-btn"
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => runCommand("outdent")}
            title="Decrease Indent"
            aria-label="Decrease Indent"
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              <line x1="3" y1="6" x2="21" y2="6" />
              <line x1="11" y1="12" x2="21" y2="12" />
              <line x1="3" y1="18" x2="21" y2="18" />
              <polyline points="7 9 3 12 7 15" />
            </svg>
          </button>
          <button
            type="button"
            className="tb-btn"
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => runCommand("indent")}
            title="Increase Indent"
            aria-label="Increase Indent"
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              <line x1="3" y1="6" x2="21" y2="6" />
              <line x1="11" y1="12" x2="21" y2="12" />
              <line x1="3" y1="18" x2="21" y2="18" />
              <polyline points="3 9 7 12 3 15" />
            </svg>
          </button>
        </div>

        <span className="tb-sep" />

        <div className="tb-group">
          <button
            type="button"
            className="tb-btn tb-btn-chip"
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => runCommand("insertHorizontalRule")}
            title="Insert horizontal divider line"
          >
            ─ Line
          </button>
          <button
            type="button"
            className="tb-btn tb-btn-chip"
            onMouseDown={(event) => event.preventDefault()}
            onClick={handleInsertEntryRow}
            title="Insert role/date row with bullet"
          >
            + Entry
          </button>
          <button
            type="button"
            className="tb-btn tb-btn-chip"
            onMouseDown={(event) => event.preventDefault()}
            onClick={handleInsertLink}
            title="Insert hyperlink"
          >
            Link
          </button>
        </div>

        <span className="tb-sep" />

        <div className="tb-group">
          <select
            className="tb-select tb-select-compact"
            value={String(docSettings.lineHeight)}
            onChange={(event) => {
              setDocSettings((previous) => ({ ...previous, lineHeight: Number(event.target.value) }));
              setIsDirty(true);
            }}
            aria-label="Line spacing"
            title="Line spacing"
          >
            {LINE_SPACING_OPTIONS.map((option) => (
              <option key={option.label} value={String(option.value)}>
                Spacing {option.label}
              </option>
            ))}
          </select>

          <select
            className="tb-select tb-select-compact"
            value={docSettings.pageSize}
            onChange={(event) => {
              setDocSettings((previous) => ({ ...previous, pageSize: event.target.value }));
              setIsDirty(true);
            }}
            aria-label="Page size"
            title="Page size"
          >
            {Object.entries(PAGE_SIZES).map(([key, info]) => (
              <option key={key} value={key}>
                {info.label}
              </option>
            ))}
          </select>

          <select
            className="tb-select tb-select-compact"
            value={docSettings.marginPreset}
            onChange={(event) => {
              setDocSettings((previous) => ({ ...previous, marginPreset: event.target.value }));
              setIsDirty(true);
            }}
            aria-label="Page margins"
            title="Page margins"
          >
            {Object.entries(MARGIN_PRESETS).map(([key, info]) => (
              <option key={key} value={key}>
                Margins: {info.label}
              </option>
            ))}
          </select>

          <div className="tb-swatches" title="Quick text colors">
            {TEXT_COLOR_SWATCHES.map((swatchColor) => (
              <button
                key={swatchColor}
                type="button"
                className="tb-swatch"
                style={{ backgroundColor: swatchColor }}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => handleTextColor(swatchColor)}
                aria-label={`Text color ${swatchColor}`}
              />
            ))}
          </div>

          <button
            type="button"
            className="tb-btn tb-btn-chip tb-btn-accent"
            onClick={handleAddPage}
            title="Add a new resume page"
          >
            + Add Page
          </button>
        </div>
      </div>

      <div className="resume-canvas">
        {pages.map((page, index) => (
          <ResumePage
            key={page.id}
            page={page}
            pageIndex={index}
            totalPages={pages.length}
            loadNonce={loadNonce}
            settings={docSettings}
            onContentChange={handleContentChange}
            onFocusPage={(pageId) => {
              activePageIdRef.current = pageId;
            }}
            onRemovePage={handleRemovePage}
            registerRef={registerRef}
          />
        ))}

        <div className="resume-add-page-footer">
          <button
            type="button"
            className="resume-add-page-btn"
            onClick={handleAddPage}
          >
            + Add Page ({pages.length} {pageCountLabel})
          </button>
        </div>
      </div>
    </div>
  );
}

export default ResumeBuilder;
