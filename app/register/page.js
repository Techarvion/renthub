"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useAuth, safeNextPath } from "@/components/client";
import { AuthShell } from "@/components/site";
import { useToast } from "@/components/ui";
import { Icon } from "@/components/icons";
import { GoogleAuthButton } from "@/components/google-auth";

const ROLES = [
  {
    id: "tenant",
    title: "I'm renting",
    desc: "Save homes, book inspections and message landlords directly.",
    icon: "search",
  },
  {
    id: "landlord",
    title: "I'm a landlord",
    desc: "List your own place, keep the letting fee, manage inspections.",
    icon: "home",
  },
  {
    id: "agent",
    title: "I'm an agent",
    desc: "List a rent roll with an Agent badge. $8 per four-week listing; landlords list free.",
    icon: "users",
  },
];

function RegisterInner() {
  const { register } = useAuth();
  const router = useRouter();
  const { toast } = useToast();
  const params = useSearchParams();
  const initialRole = ["tenant", "landlord", "agent"].includes(params.get("role")) ? params.get("role") : "tenant";
  const next = params.get("next") || "";

  const [form, setForm] = useState({
    role: initialRole,
    firstName: "",
    lastName: "",
    email: "",
    phone: "",
    company: "",
    agencyLicence: "",
    abn: "",
    password: "",
    confirmPassword: "",
  });
  const [errors, setErrors] = useState({});
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const r = params.get("role");
    if (["tenant", "landlord", "agent"].includes(r)) setForm((f) => ({ ...f, role: r }));
  }, [params]);

  function set(k, v) {
    setForm((f) => ({ ...f, [k]: v }));
    setErrors((e) => (e[k] ? { ...e, [k]: undefined } : e));
  }

  function validate() {
    const e = {};
    if (!form.firstName.trim()) e.firstName = "First name is required.";
    if (!form.lastName.trim()) e.lastName = "Last name is required.";
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) e.email = "Enter a valid email address.";
    if (form.password.length < 8) e.password = "Use at least 8 characters.";
    if (form.confirmPassword !== form.password) e.confirmPassword = "Passwords do not match.";
    if (form.role === "agent" && form.abn.trim() && !/^\d{11}$/.test(form.abn.replace(/[\s-]/g, ""))) {
      e.abn = "ABN must be 11 digits.";
    }
    setErrors(e);
    return Object.keys(e).length === 0;
  }

  async function submit(ev) {
    ev.preventDefault();
    if (!validate()) return;
    setBusy(true);
    setError("");
    const r = await register({
      role: form.role,
      firstName: form.firstName.trim(),
      lastName: form.lastName.trim(),
      email: form.email.trim(),
      phone: form.phone.trim() || undefined,
      company: form.role === "agent" ? form.company.trim() || undefined : undefined,
      agencyLicence: form.role === "agent" ? form.agencyLicence.trim() || undefined : undefined,
      abn: form.role === "agent" ? form.abn.trim() || undefined : undefined,
      password: form.password,
    });
    setBusy(false);
    if (r.ok) {
      toast("Account created. Welcome to Rent Hub.", "success");
      router.push(safeNextPath(next, r.user.role === "admin" ? "/secure-hq" : "/dashboard"));
    } else {
      setError(r.error || "That didn't work. Check the details and try again.");
    }
  }

  return (
    <AuthShell
      photo="/photos-real/hero-exterior.jpg"
      title="Join the direct rental network."
      sub="71,000 Sydney renters and owners in the Landlords & Tenants Direct community. Rent direct, no runaround."
    >
      <h1 className="font-display text-[30px] font-black leading-tight tracking-[-0.03em] text-ink sm:text-[34px]">
        Create your account
      </h1>
      <p className="mt-2 text-[15px] text-ink-soft">Choose how you&apos;ll use Rent Hub. You can change it later.</p>

      <fieldset className="mt-6">
        <legend className="sr-only">Account type</legend>
        <div className="grid gap-2">
          {ROLES.map((r) => {
            const active = form.role === r.id;
            return (
              <button
                key={r.id}
                type="button"
                onClick={() => set("role", r.id)}
                aria-pressed={active}
                className={`flex items-start gap-3 rounded-card border p-3.5 text-left transition ${
                  active ? "border-ink bg-mist" : "border-line bg-paper hover:border-[#d6d2ca]"
                }`}
              >
                <span
                  className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${
                    active ? "bg-ink text-white" : "bg-mist text-ink-soft"
                  }`}
                >
                  <Icon name={r.icon} className="h-4 w-4" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[14px] font-semibold text-ink">{r.title}</span>
                  <span className="mt-0.5 block text-[12px] leading-relaxed text-muted">{r.desc}</span>
                </span>
                <span
                  className={`mt-1 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border ${
                    active ? "border-ink bg-ink" : "border-line"
                  }`}
                >
                  {active && <Icon name="check" className="h-2.5 w-2.5 text-white" />}
                </span>
              </button>
            );
          })}
        </div>
      </fieldset>

      <div className="mt-5">
        <GoogleAuthButton role={form.role} label="Sign up with Google" next={next} />
      </div>

      <form onSubmit={submit} className="mt-0" noValidate>
        {error && (
          <p role="alert" className="mb-4 rounded-xl border border-red/30 bg-red-soft px-3.5 py-2.5 text-[13px] font-medium text-red">
            {error}
          </p>
        )}

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="reg-first" className="label">First name</label>
            <input
              id="reg-first"
              className={`input ${errors.firstName ? "input-error" : ""}`}
              value={form.firstName}
              onChange={(e) => set("firstName", e.target.value)}
              autoComplete="given-name"
              aria-invalid={!!errors.firstName || undefined}
            />
            {errors.firstName && <span className="field-error" role="alert">{errors.firstName}</span>}
          </div>
          <div>
            <label htmlFor="reg-last" className="label">Last name</label>
            <input
              id="reg-last"
              className={`input ${errors.lastName ? "input-error" : ""}`}
              value={form.lastName}
              onChange={(e) => set("lastName", e.target.value)}
              autoComplete="family-name"
              aria-invalid={!!errors.lastName || undefined}
            />
            {errors.lastName && <span className="field-error" role="alert">{errors.lastName}</span>}
          </div>
        </div>

        <div className="mt-3">
          <label htmlFor="reg-email" className="label">Email</label>
          <input
            id="reg-email"
            type="email"
            className={`input ${errors.email ? "input-error" : ""}`}
            value={form.email}
            onChange={(e) => set("email", e.target.value)}
            autoComplete="email"
            aria-invalid={!!errors.email || undefined}
          />
          {errors.email && <span className="field-error" role="alert">{errors.email}</span>}
        </div>

        <div className="mt-3 grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="reg-phone" className="label">Phone <span className="font-normal text-muted">(optional)</span></label>
            <input
              id="reg-phone"
              className="input"
              value={form.phone}
              onChange={(e) => set("phone", e.target.value)}
              placeholder="04xx xxx xxx"
              autoComplete="tel"
            />
          </div>
          {form.role === "agent" ? (
            <div>
              <label htmlFor="reg-company" className="label">Agency <span className="font-normal text-muted">(optional)</span></label>
              <input
                id="reg-company"
                className="input"
                value={form.company}
                onChange={(e) => set("company", e.target.value)}
                placeholder="e.g. Harbour Rentals"
                autoComplete="organization"
              />
            </div>
          ) : (
            <div className="flex items-end pb-1">
              <p className="text-[12px] leading-relaxed text-muted">
                Your phone stays private. Renters message you through Rent Hub.
              </p>
            </div>
          )}
        </div>

        {form.role === "agent" && (
          <div className="mt-3 grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="reg-licence" className="label">Licence number <span className="font-normal text-muted">(optional)</span></label>
              <input
                id="reg-licence"
                className="input"
                value={form.agencyLicence}
                onChange={(e) => set("agencyLicence", e.target.value)}
                placeholder="e.g. REA 1234567"
              />
            </div>
            <div>
              <label htmlFor="reg-abn" className="label">ABN <span className="font-normal text-muted">(optional)</span></label>
              <input
                id="reg-abn"
                className={`input ${errors.abn ? "input-error" : ""}`}
                value={form.abn}
                onChange={(e) => set("abn", e.target.value)}
                placeholder="11 digits"
                inputMode="numeric"
                aria-invalid={!!errors.abn || undefined}
              />
              {errors.abn && <span className="field-error" role="alert">{errors.abn}</span>}
            </div>
          </div>
        )}

        <div className="mt-3">
          <label htmlFor="reg-password" className="label">Password</label>
          <input
            id="reg-password"
            type="password"
            className={`input ${errors.password ? "input-error" : ""}`}
            value={form.password}
            onChange={(e) => set("password", e.target.value)}
            placeholder="At least 8 characters"
            autoComplete="new-password"
            aria-invalid={!!errors.password || undefined}
          />
          {errors.password ? (
            <span className="field-error" role="alert">{errors.password}</span>
          ) : (
            <span className="hint">Minimum 8 characters.</span>
          )}
        </div>

        <div className="mt-3">
          <label htmlFor="reg-confirm-password" className="label">Confirm password</label>
          <input
            id="reg-confirm-password"
            type="password"
            className={`input ${errors.confirmPassword ? "input-error" : ""}`}
            value={form.confirmPassword}
            onChange={(e) => set("confirmPassword", e.target.value)}
            placeholder="Type it again"
            autoComplete="new-password"
            aria-invalid={!!errors.confirmPassword || undefined}
          />
          {errors.confirmPassword && <span className="field-error" role="alert">{errors.confirmPassword}</span>}
        </div>

        <button type="submit" disabled={busy} className="btn btn-accent btn-block mt-5">
          {busy ? "Creating account…" : "Create account"}
        </button>
      </form>

      <p className="mt-4 text-center text-[14px] text-ink-soft">
        Already have an account?{" "}
        <Link href={`/login${next ? `?next=${encodeURIComponent(next)}` : ""}`} className="font-semibold text-pink hover:text-pink-deep">
          Sign in
        </Link>
      </p>
      <p className="mt-4 text-center text-[11px] leading-relaxed text-muted">
        By creating an account you agree to the Rent Hub terms and the Fair Trading rules for rental listings.
      </p>
    </AuthShell>
  );
}

export default function RegisterPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-paper">
          <div className="w-full max-w-[420px] px-6">
            <div className="skeleton h-10 w-64 rounded-lg" />
            <div className="skeleton mt-6 h-12 w-full rounded-input" />
            <div className="skeleton mt-3 h-12 w-full rounded-input" />
            <div className="skeleton mt-3 h-12 w-full rounded-input" />
          </div>
        </div>
      }
    >
      <RegisterInner />
    </Suspense>
  );
}
