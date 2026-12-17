"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuth, safeNextPath } from "@/components/client";
import { AuthShell } from "@/components/site";
import { Icon } from "@/components/icons";
import { GoogleAuthButton } from "@/components/google-auth";

export default function LoginPage() {
  const { login } = useAuth();
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [next, setNext] = useState("");

  useEffect(() => {
    setNext(new URLSearchParams(window.location.search).get("next") || "");
    const reason = new URLSearchParams(window.location.search).get("google_error");
    if (!reason) return;
    const messages = {
      google_not_configured: "Google sign-in is not configured yet. Use email and password.",
      google_cancelled: "Google sign-in was cancelled.",
      google_state: "That Google sign-in expired. Please try again.",
      google_conflict: "That Google account is already linked to another Rent Hub account.",
      google_suspended: "This account is suspended. Contact support.",
    };
    setError(messages[reason] || "Google sign-in could not be completed. Please try again.");
  }, []);

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError("");
    const r = await login(email.trim(), password);
    setBusy(false);
    if (r.ok) router.push(safeNextPath(next, r.user.role === "admin" ? "/secure-hq" : "/dashboard"));
    else setError(r.error || "Email or password doesn't match.");
  }

  return (
    <AuthShell photo="/photos-real/hero-living.jpg">
      <h1 className="font-display text-[32px] font-black leading-tight tracking-[-0.03em] text-ink sm:text-[36px]">
        Welcome back
      </h1>
      <p className="mt-2 text-[15px] text-ink-soft">
        Sign in to manage your listings, inspections and messages.
      </p>

      <div className="mt-7">
        <GoogleAuthButton role="tenant" next={next} />
      </div>

      <form onSubmit={(e) => submit(e)} className="mt-1" noValidate>
        {error && (
          <p role="alert" className="mb-4 rounded-xl border border-red/30 bg-red-soft px-3.5 py-2.5 text-[13px] font-medium text-red">
            {error}
          </p>
        )}

        <label htmlFor="login-email" className="label">Email</label>
        <input
          id="login-email"
          type="email"
          className="input"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="you@example.com"
          autoComplete="email"
          required
        />

        <div className="mt-4">
          <div className="flex items-center justify-between">
            <label htmlFor="login-password" className="label !mb-0">Password</label>
            <button
              type="button"
              onClick={() => setShowPassword((v) => !v)}
              className="text-[12px] font-semibold text-muted hover:text-ink"
            >
              {showPassword ? "Hide" : "Show"}
            </button>
          </div>
          <div className="relative mt-1.5">
            <input
              id="login-password"
              type={showPassword ? "text" : "password"}
              className="input pr-11"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Your password"
              autoComplete="current-password"
              required
            />
            <span className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-muted">
              <Icon name="shield" className="h-4 w-4" />
            </span>
          </div>
        </div>

        <button type="submit" disabled={busy} className="btn btn-accent btn-block mt-6">
          {busy ? "Signing in…" : "Sign in"}
        </button>
        <p className="mt-3 text-center text-[13px]">
          <Link href="/forgot-password" className="font-semibold text-ink-soft hover:text-pink">Forgot password?</Link>
        </p>
      </form>

      <p className="mt-6 text-center text-[14px] text-ink-soft">
        New to Rent Hub?{" "}
        <Link href={`/register${next ? `?next=${encodeURIComponent(next)}` : ""}`} className="font-semibold text-pink hover:text-pink-deep">
          Create an account
        </Link>
      </p>
      <p className="mt-4 text-center text-[11px] leading-relaxed text-muted">
        Rent Hub accounts are for real landlords, agents and tenants. Need help signing in? Contact hello@renthub-au.de5.net.
      </p>
    </AuthShell>
  );
}
