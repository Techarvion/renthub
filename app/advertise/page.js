"use client";

import { useState } from "react";
import Link from "next/link";
import { SiteHeader, SiteFooter } from "@/components/site";
import { api } from "@/components/client";
import { Icon } from "@/components/icons";

const CATEGORIES = [
  ["cleaning", "Cleaning"],
  ["trades", "Trades & repairs"],
  ["lawn", "Lawn & garden"],
  ["builders", "Builders & renovators"],
  ["vendors", "Vendors & suppliers"],
  ["other", "Other local service"],
];

const initial = {
  businessName: "",
  contactName: "",
  email: "",
  phone: "",
  website: "",
  category: "cleaning",
  headline: "",
  body: "",
  suburb: "",
};

export default function AdvertisePage() {
  const [form, setForm] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState("");
  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));

  async function submit(e) {
    e.preventDefault();
    setBusy(true); setError("");
    const r = await api("POST", "/api/ads/apply", form);
    setBusy(false);
    if (r.status === 201) { setDone(true); setForm(initial); }
    else setError(r.json?.error || "Could not send your application.");
  }

  return (
    <div className="min-h-screen bg-mist">
      <SiteHeader />
      <main>
        <section className="border-b border-line bg-paper">
          <div className="container-x py-12 sm:py-16">
            <p className="eyebrow">Advertise on Rent Hub</p>
            <h1 className="mt-3 max-w-3xl font-display text-[38px] font-black leading-[1.02] tracking-[-0.03em] text-ink sm:text-[54px]">
              Put your local business in front of Sydney landlords.
            </h1>
            <p className="mt-4 max-w-2xl text-[16px] leading-relaxed text-ink-soft">
              Cleaners, painters, lawn mowers, trades, builders and suppliers — Rent Hub is where landlords
              come to list and manage rentals. Apply to be featured in our local services strip.
            </p>
            <div className="mt-6 flex flex-wrap gap-4 text-[13px] font-semibold text-ink-soft">
              <span className="flex items-center gap-2"><Icon name="check" className="h-4 w-4 text-pink" />Admin-reviewed</span>
              <span className="flex items-center gap-2"><Icon name="check" className="h-4 w-4 text-pink" />Sydney-focused audience</span>
              <span className="flex items-center gap-2"><Icon name="check" className="h-4 w-4 text-pink" />No long contract</span>
            </div>
          </div>
        </section>

        <section className="container-x grid gap-8 py-10 lg:grid-cols-[1fr_.8fr] lg:gap-12 lg:py-14">
          <form onSubmit={submit} className="rounded-card border border-line bg-paper p-5 sm:p-7">
            <h2 className="font-display text-[24px] font-black tracking-tight text-ink">Apply to advertise</h2>
            <p className="mt-1 text-[13px] text-ink-soft">We review every application to keep the directory useful. Launch packages are being finalised; applying is free.</p>
            {done ? (
              <div role="status" className="mt-5 rounded-xl border border-green/30 bg-green-soft p-4 text-[14px] text-ink">
                <p className="font-bold">Application received.</p>
                <p className="mt-1">We&apos;ll review it and contact you at the email you provided.</p>
                <button type="button" onClick={() => setDone(false)} className="btn btn-secondary btn-sm mt-3">Send another</button>
              </div>
            ) : (
              <div className="mt-5 grid gap-4 sm:grid-cols-2">
                <label className="block text-[13px] font-semibold text-ink">Business name *
                  <input required value={form.businessName} onChange={set("businessName")} className="input mt-1.5" />
                </label>
                <label className="block text-[13px] font-semibold text-ink">Your name *
                  <input required value={form.contactName} onChange={set("contactName")} className="input mt-1.5" />
                </label>
                <label className="block text-[13px] font-semibold text-ink">Email *
                  <input required type="email" value={form.email} onChange={set("email")} className="input mt-1.5" />
                </label>
                <label className="block text-[13px] font-semibold text-ink">Phone
                  <input value={form.phone} onChange={set("phone")} className="input mt-1.5" />
                </label>
                <label className="block text-[13px] font-semibold text-ink">Category *
                  <select value={form.category} onChange={set("category")} className="input mt-1.5">
                    {CATEGORIES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                  </select>
                </label>
                <label className="block text-[13px] font-semibold text-ink">Suburb
                  <input value={form.suburb} onChange={set("suburb")} className="input mt-1.5" placeholder="e.g. Chatswood" />
                </label>
                <label className="block text-[13px] font-semibold text-ink sm:col-span-2">Website
                  <input value={form.website} onChange={set("website")} className="input mt-1.5" placeholder="yourbusiness.com.au" />
                </label>
                <label className="block text-[13px] font-semibold text-ink sm:col-span-2">Short headline *
                  <input required maxLength={140} value={form.headline} onChange={set("headline")} className="input mt-1.5" placeholder="Reliable end-of-lease cleaning in Sydney" />
                </label>
                <label className="block text-[13px] font-semibold text-ink sm:col-span-2">What do you offer? *
                  <textarea required rows={4} maxLength={800} value={form.body} onChange={set("body")} className="input mt-1.5" />
                </label>
                {error && <p role="alert" className="sm:col-span-2 text-[13px] font-medium text-red">{error}</p>}
                <div className="sm:col-span-2">
                  <button type="submit" disabled={busy} className="btn btn-accent w-full sm:w-auto">
                    {busy ? "Sending…" : "Send application"}
                  </button>
                </div>
              </div>
            )}
          </form>

          <aside className="space-y-4">
            <div className="rounded-card border border-line bg-paper p-5">
              <h2 className="font-display text-[19px] font-black tracking-tight text-ink">Who sees it</h2>
              <p className="mt-2 text-[13px] leading-relaxed text-ink-soft">Landlords and agents listing rentals on Rent Hub, plus tenants browsing Sydney rentals. Your card appears in the local services strip on the homepage.</p>
            </div>
            <div className="rounded-card border border-line bg-paper p-5">
              <h2 className="font-display text-[19px] font-black tracking-tight text-ink">What happens next</h2>
              <ol className="mt-2 space-y-2 text-[13px] leading-relaxed text-ink-soft">
                <li>1. We review your business and wording.</li>
                <li>2. We confirm the package and send a payment link.</li>
                <li>3. Your card goes live once paid.</li>
              </ol>
            </div>
            <Link href="/" className="inline-flex items-center gap-2 text-[13px] font-bold text-pink">Back to Rent Hub <Icon name="arrowRight" className="h-4 w-4" /></Link>
          </aside>
        </section>
      </main>
      <SiteFooter />
    </div>
  );
}
