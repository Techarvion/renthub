"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  useAuth,
  api,
  getData,
  money,
  firstPhoto,
  propertyTypeLabel,
  parkingLabel,
  fullName,
} from "@/components/client";
import { useToast } from "@/components/ui";
import { SiteHeader } from "@/components/site";
import { Icon } from "@/components/icons";
import { ListingPhoto } from "@/components/listings";

const SWIPE_PX = 96;
const ANIM_MS = 220;

export default function DiscoverPage() {
  const router = useRouter();
  const { user } = useAuth();
  const { toast } = useToast();

  const [deck, setDeck] = useState(null);
  const [idx, setIdx] = useState(0);
  const [history, setHistory] = useState([]);
  const [drag, setDrag] = useState({ x: 0, y: 0, active: false });
  const [leaving, setLeaving] = useState(null);
  const [error, setError] = useState(false);
  const [reduced, setReduced] = useState(false);
  const startRef = useRef({ x: 0, y: 0 });
  const dragRef = useRef({ x: 0, y: 0, active: false });
  const busyRef = useRef(false);

  const load = useCallback(async () => {
    setError(false);
    setDeck(null);
    setIdx(0);
    setHistory([]);
    const r = await getData("/api/listings?limit=60&sort=featured");
    if (!r.ok) {
      setError(true);
      setDeck([]);
      return;
    }
    setDeck(r.data?.listings || []);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => setReduced(mq.matches);
    sync();
    mq.addEventListener?.("change", sync);
    return () => mq.removeEventListener?.("change", sync);
  }, []);

  const listing = deck && idx < deck.length ? deck[idx] : null;
  const next = deck && idx + 1 < deck.length ? deck[idx + 1] : null;
  const after = deck && idx + 2 < deck.length ? deck[idx + 2] : null;
  const savedCount = useMemo(() => history.filter((h) => h.direction === "right").length, [history]);
  const seen = deck ? Math.min(idx, deck.length) : 0;

  const swipe = useCallback(
    async (direction) => {
      if (!listing || busyRef.current || leaving) return;
      busyRef.current = true;
      setLeaving(direction);
      setHistory((h) => [...h, { id: listing.id, direction }]);
      if (direction === "right") {
        if (user) {
          const r = await api("POST", "/api/favourites", { listingId: listing.id });
          if (r.status >= 400) toast(r.json?.error || "Couldn't save that home.", "error");
        } else {
          toast("Log in to keep your favourites. You can keep swiping for now.", "info");
        }
      }
      window.setTimeout(
        () => {
          setLeaving(null);
          setDrag({ x: 0, y: 0, active: false });
          dragRef.current = { x: 0, y: 0, active: false };
          setIdx((i) => i + 1);
          busyRef.current = false;
        },
        reduced ? 0 : ANIM_MS
      );
    },
    [leaving, listing, reduced, toast, user]
  );

  const undo = useCallback(async () => {
    if (busyRef.current || leaving || history.length === 0) return;
    const last = history[history.length - 1];
    setHistory((h) => h.slice(0, -1));
    setIdx((i) => Math.max(0, i - 1));
    setDrag({ x: 0, y: 0, active: false });
    if (last.direction === "right" && user) {
      const r = await api("DELETE", `/api/favourites/${last.id}`);
      if (r.status >= 400) toast("Undone, but the save may not have cleared.", "error");
    }
  }, [history, leaving, toast, user]);

  /* keyboard */
  useEffect(() => {
    function onKey(e) {
      const tag = e.target?.tagName;
      if (["INPUT", "TEXTAREA", "SELECT"].includes(tag) || e.target?.isContentEditable) return;
      if (e.key === "ArrowRight" || e.key === "s" || e.key === "S") {
        e.preventDefault();
        swipe("right");
      } else if (e.key === "ArrowLeft" || e.key === "x" || e.key === "X") {
        e.preventDefault();
        swipe("left");
      } else if (e.key === "u" || e.key === "U" || e.key === "Backspace") {
        e.preventDefault();
        undo();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [swipe, undo]);

  /* pointer / touch drag */
  function onPointerDown(e) {
    if (!listing || leaving || e.button === 2) return;
    if (e.pointerType === "mouse" && e.button !== 0) return;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    startRef.current = { x: e.clientX, y: e.clientY };
    dragRef.current = { x: 0, y: 0, active: true };
    setDrag({ x: 0, y: 0, active: true });
  }
  function onPointerMove(e) {
    if (!dragRef.current.active) return;
    const x = e.clientX - startRef.current.x;
    const y = e.clientY - startRef.current.y;
    dragRef.current = { x, y, active: true };
    setDrag({ x, y, active: true });
  }
  function onPointerEnd() {
    if (!dragRef.current.active) return;
    const { x } = dragRef.current;
    dragRef.current = { x: 0, y: 0, active: false };
    setDrag({ x: 0, y: 0, active: false });
    if (x > SWIPE_PX) swipe("right");
    else if (x < -SWIPE_PX) swipe("left");
  }

  const x = leaving ? (leaving === "right" ? 700 : -700) : drag.x;
  const y = leaving ? -20 : drag.y * 0.35;
  const rot = x / 22;
  const stampOpacity = Math.min(1, Math.abs(drag.x) / 120);
  const cardTransform = `translate3d(${x}px, ${y}px, 0) rotate(${rot}deg)`;

  return (
    <div className="flex min-h-screen flex-col bg-mist">
      <SiteHeader />

      <main className="flex flex-1 flex-col">
        <div className="container-x flex-1 py-6 lg:py-8">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="eyebrow flex items-center gap-1.5">
                <Icon name="heart" className="h-3.5 w-3.5 fill-current text-pink" />
                Discover
              </p>
              <h1 className="mt-1.5 font-display text-[28px] font-black leading-tight tracking-[-0.03em] text-ink sm:text-[34px]">
                Swipe through Sydney rentals
              </h1>
              <p className="mt-1.5 hidden max-w-xl text-[14px] leading-relaxed text-ink-soft sm:block">
                Swipe right to save a home, left to skip. Every card is a live listing. Tap Open detail when
                you want the full story.
              </p>
            </div>
            <Link href="/browse" className="btn btn-secondary btn-sm">
              <Icon name="grid" className="h-4 w-4" />
              Browse as a list
            </Link>
          </div>

          <div className="mt-5 grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px] lg:items-start">
            {/* deck */}
            <div className="flex flex-col items-center">
              <div
                className="relative h-[calc(100dvh-380px)] max-h-[560px] min-h-[360px] w-full max-w-[420px] select-none lg:h-[min(64vh,580px)] lg:max-h-[580px]"
                aria-live="polite"
              >
                {deck === null && <div className="skeleton absolute inset-0 rounded-hero" />}

                {deck && deck.length === 0 && !error && (
                  <div className="absolute inset-0 flex flex-col items-center justify-center rounded-hero border border-dashed border-line bg-paper px-6 text-center">
                    <Icon name="home" className="h-8 w-8 text-muted" />
                    <p className="mt-3 font-display text-[19px] font-black text-ink">No rentals are live right now</p>
                    <p className="mt-1 text-[13px] text-ink-soft">Check back shortly, or browse the full list.</p>
                  </div>
                )}

                {error && (
                  <div className="absolute inset-0 flex flex-col items-center justify-center rounded-hero border border-line bg-paper px-6 text-center">
                    <p className="font-display text-[19px] font-black text-ink">The deck didn&apos;t load</p>
                    <p className="mt-1 text-[13px] text-ink-soft">Check your connection and try again.</p>
                    <button type="button" onClick={load} className="btn btn-secondary btn-sm mt-4">
                      <Icon name="refresh" className="h-4 w-4" />
                      Try again
                    </button>
                  </div>
                )}

                {/* cards behind the top one */}
                {after && (
                  <div
                    aria-hidden="true"
                    className="absolute inset-0 overflow-hidden rounded-hero bg-paper shadow-sm"
                    style={{ transform: "translateY(22px) scale(.93)", opacity: 0.55 }}
                  >
                    <ListingPhoto src={firstPhoto(after)} alt="" className="h-full w-full object-cover" />
                  </div>
                )}
                {next && (
                  <div
                    aria-hidden="true"
                    className="absolute inset-0 overflow-hidden rounded-hero bg-paper shadow-md"
                    style={{ transform: "translateY(11px) scale(.965)", opacity: 0.8 }}
                  >
                    <ListingPhoto src={firstPhoto(next)} alt="" className="h-full w-full object-cover" />
                  </div>
                )}

                {listing && (
                  <div
                    role="group"
                    aria-roledescription="listing card"
                    aria-label={`${listing.title}, ${listing.suburb}, ${money(listing.rentPerWeek)} per week. Card ${idx + 1} of ${deck.length}.`}
                    tabIndex={0}
                    onPointerDown={onPointerDown}
                    onPointerMove={onPointerMove}
                    onPointerUp={onPointerEnd}
                    onPointerCancel={onPointerEnd}
                    onDragStart={(e) => e.preventDefault()}
                    className="absolute inset-0 cursor-grab touch-none overflow-hidden rounded-hero bg-paper shadow-lg active:cursor-grabbing"
                    style={{
                      transform: cardTransform,
                      transition: drag.active
                        ? "none"
                        : `transform ${reduced ? 0 : ANIM_MS}ms cubic-bezier(.2,.7,.2,1), opacity ${reduced ? 0 : ANIM_MS}ms ease`,
                      opacity: leaving ? 0 : 1,
                      willChange: "transform",
                    }}
                  >
                    <div className="relative h-[58%] bg-mist-2">
                      <ListingPhoto
                        src={firstPhoto(listing)}
                        alt={`${listing.title}, ${listing.suburb}`}
                        className="h-full w-full object-cover"
                        iconClass="h-12 w-12"
                      />
                      <div className="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between p-3">
                        <span className="flex flex-wrap gap-1.5">
                          {listing.source === "facebook" && <span className="badge-synced">Synced</span>}
                          {listing.landlord?.verified && listing.source !== "facebook" && (
                            <span className="badge-verified">Verified</span>
                          )}
                          {(listing.landlord?.isAgent === true || listing.landlord?.role === "agent") &&
                            listing.source !== "facebook" && <span className="badge-agent">Agent</span>}
                          {listing.featured && <span className="badge-new">Featured</span>}
                        </span>
                        <span className="inline-flex h-7 items-center gap-1.5 rounded-full bg-paper/95 px-2.5 text-[11px] font-bold text-ink shadow-sm">
                          <Icon name="camera" className="h-3.5 w-3.5" />
                          {listing.photoCount || listing.photos?.length || 1}
                        </span>
                      </div>

                      {/* swipe stamps */}
                      <div
                        className="pointer-events-none absolute left-5 top-16 -rotate-12 rounded-lg border-[3px] border-pink px-3 py-1.5 font-display text-[22px] font-black uppercase tracking-wide text-pink"
                        style={{ opacity: drag.x > 24 ? stampOpacity : 0 }}
                      >
                        Save
                      </div>
                      <div
                        className="pointer-events-none absolute right-5 top-16 rotate-12 rounded-lg border-[3px] border-ink px-3 py-1.5 font-display text-[22px] font-black uppercase tracking-wide text-ink"
                        style={{ opacity: drag.x < -24 ? stampOpacity : 0 }}
                      >
                        Skip
                      </div>
                    </div>

                    <div className="flex h-[42%] flex-col p-4 sm:p-5">
                      <div className="flex items-baseline gap-1">
                        {listing.rentPerWeek > 0 ? (
                          <>
                            <span className="price text-[28px] leading-none">{money(listing.rentPerWeek)}</span>
                            <span className="price-suffix">/wk</span>
                          </>
                        ) : (
                          <span className="font-display text-[17px] font-black text-ink">Rent on application</span>
                        )}
                      </div>
                      <h2 className="mt-2 line-clamp-2 font-sans text-[16px] font-semibold leading-snug text-ink">
                        {listing.title}
                      </h2>
                      <p className="mt-1 text-[13px] font-medium text-muted">
                        {listing.suburb}
                        {listing.postcode ? ` ${listing.postcode}` : ""} · {propertyTypeLabel(listing.propertyType)}
                      </p>
                      <p className="mt-2 text-[12px] text-muted">
                        {[listing.beds ? `${listing.beds} bed` : "Studio", `${listing.baths} bath`, parkingLabel(listing.parking)]
                          .filter(Boolean)
                          .join(" · ")}
                        {listing.source === "facebook" && listing.sourceAuthor
                          ? ` · via ${listing.sourceAuthor}`
                          : ""}
                      </p>
                      {listing.description && (
                        <p className="mt-2 hidden text-[12px] leading-relaxed text-ink-soft sm:line-clamp-1">
                          {listing.description}
                        </p>
                      )}
                    </div>
                  </div>
                )}

                {/* end state */}
                {deck && deck.length > 0 && idx >= deck.length && (
                  <div className="absolute inset-0 flex flex-col items-center justify-center rounded-hero border border-line bg-paper px-6 text-center shadow-sm">
                    <span className="flex h-14 w-14 items-center justify-center rounded-full bg-pink-soft text-pink-deep">
                      <Icon name="heart" className="h-7 w-7 fill-current" />
                    </span>
                    <p className="mt-4 font-display text-[22px] font-black tracking-tight text-ink">
                      That&apos;s every rental for now
                    </p>
                    <p className="mt-1 max-w-xs text-[13px] leading-relaxed text-ink-soft">
                      You went through {deck.length} {deck.length === 1 ? "home" : "homes"} and saved{" "}
                      {savedCount}. New listings land every day.
                    </p>
                    <div className="mt-5 flex flex-wrap justify-center gap-2">
                      <button type="button" onClick={load} className="btn btn-primary btn-sm">
                        <Icon name="refresh" className="h-4 w-4" />
                        Start again
                      </button>
                      <Link href={user ? "/dashboard" : "/browse"} className="btn btn-secondary btn-sm">
                        {user ? "See my saved homes" : "Browse all rentals"}
                      </Link>
                    </div>
                  </div>
                )}
              </div>

              {/* controls */}
              <div className="mt-5 flex w-full max-w-[420px] items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => swipe("left")}
                  disabled={!listing || !!leaving}
                  aria-label="Skip this home"
                  className="flex h-14 w-14 items-center justify-center rounded-full border border-line bg-paper text-ink shadow-sm transition active:scale-90 disabled:opacity-40"
                >
                  <Icon name="x" className="h-6 w-6" />
                </button>
                <button
                  type="button"
                  onClick={undo}
                  disabled={history.length === 0 || !!leaving}
                  aria-label="Undo the last swipe"
                  className="flex h-12 w-12 items-center justify-center rounded-full border border-line bg-paper text-ink-soft shadow-sm transition active:scale-90 disabled:opacity-40"
                >
                  <Icon name="refresh" className="h-5 w-5 -scale-x-100" />
                </button>
                <button
                  type="button"
                  onClick={() => router.push(`/listing/${listing.id}`)}
                  disabled={!listing}
                  aria-label="Open this listing in full"
                  className="flex h-12 w-12 items-center justify-center rounded-full border border-line bg-paper text-ink-soft shadow-sm transition active:scale-90 disabled:opacity-40"
                >
                  <Icon name="external" className="h-5 w-5" />
                </button>
                <button
                  type="button"
                  onClick={() => swipe("right")}
                  disabled={!listing || !!leaving}
                  aria-label="Save this home"
                  className="flex h-14 w-14 items-center justify-center rounded-full bg-pink text-white shadow-md transition hover:bg-pink-deep active:scale-90 disabled:opacity-40"
                >
                  <Icon name="heart" className="h-6 w-6 fill-current" />
                </button>
              </div>

              <div className="mt-3 flex w-full max-w-[420px] items-center justify-between gap-3 text-[12px] text-muted">
                <span>Skip</span>
                <span className="font-semibold text-ink-soft" aria-live="polite">
                  {deck && deck.length > 0 ? `${Math.min(idx + 1, deck.length)} of ${deck.length}` : "0 of 0"}
                </span>
                <span>Save</span>
              </div>
              <div className="mt-1 h-1 w-full max-w-[420px] overflow-hidden rounded-full bg-mist-2">
                <div
                  className="h-full rounded-full bg-pink transition-[width] duration-200"
                  style={{ width: deck?.length ? `${(seen / deck.length) * 100}%` : "0%" }}
                />
              </div>
            </div>

            {/* tips / context */}
            <aside className="hidden lg:block">
              <div className="rounded-card border border-line bg-paper p-5">
                <h2 className="font-display text-[17px] font-black text-ink">How it works</h2>
                <ul className="mt-3 space-y-2.5 text-[13px] leading-relaxed text-ink-soft">
                  <li className="flex gap-2">
                    <Icon name="heart" className="mt-0.5 h-4 w-4 shrink-0 fill-current text-pink" />
                    <span>
                      Swipe right, or press{" "}
                      <kbd className="whitespace-nowrap rounded border border-line bg-mist px-1.5 py-0.5 text-[11px]">→</kbd>{" "}
                      to save.
                    </span>
                  </li>
                  <li className="flex gap-2">
                    <Icon name="x" className="mt-0.5 h-4 w-4 shrink-0 text-ink-soft" />
                    <span>
                      Swipe left, or press{" "}
                      <kbd className="whitespace-nowrap rounded border border-line bg-mist px-1.5 py-0.5 text-[11px]">←</kbd>{" "}
                      to skip.
                    </span>
                  </li>
                  <li className="flex gap-2">
                    <Icon name="refresh" className="mt-0.5 h-4 w-4 shrink-0 text-ink-soft" />
                    <span>
                      Press{" "}
                      <kbd className="whitespace-nowrap rounded border border-line bg-mist px-1.5 py-0.5 text-[11px]">U</kbd>{" "}
                      to undo the last card.
                    </span>
                  </li>
                </ul>
                <div className="mt-4 flex items-center justify-between border-t border-line pt-3 text-[12px]">
                  <span className="text-muted">Saved this session</span>
                  <span className="font-display text-[18px] font-black text-pink">{savedCount}</span>
                </div>
                {user && user.role !== "admin" ? (
                  <Link href="/dashboard" className="mt-4 inline-flex items-center gap-1.5 text-[13px] font-bold text-pink hover:text-pink-deep">
                    See my saved homes
                    <Icon name="arrowRight" className="h-3.5 w-3.5" />
                  </Link>
                ) : user ? (
                  <Link href="/browse" className="mt-4 inline-flex items-center gap-1.5 text-[13px] font-bold text-pink hover:text-pink-deep">
                    Browse all rentals
                    <Icon name="arrowRight" className="h-3.5 w-3.5" />
                  </Link>
                ) : (
                  <Link href="/login" className="mt-4 inline-flex items-center gap-1.5 text-[13px] font-bold text-pink hover:text-pink-deep">
                    Log in to keep your saves
                    <Icon name="arrowRight" className="h-3.5 w-3.5" />
                  </Link>
                )}
              </div>
              <p className="mt-3 px-1 text-[12px] leading-relaxed text-muted">
                Cards use the same live listings as Browse. Saving adds the home to your shortlist. Nothing is
                sent to the owner until you message them.
              </p>
            </aside>
          </div>
        </div>
      </main>
    </div>
  );
}
