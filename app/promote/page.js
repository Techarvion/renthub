"use client";

import { useState } from "react";
import Link from "next/link";
import { SiteHeader, SiteFooter } from "@/components/site";
import { Brand } from "@/components/brand";
import { Icon, FacebookGlyph } from "@/components/icons";

const SITE = "https://renthub.de5.net/";
const RELEASE = "https://github.com/sushant-me/renthub/releases/tag/v1.1.1";
const CAPTION = `Sydney landlords — Rent Hub is live.

List your rental directly, skip the agency runaround, and talk to tenants yourself. Tenants can post what they're looking for too.

Landlords list. Tenants find.

${SITE}`;

export default function PromotePage() {
  const [copied, setCopied] = useState("");
  async function copy(text, key) {
    try { await navigator.clipboard.writeText(text); setCopied(key); setTimeout(() => setCopied(""), 2200); } catch { /* clipboard unavailable */ }
  }
  async function share() {
    if (navigator.share) {
      try { await navigator.share({ title: "Rent Hub — Landlords list. Tenants find.", text: CAPTION, url: SITE }); return; } catch { /* cancelled */ }
    }
    copy(CAPTION, "caption");
  }
  return (
    <div className="min-h-screen bg-mist">
      <SiteHeader />
      <main className="container-x py-10 sm:py-16">
        <div className="grid gap-8 lg:grid-cols-[1fr_.85fr] lg:gap-12">
          <div>
            <p className="eyebrow">Launch kit</p>
            <h1 className="mt-3 max-w-2xl font-display text-[40px] font-black leading-[1.0] tracking-[-0.03em] text-ink sm:text-[56px]">
              Bring your Facebook audience to Rent Hub.
            </h1>
            <p className="mt-4 max-w-xl text-[16px] leading-relaxed text-ink-soft">
              Ready-made copy for the Landlords &amp; Tenants Direct page or your own socials. Facebook does not allow bulk-exporting a page audience, so share the launch post and link — no one gets spammed.
            </p>
            <div className="mt-6 flex flex-wrap gap-2">
              <button type="button" onClick={share} className="btn btn-primary btn-sm">
                <Icon name="share" className="h-4 w-4" /> Share launch post
              </button>
              <a href={`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(SITE)}`} target="_blank" rel="noopener noreferrer" className="btn btn-secondary btn-sm">
                <FacebookGlyph className="h-4 w-4" /> Facebook share
              </a>
              <button type="button" onClick={() => copy(SITE, "link")} className="btn btn-secondary btn-sm">
                {copied === "link" ? "Link copied" : "Copy link"}
              </button>
            </div>

            <section className="mt-8 rounded-card border border-line bg-paper p-5">
              <div className="flex items-center justify-between gap-3">
                <h2 className="font-display text-[19px] font-black tracking-tight text-ink">Launch caption</h2>
                <button type="button" onClick={() => copy(CAPTION, "caption")} className="text-[12px] font-bold text-pink">
                  {copied === "caption" ? "Copied" : "Copy caption"}
                </button>
              </div>
              <pre className="mt-3 whitespace-pre-wrap font-sans text-[14px] leading-relaxed text-ink-soft">{CAPTION}</pre>
            </section>

            <section className="mt-4 rounded-card border border-line bg-paper p-5">
              <h2 className="font-display text-[19px] font-black tracking-tight text-ink">Short version</h2>
              <p className="mt-2 text-[14px] leading-relaxed text-ink-soft">“Looking for a Sydney rental? Rent Hub connects you straight to landlords and agents. No runaround. {SITE}”</p>
              <button type="button" onClick={() => copy(`Looking for a Sydney rental? Rent Hub connects you straight to landlords and agents. No runaround. ${SITE}`, "short")} className="mt-2 text-[12px] font-bold text-pink">
                {copied === "short" ? "Copied" : "Copy short caption"}
              </button>
            </section>
          </div>

          <aside className="space-y-4">
            <div className="rounded-card border border-line bg-paper p-6 text-center">
              <div className="flex justify-center"><Brand /></div>
              <p className="mt-4 font-display text-[24px] font-black leading-tight tracking-tight text-ink">Landlords list.<br />Tenants find.</p>
              <p className="mt-2 text-[13px] text-ink-soft">Sydney rentals, direct.</p>
              <a href={RELEASE} target="_blank" rel="noopener noreferrer" className="btn btn-accent btn-sm mt-4 w-full">Get the app</a>
            </div>
            <div className="rounded-card border border-line bg-paper p-5">
              <h2 className="font-display text-[17px] font-black tracking-tight text-ink">Posting checklist</h2>
              <ul className="mt-2 space-y-2 text-[13px] leading-relaxed text-ink-soft">
                <li>1. Use a real photo of a Sydney rental.</li>
                <li>2. Paste the caption and the Rent Hub link.</li>
                <li>3. Pin the post to the page.</li>
                <li>4. Reply to comments with the link.</li>
              </ul>
            </div>
            <Link href="/secure-hq" className="text-[13px] font-bold text-pink">Admin console →</Link>
          </aside>
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
