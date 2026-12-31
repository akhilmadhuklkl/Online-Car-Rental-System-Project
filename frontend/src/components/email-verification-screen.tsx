"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";

type EmailVerificationScreenProps = {
  mode: "resend" | "confirm";
  uid?: string;
  token?: string;
};

export default function EmailVerificationScreen({ mode, uid = "", token = "" }: EmailVerificationScreenProps) {
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [verified, setVerified] = useState(false);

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
      if (!csrf?.csrfToken) throw new Error("We couldn’t prepare a secure verification request. Refresh the page and try again.");
      const endpoint = mode === "confirm" ? "confirm" : "resend";
      const payload = mode === "confirm" ? { uid, token } : { email: form.get("email") };
      const response = await fetch(`/api/backend-proxy/api/customer/email-verification/${endpoint}`, {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json", "X-CSRFToken": csrf.csrfToken },
        body: JSON.stringify(payload),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error ?? "Unable to continue. Please try again.");
      setMessage(result.message ?? "If the address belongs to an unverified Rove customer, we’ll send a verification link shortly.");
      if (mode === "confirm") setVerified(true);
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
        <p className="eyebrow"><span className="eyebrow-line" /> ACCOUNT VERIFICATION</p>
        <h1>{mode === "confirm" ? <>One last <em>step.</em></> : <>Check your <em>inbox.</em></>}</h1>
        <p className="auth-intro">{mode === "confirm" ? "Confirm your email address to activate your Rove customer account." : "We sent a verification link when you signed up. Open that email to activate your account. If it didn’t arrive, request another link below."}</p>
        {!verified ? <form className="auth-form" onSubmit={submit}>
          {mode === "resend" ? <label>Email address<input name="email" type="email" autoComplete="email" required maxLength={150} placeholder="you@example.com" /><span className="auth-field-hint">Use the same email address you entered when you created your account.</span></label> : null}
          <button className="button button-dark" type="submit" disabled={submitting}>{submitting ? "Please wait…" : mode === "confirm" ? "Verify email" : "Resend verification email"}</button>
        </form> : null}
        {message ? <p className="auth-message" role="status">{message}</p> : null}
        {error ? <p className="auth-reset-error" role="alert">{error}</p> : null}
        {mode === "confirm" && error ? <p className="auth-switch"><Link href="/customer/verify-email">Request another verification link</Link></p> : null}
        {verified ? <p className="auth-switch"><Link href="/customer/login">Continue to customer log in</Link></p> : null}
        {!verified && mode === "resend" ? <p className="auth-switch"><Link href="/customer/login">Back to customer log in</Link></p> : null}
      </section>
      <p className="auth-footnote">A calmer way to find your next drive.</p>
    </main>
  );
}
