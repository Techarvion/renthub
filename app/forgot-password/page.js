"use client";

import { useState } from "react";
import Link from "next/link";
import { api } from "@/components/client";
import { AuthShell } from "@/components/site";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");
  const [devLink, setDevLink] = useState("");

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError("");
    const r = await api("POST", "/api/auth/forgot-password", { email: email.trim() });
    setBusy(false);
    if (r.status === 200) {
      setSent(true);
      setDevLink(r.json?.data?.devLink || "");
    } else {
      setError(r.json?.error || "Could not send the reset email.");
    }
  }

  return (
    <AuthShell photo="/photos-real/hero-living.jpg">
      <h1 className="font-display text-[32px] font-black leading-tight tracking-[-0.03em] text-ink">Reset your password</h1>
      <p className="mt-2 text-[15px] leading-relaxed text-ink-soft">
        Enter the email on your Rent Hub account. We&apos;ll send a one-hour reset link.
      </p>
      {sent ? (
        <div className="mt-6 rounded-card border border-green/25 bg-green-soft p-5">
          <p className="text-[14px] font-semibold text-ink">Check your inbox.</p>
          <p className="mt-1 text-[13px] leading-relaxed text-ink-soft">
            If that email has a Rent Hub account, a reset link is on its way. The link expires in one hour.
          </p>
          {devLink && (
            <p className="mt-3 break-all rounded-lg bg-paper p-3 text-[12px] text-muted">
              Development link: <a className="font-semibold text-pink underline" href={devLink}>{devLink}</a>
            </p>
          )}
          <Link href="/login" className="btn btn-primary btn-sm mt-4">Back to sign in</Link>
        </div>
      ) : (
        <form onSubmit={submit} className="mt-6" noValidate>
          {error && <p role="alert" className="mb-4 rounded-xl border border-red/30 bg-red-soft px-3.5 py-2.5 text-[13px] font-medium text-red">{error}</p>}
          <label htmlFor="forgot-email" className="label">Email</label>
          <input id="forgot-email" type="email" className="input" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" autoComplete="email" required />
          <button type="submit" disabled={busy} className="btn btn-accent btn-block mt-5">{busy ? "Sending…" : "Send reset link"}</button>
          <p className="mt-5 text-center text-[13px] text-ink-soft"><Link href="/login" className="font-semibold text-pink">Back to sign in</Link></p>
        </form>
      )}
    </AuthShell>
  );
}
