import { useEffect, useRef, useState } from "react";
import api from "./api";

function VerifyEmail({ token, onBackToLogin }) {
  const [status, setStatus] = useState("verifying"); // "verifying" | "success" | "error"
  const [message, setMessage] = useState("Verifying your email...");
  const hasRun = useRef(false);

  useEffect(() => {
    // Prevent React StrictMode from calling this endpoint twice in dev
    if (hasRun.current) return;
    hasRun.current = true;

    async function verify() {
      if (!token) {
        setStatus("error");
        setMessage("Verification token is missing.");
        return;
      }

      try {
        const res = await api.get("/auth/verify-email", { params: { token } });
        setStatus("success");
        setMessage(res.data.message);
      } catch (err) {
        const detail = err.response?.data?.detail;
        setStatus("error");
        setMessage(
          typeof detail === "string" ? detail : "Email verification failed."
        );
      }
    }

    verify();
  }, [token]);

  return (
    <div className="auth-container">
      <div className="auth-card">
        <h2>
          {status === "verifying" && "Verifying Email"}
          {status === "success" && "Email Verified"}
          {status === "error" && "Verification Failed"}
        </h2>
        <p className={status === "error" ? "auth-error" : ""}>{message}</p>
        {status !== "verifying" && (
          <button onClick={onBackToLogin}>Go to Login</button>
        )}
      </div>
    </div>
  );
}

export default VerifyEmail;
