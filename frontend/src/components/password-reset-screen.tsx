"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";

type PasswordResetScreenProps = {
  mode: "request" | "confirm";
  uid?: string;
  token?: string;
};

export default function PasswordResetScreen({ mode, uid = "", token = "" }: PasswordResetScreenProps) {
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [complete, setComplete] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;
    setMessage("");
    setError("");
    setSubmitting(true);
    const form = new FormData(event.currentTarget);
    try {
      const csrfResponse = await fetch("/api/backend-proxy/api/csrf", { credentials: "same-origin" });
      if (!csrfResponse.ok) throw new Error("The account service is unavailable. Please try again.");
      const csrf = await csrfResponse.json().catch(() => null);
      if (!csrf?.csrfToken) throw new Error("We couldn’t prepare a secure account request. Refresh the page and try again.");
      const endpoint = mode === "request" ? "request" : "confirm";
      const payload = mode === "request"
        ? { email: form.get("email") }
        : { uid, token, password: form.get("password") };
      const response = await fetch(`/api/backend-proxy/api/customer/password-reset/${endpoint}`, {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json", "X-CSRFToken": csrf.csrfToken },
        body: JSON.stringify(payload),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error ?? "Unable to continue. Please try again.");
      setMessage(result.message ?? "If an account with that email exists, we’ll send a password-reset link shortly.");
      if (mode === "confirm") setComplete(true);
    } catch (submitError) {
      setError(submitError instanceof TypeError
        ? "We couldn’t reach the account service. Check your connection and try again."
        : submitError instanceof Error ? submitError.message : "We couldn’t reach the account service. Check your connection and try again.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="auth-page">
      <Link className="brand" href="/" aria-label="Rove home"><span className="brand-mark">r</span><span>rove<span className="brand-period">.</span></span></Link>
      <section className="auth-card">
        <p className="eyebrow"><span className="eyebrow-line" /> ACCOUNT RECOVERY</p>
        <h1>{mode === "request" ? <>Find your way <em>back.</em></> : <>A fresh <em>start.</em></>}</h1>
        <p className="auth-intro">{mode === "request" ? "Enter the email address on your customer account. We’ll send a secure link if an account matches." : "Choose a new password for your Rove customer account. The link can be used once and expires after one hour."}</p>
        {!complete ? <form className="auth-form" onSubmit={submit}>
          {mode === "request" ? <label>Email address<input name="email" type="email" autoComplete="email" required maxLength={150} placeholder="you@example.com" /></label> : <label>New password<input name="password" type="password" autoComplete="new-password" required minLength={8} maxLength={128} placeholder="Create a new password" /><span className="auth-field-hint">Use a unique password with at least 8 characters.</span></label>}
          <button className="button button-dark" type="submit" disabled={submitting}>{submitting ? "Please wait…" : mode === "request" ? "Send reset link" : "Update password"}</button>
        </form> : null}
        {message ? <p className="auth-message" role="status">{message}</p> : null}
        {error ? <p className="auth-reset-error" role="alert">{error}</p> : null}
        {error && mode === "confirm" ? <p className="auth-recovery-guidance">If the reset link has expired, <Link href="/customer/password-reset">request a fresh link</Link>.</p> : null}
        <p className="auth-switch"><Link href="/customer/login">Back to customer log in</Link></p>
      </section>
      <p className="auth-footnote">A calmer way to find your next drive.</p>
    </main>
  );
}
