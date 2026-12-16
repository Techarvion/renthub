"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { getData, money, propertyTypeLabel } from "@/components/client";
import { SiteHeader, SiteFooter } from "@/components/site";
import { Icon } from "@/components/icons";

export default function EnquiriesPage() {
  const [posts, setPosts] = useState(null);
  const [q, setQ] = useState("");
  const [type, setType] = useState("");
  const [maxRent, setMaxRent] = useState("");
  const [error, setError] = useState(false);

  useEffect(() => {
    let alive = true;
    setPosts(null);
    setError(false);
    const qs = new URLSearchParams({ limit: "60" });
    if (q.trim()) qs.set("q", q.trim());
    if (type) qs.set("propertyType", type);
    if (maxRent) qs.set("maxRent", maxRent);
    const t = setTimeout(() => {
      getData(`/api/tenant-posts?${qs.toString()}`).then((r) => {
        if (!alive) return;
        if (r.ok) setPosts(r.data?.posts || []);
        else { setPosts([]); setError(true); }
      });
    }, 250);
    return () => { alive = false; clearTimeout(t); };
  }, [q, type, maxRent]);

  const count = useMemo(() => posts?.length || 0, [posts]);

  return (
    <div className="min-h-screen bg-mist">
      <SiteHeader />
      <section className="border-b border-line bg-paper">
        <div className="container-x py-10 sm:py-14">
          <p className="eyebrow">Tenant notices</p>
          <div className="mt-2 flex flex-wrap items-end justify-between gap-5">
            <div>
              <h1 className="font-display text-[34px] font-black leading-none tracking-[-0.03em] text-ink sm:text-[44px]">
                I&apos;m a Tenant Making Enquiries
              </h1>
              <p className="mt-3 max-w-2xl text-[15px] leading-relaxed text-ink-soft">
                Short notices from Sydney renters, up to 40 words, live for two weeks. Landlords and agents
                can reply directly.
              </p>
            </div>
            <Link href="/dashboard/posts/new" className="btn btn-primary btn-sm">
              <Icon name="plus" className="h-4 w-4" />
              Post your enquiry
            </Link>
          </div>

          <div className="mt-7 grid gap-3 sm:grid-cols-[1fr_180px_180px]">
            <input
              className="input"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search suburb or what you need"
              aria-label="Search tenant enquiries"
            />
            <select className="input" value={type} onChange={(e) => setType(e.target.value)} aria-label="Property type">
              <option value="">Any type</option>
              <option value="house">House</option>
              <option value="unit">Unit or apartment</option>
              <option value="granny-flat">Granny flat</option>
              <option value="studio">Studio</option>
              <option value="room">Room</option>
              <option value="sharehouse">Sharehouse</option>
            </select>
            <select className="input" value={maxRent} onChange={(e) => setMaxRent(e.target.value)} aria-label="Maximum rent">
              <option value="">Any rent</option>
              <option value="400">Up to $400</option>
              <option value="500">Up to $500</option>
              <option value="650">Up to $650</option>
              <option value="800">Up to $800</option>
              <option value="1000">Up to $1,000</option>
            </select>
          </div>
          <p className="mt-3 text-[12.5px] text-muted">{posts === null ? "Loading enquiries…" : `${count} active ${count === 1 ? "notice" : "notices"}`}</p>
        </div>
      </section>

      <section className="container-x py-10">
        {posts === null && <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{[0,1,2].map(i => <div key={i} className="h-44 animate-pulse rounded-card bg-white" />)}</div>}
        {error && <p role="alert" className="rounded-card bg-white p-5 text-sm text-red">Enquiries could not load. Try again shortly.</p>}
        {posts && posts.length === 0 && (
          <div className="rounded-card border border-dashed border-line bg-paper px-6 py-14 text-center">
            <p className="font-display text-xl font-black text-ink">No open tenant notices yet</p>
            <p className="mt-1 text-sm text-ink-soft">Be the first tenant to tell Sydney landlords and agents what you need.</p>
            <Link href="/dashboard/posts/new" className="btn btn-primary btn-sm mt-5">Post your enquiry</Link>
          </div>
        )}
        {posts && posts.length > 0 && (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {posts.map((p) => (
              <article key={p.id} className="flex flex-col rounded-card border border-line bg-paper p-5 shadow-sm">
                <div className="flex items-center justify-between gap-3">
                  <span className="badge-new">{propertyTypeLabel(p.propertyType)}</span>
                  <span className="text-[12px] font-semibold text-muted">up to {money(p.maxRentPerWeek)}/wk</span>
                </div>
                <h2 className="mt-3 font-display text-[19px] font-black leading-tight tracking-[-0.01em] text-ink">
                  {p.beds.replace(/^B/, "").replace("+", "+")} bed in {p.suburb}
                </h2>
                <p className="mt-2 flex-1 text-[14px] leading-relaxed text-ink-soft">{p.bio}</p>
                <p className="mt-4 text-[11.5px] text-muted">Posted {new Date(p.createdAt).toLocaleDateString("en-AU", { day: "numeric", month: "short" })} · expires {new Date(p.expiresAt).toLocaleDateString("en-AU", { day: "numeric", month: "short" })}</p>
              </article>
            ))}
          </div>
        )}
      </section>
      <SiteFooter />
    </div>
  );
}
