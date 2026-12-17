"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { getData, money, useAuth } from "@/components/client";
import { SiteHeader, SiteFooter, postNeedHref, listPropertyHref } from "@/components/site";
import { Icon, FacebookGlyph } from "@/components/icons";
import { ListingCard, ListingCardSkeleton, SectionHead } from "@/components/listings";
import { AdStrip } from "@/components/ads";
import { useFavourites } from "@/components/favourites";

const QUICK_SEARCHES = ["Bondi Beach", "Chatswood", "Newtown", "Parramatta"];

const STEPS = [
  {
    n: "01",
    title: "Find a place that suits",
    body: "Search by suburb, postcode or train station. Filter by rent, bedrooms, pets and parking.",
  },
  {
    n: "02",
    title: "Message the landlord",
    body: "Talk directly to the landlord or agent through Rent Hub. Your phone number stays private.",
  },
  {
    n: "03",
    title: "Book an inspection",
    body: "Pick a 15-minute time that works, meet them at the property, and take it from there.",
  },
];

const PRICING = [
  {
    name: "Free listing",
    price: "$0",
    unit: "per listing",
    blurb: "For private landlords. Everything you need to rent your place directly.",
    features: ["Up to 6 photos", "Direct messages", "Inspection bookings", "7-day listing cycle"],
    cta: "I'm listing a rental",
    href: "/register?role=landlord",
    tone: "plain",
  },
  {
    name: "Featured badge",
    price: "$8",
    unit: "per 7 days",
    blurb: "One week at the top of the featured reel and browse results.",
    features: ["Featured badge on the listing", "Top of the featured reel", "Top of browse results", "7 days from purchase"],
    cta: "Feature a listing",
    href: "/dashboard",
    tone: "highlight",
  },
  {
    name: "Agent listing",
    price: "$8",
    unit: "per 4 weeks",
    blurb: "One rental listing for 28 days, with the Agent badge and a receipt.",
    features: ["28-day listing", "Agent badge and company name", "Direct enquiries and inspections", "One-off payment, no subscription"],
    cta: "Buy an agent listing",
    href: "/pricing/agent",
    tone: "plain",
  },
];

function tenantBedLabel(beds, propertyType) {
  if (propertyType === "studio") return "Studio";
  const raw = String(beds || "").replace(/^B/i, "");
  if (!raw) return "Studio";
  if (raw.includes("+")) return `${raw.replace("+", "")}+ bed`;
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? `${n} bed` : "Studio";
}

const POST_NEED_FALLBACK = "/register?role=tenant&next=%2Fdashboard%2Fposts%2Fnew";

function TenantInquiryRail({ posts, needHref }) {
  const list = (posts || []).slice(0, 8);
  const track = list.length > 2 ? [...list, ...list] : list;
  return (
    <aside className="lg:sticky lg:top-24" aria-labelledby="tenant-inquiries-heading">
      <div className="rounded-[22px] border border-line bg-paper p-5 shadow-sm">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-[.16em] text-pink">Live from tenants</p>
            <h2 id="tenant-inquiries-heading" className="mt-1 font-display text-[23px] font-black leading-tight tracking-tight text-ink">
              Tenants looking now
            </h2>
          </div>
          <span className="mt-1 flex h-2 w-2 shrink-0 rounded-full bg-green" aria-hidden="true" />
        </div>
        <p className="mt-2 text-[12.5px] leading-relaxed text-muted">
          What renters are asking for across Sydney. Verified landlords can reply directly.
        </p>

        {posts === null ? (
          <div className="mt-4 space-y-2.5">
            {Array.from({ length: 3 }).map((_, i) => <div key={i} className="skeleton h-24 rounded-xl" />)}
          </div>
        ) : list.length === 0 ? (
          <div className="mt-4 rounded-xl bg-mist p-4">
            <p className="text-[13px] font-semibold text-ink">No tenant requests yet.</p>
            <p className="mt-1 text-[12px] leading-relaxed text-muted">Post what you are looking for and let landlords come to you.</p>
            <Link href={needHref || POST_NEED_FALLBACK} className="btn btn-accent btn-sm mt-3 w-full">Post what I need</Link>
          </div>
        ) : (
          <div className="tenant-rail mt-4 max-h-[430px] overflow-hidden" tabIndex={0} aria-label="Scrolling tenant inquiries">
            <div className={`tenant-rail-track ${list.length > 2 ? "" : "tenant-rail-static"}`}>
              {track.map((post, index) => (
                <Link
                  key={`${post.id}-${index}`}
                  href={`/enquiries?post=${encodeURIComponent(post.id)}`}
                  className="mb-2.5 block rounded-xl border border-line bg-mist/60 p-3.5 transition hover:border-pink/40 hover:bg-pink-soft/40"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="rounded-full bg-paper px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-ink-soft">
                      {post.propertyType === "granny-flat" ? "Granny flat" : post.propertyType}
                    </span>
                    <span className="text-[11px] font-bold text-pink">{money(post.maxRentPerWeek)}/wk max</span>
                  </div>
                  <p className="mt-2 line-clamp-3 text-[12.5px] leading-relaxed text-ink-soft">{post.bio}</p>
                  <p className="mt-1.5 text-[11px] font-semibold text-ink">
                    {post.suburb} {post.postcode} · {tenantBedLabel(post.beds, post.propertyType)}
                    {post.petFriendly === "yes" ? " · Pets" : ""}
                  </p>
                </Link>
              ))}
            </div>
          </div>
        )}
        <Link href={needHref || POST_NEED_FALLBACK} className="btn btn-primary btn-sm mt-4 w-full">
          <Icon name="plus" className="h-4 w-4" />
          Post what I need
        </Link>
        <Link href="/enquiries" className="mt-3 flex items-center justify-between border-t border-line pt-3 text-[12.5px] font-bold text-ink hover:text-pink">
          See all tenant requests
          <Icon name="arrowRight" className="h-3.5 w-3.5" />
        </Link>
      </div>
    </aside>
  );
}

export default function LandingPage() {
  const router = useRouter();
  const { user, loading } = useAuth();
  const needHref = postNeedHref(user, loading);
  const listHref = listPropertyHref(user);
  const { isSaved, toggleSave } = useFavourites();
  const [q, setQ] = useState("");
  const [featured, setFeatured] = useState(null);
  const [synced, setSynced] = useState(null);
  const [tenantPosts, setTenantPosts] = useState(null);
  const reelRef = useRef(null);
  const [error, setError] = useState(false);

  const load = useCallback(async () => {
    setError(false);
    const [f, s, t] = await Promise.all([
      getData("/api/listings?limit=8&sort=featured"),
      getData("/api/listings?source=facebook&limit=4&sort=newest"),
      getData("/api/tenant-posts?limit=10"),
    ]);
    // The feed is ordered featured first, then pinned, then newest — show all
    // live listings (not only paid Featured ones) so the home page never says
    // "no listings" while listings are live.
    const list = f.data?.listings || [];
    setFeatured(list.slice(0, 8));
    let fb = s.data?.listings || [];
    if (!fb.length) {
      // Older servers may not support ?source: pick synced rows from the feed.
      fb = list.filter((l) => l.source === "facebook").slice(0, 4);
    }
    setSynced(fb);
    setTenantPosts(t.ok ? t.data?.posts || [] : []);
    if (!f.ok && !list.length) setError(true);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  function submitSearch(e) {
    e.preventDefault();
    const term = q.trim();
    router.push(term ? `/browse?q=${encodeURIComponent(term)}` : "/browse");
  }

  useEffect(() => {
    const el = reelRef.current;
    if (!el || !featured || featured.length < 2) return;
    let paused = false;
    let resumeTimer;
    const pause = () => {
      paused = true;
      clearTimeout(resumeTimer);
    };
    const resume = () => {
      clearTimeout(resumeTimer);
      resumeTimer = setTimeout(() => { paused = false; }, 2200);
    };
    el.addEventListener("mouseenter", pause);
    el.addEventListener("mouseleave", resume);
    el.addEventListener("touchstart", pause, { passive: true });
    el.addEventListener("touchend", resume, { passive: true });
    const timer = setInterval(() => {
      if (paused || !el) return;
      const card = el.querySelector("[data-reel-card]");
      const step = card ? card.getBoundingClientRect().width + 20 : el.clientWidth * 0.8;
      const atEnd = el.scrollLeft + el.clientWidth >= el.scrollWidth - 8;
      el.scrollTo({ left: atEnd ? 0 : el.scrollLeft + step, behavior: "smooth" });
    }, 4200);
    return () => {
      clearInterval(timer);
      clearTimeout(resumeTimer);
      el.removeEventListener("mouseenter", pause);
      el.removeEventListener("mouseleave", resume);
      el.removeEventListener("touchstart", pause);
      el.removeEventListener("touchend", resume);
    };
  }, [featured]);

  return (
    <div className="min-h-screen bg-mist">
      <SiteHeader />

      <main>
        {/* ---------------------------------------------------------------- hero */}
        <section className="relative overflow-hidden bg-mist">
          <div className="container-x grid items-center gap-10 pb-14 pt-10 sm:pt-14 lg:grid-cols-[1.04fr_.96fr] lg:gap-14 lg:pb-20 lg:pt-16">
            <div className="order-2 min-w-0 lg:order-1">
              <p className="eyebrow">Landlords and Tenants Direct</p>
              <h1 className="mt-4 font-display text-[44px] font-black leading-[0.98] tracking-[-0.035em] text-ink sm:text-[56px] lg:text-[68px]">
                <span className="text-pink">RENT HUB</span>
                <br />
                Landlords list
                <br />
                <span className="text-pink">Tenants find</span>
              </h1>
              <p className="mt-5 max-w-xl text-[17px] leading-relaxed text-ink-soft">
                Rent Hub is where landlords list and tenants find units, homes, granny flats, studios,
                single rooms and sharehouses across Sydney. Avoid the agency runaround and contact the
                landlords direct. Easy to list, free to find.
              </p>

              <form
                onSubmit={submitSearch}
                role="search"
                className="mt-7 flex items-center gap-2 rounded-full border border-line bg-paper p-1.5 pl-4 shadow-md focus-within:border-ink sm:mt-9 sm:p-2 sm:pl-5"
              >
                <Icon name="search" className="h-5 w-5 shrink-0 text-muted" />
                <label htmlFor="hero-search" className="sr-only">
                  Suburb, postcode or station
                </label>
                <input
                  id="hero-search"
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  placeholder="Suburb, postcode or station"
                  className="h-11 min-w-0 flex-1 bg-transparent text-[15px] text-ink outline-none placeholder:text-muted/80 sm:h-12 sm:text-base"
                  autoComplete="off"
                />
                <button
                  type="submit"
                  aria-label="Search rentals"
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-pink text-white transition hover:bg-pink-deep sm:h-12 sm:w-12"
                >
                  <Icon name="arrowRight" className="h-5 w-5" />
                </button>
              </form>

              <div className="no-scrollbar mt-4 flex w-full min-w-0 items-center gap-2 overflow-x-auto pb-1 sm:flex-wrap">
                <span className="shrink-0 text-[13px] text-muted">Popular</span>
                {QUICK_SEARCHES.map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => router.push(`/browse?q=${encodeURIComponent(s)}`)}
                    className="chip h-8 shrink-0 px-3 text-[12px]"
                  >
                    {s}
                  </button>
                ))}
              </div>

              <div className="mt-5 flex flex-wrap gap-2">
                <Link href="/browse" className="btn btn-secondary btn-sm">
                  Find a rental
                </Link>
                <Link href={listHref} className="btn btn-primary btn-sm">
                  List a Property
                </Link>
                {needHref && (
                  <Link href={needHref} className="btn btn-primary btn-sm">
                    Post what I need
                    <Icon name="arrowRight" className="h-3.5 w-3.5" />
                  </Link>
                )}
              </div>

              <Link
                href="/discover"
                className="mt-4 inline-flex items-center gap-2 text-[14px] font-bold text-pink transition hover:text-pink-deep"
              >
                <Icon name="heart" className="h-4 w-4 fill-current" />
                Start swiping
                <Icon name="arrowRight" className="h-3.5 w-3.5" />
              </Link>

              <ul className="mt-8 flex max-w-lg flex-wrap gap-x-6 gap-y-2 border-t border-line pt-6 text-[14px] font-semibold text-ink-soft">
                <li className="flex items-center gap-2"><Icon name="check" className="h-4 w-4 text-pink" />Avoid the agency runaround</li>
                <li className="flex items-center gap-2"><Icon name="check" className="h-4 w-4 text-pink" />Contact the landlords direct</li>
              </ul>
            </div>

            {/* Photography: the product is the photos. On mobile it sits above
                the headline so the first screen is a real home, not copy. */}
            <div className="relative order-1 lg:order-2">
              <div className="relative overflow-hidden rounded-hero bg-mist-2">
                <Image
                  src="/photos-real/hero-living.jpg"
                  alt="Sunlit living room in a Sydney rental"
                  width={1427}
                  height={1102}
                  priority
                  sizes="(max-width: 1024px) 100vw, 48vw"
                  className="aspect-[16/10] w-full object-cover sm:aspect-[5/4] lg:aspect-[4/5]"
                />
              </div>
              <div className="absolute -bottom-5 left-3 hidden w-[54%] overflow-hidden rounded-card border-4 border-mist bg-mist-2 shadow-md sm:block lg:-left-8">
                <Image
                  src="/photos-real/hero-exterior.jpg"
                  alt="Sydney apartment exterior"
                  width={1427}
                  height={1102}
                  loading="lazy"
                  sizes="(max-width: 1024px) 50vw, 28vw"
                  className="aspect-[4/3] w-full object-cover"
                />
              </div>
              <div className="absolute right-3 top-3 flex items-center gap-2 rounded-full bg-paper/95 py-2 pl-2 pr-3.5 shadow-md sm:right-4 sm:top-4">
                <span className="flex h-7 w-7 items-center justify-center rounded-full bg-green-soft text-green">
                  <Icon name="shield" className="h-4 w-4" />
                </span>
                <span className="text-[12px] font-bold text-ink">Landlord verification available</span>
              </div>
            </div>
          </div>
        </section>

        <AdStrip />

        {/* ------------------------------------------------------------ featured */}
        <section className="bg-mist py-12 sm:py-16">
          <div className="container-x grid gap-8 lg:grid-cols-[minmax(0,1fr)_336px] lg:items-start">
            <div className="min-w-0">
            <SectionHead
              eyebrow="Fresh listings"
              title="Homes worth a look"
              sub="The newest live listings — featured homes first. Every one is listed by the landlord or their agent."
              action={
                <div className="flex flex-wrap items-center gap-2">
                  <Link href="/discover" className="btn btn-accent btn-sm">
                    <Icon name="heart" className="h-4 w-4 fill-current" />
                    Start swiping
                  </Link>
                  <Link href="/browse" className="btn btn-secondary btn-sm">
                    Browse all rentals
                    <Icon name="arrowRight" className="h-4 w-4" />
                  </Link>
                </div>
              }
            />
            <div
              ref={reelRef}
              className="mt-8 flex snap-x snap-mandatory gap-5 overflow-x-auto pb-4 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
              aria-label="Featured homes, scroll or swipe to see more"
            >
              {featured === null &&
                Array.from({ length: 3 }).map((_, i) => (
                  <div key={i} className="w-[280px] shrink-0 sm:w-[320px]">
                    <ListingCardSkeleton />
                  </div>
                ))}
              {featured?.map((l) => (
                <div key={l.id} data-reel-card className="w-[280px] shrink-0 snap-start sm:w-[320px]">
                  <ListingCard listing={l} saved={isSaved(l.id)} onSave={toggleSave} />
                </div>
              ))}
            </div>
            {featured && featured.length === 0 && (
              <div className="mt-8 rounded-card border border-dashed border-line bg-paper px-6 py-14 text-center">
                <p className="font-display text-xl font-black text-ink">No listings are live right now</p>
                <p className="mt-1 text-sm text-ink-soft">
                  Check back shortly, or be the first to list a place.
                </p>
                <Link href={listHref} className="btn btn-primary btn-sm mt-5">
                  List a Property
                </Link>
              </div>
            )}
            {error && (
              <p className="mt-6 text-sm text-ink-soft">
                Listings couldn&apos;t load.{" "}
                <button type="button" onClick={load} className="link">
                  Try again
                </button>
              </p>
            )}
            </div>

            <TenantInquiryRail posts={tenantPosts} needHref={needHref} />
          </div>
        </section>

        {/* ------------------------------------------- fresh from the FB group */}
        <section id="synced" className="border-y border-line bg-paper py-12 sm:py-16">
          <div className="container-x">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div className="max-w-2xl">
                <p className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-[.16em] text-pink">
                  <FacebookGlyph className="h-3.5 w-3.5" />
                  From the Facebook group
                </p>
                <h2 className="mt-2 font-display text-[28px] font-black leading-tight tracking-[-0.02em] text-ink sm:text-[34px]">
                  Fresh from the group
                </h2>
                <p className="mt-2 text-[15px] leading-relaxed text-ink-soft">
                  Posts from the Landlords &amp; Tenants Direct Facebook group, checked by our admins and
                  linked back to the original author.
                </p>
              </div>
              <a
                href="https://www.facebook.com/groups/1285998978521706/"
                target="_blank"
                rel="noopener noreferrer"
                className="btn btn-secondary btn-sm"
              >
                <FacebookGlyph className="h-4 w-4" />
                Open the group
              </a>
            </div>

            <div className="mt-8">
              {synced === null ? (
                <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
                  {Array.from({ length: 4 }).map((_, i) => (
                    <ListingCardSkeleton key={i} />
                  ))}
                </div>
              ) : synced.length ? (
                <div className="grid grid-cols-1 gap-x-5 gap-y-8 sm:grid-cols-2 lg:grid-cols-4">
                  {synced.map((l) => (
                    <div key={l.id} className="flex flex-col">
                      <ListingCard listing={l} saved={isSaved(l.id)} onSave={toggleSave} showTime />
                      <div className="space-y-1.5">
                        {l.description && (
                          <p className="line-clamp-2 text-[12px] leading-relaxed text-ink-soft">
                            {l.description}
                          </p>
                        )}
                        <p className="flex flex-wrap items-center gap-1.5 text-[11px] text-muted">
                          <FacebookGlyph className="h-3 w-3" />
                          {l.sourceAuthor ? (
                            <>
                              Posted by{" "}
                              <span className="font-semibold text-ink-soft">{l.sourceAuthor}</span>
                            </>
                          ) : (
                            "From the group"
                          )}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="flex flex-col items-start gap-3 rounded-card border border-dashed border-line bg-mist px-6 py-10 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <p className="font-display text-lg font-black text-ink">No group posts published yet</p>
                    <p className="mt-1 text-sm text-ink-soft">
                      Group posts appear here once an admin approves them.
                    </p>
                  </div>
                  <Link href="/browse" className="btn btn-secondary btn-sm">
                    Browse listings
                  </Link>
                </div>
              )}
            </div>
          </div>
        </section>

        {/* --------------------------------------------------------- how it works */}
        <section id="how" className="bg-mist py-14 sm:py-20">
          <div className="container-x">
            <SectionHead
              eyebrow="How it works"
              title="Three steps, no middleman"
              sub="The whole process runs in plain English. If something looks wrong, report the listing and an admin will look at it."
            />
            <div className="mt-9 grid gap-5 md:grid-cols-3">
              {STEPS.map((s) => (
                <div key={s.n} className="rounded-card bg-paper p-6 shadow-sm sm:p-7">
                  <span className="flex h-11 w-11 items-center justify-center rounded-full bg-pink-soft font-display text-[15px] font-black text-pink-deep">
                    {s.n}
                  </span>
                  <h3 className="mt-5 font-display text-[19px] font-black tracking-[-0.01em] text-ink">{s.title}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-ink-soft">{s.body}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* -------------------------------------------------------- landlord band */}
        <section className="bg-ink py-14 text-white sm:py-20">
          <div className="container-x grid gap-10 lg:grid-cols-[1.2fr_.8fr] lg:items-center">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-[.16em] text-white/55">
                For landlords and agents
              </p>
              <h2 className="mt-3 max-w-2xl font-display text-[32px] font-black leading-[1.03] tracking-[-0.03em] text-white sm:text-[44px]">
                List it yourself and keep the letting fee.
              </h2>
              <p className="mt-4 max-w-xl text-[15px] leading-relaxed text-white/70">
                Owners keep around $4,000–$5,000 a year per property by renting direct. Agents can list here
                too. Agents pay $8 for a four-week listing; private landlords list free.
              </p>
              <div className="mt-7 flex flex-wrap gap-3">
                <Link href="/register?role=landlord" className="btn bg-white text-ink hover:bg-mist">
                  I&apos;m listing a rental
                </Link>
                <Link
                  href="/register?role=agent"
                  className="btn border border-white/25 bg-transparent text-white hover:bg-white/10"
                >
                  For agents
                </Link>
              </div>
            </div>
            <dl className="grid grid-cols-2 gap-6 border-t border-white/15 pt-6 lg:border-l lg:border-t-0 lg:pl-10 lg:pt-0">
              {[
                ["Free", "for private landlords"],
                ["6", "photos per listing, max"],
                ["28 days", "for an $8 agent listing"],
                ["$0", "commission, ever"],
              ].map(([v, l]) => (
                <div key={l}>
                  <dd className="font-display text-[26px] font-black leading-none text-white">{v}</dd>
                  <dt className="mt-1.5 text-[12px] leading-snug text-white/60">{l}</dt>
                </div>
              ))}
            </dl>
          </div>
        </section>

        {/* ------------------------------------------------------------- pricing */}
        <section id="pricing" className="bg-mist py-14 sm:py-20">
          <div className="container-x">
            <SectionHead
              eyebrow="Pricing"
              title="Free to list. Pay only for more eyes."
              sub="No lock-in contracts and no commission. The featured and agent plans are optional."
            />
            <div className="mt-9 grid gap-5 lg:grid-cols-3">
              {PRICING.map((p) => (
                <div
                  key={p.name}
                  className={`flex flex-col rounded-card bg-paper p-6 sm:p-7 ${
                    p.tone === "highlight" ? "border-2 border-pink shadow-md" : "border border-line"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="font-display text-[19px] font-black text-ink">{p.name}</h3>
                    {p.tone === "highlight" && <span className="badge-new">Most popular</span>}
                  </div>
                  <div className="mt-4 flex items-baseline gap-1.5">
                    <span className="price text-[38px] leading-none">{p.price}</span>
                    <span className="text-[13px] text-muted">{p.unit}</span>
                  </div>
                  <p className="mt-3 text-sm leading-relaxed text-ink-soft">{p.blurb}</p>
                  <ul className="mt-5 flex-1 space-y-2.5 border-t border-line pt-5">
                    {p.features.map((f) => (
                      <li key={f} className="flex items-start gap-2 text-sm text-ink-soft">
                        <Icon name="check" className="mt-0.5 h-4 w-4 shrink-0 text-green" />
                        {f}
                      </li>
                    ))}
                  </ul>
                  <Link
                    href={p.href}
                    className={`mt-6 ${p.tone === "highlight" ? "btn btn-accent btn-block" : "btn btn-secondary btn-block"}`}
                  >
                    {p.cta}
                  </Link>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* -------------------------------------------------------------- safety */}
        <section id="safety" className="border-t border-line bg-paper py-12 sm:py-16">
          <div className="container-x grid gap-8 lg:grid-cols-[.9fr_1.1fr] lg:items-center">
            <div>
              <p className="eyebrow">Renting safely</p>
              <h2 className="mt-2 font-display text-[28px] font-black leading-tight tracking-[-0.02em] text-ink sm:text-[32px]">
                A few rules that protect everyone
              </h2>
              <p className="mt-3 max-w-md text-[15px] leading-relaxed text-ink-soft">
                Rent Hub checks owner identities, but the best protection is common sense at the door.
              </p>
            </div>
            <ul className="grid gap-3 sm:grid-cols-2">
              {[
                ["Inspect before you pay", "Never send a bond or holding deposit before you've seen the property."],
                ["Meet at the address", "Inspections happen at the property, with the owner or their agent."],
                ["Report anything odd", "Use the report button on a listing. An admin reviews every report."],
                ["Keep it on Rent Hub", "Messages stay in the app so there's a record if something goes wrong."],
              ].map(([t, b]) => (
                <li key={t} className="rounded-card border border-line bg-mist p-4">
                  <p className="flex items-center gap-2 text-sm font-bold text-ink">
                    <Icon name="shield" className="h-4 w-4 text-green" />
                    {t}
                  </p>
                  <p className="mt-1.5 text-[13px] leading-relaxed text-ink-soft">{b}</p>
                </li>
              ))}
            </ul>
          </div>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}
