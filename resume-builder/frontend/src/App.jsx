import { useEffect, useState } from "react";
import Login from "./Login";
import Register from "./Register";
import ForgotPassword from "./ForgotPassword";
import ResetPassword from "./ResetPassword";
import VerifyEmail from "./VerifyEmail";
import Profile from "./Profile";
import ResumeBuilder from "./ResumeBuilder";
import SkillGap from "./SkillGap";
import { Button } from "./components";
import api, { getApiErrorMessage } from "./api";
import "./App.css";

function getInitialRoute() {
  const path = window.location.pathname;
  const params = new URLSearchParams(window.location.search);
  const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ""));
  const token = params.get("token") || "";
  const googleToken = hashParams.get("google_token") || "";
  const googleError = params.get("google_error") || "";

  if (path === "/verify-email") {
    return { page: "verify-email", token, googleToken: "", googleError: "" };
  }
  if (path === "/reset-password") {
    return { page: "reset-password", token, googleToken: "", googleError: "" };
  }
  return { page: "login", token: "", googleToken, googleError };
}

function App() {
  const initialRoute = getInitialRoute();
  const [page, setPage] = useState(initialRoute.page);
  const [urlToken, setUrlToken] = useState(initialRoute.token);
  const [loginError, setLoginError] = useState(initialRoute.googleError);
  const [user, setUser] = useState(null);
  const [activeTab, setActiveTab] = useState("skill-gap");
  const [checkingAuth, setCheckingAuth] = useState(
    initialRoute.page !== "verify-email" &&
      initialRoute.page !== "reset-password"
  );

  function goToLogin() {
    window.history.replaceState({}, "", "/");
    setUrlToken("");
    setLoginError("");
    setPage("login");
  }

  async function fetchCurrentUser() {
    const token = localStorage.getItem("token");
    if (!token) {
      setUser(null);
      setCheckingAuth(false);
      return { ok: false, error: "Authentication token is missing." };
    }

    try {
      const res = await api.get("/auth/me");
      setUser(res.data);
      return { ok: true };
    } catch (err) {
      localStorage.removeItem("token");
      setUser(null);
      return {
        ok: false,
        error: getApiErrorMessage(err, "Could not load your account."),
      };
    } finally {
      setCheckingAuth(false);
    }
  }

  useEffect(() => {
    if (page === "verify-email" || page === "reset-password") {
      return;
    }
    if (initialRoute.googleToken) {
      localStorage.setItem("token", initialRoute.googleToken);
      window.history.replaceState({}, "", "/");
    } else if (initialRoute.googleError) {
      window.history.replaceState({}, "", "/");
    }
    fetchCurrentUser();
  }, []);

  function handleLogout() {
    localStorage.removeItem("token");
    setUser(null);
    goToLogin();
  }

  if (page === "verify-email") {
    return <VerifyEmail token={urlToken} onBackToLogin={goToLogin} />;
  }

  if (page === "reset-password") {
    return <ResetPassword token={urlToken} onBackToLogin={goToLogin} />;
  }

  if (checkingAuth) {
    return (
      <div className="auth-container">
        <div className="auth-card">
          <p>Checking session...</p>
        </div>
      </div>
    );
  }

  if (user) {
    return (
      <div className="app-shell">
        <nav className="navbar">
          <div className="nav-brand">
            <span className="brand-dot" />
            <span>SkillBit</span>
          </div>

          <div className="nav-tabs">
            <button
              type="button"
              className={`nav-tab ${activeTab === "profile" ? "nav-tab-active" : ""}`}
              onClick={() => setActiveTab("profile")}
            >
              Profile
            </button>
            <button
              type="button"
              className={`nav-tab ${activeTab === "resume" ? "nav-tab-active" : ""}`}
              onClick={() => setActiveTab("resume")}
            >
              Resume Builder
            </button>
            <button
              type="button"
              className={`nav-tab ${activeTab === "skill-gap" ? "nav-tab-active" : ""}`}
              onClick={() => setActiveTab("skill-gap")}
            >
              Skill Gap
            </button>
          </div>

          <div className="nav-user">
            <span>{user.full_name || user.email}</span>
            <Button variant="secondary" size="sm" onClick={handleLogout}>
              Logout
            </Button>
          </div>
        </nav>

        <main className={`page-container ${activeTab === "resume" ? "page-container-wide" : ""}`}>
          {activeTab === "profile" && <Profile />}
          {activeTab === "resume" && <ResumeBuilder />}
          {activeTab === "skill-gap" && <SkillGap />}
        </main>
      </div>
    );
  }

  if (page === "forgot-password") {
    return <ForgotPassword onBackToLogin={goToLogin} />;
  }

  if (page === "register") {
    return <Register onSwitch={goToLogin} />;
  }

  return (
    <Login
      onSwitch={() => {
        setLoginError("");
        setPage("register");
      }}
      onForgotPassword={() => {
        setLoginError("");
        setPage("forgot-password");
      }}
      onLoginSuccess={fetchCurrentUser}
      initialError={loginError}
    />
  );
}

export default App;
