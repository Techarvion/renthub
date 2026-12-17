"use client";

import Link from "next/link";
import { useState } from "react";
import { Icon } from "@/components/icons";
import { firstPhoto, money, photoCount, propertyTypeLabel, timeAgo } from "@/components/client";

// Listing card: 4:3 photo, photo-count pill, heart, then price / title / meta
// and trust badges. Used on the landing feed, browse grid and dashboards.
// Photo with a graceful placeholder: a missing file never leaves an empty box.
export function ListingPhoto({ src, alt = "", className = "", iconClass = "h-8 w-8" }) {
  const [failed, setFailed] = useState(!src);
  if (failed) {
    return (
      <div className={`flex items-center justify-center bg-mist-2 text-muted/70 ${className}`} aria-hidden="true">
        <Icon name="home" className={iconClass} />
      </div>
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt={alt} loading="lazy" onError={() => setFailed(true)} className={className} />
  );
}

export function ListingCard({ listing: l, saved = false, onSave, showTime = false, className = "" }) {
  if (!l) return null;
  const synced = l.source === "facebook";
  // Synced posts are authored by the Rent Hub system account. That is not an
  // estate agent, so the Agent badge only applies to real agent landlords.
  const isAgent = !synced && (l.landlord?.isAgent === true || l.landlord?.agentBadge === true);
  // PRD 4.3 statuses: deposit-taken and rented listings stay in the public
  // marketplace during their grace period with a clear badge.
  const rented = l.status === "rented" || l.status === "leased";
  const depositTaken = l.status === "deposit_taken";

  return (
    <article className={`group relative flex flex-col ${className}`}>
      {/* The whole card opens the listing (stretched link); the save button sits above it. */}
      <Link
        href={`/listing/${l.id}`}
        aria-label={`View ${l.title}${l.suburb ? `, ${l.suburb}` : ""}`}
        className="absolute inset-0 z-10 rounded-card focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pink"
      />
      <div className="relative overflow-hidden rounded-card bg-mist-2">
        <div className="block">
          <ListingPhoto
            src={firstPhoto(l)}
            alt={l.title ? `${l.title}, ${l.suburb}` : "Rental property"}
            className="aspect-[4/3] w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
          />
        </div>

        <div className="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between p-3">
          <span className="flex flex-wrap gap-1.5">
            {rented && <span className="badge-leased shadow-sm">Rented</span>}
            {depositTaken && <span className="badge-leased shadow-sm">Deposit Taken</span>}
            {!rented && !depositTaken && l.featured && <span className="badge-new shadow-sm">Featured</span>}
          </span>
        </div>

        <span className="pointer-events-none absolute bottom-3 right-3 inline-flex h-7 items-center gap-1.5 rounded-full bg-paper/95 px-2.5 text-[11px] font-bold text-ink shadow-sm">
          <Icon name="camera" className="h-3.5 w-3.5" />
          {photoCount(l)}
        </span>

        {onSave && (
          <button
            type="button"
            onClick={() => onSave(l)}
            aria-pressed={saved}
            aria-label={saved ? `Remove ${l.title} from shortlist` : `Save ${l.title} to shortlist`}
            className={`absolute right-3 top-3 z-20 flex h-9 w-9 items-center justify-center rounded-full shadow-sm transition ${
              saved ? "bg-pink text-white" : "bg-paper/95 text-ink hover:bg-paper"
            }`}
          >
            <Icon name="heart" className={`h-[18px] w-[18px] ${saved ? "fill-current" : ""}`} />
          </button>
        )}
      </div>

      <div className="flex flex-1 flex-col pt-3.5">
        <div className="flex items-baseline gap-1">
          {l.rentPerWeek > 0 ? (
            <>
              <span className="price text-[26px] leading-none transition group-hover:text-pink">
                {money(l.rentPerWeek)}
              </span>
              <span className="price-suffix">/wk</span>
            </>
          ) : (
            <span className="font-display text-[16px] font-black leading-none text-ink transition group-hover:text-pink">
              Rent on application
            </span>
          )}
        </div>

        <h3 className="mt-2 line-clamp-2 font-sans text-[15px] font-semibold leading-snug text-ink transition group-hover:text-pink">
          {l.title}
        </h3>

        <p className="mt-1 text-[13px] font-medium text-muted">
          {l.suburb}
          {l.postcode ? ` ${l.postcode}` : ""} · {propertyTypeLabel(l.propertyType)}
        </p>

        <p className="mt-0.5 text-[12px] text-muted">
          {[l.beds ? `${l.beds} bed` : "Studio", l.baths ? `${l.baths} bath` : null]
            .filter(Boolean)
            .join(" · ")}
          {synced && l.sourceAuthor ? <span> · via {l.sourceAuthor}</span> : null}
          {showTime && l.createdAt ? <span> · {timeAgo(l.createdAt)}</span> : null}
        </p>

        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          {synced && (
            <span className="badge-synced">
              <span aria-hidden="true" className="font-black">f</span>
              Synced from Facebook
            </span>
          )}
          {l.landlord?.verified && !synced && <span className="badge-verified">Verified</span>}
          {isAgent && <span className="badge-agent">Agent</span>}
        </div>
      </div>
    </article>
  );
}

export function ListingCardSkeleton() {
  return (
    <div className="flex flex-col">
      <div className="skeleton aspect-[4/3] w-full rounded-card" />
      <div className="skeleton mt-4 h-6 w-24 rounded-md" />
      <div className="skeleton mt-3 h-4 w-4/5 rounded-md" />
      <div className="skeleton mt-2 h-3 w-1/2 rounded-md" />
      <div className="skeleton mt-3 h-5 w-28 rounded-full" />
    </div>
  );
}

export function EmptyState({ icon = "home", title, body, action }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-card border border-dashed border-line bg-paper px-6 py-16 text-center">
      <span className="flex h-12 w-12 items-center justify-center rounded-full bg-mist text-muted">
        <Icon name={icon} className="h-6 w-6" />
      </span>
      <p className="mt-4 font-display text-[19px] font-black tracking-tight text-ink">{title}</p>
      {body && <p className="mt-1 max-w-sm text-sm leading-relaxed text-ink-soft">{body}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function ErrorState({ title = "That didn't load", body, onRetry }) {
  return (
    <div className="rounded-card border border-line bg-paper px-6 py-12 text-center">
      <p className="font-display text-lg font-black text-ink">{title}</p>
      <p className="mt-1 text-sm text-ink-soft">{body || "Check your connection and try again."}</p>
      {onRetry && (
        <button type="button" onClick={onRetry} className="btn btn-secondary btn-sm mt-5">
          <Icon name="refresh" className="h-4 w-4" />
          Try again
        </button>
      )}
    </div>
  );
}

export function SectionHead({ eyebrow, title, sub, action, className = "" }) {
  return (
    <div className={`flex flex-wrap items-end justify-between gap-4 ${className}`}>
      <div className="max-w-2xl">
        {eyebrow && <p className="eyebrow">{eyebrow}</p>}
        <h2 className="mt-2 font-display text-[28px] font-black leading-tight tracking-[-0.02em] text-ink sm:text-[34px]">
          {title}
        </h2>
        {sub && <p className="mt-2 text-[15px] leading-relaxed text-ink-soft">{sub}</p>}
      </div>
      {action}
    </div>
  );
}
