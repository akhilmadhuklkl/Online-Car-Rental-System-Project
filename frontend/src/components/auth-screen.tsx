"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { customerPhoneError, normalizeCustomerPhone } from "@/lib/customer-phone";
import CustomerDataNotice from "@/components/customer-data-notice";

type AuthScreenProps = {
  audience: "customer" | "host";
  mode: "login" | "signup";
  sessionExpired?: boolean;
};
type AuthField = "name" | "email" | "phone" | "city" | "password";
type AuthFieldErrors = Partial<Record<AuthField, string>>;

export default function AuthScreen({ audience, mode, sessionExpired = false }: AuthScreenProps) {
  const router = useRouter();
  const [message, setMessage] = useState("");
  const [messageIsError, setMessageIsError] = useState(false);
  const [showVerificationRecovery, setShowVerificationRecovery] = useState(false);
  const [emailConflict, setEmailConflict] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<AuthFieldErrors>({});
  const [showPassword, setShowPassword] = useState(false);
  const isHost = audience === "host";
  const signup = mode === "signup";
  const portfolioDemo = process.env.NEXT_PUBLIC_PORTFOLIO_DEMO === "true";
  const customerAuthEnabled = process.env.NEXT_PUBLIC_CUSTOMER_AUTH_ENABLED === "true";
  const canAuthenticate = !portfolioDemo || (!isHost && customerAuthEnabled);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canAuthenticate || submitting) return;
    const form = event.currentTarget;
    const formData = new FormData(form);
    setMessage("");
    setMessageIsError(false);
    setShowVerificationRecovery(false);
    setEmailConflict(false);
    setFieldErrors({});
    if (signup && !isHost) {
      const errors: AuthFieldErrors = {};
      const name = String(formData.get("name") ?? "").trim();
      const email = String(formData.get("email") ?? "").trim();
      const phone = String(formData.get("phone") ?? "").trim();
      const normalizedPhone = normalizeCustomerPhone(phone);
      const city = String(formData.get("city") ?? "").trim();
      const password = String(formData.get("password") ?? "");
      if (!name) errors.name = "Enter your full name.";
      if (!email) errors.email = "Enter your email address.";
      else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) errors.email = "Enter a valid email address, such as you@example.com.";
      if (!phone) errors.phone = customerPhoneError;
      else if (!normalizedPhone) errors.phone = customerPhoneError;
      if (!city) errors.city = "Enter the city where you’re based.";
      if (!password) errors.password = "Create a password to continue.";
      else if (password.length < 8) errors.password = "Use at least 8 characters for your password.";
      if (Object.keys(errors).length) {
        setFieldErrors(errors);
        const firstInvalidField = Object.keys(errors)[0];
        form.querySelector<HTMLInputElement>(`[name="${firstInvalidField}"]`)?.focus();
        return;
      }
      if (normalizedPhone) formData.set("phone", normalizedPhone);
    }
    void signIn(formData);
  }

  function clearFieldError(field: AuthField) {
    setFieldErrors((current) => {
      if (!current[field]) return current;
      const next = { ...current };
      delete next[field];
      return next;
    });
    if (field === "email") setEmailConflict(false);
  }

  async function signIn(form: FormData) {
    setMessage(signup ? "Creating your account…" : "Signing in…");
    setSubmitting(true);
    try {
      const csrfResponse = await fetch("/api/backend-proxy/api/csrf", { credentials: "same-origin" });
      if (!csrfResponse.ok) throw new Error("The account service is unavailable. Please try again.");
      const csrf = await csrfResponse.json().catch(() => null);
      if (!csrf?.csrfToken) throw new Error("We couldn’t prepare a secure sign-in. Refresh the page and try again.");
      const path = isHost ? "dealer/login" : signup ? "customer/signup" : "customer/login";
      const payload = signup
        ? { name: form.get("name"), email: form.get("email"), password: form.get("password"), phone: form.get("phone"), city: form.get("city") }
        : { identity: form.get("email"), password: form.get("password") };
      const response = await fetch(`/api/backend-proxy/api/${path}`, {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json", "X-CSRFToken": csrf.csrfToken },
        body: JSON.stringify(payload),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) {
        const failure = new Error(result.error ?? "We couldn’t complete that request. Please try again.") as Error & { status?: number };
        failure.status = response.status;
        throw failure;
      }
      if (isHost) {
        router.push("/dealer/dashboard");
      } else if (signup) {
        router.push("/customer/verify-email");
      } else {
        const params = new URLSearchParams(window.location.search);
        const nextPath = params.get("next");
        if (nextPath) {
          try {
            const destination = new URL(nextPath, window.location.origin);
            if (destination.origin === window.location.origin && destination.pathname === "/customer/bookings") {
              router.replace(`${destination.pathname}${destination.search}${destination.hash}`);
              return;
            }
          } catch {
            // Ignore malformed or external return paths and use the normal customer destination.
          }
        }
        const bookingDetails = new URLSearchParams();
        for (const key of ["car", "pickup_date", "return_date"]) {
          const value = params.get(key);
          if (value) bookingDetails.set(key, value);
        }
        router.replace(`/customer/bookings${bookingDetails.size ? `?${bookingDetails.toString()}` : ""}`);
      }
    } catch (error) {
      const status = error instanceof Error && "status" in error ? Number(error.status) : undefined;
      const errorMessage = error instanceof TypeError
        ? "We couldn’t reach the account service. Check your connection and try again."
        : error instanceof Error ? error.message : "We couldn’t reach the account service. Check your connection and try again.";
      if (!signup && !isHost && status === 401) {
        setMessage("We couldn’t sign you in. Check your email and password. If you just signed up, verify your email first.");
        setMessageIsError(true);
        setShowVerificationRecovery(true);
        return;
      }
      if (signup && !isHost && status === 409) {
        setFieldErrors({ email: "This email already has a Rove account. Log in or use a different email." });
        setEmailConflict(true);
        return;
      }
      const normalizedError = errorMessage.toLowerCase();
      const errorField = signup && !isHost
        ? normalizedError.includes("email") || normalizedError.includes("account with that") ? "email"
          : normalizedError.includes("phone") ? "phone"
            : normalizedError.includes("city") ? "city"
              : normalizedError.includes("name") ? "name"
                : normalizedError.includes("password") ? "password"
                  : null
        : null;
      if (errorField) {
        setFieldErrors({ [errorField]: errorMessage });
        setMessage("");
      } else {
        setMessage(errorMessage);
        setMessageIsError(true);
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="auth-page">
      <Link className="brand" href="/" aria-label="Rove home"><span className="brand-mark">r</span><span>rove<span className="brand-period">.</span></span></Link>
      <section className="auth-card">
        <p className="eyebrow"><span className="eyebrow-line" /> {isHost ? "ROVE FOR HOSTS" : "YOUR NEXT JOURNEY"}</p>
        <h1>{signup ? "A little more " : "Good to see "}<em>{signup ? "freedom." : "you."}</em></h1>
        <p className="auth-intro">{isHost ? (signup ? "Dealer accounts are created by the Rove owner. Contact them to request access." : "Sign in to manage your vehicles, bookings and earnings.") : signup ? "Create an account to get ready for the road ahead." : "Sign in to pick up where your journey left off."}</p>
        {signup && !isHost ? <CustomerDataNotice /> : null}
        {portfolioDemo ? <p className="auth-message" role="status">{isHost ? "Dealer sign-in and management remain disabled in this portfolio preview." : canAuthenticate ? "Customer sign-in and account creation are enabled. Bookings remain read-only in this portfolio preview." : "This is a read-only portfolio preview. Customer account access and bookings are disabled."}</p> : null}
        {sessionExpired && !isHost && !signup ? <p className="auth-message" role="status">Your session expired. Please sign in again to continue.</p> : null}
        {isHost && signup ? null : <form className="auth-form" onSubmit={submit} noValidate={signup && !isHost}>
          {signup ? <label>Full name<input name="name" autoComplete="name" required maxLength={150} placeholder="Your name" aria-invalid={Boolean(fieldErrors.name)} aria-describedby={fieldErrors.name ? "auth-name-error" : undefined} onChange={() => clearFieldError("name")} />{fieldErrors.name ? <span className="auth-field-error" id="auth-name-error" role="alert">{fieldErrors.name}</span> : null}</label> : null}
          <label>{isHost ? "Email or username" : "Email address"}<input name="email" type={isHost ? "text" : "email"} autoComplete={signup ? "email" : "username"} required placeholder={isHost ? "Your dealer login" : "you@example.com"} aria-invalid={Boolean(fieldErrors.email)} aria-describedby={fieldErrors.email ? "auth-email-error" : undefined} onChange={() => clearFieldError("email")} />{fieldErrors.email ? <span className="auth-field-error" id="auth-email-error" role="alert">{fieldErrors.email}</span> : null}{emailConflict ? <span className="auth-field-hint">Already registered? <Link href="/customer/login">Log in to your account</Link>.</span> : null}</label>
          {signup && !isHost ? <><label>Phone number<input name="phone" type="tel" inputMode="numeric" autoComplete="tel-national" maxLength={24} required placeholder="10-digit mobile number" aria-invalid={Boolean(fieldErrors.phone)} aria-describedby={fieldErrors.phone ? "auth-phone-error" : "auth-phone-hint"} onChange={() => clearFieldError("phone")} />{fieldErrors.phone ? <span className="auth-field-error" id="auth-phone-error" role="alert">{fieldErrors.phone}</span> : <span className="auth-field-hint" id="auth-phone-hint">10 digits. Spaces and hyphens are allowed.</span>}</label><label>City<input name="city" autoComplete="address-level2" required maxLength={50} placeholder="Your city" aria-invalid={Boolean(fieldErrors.city)} aria-describedby={fieldErrors.city ? "auth-city-error" : undefined} onChange={() => clearFieldError("city")} />{fieldErrors.city ? <span className="auth-field-error" id="auth-city-error" role="alert">{fieldErrors.city}</span> : null}</label></> : null}
          <label>Password<div className="auth-password-field"><input name="password" type={showPassword ? "text" : "password"} autoComplete={signup ? "new-password" : "current-password"} required minLength={8} placeholder={signup ? "Create a password" : "Enter your password"} aria-invalid={Boolean(fieldErrors.password)} aria-describedby={`${signup && !isHost ? "auth-password-hint " : ""}${fieldErrors.password ? "auth-password-error" : ""}`.trim() || undefined} onChange={() => clearFieldError("password")} /><button className="auth-password-toggle" type="button" onClick={() => setShowPassword((current) => !current)} aria-label={showPassword ? "Hide password" : "Show password"} aria-pressed={showPassword}>{showPassword ? "Hide" : "Show"}</button></div>{signup && !isHost ? <span className="auth-field-hint" id="auth-password-hint">Use at least 8 characters. Avoid common passwords and personal details.</span> : null}{fieldErrors.password ? <span className="auth-field-error" id="auth-password-error" role="alert">{fieldErrors.password}</span> : null}</label>
          {!signup && !isHost ? <Link className="auth-forgot" href="/customer/password-reset">Forgot password?</Link> : null}
          <button className="button button-dark" type="submit" disabled={!canAuthenticate || submitting}>{submitting ? signup ? "Creating account…" : "Signing in…" : isHost ? "Dealer sign in" : signup ? "Create account" : "Log in"}</button>
        </form>}
        {message ? <p className={`auth-message${messageIsError ? " is-error" : ""}`} role={messageIsError ? "alert" : "status"}>{message}</p> : null}
        {showVerificationRecovery ? <p className="auth-recovery-guidance">Newly signed up or missing the email? <Link href="/customer/verify-email">Resend the verification link</Link>.</p> : null}
        {isHost ? <p className="auth-switch">Dealer access is managed by the Rove owner.</p> : <p className="auth-switch">{signup ? "Already have an account?" : "New to Rove?"} <a href={`/customer/${signup ? "login" : "signup"}`}>{signup ? "Log in" : "Create an account"}</a></p>}
        <Link className="auth-home" href="/">← Back to exploring</Link>
      </section>
      <p className="auth-footnote">A calmer way to find your next drive.</p>
    </main>
  );
}
