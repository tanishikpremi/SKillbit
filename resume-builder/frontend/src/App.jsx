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
import api from "./api";
import "./App.css";

function getInitialRoute() {
  const path = window.location.pathname;
  const params = new URLSearchParams(window.location.search);
  const token = params.get("token") || "";

  if (path === "/verify-email") {
    return { page: "verify-email", token };
  }
  if (path === "/reset-password") {
    return { page: "reset-password", token };
  }
  return { page: "login", token: "" };
}

function App() {
  const initialRoute = getInitialRoute();
  const [page, setPage] = useState(initialRoute.page);
  const [urlToken, setUrlToken] = useState(initialRoute.token);
  const [user, setUser] = useState(null);
  const [activeTab, setActiveTab] = useState("skill-gap");
  const [checkingAuth, setCheckingAuth] = useState(
    initialRoute.page !== "verify-email" &&
      initialRoute.page !== "reset-password"
  );

  function goToLogin() {
    window.history.replaceState({}, "", "/");
    setUrlToken("");
    setPage("login");
  }

  async function fetchCurrentUser() {
    const token = localStorage.getItem("token");
    if (!token) {
      setUser(null);
      setCheckingAuth(false);
      return;
    }

    try {
      const res = await api.get("/auth/me");
      setUser(res.data);
    } catch {
      localStorage.removeItem("token");
      setUser(null);
    } finally {
      setCheckingAuth(false);
    }
  }

  useEffect(() => {
    if (page === "verify-email" || page === "reset-password") {
      return;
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

        <main className="page-container">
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
      onSwitch={() => setPage("register")}
      onForgotPassword={() => setPage("forgot-password")}
      onLoginSuccess={fetchCurrentUser}
    />
  );
}

export default App;
