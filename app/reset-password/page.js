"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { api } from "@/components/client";
import { AuthShell } from "@/components/site";

export default function ResetPasswordPage() {
  const [token, setToken] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    setToken(new URLSearchParams(window.location.search).get("token") || "");
  }, []);

  async function submit(e) {
    e.preventDefault();
    setError("");
    if (password.length < 8) return setError("Password must be at least 8 characters.");
    if (password !== confirm) return setError("Passwords do not match.");
    setBusy(true);
    const r = await api("POST", "/api/auth/reset-password", { token, password });
    setBusy(false);
    if (r.status === 200) setDone(true);
    else setError(r.json?.error || "This reset link is invalid or has expired.");
  }

  return (
    <AuthShell photo="/photos-real/hero-living.jpg">
      <h1 className="font-display text-[32px] font-black leading-tight tracking-[-0.03em] text-ink">Choose a new password</h1>
      <p className="mt-2 text-[15px] text-ink-soft">Use at least 8 characters. You&apos;ll sign in again after saving.</p>
      {done ? (
        <div className="mt-6 rounded-card border border-green/25 bg-green-soft p-5">
          <p className="text-[14px] font-semibold text-ink">Password updated.</p>
          <p className="mt-1 text-[13px] text-ink-soft">You can now sign in with your new password.</p>
          <Link href="/login" className="btn btn-accent btn-sm mt-4">Sign in</Link>
        </div>
      ) : (
        <form onSubmit={submit} className="mt-6" noValidate>
          {error && <p role="alert" className="mb-4 rounded-xl border border-red/30 bg-red-soft px-3.5 py-2.5 text-[13px] font-medium text-red">{error}</p>}
          {!token && <p className="mb-4 rounded-xl border border-amber/30 bg-amber-soft px-3.5 py-2.5 text-[13px] text-amber">This link is missing its token. Request a new reset link.</p>}
          <label htmlFor="new-password" className="label">New password</label>
          <input id="new-password" type="password" className="input" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" required />
          <label htmlFor="confirm-password" className="label mt-4">Confirm new password</label>
          <input id="confirm-password" type="password" className="input" value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="new-password" required />
          <button type="submit" disabled={busy || !token} className="btn btn-accent btn-block mt-5">{busy ? "Saving…" : "Save new password"}</button>
          <p className="mt-5 text-center text-[13px] text-ink-soft"><Link href="/forgot-password" className="font-semibold text-pink">Request a new link</Link></p>
        </form>
      )}
    </AuthShell>
  );
}
