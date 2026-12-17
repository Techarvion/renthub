"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  useAuth,
  getData,
  api,
  money,
  fmtDate,
  listingPhotos,
  propertyTypeLabel,
  parkingLabel,
  fullName,
  timeAgo,
} from "@/components/client";
import { useToast } from "@/components/ui";
import { SiteHeader, SiteFooter } from "@/components/site";
import { Icon } from "@/components/icons";
import { ListingCard, ListingPhoto, EmptyState, SectionHead } from "@/components/listings";
import { useFavourites } from "@/components/favourites";
import { ShareSheet } from "@/components/share";
import { MusicChip } from "@/components/music";
import LeafletMap from "@/components/Map";
import { TRAIN_LINES, SYDNEY_SUBURBS } from "@/lib/sydney.js";

const REPORT_REASONS = [
  ["scam", "Looks like a scam"],
  ["suspicious_pricing", "The price looks wrong"],
  ["discrimination", "Discriminatory language"],
  ["duplicate", "Duplicate listing"],
  ["other", "Something else"],
];

function groupSlots(slots) {
  const groups = new Map();
  slots
    .filter((s) => !s.booked && s.start > Date.now())
    .forEach((s) => {
      const key = new Date(s.start).toDateString();
      if (!groups.has(key)) groups.set(key, []);
      if (groups.get(key).length < 5) groups.get(key).push(s);
    });
  return [...groups.entries()].slice(0, 3).map(([key, items]) => ({
    label: new Date(key).toLocaleDateString("en-AU", { weekday: "short", day: "numeric", month: "short" }),
    items,
  }));
}

// Nearest train station to a listing, computed from the bundled Sydney data.
// The station list is the set of suburbs that appear on a named line.
const STATION_SUBURBS = (() => {
  const lines = Object.entries(TRAIN_LINES);
  const stations = [];
  const seen = new Set();
  for (const [line, stops] of lines) {
    for (const stop of stops) {
      const key = stop.toLowerCase();
      if (seen.has(key)) continue;
      const match = SYDNEY_SUBURBS.find((s) => s.name.toLowerCase() === key);
      if (!match) continue;
      seen.add(key);
      stations.push({ ...match, line });
    }
  }
  return stations;
})();

function nearestStation(lat, lng) {
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || !STATION_SUBURBS.length) return null;
  let best = null;
  for (const st of STATION_SUBURBS) {
    const dLat = (st.lat - lat) * Math.PI / 180;
    const dLng = (st.lng - lng) * Math.PI / 180;
    const a =
      Math.sin(dLat / 2) ** 2 +
      Math.cos((lat * Math.PI) / 180) * Math.cos((st.lat * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
    const km = 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    if (!best || km < best.km) best = { ...st, km };
  }
  return best;
}

export default function ListingDetailPage() {
  const { id } = useParams();
  const router = useRouter();
  const { user } = useAuth();
  const { toast } = useToast();
  const { isSaved, toggleSave } = useFavourites();

  const [listing, setListing] = useState(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [photo, setPhoto] = useState(0);
  const [expanded, setExpanded] = useState(false);
  const [slots, setSlots] = useState(null);
  const [slotsError, setSlotsError] = useState(false);
  const [booking, setBooking] = useState(0);
  const [shareOpen, setShareOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [reportReason, setReportReason] = useState("scam");
  const [reportDetail, setReportDetail] = useState("");
  const [reportBusy, setReportBusy] = useState(false);
  const [similar, setSimilar] = useState([]);

  const load = useCallback(async () => {
    setLoading(true);
    setNotFound(false);
    const r = await getData(`/api/listings/${id}`);
    if (!r.ok || !r.data?.listing) {
      setLoading(false);
      setNotFound(true);
      return;
    }
    setListing(r.data.listing);
    setLoading(false);
    setSlotsError(false);
    const s = await getData(`/api/inspections/slots?listingId=${encodeURIComponent(id)}&days=7`);
    if (s.ok) setSlots(s.data?.slots || []);
    else {
      setSlots([]);
      setSlotsError(true);
    }
    if (r.data.listing.suburb) {
      const sim = await getData(
        `/api/listings?suburb=${encodeURIComponent(r.data.listing.suburb)}&limit=4&sort=newest`
      );
      let picks = (sim.data?.listings || []).filter((l) => l.id !== r.data.listing.id);
      if (picks.length < 3) {
        const more = await getData(`/api/listings?limit=6&sort=newest`);
        const ids = new Set([r.data.listing.id, ...picks.map((l) => l.id)]);
        picks = [...picks, ...(more.data?.listings || []).filter((l) => !ids.has(l.id))];
      }
      setSimilar(picks.slice(0, 3));
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  const photos = useMemo(() => (listing ? listingPhotos(listing) : []), [listing]);
  const isOwner = user && listing?.landlord?.id === user.id;
  const grouped = useMemo(() => groupSlots(slots || []), [slots]);
  const station = useMemo(
    () => (listing ? nearestStation(listing.lat, listing.lng) : null),
    [listing]
  );

  async function book(slot) {
    if (!user) {
      toast("Log in to book an inspection.", "info");
      router.push("/login");
      return;
    }
    if (isOwner) {
      toast("This is your listing. Applicants book through their own account.", "info");
      return;
    }
    setBooking(slot);
    const r = await api("POST", "/api/inspections", { listingId: listing.id, slotStart: slot });
    setBooking(0);
    if (r.status === 201) {
      toast("Inspection booked. It's in your dashboard.", "success");
      const s = await getData(`/api/inspections/slots?listingId=${encodeURIComponent(id)}&days=7`);
      if (s.ok) setSlots(s.data?.slots || []);
    } else if (r.status === 401) {
      router.push("/login");
    } else {
      toast(r.json?.error || "Could not book that time.", "error");
    }
  }

  async function messageOwner() {
    if (!user) {
      router.push("/login");
      return;
    }
    const r = await api("POST", "/api/conversations", { listingId: listing.id });
    if (r.status === 200 || r.status === 201) {
      router.push(`/dashboard/messages?c=${r.json.data.conversation.id}`);
    } else if (r.status === 401) {
      router.push("/login");
    } else {
      toast(r.json?.error || "Could not open the conversation.", "error");
    }
  }

  async function submitReport(e) {
    e.preventDefault();
    if (!user) {
      toast("Log in to report a listing.", "info");
      router.push("/login");
      return;
    }
    setReportBusy(true);
    const r = await api("POST", `/api/listings/${listing.id}/report`, {
      reason: reportReason,
      detail: reportDetail,
    });
    setReportBusy(false);
    if (r.status === 201 || r.status === 200) {
      setReportOpen(false);
      setReportDetail("");
      toast("Thanks. An admin will review this listing.", "success");
    } else if (r.status === 401) {
      router.push("/login");
    } else {
      toast(r.json?.error || "Could not send the report.", "error");
    }
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-mist">
        <SiteHeader />
        <div className="container-x py-8">
          <div className="grid gap-8 lg:grid-cols-[1.6fr_.9fr]">
            <div>
              <div className="skeleton aspect-[4/3] w-full rounded-hero" />
              <div className="mt-6 skeleton h-8 w-3/4 rounded-lg" />
              <div className="mt-3 skeleton h-4 w-1/2 rounded" />
              <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
                {Array.from({ length: 4 }).map((_, i) => (
                  <div key={i} className="skeleton h-20 rounded-card" />
                ))}
              </div>
            </div>
            <div className="skeleton h-96 rounded-card" />
          </div>
        </div>
      </div>
    );
  }

  if (notFound || !listing) {
    return (
      <div className="min-h-screen bg-mist">
        <SiteHeader />
        <div className="container-x py-20">
          <EmptyState
            icon="search"
            title="This listing isn't available"
            body="It may have been leased, archived or removed. Plenty of other places are looking for a tenant."
            action={
              <Link href="/browse" className="btn btn-primary btn-sm">
                Browse rentals
              </Link>
            }
          />
        </div>
        <SiteFooter />
      </div>
    );
  }

  const l = listing;
  const synced = l.source === "facebook";
  const isAgent = !synced && (l.landlord?.isAgent === true || l.landlord?.agentBadge === true);
  const leased = l.status === "leased";
  const depositTaken = !!l.depositTaken;
  const longDescription = (l.description || "").length > 460;
  const description = expanded || !longDescription ? l.description : `${l.description.slice(0, 460).trim()}…`;
  const mapPoints = [{ id: l.id, lat: l.lat, lng: l.lng, price: l.rentPerWeek, label: l.suburb }];

  return (
    <div className="min-h-screen bg-mist pb-24 lg:pb-0">
      <SiteHeader />

      <div className="border-b border-line bg-paper">
        <div className="container-x flex flex-wrap items-center justify-between gap-3 py-3">
          <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-1.5 text-[13px] text-muted">
            <Link href="/" className="hover:text-ink">
              Home
            </Link>
            <Icon name="chevronRight" className="h-3.5 w-3.5 shrink-0" />
            <Link href="/browse" className="hover:text-ink">
              Rent
            </Link>
            <Icon name="chevronRight" className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate font-medium text-ink">{l.suburb}</span>
          </nav>
          <div className="flex items-center gap-2">
            <button type="button" onClick={() => setShareOpen(true)} className="btn btn-secondary btn-sm">
              <Icon name="share" className="h-4 w-4" />
              Share
            </button>
            <button
              type="button"
              onClick={() => toggleSave(l)}
              aria-pressed={isSaved(l.id)}
              className={`btn btn-sm ${isSaved(l.id) ? "btn-accent" : "btn-secondary"}`}
            >
              <Icon name="heart" className={`h-4 w-4 ${isSaved(l.id) ? "fill-current" : ""}`} />
              {isSaved(l.id) ? "Saved" : "Save"}
            </button>
          </div>
        </div>
      </div>

      <main className="container-x py-6 sm:py-8">
        <div className="grid gap-8 lg:grid-cols-[minmax(0,1.55fr)_minmax(320px,0.85fr)] lg:gap-10">
          <div className="min-w-0">
            {/* gallery */}
            <div className="relative overflow-hidden rounded-hero bg-mist-2">
              <ListingPhoto
                src={photos[photo] || photos[0]}
                alt={`${l.title}, photo ${photo + 1} of ${photos.length}`}
                className="aspect-[4/3] w-full object-cover sm:aspect-[16/10]"
                iconClass="h-12 w-12"
              />
              <span className="absolute bottom-3 left-3 rounded-full bg-ink/80 px-3 py-1.5 text-[12px] font-bold text-white">
                {photo + 1} / {photos.length}
              </span>
              {photos.length > 1 && (
                <>
                  <button
                    type="button"
                    aria-label="Previous photo"
                    onClick={() => setPhoto((p) => (p - 1 + photos.length) % photos.length)}
                    className="absolute left-3 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-paper/95 text-ink shadow-sm transition hover:bg-paper"
                  >
                    <Icon name="chevronLeft" className="h-5 w-5" />
                  </button>
                  <button
                    type="button"
                    aria-label="Next photo"
                    onClick={() => setPhoto((p) => (p + 1) % photos.length)}
                    className="absolute right-3 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-paper/95 text-ink shadow-sm transition hover:bg-paper"
                  >
                    <Icon name="chevronRight" className="h-5 w-5" />
                  </button>
                </>
              )}
            </div>

            {photos.length > 1 && (
              <div className="mt-3 grid grid-cols-6 gap-2" role="tablist" aria-label="Listing photos">
                {photos.map((src, i) => (
                  <button
                    key={`${src}-${i}`}
                    type="button"
                    role="tab"
                    aria-selected={photo === i}
                    aria-label={`Show photo ${i + 1}`}
                    onClick={() => setPhoto(i)}
                    className={`overflow-hidden rounded-lg border-2 transition ${
                      photo === i ? "border-pink" : "border-transparent opacity-80 hover:opacity-100"
                    }`}
                  >
                    <ListingPhoto src={src} alt="" className="aspect-[4/3] w-full object-cover" iconClass="h-5 w-5" />
                  </button>
                ))}
              </div>
            )}

            {/* title block */}
            <div className="mt-6">
              <div className="flex flex-wrap items-center gap-1.5">
                {leased && <span className="badge-leased">Leased</span>}
                {!leased && depositTaken && <span className="badge-leased">Deposit taken</span>}
                {!leased && depositTaken && <span className="badge-leased">Deposit taken</span>}
                {synced && <span className="badge-synced">Synced from Facebook</span>}
                {l.landlord?.verified && !synced && <span className="badge-verified">Verified landlord</span>}
                {isAgent && <span className="badge-agent">Agent</span>}
                {l.featured && <span className="badge-new">Featured</span>}
              </div>
              <h1 className="mt-3 font-display text-[28px] font-black leading-[1.08] tracking-[-0.025em] text-ink sm:text-[36px]">
                {l.title}
              </h1>
              <p className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-[14px] text-ink-soft">
                <span className="inline-flex items-center gap-1.5">
                  <Icon name="pin" className="h-4 w-4 text-muted" />
                  {l.address || l.suburb}
                  {l.address && l.suburb && !String(l.address).toLowerCase().includes(String(l.suburb).toLowerCase())
                    ? `, ${l.suburb}`
                    : ""}{" "}
                  NSW {l.postcode}
                </span>
              </p>
              {synced && (
                <div className="mt-3 flex flex-wrap items-center gap-2 rounded-xl bg-pink-soft px-3.5 py-2.5 text-[13px] text-pink-deep">
                  <span aria-hidden="true" className="font-display text-base font-black">f</span>
                  <span>
                    Synced from the Landlords &amp; Tenants Direct Facebook group
                    {l.sourceAuthor ? `, posted by ${l.sourceAuthor}` : ""}. Approved by an admin.
                  </span>
                  {l.sourceUrl && (
                    <a href={l.sourceUrl} target="_blank" rel="noopener noreferrer" className="font-bold underline">
                      View original post
                    </a>
                  )}
                </div>
              )}
            </div>

            {/* facts */}
            <div className="mt-5 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              {[
                ["bed", l.beds ? `${l.beds} bedroom${l.beds > 1 ? "s" : ""}` : "Studio"],
                ["bath", `${l.baths} bathroom${l.baths > 1 ? "s" : ""}`],
                ["car", parkingLabel(l.parking)],
                ["calendar", l.availableDate || "Available now"],
              ].map(([icon, value]) => (
                <div key={icon} className="rounded-card border border-line bg-paper p-3.5">
                  <Icon name={icon} className="h-5 w-5 text-ink" />
                  <p className="mt-2 text-[13px] font-semibold leading-snug text-ink">{value}</p>
                </div>
              ))}
            </div>

            {/* description */}
            <section className="mt-7">
              <h2 className="font-display text-[20px] font-black tracking-[-0.01em] text-ink">About this home</h2>
              <p className="mt-2.5 whitespace-pre-line text-[15px] leading-relaxed text-ink-soft">{description}</p>
              {longDescription && (
                <button
                  type="button"
                  onClick={() => setExpanded((v) => !v)}
                  className="mt-2 text-[13px] font-bold text-pink hover:text-pink-deep"
                >
                  {expanded ? "Show less" : "Read more"}
                </button>
              )}
            </section>

            {/* inspections */}
            <section className="mt-8">
              <div className="flex flex-wrap items-end justify-between gap-3">
                <div>
                  <h2 className="font-display text-[20px] font-black tracking-[-0.01em] text-ink">Inspection times</h2>
                  <p className="mt-1 text-[13px] text-muted">15-minute slots. Pick one and meet the owner there.</p>
                </div>
                <Link href="/dashboard/inspections" className="text-[13px] font-bold text-pink hover:text-pink-deep">
                  My inspections
                </Link>
              </div>

              {slots === null && (
                <div className="mt-4 grid gap-3 sm:grid-cols-3">
                  {Array.from({ length: 3 }).map((_, i) => (
                    <div key={i} className="skeleton h-28 rounded-card" />
                  ))}
                </div>
              )}

              {slots !== null && grouped.length === 0 && (
                <div className="mt-4 rounded-card border border-line bg-paper p-5 text-sm text-ink-soft">
                  No inspection times are open this week.{" "}
                  {slotsError ? "The booking service didn't respond. " : ""}
                  <button type="button" onClick={messageOwner} className="link">
                    Message the landlord
                  </button>{" "}
                  to arrange one.
                </div>
              )}

              {grouped.length > 0 && (
                <div className="mt-4 grid gap-3 sm:grid-cols-3">
                  {grouped.map((g) => (
                    <div key={g.label} className="rounded-card border border-line bg-paper p-4">
                      <p className="text-[13px] font-bold text-ink">{g.label}</p>
                      <div className="mt-2.5 flex flex-wrap gap-1.5">
                        {g.items.map((s) => (
                          <button
                            key={s.start}
                            type="button"
                            disabled={booking === s.start}
                            onClick={() => book(s.start)}
                            className="rounded-full border border-line px-2.5 py-1.5 text-[12px] font-semibold text-ink-soft transition hover:border-ink hover:text-ink disabled:opacity-50"
                          >
                            {booking === s.start
                              ? "Booking…"
                              : new Date(s.start).toLocaleTimeString("en-AU", {
                                  hour: "numeric",
                                  minute: "2-digit",
                                })}
                          </button>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* location */}
            <section className="mt-8">
              <h2 className="font-display text-[20px] font-black tracking-[-0.01em] text-ink">Where it is</h2>
              <p className="mt-1 text-[13px] text-muted">{l.suburb} NSW {l.postcode}</p>
              <div className="mt-3">
                <LeafletMap points={mapPoints} height={300} />
              </div>
              <a
                href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
                  `${l.address}, ${l.suburb} NSW ${l.postcode}`
                )}`}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-3 inline-flex items-center gap-1.5 text-[13px] font-bold text-pink hover:text-pink-deep"
              >
                Get directions
                <Icon name="external" className="h-3.5 w-3.5" />
              </a>
            </section>

            {/* what's nearby */}
            <section className="mt-8">
              <h2 className="font-display text-[20px] font-black tracking-[-0.01em] text-ink">What&apos;s nearby</h2>
              <div className="mt-3 rounded-card border border-line bg-paper p-4">
                {station ? (
                  <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5 text-[14px]">
                    <span className="flex h-9 w-9 items-center justify-center rounded-full bg-pink-soft text-pink-deep">
                      <Icon name="map" className="h-4 w-4" />
                    </span>
                    <span>
                      <span className="font-semibold text-ink">{station.name} station</span>
                      <span className="text-ink-soft">
                        {" "}· {station.km < 0.1 ? "under 100 m" : station.km < 1 ? `${Math.round(station.km * 1000)} m` : `${station.km.toFixed(1)} km`} away
                      </span>
                    </span>
                    <span className="badge-agent">{station.line}</span>
                  </div>
                ) : (
                  <p className="text-[13px] text-ink-soft">
                    Set the address precisely and the nearest station will show here.
                  </p>
                )}
                <p className="mt-2.5 text-[12px] text-muted">
                  Straight-line distance from the property address. Check the trip planner for your commute.
                </p>
              </div>
            </section>

            {/* safety */}
            <section id="safety" className="mt-8 rounded-card border border-line bg-paper p-5">
              <h2 className="flex items-center gap-2 font-display text-[18px] font-black text-ink">
                <Icon name="shield" className="h-5 w-5 text-green" />
                Renting safely
              </h2>
              <ul className="mt-2.5 space-y-1.5 text-[13px] leading-relaxed text-ink-soft">
                <li>· Inspect the property before sending any bond or holding deposit.</li>
                <li>· Keep messages on Rent Hub so there is a record of what was agreed.</li>
                <li>· Rent Hub never asks you to pay a fee to view a listing.</li>
                <li>
                  ·{" "}
                  <button type="button" onClick={() => setReportOpen(true)} className="link">
                    Report this listing
                  </button>{" "}
                  if something looks wrong.
                </li>
              </ul>
            </section>
          </div>

          {/* sidebar */}
          <aside className="lg:sticky lg:top-[84px] lg:self-start">
            <div className="rounded-card bg-paper p-5 shadow-sm sm:p-6">
              <div className="flex items-end justify-between gap-3">
                <div>
                  <p className="eyebrow">Rent</p>
                  <p className="mt-1 flex items-baseline gap-1.5">
                    {l.rentPerWeek > 0 ? (
                      <>
                        <span className="price text-[36px] leading-none">{money(l.rentPerWeek)}</span>
                        <span className="price-suffix">/wk</span>
                      </>
                    ) : (
                      <span className="font-display text-[20px] font-black leading-none text-ink">Rent on application</span>
                    )}
                  </p>
                </div>
                {leased && <span className="badge-leased">Leased</span>}
                {!leased && depositTaken && <span className="badge-leased">Deposit taken</span>}
                {!leased && depositTaken && <span className="badge-leased">Deposit taken</span>}
              </div>
              <dl className="mt-4 grid grid-cols-2 gap-3 border-t border-line pt-4 text-[13px]">
                <div>
                  <dt className="text-muted">Bond</dt>
                  <dd className="mt-0.5 font-semibold text-ink">{money(l.bond)}</dd>
                </div>
                <div>
                  <dt className="text-muted">Available</dt>
                  <dd className="mt-0.5 font-semibold text-ink">{l.availableDate || "Now"}</dd>
                </div>
                <div>
                  <dt className="text-muted">Property</dt>
                  <dd className="mt-0.5 font-semibold text-ink">{propertyTypeLabel(l.propertyType)}</dd>
                </div>
                <div>
                  <dt className="text-muted">Listed</dt>
                  <dd className="mt-0.5 font-semibold text-ink">{timeAgo(l.createdAt)}</dd>
                </div>
              </dl>

              {l.music && (
                <div className="mt-4">
                  <MusicChip music={l.music} />
                </div>
              )}

              <div className="mt-5 space-y-2.5">
                {isOwner ? (
                  <Link href="/dashboard" className="btn btn-primary btn-block">
                    Manage this listing
                  </Link>
                ) : (
                  <button type="button" onClick={messageOwner} className="btn btn-accent btn-block">
                    <Icon name="message" className="h-4 w-4" />
                    Message the landlord
                  </button>
                )}
                {!isOwner && (
                  <button
                    type="button"
                    onClick={() => {
                      const first = grouped[0]?.items?.[0];
                      if (first) book(first.start);
                      else {
                        toast("No times open. Message the landlord to arrange one.", "info");
                      }
                    }}
                    className="btn btn-secondary btn-block"
                  >
                    <Icon name="calendar" className="h-4 w-4" />
                    Book an inspection
                  </button>
                )}
              </div>
              <p className="mt-3 text-center text-[12px] leading-relaxed text-muted">
                Your phone number stays private until you choose to share it.
              </p>
            </div>

            {l.landlord && (
              <div className="mt-4 rounded-card border border-line bg-paper p-5">
                <p className="eyebrow">Listed by</p>
                <div className="mt-3 flex items-center gap-3">
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-mist-2 font-display text-base font-black text-ink">
                    {l.landlord.firstName?.[0] || "?"}
                  </span>
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-ink">
                      {fullName(l.landlord) || "Owner"} {l.landlord.lastName ? "" : ""}
                    </p>
                    <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[12px] text-muted">
                      {l.landlord.verified && !synced && <span className="badge-verified">Verified</span>}
                      {isAgent && <span className="badge-agent">{l.landlord.company || "Agent"}</span>}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setReportOpen(true)}
                  className="mt-4 inline-flex items-center gap-1.5 text-[12px] font-semibold text-muted transition hover:text-red"
                >
                  <Icon name="flag" className="h-3.5 w-3.5" />
                  Report this listing
                </button>
              </div>
            )}
          </aside>
        </div>

        {/* similar */}
        {similar.length > 0 && (
          <section className="mt-12">
            <SectionHead
              eyebrow={`More in ${l.suburb}`}
              title="Similar rentals nearby"
              action={
                <Link href={`/browse?suburb=${encodeURIComponent(l.suburb)}`} className="btn btn-secondary btn-sm">
                  See all
                  <Icon name="arrowRight" className="h-4 w-4" />
                </Link>
              }
            />
            <div className="mt-6 grid grid-cols-1 gap-x-5 gap-y-8 sm:grid-cols-2 lg:grid-cols-3">
              {similar.map((s) => (
                <ListingCard key={s.id} listing={s} saved={isSaved(s.id)} onSave={toggleSave} />
              ))}
            </div>
          </section>
        )}
      </main>

      {/* sticky mobile action bar */}
      <div className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-paper/95 px-4 pb-safe pt-3 backdrop-blur lg:hidden">
        <div className="mx-auto flex max-w-lg items-center gap-3">
          <div className="min-w-0 flex-1">
            <p className="flex items-baseline gap-1">
              {l.rentPerWeek > 0 ? (
                <>
                  <span className="price text-[22px] leading-none">{money(l.rentPerWeek)}</span>
                  <span className="price-suffix">/wk</span>
                </>
              ) : (
                <span className="font-display text-[15px] font-black leading-none text-ink">Rent on application</span>
              )}
            </p>
            <p className="truncate text-[11px] text-muted">{l.suburb} · {propertyTypeLabel(l.propertyType)}</p>
          </div>
          <button type="button" onClick={() => setShareOpen(true)} aria-label="Share this listing" className="btn btn-secondary h-11 w-11 !px-0">
            <Icon name="share" className="h-5 w-5" />
          </button>
          {isOwner ? (
            <Link href="/dashboard" className="btn btn-primary h-11 px-5">Manage</Link>
          ) : (
            <button type="button" onClick={messageOwner} className="btn btn-accent h-11 px-5">
              Message
            </button>
          )}
        </div>
      </div>

      <ShareSheet open={shareOpen} onClose={() => setShareOpen(false)} listing={l} />

      {/* report dialog */}
      {reportOpen && (
        <div className="fixed inset-0 z-[110] flex items-end justify-center sm:items-center">
          <div className="absolute inset-0 bg-ink/40 animate-fade-in" onClick={() => setReportOpen(false)} aria-hidden="true" />
          <form
            onSubmit={submitReport}
            role="dialog"
            aria-modal="true"
            aria-labelledby="report-title"
            className="relative w-full max-w-md rounded-t-sheet bg-paper p-5 shadow-lg animate-sheet-up sm:rounded-sheet sm:p-6"
          >
            <div className="flex items-start justify-between gap-4">
              <h2 id="report-title" className="font-display text-[22px] font-black tracking-tight text-ink">
                Report this listing
              </h2>
              <button
                type="button"
                onClick={() => setReportOpen(false)}
                aria-label="Close report form"
                className="flex h-9 w-9 items-center justify-center rounded-full text-muted hover:bg-mist hover:text-ink"
              >
                <Icon name="x" className="h-5 w-5" />
              </button>
            </div>
            <p className="mt-1 text-sm text-ink-soft">An admin reviews every report. The owner isn&apos;t told who reported it.</p>
            <label htmlFor="report-reason" className="label mt-5">What&apos;s wrong?</label>
            <select id="report-reason" className="input" value={reportReason} onChange={(e) => setReportReason(e.target.value)}>
              {REPORT_REASONS.map(([v, label]) => (
                <option key={v} value={v}>{label}</option>
              ))}
            </select>
            <label htmlFor="report-detail" className="label mt-4">Anything else? (optional)</label>
            <textarea
              id="report-detail"
              className="input min-h-24"
              value={reportDetail}
              maxLength={500}
              onChange={(e) => setReportDetail(e.target.value)}
              placeholder="What did you notice?"
            />
            <div className="mt-5 flex justify-end gap-2">
              <button type="button" onClick={() => setReportOpen(false)} className="btn btn-ghost">Cancel</button>
              <button type="submit" className="btn btn-danger" disabled={reportBusy}>
                {reportBusy ? "Sending…" : "Send report"}
              </button>
            </div>
          </form>
        </div>
      )}

      <SiteFooter />
    </div>
  );
}
