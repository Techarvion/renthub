"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { api, getData, money, propertyTypeLabel, useAuth } from "@/components/client";
import { SiteHeader, SiteFooter, postNeedHref } from "@/components/site";
import { useToast } from "@/components/ui";
import { Icon } from "@/components/icons";

const POST_NEED_FALLBACK = "/register?role=tenant&next=%2Fdashboard%2Fposts%2Fnew";

export default function EnquiriesPage() {
  const router = useRouter();
  const { toast } = useToast();
  const { user, loading } = useAuth();
  const needHref = postNeedHref(user, loading);
  const [posts, setPosts] = useState(null);
  const [q, setQ] = useState("");
  const [type, setType] = useState("");
  const [maxRent, setMaxRent] = useState("");
  const [error, setError] = useState(false);
  const [selectedId, setSelectedId] = useState("");
  const [busy, setBusy] = useState("");
  const selectedRef = useRef(null);

  useEffect(() => {
    setSelectedId(new URLSearchParams(window.location.search).get("post") || "");
  }, []);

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

  // A request opened from the home-page rail should be easy to spot: scroll to
  // it and highlight its card once the list has loaded.
  useEffect(() => {
    if (!selectedId || !posts || selectedRef.current === null) return;
    const el = selectedRef.current;
    el.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [selectedId, posts]);

  const count = useMemo(() => posts?.length || 0, [posts]);
  const canMessage = !user || user.role === "landlord" || user.role === "admin";

  async function messageTenant(post) {
    if (loading) return;
    const back = `/enquiries?post=${encodeURIComponent(post.id)}`;
    if (!user) {
      router.push(`/login?next=${encodeURIComponent(back)}`);
      return;
    }
    if (user.role === "tenant") return;
    setBusy(post.id);
    const r = await api("POST", "/api/conversations", { tenantPostId: post.id });
    setBusy("");
    if (r.status === 200 || r.status === 201) {
      const convId = r.json?.data?.conversation?.id;
      router.push(convId ? `/dashboard/messages?c=${encodeURIComponent(convId)}` : "/dashboard/messages");
    } else if (r.status === 401) {
      router.push(`/login?next=${encodeURIComponent(back)}`);
    } else {
      toast(r.json?.error || "Could not start the conversation.", "error");
    }
  }

  return (
    <div className="min-h-screen bg-mist">
      <SiteHeader />
      <section className="border-b border-line bg-paper">
        <div className="container-x py-10 sm:py-14">
          <p className="eyebrow">Tenant requests</p>
          <div className="mt-2 flex flex-wrap items-end justify-between gap-5">
            <div>
              <h1 className="font-display text-[34px] font-black leading-none tracking-[-0.03em] text-ink sm:text-[44px]">
                Tenant requests
              </h1>
              <p className="mt-3 max-w-2xl text-[15px] leading-relaxed text-ink-soft">
                Short requests from Sydney renters, up to 40 words, live for two weeks. Verified landlords
                can message them directly from here.
              </p>
            </div>
            {needHref ? (
              <Link href={needHref} className="btn btn-primary btn-sm">
                <Icon name="plus" className="h-4 w-4" />
                Post what I need
              </Link>
            ) : null}
          </div>

          <div className="mt-7 grid gap-3 sm:grid-cols-[1fr_180px_180px]">
            <input
              className="input"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search suburb or what you need"
              aria-label="Search tenant requests"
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
          <p className="mt-3 text-[12.5px] text-muted">{posts === null ? "Loading tenant requests…" : `${count} active ${count === 1 ? "request" : "requests"}`}</p>
        </div>
      </section>

      <section className="container-x py-10">
        {posts === null && <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{[0,1,2].map(i => <div key={i} className="h-44 animate-pulse rounded-card bg-white" />)}</div>}
        {error && <p role="alert" className="rounded-card bg-white p-5 text-sm text-red">Tenant requests could not load. Try again shortly.</p>}
        {posts && posts.length === 0 && (
          <div className="rounded-card border border-dashed border-line bg-paper px-6 py-14 text-center">
            <p className="font-display text-xl font-black text-ink">No open tenant requests yet</p>
            <p className="mt-1 text-sm text-ink-soft">Be the first tenant to tell Sydney landlords what you need.</p>
            {needHref ? (
              <Link href={needHref} className="btn btn-primary btn-sm mt-5">Post what I need</Link>
            ) : null}
          </div>
        )}
        {posts && posts.length > 0 && (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {posts.map((p) => {
              const selected = p.id === selectedId;
              return (
                <article
                  key={p.id}
                  ref={selected ? selectedRef : undefined}
                  id={`post-${p.id}`}
                  className={`flex flex-col rounded-card border bg-paper p-5 shadow-sm ${selected ? "border-pink ring-2 ring-pink/30" : "border-line"}`}
                >
                  <div className="flex items-center justify-between gap-3">
                    <span className="badge-new">{propertyTypeLabel(p.propertyType)}</span>
                    <span className="text-[12px] font-semibold text-muted">
                      {p.minRentPerWeek ? `${money(p.minRentPerWeek)}–${money(p.maxRentPerWeek)}/wk` : `up to ${money(p.maxRentPerWeek)}/wk`}
                    </span>
                  </div>
                  <h2 className="mt-3 font-display text-[19px] font-black leading-tight tracking-[-0.01em] text-ink">
                    {p.beds.replace(/^B/, "").replace("+", "+")} bed in {p.suburb}
                  </h2>
                  <p className="mt-2 flex-1 text-[14px] leading-relaxed text-ink-soft">{p.bio}</p>
                  <dl className="mt-3 flex flex-wrap gap-x-3 gap-y-1 text-[11.5px] text-muted">
                    {p.baths ? <span>{p.baths} bath</span> : null}
                    {p.occupants ? <span>{p.occupants} {p.occupants === 1 ? "occupant" : "occupants"}</span> : null}
                    {p.moveInDate ? <span>Move in {p.moveInDate}</span> : null}
                    {p.contactPreference ? <span>Prefers {p.contactPreference === "message" ? "messages" : p.contactPreference}</span> : null}
                  </dl>
                  <p className="mt-3 text-[11.5px] text-muted">Posted {new Date(p.createdAt).toLocaleDateString("en-AU", { day: "numeric", month: "short" })} · expires {new Date(p.expiresAt).toLocaleDateString("en-AU", { day: "numeric", month: "short" })}</p>
                  {canMessage && (
                    <button
                      type="button"
                      onClick={() => messageTenant(p)}
                      disabled={busy === p.id}
                      className="btn btn-primary btn-sm mt-4 w-full"
                    >
                      <Icon name="message" className="h-4 w-4" />
                      {busy === p.id ? "Opening chat…" : user ? "Message this tenant" : "Log in to message this tenant"}
                    </button>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </section>
      <SiteFooter />
    </div>
  );
}
