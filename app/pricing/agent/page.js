"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { SiteHeader, SiteFooter } from "@/components/site";
import { api, getData, useAuth } from "@/components/client";
import { Icon } from "@/components/icons";

export default function AgentPlanPage() {
  const router = useRouter();
  const { user, loading } = useAuth();
  const [plan, setPlan] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    const r = await getData("/api/listing-credits");
    if (r.ok) setPlan(r.data);
  }, []);

  useEffect(() => { load(); }, [load]);

  async function buy() {
    if (!user) { router.push("/login?next=/pricing/agent"); return; }
    setBusy(true); setError("");
    const r = await api("POST", "/api/listing-credits", { plan: "agent-4-week" });
    setBusy(false);
    if (r.status === 200 && r.json?.data?.checkoutUrl) {
      window.location.href = r.json.data.checkoutUrl;
      return;
    }
    if (r.status === 200 && r.json?.data?.paid) {
      router.push(`/dashboard/listings/new?credit=${encodeURIComponent(r.json.data.credit.id)}`);
      return;
    }
    setError(r.json?.error || "Checkout could not be started.");
  }

  return (
    <>
      <SiteHeader />
      <main className="container-x py-10 sm:py-16">
        <div className="mx-auto max-w-[980px]">
          <p className="eyebrow">Agent listings</p>
          <h1 className="mt-2 font-display text-[38px] font-black leading-[0.98] tracking-[-0.04em] text-ink sm:text-[56px]">
            One listing.<br /><span className="text-pink">Four weeks.</span>
          </h1>
          <p className="mt-4 max-w-[620px] text-[16px] leading-relaxed text-ink-soft">
            Agents pay $8 per rental listing. Your listing runs for 28 days with the Agent badge, direct enquiries and a receipt. Landlords list free.
          </p>
          <div className="mt-8 grid gap-4 sm:grid-cols-3">
            <div className="rounded-card border border-line bg-paper p-5 sm:col-span-2">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-[.14em] text-muted">Agent listing</p>
                  <p className="mt-2 font-display text-[42px] font-black leading-none tracking-tight text-ink">$8 <span className="text-[14px] font-semibold text-muted">AUD</span></p>
                  <p className="mt-1 text-[13px] text-muted">per listing · 28 days · one-off</p>
                </div>
                <span className="badge-agent">Agent</span>
              </div>
              <ul className="mt-5 grid gap-2 text-[13px] text-ink-soft sm:grid-cols-2">
                {["Listing visible for 28 days", "Agent badge and company name", "Direct tenant enquiries", "Email receipt", "Pause by marking rented", "Renew with a new 28-day pass"].map((f) => (
                  <li key={f} className="flex items-start gap-2"><Icon name="check" className="mt-0.5 h-4 w-4 shrink-0 text-green" />{f}</li>
                ))}
              </ul>
              {error && <p role="alert" className="mt-4 rounded-xl border border-red/30 bg-red-soft px-3.5 py-2.5 text-[13px] text-red">{error}</p>}
              <button type="button" onClick={buy} disabled={busy || loading} className="btn btn-accent mt-6 w-full sm:w-auto">
                {busy ? "Starting checkout…" : user ? "Buy an agent listing — $8" : "Sign in to buy a listing"}
              </button>
              <p className="mt-3 text-[11px] leading-relaxed text-muted">
                Secure checkout is handled by Stripe. You will be charged once; the listing expires automatically after 28 days or 24 hours after it is marked rented. Read the <a href="https://renthub.de5.net/terms.html" className="underline">listing terms</a>.
              </p>
            </div>
            <div className="rounded-card bg-ink p-5 text-white">
              <p className="text-[11px] font-bold uppercase tracking-[.14em] text-white/50">Landlord</p>
              <p className="mt-2 font-display text-[38px] font-black leading-none tracking-tight">Free</p>
              <p className="mt-1 text-[13px] text-white/65">7-day listing for private owners</p>
              <p className="mt-4 text-[12px] leading-relaxed text-white/65">A landlord listing includes the same enquiry and inspection tools, without a fee.</p>
              <Link href="/register?role=landlord" className="btn btn-accent btn-sm mt-5 w-full">List as a landlord</Link>
            </div>
          </div>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
