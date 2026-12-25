import { useState } from "react";
import api from "./api";

function Register({ onSwitch }) {
  const [step, setStep] = useState("form"); // "form" | "otp" | "done"
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [otp, setOtp] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleSendOtp(e) {
    e.preventDefault();
    setError("");
    setMessage("");
    setLoading(true);

    try {
      const res = await api.post("/auth/register", {
        full_name: fullName,
        email,
        password,
      });
      setMessage(res.data.message);
      setStep("otp");
    } catch (err) {
      const detail = err.response?.data?.detail;
      setError(
        typeof detail === "string"
          ? detail
          : "Could not send OTP. Please try again."
      );
    } finally {
      setLoading(false);
    }
  }

  async function handleVerifyOtp(e) {
    e.preventDefault();
    setError("");
    setMessage("");
    setLoading(true);

    try {
      const res = await api.post("/auth/verify-registration-otp", {
        email,
        otp,
      });
      setMessage(res.data.message);
      setStep("done");
    } catch (err) {
      const detail = err.response?.data?.detail;
      setError(
        typeof detail === "string" ? detail : "OTP verification failed."
      );
    } finally {
      setLoading(false);
    }
  }

  async function handleResendOtp() {
    setError("");
    setMessage("");
    setLoading(true);

    try {
      const res = await api.post("/auth/resend-otp", { email });
      setMessage(res.data.message);
    } catch (err) {
      const detail = err.response?.data?.detail;
      setError(
        typeof detail === "string" ? detail : "Could not resend OTP."
      );
    } finally {
      setLoading(false);
    }
  }

  if (step === "done") {
    return (
      <div className="auth-container">
        <div className="auth-card">
          <h2>Account Created</h2>
          <p>{message}</p>
          <button onClick={onSwitch}>Go to Login</button>
        </div>
      </div>
    );
  }

  if (step === "otp") {
    return (
      <div className="auth-container">
        <form className="auth-card" onSubmit={handleVerifyOtp}>
          <h2>Verify Your Email</h2>
          <p>Enter the 6-digit OTP sent to {email}</p>

          {error && <p className="auth-error">{error}</p>}
          {message && <p>{message}</p>}

          <input
            type="text"
            placeholder="6-digit OTP"
            value={otp}
            onChange={(e) => setOtp(e.target.value)}
            maxLength={6}
            required
          />

          <button type="submit" disabled={loading}>
            {loading ? "Verifying..." : "Verify & Create Account"}
          </button>

          <button type="button" onClick={handleResendOtp} disabled={loading}>
            Resend OTP
          </button>

          <p>
            Wrong email?{" "}
            <span onClick={() => setStep("form")}>Go back</span>
          </p>
        </form>
      </div>
    );
  }

  return (
    <div className="auth-container">
      <form className="auth-card" onSubmit={handleSendOtp}>
        <h2>Create Account</h2>
        <p>We'll send a 6-digit OTP to verify your email</p>

        {error && <p className="auth-error">{error}</p>}

        <input
          type="text"
          placeholder="Full name"
          value={fullName}
          onChange={(e) => setFullName(e.target.value)}
          required
        />

        <input
          type="email"
          placeholder="Email address"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          required
        />

        <input
          type="password"
          placeholder="Password (min 8 characters)"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          minLength={8}
          required
        />

        <button type="submit" disabled={loading}>
          {loading ? "Sending OTP..." : "Send OTP"}
        </button>

        <p>
          Already have an account?{" "}
          <span onClick={onSwitch}>Login</span>
        </p>
      </form>
    </div>
  );
}

export default Register;
