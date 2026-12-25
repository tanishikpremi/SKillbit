import { useState } from "react";
import api, { API_BASE_URL, getApiErrorMessage } from "./api";

function Register({ onSwitch }) {
  const [step, setStep] = useState("form"); // "form" | "otp" | "done"
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [otp, setOtp] = useState("");
  const [emailMode, setEmailMode] = useState("smtp");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleSendOtp(e) {
    e.preventDefault();
    setError("");
    setMessage("");

    const trimmedName = fullName.trim();
    const trimmedEmail = email.trim();
    if (!trimmedName) {
      setError("Full name is required.");
      return;
    }

    setLoading(true);

    try {
      const res = await api.post("/auth/register", {
        full_name: trimmedName,
        email: trimmedEmail,
        password,
      });
      setEmailMode(res.data.email_mode || "smtp");
      setMessage(res.data.message);
      setStep("otp");
    } catch (err) {
      setError(getApiErrorMessage(err, "Could not send OTP. Please try again."));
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
        email: email.trim(),
        otp: otp.trim(),
      });
      setMessage(res.data.message);
      setStep("done");
    } catch (err) {
      setError(getApiErrorMessage(err, "OTP verification failed."));
    } finally {
      setLoading(false);
    }
  }

  async function handleResendOtp() {
    setError("");
    setMessage("");
    setLoading(true);

    try {
      const res = await api.post("/auth/resend-otp", { email: email.trim() });
      setEmailMode(res.data.email_mode || emailMode);
      setMessage(res.data.message);
    } catch (err) {
      setError(getApiErrorMessage(err, "Could not resend OTP."));
    } finally {
      setLoading(false);
    }
  }

  if (step === "done") {
    return (
      <div className="auth-container">
        <div className="auth-card">
          <h2>Account Created</h2>
          <p className="status-msg">{message}</p>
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
          <p>
            {emailMode === "console"
              ? `Enter the 6-digit OTP printed in the backend console for ${email.trim()}`
              : `Enter the 6-digit OTP sent to ${email.trim()}`}
          </p>

          {error && <p className="auth-error">{error}</p>}
          {message && <p className="status-msg">{message}</p>}

          <input
            type="text"
            inputMode="numeric"
            autoComplete="one-time-code"
            placeholder="6-digit OTP"
            value={otp}
            onChange={(e) =>
              setOtp(e.target.value.replace(/\D/g, "").slice(0, 6))
            }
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
            <span
              onClick={() => {
                setError("");
                setMessage("");
                setStep("form");
              }}
            >
              Go back
            </span>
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

        <div className="auth-divider">
          <span>or</span>
        </div>

        <button
          type="button"
          className="auth-google-btn"
          disabled={loading}
          onClick={() => {
            window.location.href = `${API_BASE_URL}/auth/google`;
          }}
        >
          <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
            <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
            <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
            <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l3.66-2.84z" />
            <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
          </svg>
          <span>Continue with Google</span>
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
