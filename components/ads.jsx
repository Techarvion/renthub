"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { getData } from "@/components/client";
import { Icon } from "@/components/icons";

/**
 * Top-of-home advertising strip for local trades and services. Ads are
 * admin-reviewed; the empty state is a clean invitation to apply.
 */
export function AdStrip() {
  const [ads, setAds] = useState(null);
  useEffect(() => {
    getData("/api/ads?limit=4").then((r) => setAds(r.data?.ads || [])).catch(() => setAds([]));
  }, []);
  if (ads === null) {
    return <div className="container-x"><div className="skeleton h-24 rounded-card" /></div>;
  }
  if (!ads.length) {
    return (
      <section aria-labelledby="local-services-title" className="container-x pt-10">
        <div className="flex flex-col gap-4 rounded-card border border-dashed border-line bg-paper/70 p-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-pink-soft text-pink">
              <Icon name="grid" className="h-5 w-5" />
            </span>
            <div>
              <h2 id="local-services-title" className="font-display text-[17px] font-black tracking-tight text-ink">
                Local services for landlords
              </h2>
              <p className="mt-0.5 text-[13px] leading-relaxed text-ink-soft">
                Cleaners, painters, lawn mowers, trades and builders — advertise to Sydney landlords here.
              </p>
            </div>
          </div>
          <Link href="/advertise" className="btn btn-secondary btn-sm shrink-0">
            Advertise your business
          </Link>
        </div>
      </section>
    );
  }
  return (
    <section aria-labelledby="local-services-title" className="container-x pt-10">
      <div className="mb-3 flex items-end justify-between gap-4">
        <div>
          <p className="eyebrow">Local services</p>
          <h2 id="local-services-title" className="mt-1 font-display text-[24px] font-black tracking-tight text-ink">
            Trades and services for your rental
          </h2>
        </div>
        <Link href="/advertise" className="text-[13px] font-bold text-pink hover:text-pink-deep">
          Advertise here →
        </Link>
      </div>
      <div className="no-scrollbar flex snap-x gap-3 overflow-x-auto pb-1">
        {ads.map((ad) => (
          <article key={ad.id} className="min-w-[260px] max-w-[320px] shrink-0 snap-start rounded-card border border-line bg-paper p-4 shadow-sm sm:min-w-[300px]">
            <div className="flex items-center justify-between gap-2">
              <span className="badge bg-pink-soft text-pink-deep">{ad.categoryLabel}</span>
              {ad.suburb && <span className="text-[11px] font-medium text-muted">{ad.suburb}</span>}
            </div>
            <h3 className="mt-2 font-display text-[17px] font-black leading-tight tracking-tight text-ink">{ad.headline}</h3>
            <p className="mt-1 line-clamp-2 text-[12px] leading-relaxed text-ink-soft">{ad.body}</p>
            <div className="mt-3 flex items-center justify-between gap-2 border-t border-line pt-3">
              <span className="text-[12px] font-semibold text-ink-soft">{ad.businessName}</span>
              {ad.phone ? (
                <a href={`tel:${ad.phone}`} className="text-[12px] font-bold text-pink">Call</a>
              ) : ad.website ? (
                <a href={ad.website} target="_blank" rel="noopener noreferrer" className="text-[12px] font-bold text-pink">Visit</a>
              ) : null}
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
