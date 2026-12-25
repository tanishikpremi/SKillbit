
import { useState } from "react";
import api from "./api";

function Login({ onSwitch, onForgotPassword, onLoginSuccess }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const [needsVerification, setNeedsVerification] = useState(false);
  const [loading, setLoading] = useState(false);

  async function handleLogin(e) {
    e.preventDefault();
    setError("");
    setInfo("");
    setNeedsVerification(false);
    setLoading(true);

    try {
      const res = await api.post("/auth/login", { email, password });
      localStorage.setItem("token", res.data.access_token);
      if (onLoginSuccess) {
        onLoginSuccess();
      }
    } catch (err) {
      const status = err.response?.status;
      const detail = err.response?.data?.detail;
      if (status === 403) {
        setNeedsVerification(true);
      }
      setError(
        typeof detail === "string"
          ? detail
          : "Login failed. Please check your credentials."
      );
    } finally {
      setLoading(false);
    }
  }

  async function handleResendVerification() {
    setError("");
    setInfo("");
    try {
      const res = await api.post("/auth/resend-verification", { email });
      setInfo(res.data.message);
    } catch {
      setError("Could not resend verification email. Please try again.");
    }
  }

  return (
    <div className="auth-container">
      <form className="auth-card" onSubmit={handleLogin}>
        <h2>Welcome Back</h2>
        <p>Login to your account</p>

        {error && <p className="auth-error">{error}</p>}
        {info && <p>{info}</p>}

        <input
          type="email"
          placeholder="Email address"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          required
        />

        <input
          type="password"
          placeholder="Password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          required
        />

        <button type="submit" disabled={loading}>
          {loading ? "Logging in..." : "Login"}
        </button>

        {needsVerification && (
          <button type="button" onClick={handleResendVerification}>
            Resend Verification Email
          </button>
        )}

        <p>
          <span onClick={onForgotPassword}>Forgot password?</span>
        </p>

        <p>
          Don't have an account?{" "}
          <span onClick={onSwitch}>Register</span>
        </p>
      </form>
    </div>
  );
}

export default Login;

