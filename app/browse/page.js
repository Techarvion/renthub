"use client";

import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { getData, money, propertyTypeLabel, firstPhoto } from "@/components/client";
import { SiteHeader, SiteFooter } from "@/components/site";
import { Icon } from "@/components/icons";
import { ListingCard, ListingCardSkeleton, ListingPhoto, EmptyState, ErrorState } from "@/components/listings";
import { useFavourites } from "@/components/favourites";
import Map from "@/components/Map";

const TYPES = [
  ["", "Any"],
  ["house", "House"],
  ["unit", "Unit or apartment"],
  ["granny-flat", "Granny flat"],
  ["studio", "Studio"],
  ["room", "Room"],
  ["sharehouse", "Sharehouse"],
];
const BEDS = [
  ["", "Any"],
  ["1", "1+"],
  ["2", "2+"],
  ["3", "3+"],
  ["4", "4+"],
];
const RENTS = [
  ["", "No limit"],
  ["400", "Up to $400"],
  ["500", "Up to $500"],
  ["650", "Up to $650"],
  ["800", "Up to $800"],
  ["1000", "Up to $1,000"],
  ["1500", "Up to $1,500"],
];
const MIN_RENTS = [
  ["", "No minimum"],
  ["400", "$400+"],
  ["600", "$600+"],
  ["800", "$800+"],
  ["1000", "$1,000+"],
  ["1500", "$1,500+"],
];
const RADIUS = [
  ["", "Exact suburb only"],
  ["5", "Within 5 km"],
  ["10", "Within 10 km"],
  ["25", "Within 25 km"],
];
const SORTS = [
  ["featured", "Featured first"],
  ["newest", "Newest"],
  ["rent_asc", "Rent: low to high"],
  ["rent_desc", "Rent: high to low"],
];

function useDebounced(value, delay = 320) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), delay);
    return () => clearTimeout(t);
  }, [value, delay]);
  return v;
}

function SuburbField({ value, onChange }) {
  const [results, setResults] = useState([]);
  const [open, setOpen] = useState(false);
  const debounced = useDebounced(value, 220);
  const id = "filter-suburb";

  useEffect(() => {
    let alive = true;
    if (debounced.trim().length < 2) {
      setResults([]);
      return;
    }
    getData(`/api/suburbs?q=${encodeURIComponent(debounced.trim())}`).then(({ data }) => {
      if (alive) setResults((data?.suburbs || []).slice(0, 8));
    });
    return () => {
      alive = false;
    };
  }, [debounced]);

  const listId = `${id}-list`;
  return (
    <div>
      <label htmlFor={id} className="label">
        Suburb
      </label>
      <div className="relative">
        <input
          id={id}
          className="input"
          value={value}
          onChange={(e) => {
            onChange(e.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 160)}
          placeholder="e.g. Chatswood"
          autoComplete="off"
          role="combobox"
          aria-expanded={open && results.length > 0}
          aria-controls={listId}
        />
        {open && results.length > 0 && (
          <ul
            id={listId}
            role="listbox"
            className="absolute z-30 mt-1 max-h-56 w-full overflow-auto rounded-input border border-line bg-paper shadow-md"
          >
            {results.map((s) => (
              <li key={`${s.name}-${s.postcode}`} role="option" aria-selected={false}>
                <button
                  type="button"
                  onMouseDown={() => {
                    onChange(s.name);
                    setOpen(false);
                  }}
                  className="flex w-full items-center justify-between gap-2 px-3.5 py-2.5 text-left text-sm text-ink hover:bg-mist"
                >
                  <span className="font-medium">{s.name}</span>
                  <span className="text-xs text-muted">{s.postcode}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

function FilterFields({ filters, set, onClear, idPrefix = "f" }) {
  return (
    <div className="space-y-6">
      <div>
        <p className="label">Rent per week</p>
        <label htmlFor={`${idPrefix}-search`} className="sr-only">
          Search listings
        </label>
        <input
          id={`${idPrefix}-search`}
          className="input"
          value={filters.q}
          onChange={(e) => set("q", e.target.value)}
          placeholder="Search keywords"
        />
      </div>

      <fieldset>
        <legend className="label">Property type</legend>
        <div className="flex flex-wrap gap-2">
          {TYPES.map(([v, label]) => (
            <button
              key={v || "any"}
              type="button"
              aria-pressed={filters.type === v}
              onClick={() => set("type", v)}
              className={`chip ${filters.type === v ? "chip-on" : ""}`}
            >
              {label}
            </button>
          ))}
        </div>
      </fieldset>

      <fieldset>
        <legend className="label">Bedrooms</legend>
        <div className="flex flex-wrap gap-2">
          {BEDS.map(([v, label]) => (
            <button
              key={v || "any"}
              type="button"
              aria-pressed={filters.beds === v}
              onClick={() => set("beds", v)}
              className={`chip w-12 justify-center px-0 ${filters.beds === v ? "chip-on" : ""}`}
            >
              {label}
            </button>
          ))}
        </div>
      </fieldset>

      <div>
        <label htmlFor={`${idPrefix}-maxrent`} className="label">
          Maximum rent
        </label>
        <select
          id={`${idPrefix}-maxrent`}
          className="input"
          value={filters.maxRent}
          onChange={(e) => set("maxRent", e.target.value)}
        >
          {RENTS.map(([v, label]) => (
            <option key={v || "any"} value={v}>
              {label}
            </option>
          ))}
        </select>
      </div>

      <div>
        <label htmlFor={`${idPrefix}-minrent`} className="label">
          Minimum rent
        </label>
        <select
          id={`${idPrefix}-minrent`}
          className="input"
          value={filters.minRent}
          onChange={(e) => set("minRent", e.target.value)}
        >
          {MIN_RENTS.map(([v, label]) => (
            <option key={v || "any"} value={v}>
              {label}
            </option>
          ))}
        </select>
      </div>

      <SuburbField value={filters.suburb} onChange={(v) => set("suburb", v)} />

      <div>
        <label htmlFor={`${idPrefix}-radius`} className="label">
          Distance from suburb
        </label>
        <select
          id={`${idPrefix}-radius`}
          className="input"
          value={filters.radius}
          onChange={(e) => set("radius", e.target.value)}
          disabled={!filters.suburb.trim()}
        >
          {RADIUS.map(([v, label]) => (
            <option key={v || "exact"} value={v}>
              {label}
            </option>
          ))}
        </select>
        <p className="hint mt-1">Pick a suburb above, then search within a radius of it.</p>
      </div>

      <div>
        <span className="label">Pets</span>
        <label className="flex cursor-pointer items-center gap-2.5 rounded-input border border-line px-3.5 py-2.5 text-sm font-medium text-ink-soft">
          <input
            type="checkbox"
            className="checkbox"
            checked={filters.pets}
            onChange={(e) => set("pets", e.target.checked)}
          />
          Pet-friendly only
        </label>
      </div>

      <button type="button" onClick={onClear} className="btn btn-secondary btn-sm btn-block">
        Clear filters
      </button>
    </div>
  );
}

function BrowseInner() {
  const params = useSearchParams();
  const kicker = params.get("q") || params.get("suburb") || "";
  const [filters, setFilters] = useState({
    q: params.get("q") || "",
    type: "",
    beds: "",
    minRent: "",
    maxRent: "",
    suburb: params.get("suburb") || "",
    radius: "",
    pets: false,
    sort: "featured",
  });
  const [listings, setListings] = useState(null);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [view, setView] = useState("list");
  const [sheet, setSheet] = useState(false);
  const [selected, setSelected] = useState(null);
  const { isSaved, toggleSave } = useFavourites();
  const debouncedQ = useDebounced(filters.q, 350);

  const set = useCallback((k, v) => setFilters((f) => ({ ...f, [k]: v })), []);

  const load = useCallback(async () => {
    setLoading(true);
    setError(false);
    const qs = new URLSearchParams({ limit: "60", sort: filters.sort });
    if (debouncedQ.trim()) qs.set("q", debouncedQ.trim());
    if (filters.type) qs.set("propertyType", filters.type);
    if (filters.beds) qs.set("beds", filters.beds);
    if (filters.minRent) qs.set("minRent", filters.minRent);
    if (filters.maxRent) qs.set("maxRent", filters.maxRent);
    if (filters.suburb.trim()) qs.set("suburb", filters.suburb.trim());
    if (filters.suburb.trim() && filters.radius) qs.set("radiusKm", filters.radius);
    if (filters.pets) qs.set("petFriendly", "1");
    const r = await getData(`/api/listings?${qs.toString()}`);
    if (r.ok) {
      setListings(r.data?.listings || []);
      setTotal(r.data?.total ?? (r.data?.listings || []).length);
    } else {
      setListings([]);
      setError(true);
    }
    setLoading(false);
  }, [debouncedQ, filters.beds, filters.maxRent, filters.minRent, filters.pets, filters.radius, filters.sort, filters.suburb, filters.type]);

  useEffect(() => {
    load();
  }, [load]);

  const onMapSelect = useCallback((id) => setSelected(id), []);

  const points = useMemo(
    () =>
      (listings || [])
        .filter((l) => Number.isFinite(l.lat) && Number.isFinite(l.lng))
        .map((l) => ({ id: l.id, lat: l.lat, lng: l.lng, price: l.rentPerWeek, label: `${l.title} · ${l.suburb}` })),
    [listings]
  );

  function clear() {
    setFilters({ q: "", type: "", beds: "", minRent: "", maxRent: "", suburb: "", radius: "", pets: false, sort: filters.sort });
  }

  const activeCount =
    (filters.type ? 1 : 0) +
    (filters.beds ? 1 : 0) +
    (filters.minRent ? 1 : 0) +
    (filters.maxRent ? 1 : 0) +
    (filters.suburb.trim() ? 1 : 0) +
    (filters.suburb.trim() && filters.radius ? 1 : 0) +
    (filters.pets ? 1 : 0);

  const selectedListing = listings?.find((l) => l.id === selected) || null;

  return (
    <div className="min-h-screen bg-mist">
      <SiteHeader />

      <div className="border-b border-line bg-paper">
        <div className="container-x py-6 sm:py-8">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="eyebrow">Sydney rentals</p>
              <h1 className="mt-1.5 font-display text-[32px] font-black leading-none tracking-[-0.03em] text-ink sm:text-[38px]">
                {kicker ? (
                  <>
                    Rentals in <span className="text-pink">{kicker}</span>
                  </>
                ) : (
                  <>
                    Browse <span className="text-pink">Rent Hub</span>
                  </>
                )}
              </h1>
            </div>
            <Link href="/register?role=landlord" className="btn btn-secondary btn-sm hidden sm:inline-flex">
              <Icon name="plus" className="h-4 w-4" />
              List a rental
            </Link>
          </div>

          <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-center">
            <div className="flex flex-1 items-center gap-2 rounded-full border border-line bg-paper px-4 shadow-sm focus-within:border-ink sm:max-w-xl">
              <Icon name="search" className="h-5 w-5 shrink-0 text-muted" />
              <label htmlFor="browse-search" className="sr-only">
                Suburb, postcode or station
              </label>
              <input
                id="browse-search"
                value={filters.q}
                onChange={(e) => set("q", e.target.value)}
                placeholder="Suburb, postcode or station"
                className="h-12 min-w-0 flex-1 bg-transparent text-[15px] text-ink outline-none placeholder:text-muted/80"
                autoComplete="off"
              />
              {filters.q && (
                <button
                  type="button"
                  aria-label="Clear search"
                  onClick={() => set("q", "")}
                  className="shrink-0 rounded-full p-1 text-muted hover:text-ink"
                >
                  <Icon name="x" className="h-4 w-4" />
                </button>
              )}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setSheet(true)}
                className="btn btn-secondary btn-sm lg:hidden"
              >
                <Icon name="filter" className="h-4 w-4" />
                Filters
                {activeCount > 0 && (
                  <span className="ml-0.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-pink px-1.5 text-[11px] font-bold text-white">
                    {activeCount}
                  </span>
                )}
              </button>
              <div className="ml-auto flex items-center gap-2 sm:ml-0">
                <label htmlFor="sort" className="hidden text-[13px] font-medium text-muted sm:block">
                  Sort
                </label>
                <select
                  id="sort"
                  value={filters.sort}
                  onChange={(e) => set("sort", e.target.value)}
                  className="input h-10 w-[170px] text-[14px]"
                >
                  {SORTS.map(([v, label]) => (
                    <option key={v} value={v}>
                      {label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>
        </div>
      </div>

      <main className="container-x py-8">
        <div className="grid gap-8 lg:grid-cols-[260px_minmax(0,1fr)]">
          <aside className="hidden lg:block">
            <div className="sticky top-[84px] rounded-card border border-line bg-paper p-5">
              <div className="mb-5 flex items-center justify-between">
                <h2 className="font-display text-[17px] font-black text-ink">Filters</h2>
                {activeCount > 0 && (
                  <button type="button" onClick={clear} className="text-[12px] font-bold text-pink hover:text-pink-deep">
                    Clear
                  </button>
                )}
              </div>
              <FilterFields filters={filters} set={set} onClear={clear} idPrefix="side" />
            </div>
          </aside>

          <section>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-[14px] font-medium text-ink-soft" aria-live="polite">
                {loading ? "Finding rentals…" : (
                  <>
                    <span className="font-bold text-ink">{total}</span> {total === 1 ? "rental" : "rentals"}
                    {filters.suburb ? ` in ${filters.suburb}` : " across Sydney"}
                  </>
                )}
              </p>
              <div className="inline-flex rounded-full border border-line bg-paper p-1" role="group" aria-label="View options">
                <button
                  type="button"
                  onClick={() => setView("list")}
                  aria-pressed={view === "list"}
                  className={`inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-[13px] font-semibold transition ${
                    view === "list" ? "bg-ink text-white" : "text-ink-soft hover:text-ink"
                  }`}
                >
                  <Icon name="grid" className="h-4 w-4" />
                  List
                </button>
                <button
                  type="button"
                  onClick={() => setView("map")}
                  aria-pressed={view === "map"}
                  className={`inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-[13px] font-semibold transition ${
                    view === "map" ? "bg-ink text-white" : "text-ink-soft hover:text-ink"
                  }`}
                >
                  <Icon name="map" className="h-4 w-4" />
                  Map
                </button>
              </div>
            </div>

            {error && (
              <ErrorState
                title="Rentals didn't load"
                body="The listing service didn't respond. Try again in a moment."
                onRetry={load}
                className="mt-4"
              />
            )}

            {!error && loading && (
              <div className="mt-4 grid grid-cols-1 gap-x-5 gap-y-8 sm:grid-cols-2 xl:grid-cols-3">
                {Array.from({ length: 6 }).map((_, i) => (
                  <ListingCardSkeleton key={i} />
                ))}
              </div>
            )}

            {!error && !loading && listings?.length === 0 && (
              <div className="mt-6">
                <EmptyState
                  icon="search"
                  title="No rentals match those filters"
                  body="Try widening the rent, removing the suburb, or clearing filters."
                  action={
                    <button type="button" onClick={clear} className="btn btn-primary btn-sm">
                      Clear filters
                    </button>
                  }
                />
              </div>
            )}

            {!error && !loading && listings && listings.length > 0 && view === "map" && (
              <div className="mt-4 grid gap-4 lg:grid-cols-[minmax(0,1fr)_360px]">
                <Map
                  points={points}
                  selectedId={selected}
                  onSelect={onMapSelect}
                  height={560}
                  className="order-2 lg:order-1"
                />
                <div className="order-1 lg:order-2 lg:max-h-[560px] lg:overflow-y-auto lg:pr-1">
                  {selectedListing ? (
                    <div className="rounded-card border border-line bg-paper p-3">
                      <ListingCard
                        listing={selectedListing}
                        saved={isSaved(selectedListing.id)}
                        onSave={toggleSave}
                      />
                    </div>
                  ) : (
                    <p className="rounded-card border border-dashed border-line bg-paper p-4 text-sm text-ink-soft">
                      Pick a pin to preview the listing.
                    </p>
                  )}
                  <div className="mt-3 space-y-2">
                    {listings.map((l) => (
                      <button
                        key={l.id}
                        type="button"
                        onClick={() => setSelected(l.id)}
                        className={`flex w-full items-center gap-3 rounded-xl border p-2 text-left transition ${
                          selected === l.id ? "border-ink bg-paper" : "border-transparent bg-paper/70 hover:border-line"
                        }`}
                      >
                        <ListingPhoto
                          src={firstPhoto(l)}
                          alt=""
                          className="h-14 w-16 shrink-0 rounded-lg object-cover"
                          iconClass="h-5 w-5"
                        />
                        <span className="min-w-0">
                          <span className="block truncate text-[13px] font-semibold text-ink">
                            {money(l.rentPerWeek)}/wk · {l.suburb}
                          </span>
                          <span className="block truncate text-xs text-muted">{propertyTypeLabel(l.propertyType)} · {l.beds || "Studio"} bed</span>
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {!error && !loading && listings && listings.length > 0 && view === "list" && (
              <div className="mt-4 grid grid-cols-1 gap-x-5 gap-y-8 sm:grid-cols-2 xl:grid-cols-3">
                {listings.map((l) => (
                  <ListingCard
                    key={l.id}
                    listing={l}
                    saved={isSaved(l.id)}
                    onSave={toggleSave}
                  />
                ))}
              </div>
            )}
          </section>
        </div>
      </main>

      {/* Filter sheet: mobile */}
      {sheet && (
        <div className="fixed inset-0 z-[100] flex items-end justify-center lg:hidden">
          <div className="absolute inset-0 bg-ink/40 animate-fade-in" onClick={() => setSheet(false)} aria-hidden="true" />
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="filter-title"
            className="relative max-h-[88vh] w-full overflow-y-auto rounded-t-sheet bg-paper p-5 animate-sheet-up"
          >
            <div className="flex items-center justify-between">
              <h2 id="filter-title" className="font-display text-[21px] font-black text-ink">
                Filters
              </h2>
              <button
                type="button"
                onClick={() => setSheet(false)}
                aria-label="Close filters"
                className="flex h-9 w-9 items-center justify-center rounded-full text-muted hover:bg-mist hover:text-ink"
              >
                <Icon name="x" className="h-5 w-5" />
              </button>
            </div>
            <div className="mt-5">
              <FilterFields filters={filters} set={set} onClear={clear} idPrefix="sheet" />
            </div>
            <div className="sticky bottom-0 -mx-5 mt-6 flex gap-2 border-t border-line bg-paper px-5 py-4">
              <button type="button" onClick={clear} className="btn btn-secondary flex-1">
                Clear
              </button>
              <button type="button" onClick={() => setSheet(false)} className="btn btn-primary flex-1">
                Show {total} rentals
              </button>
            </div>
          </div>
        </div>
      )}

      <SiteFooter />
    </div>
  );
}

export default function BrowsePage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-mist">
          <SiteHeader />
          <div className="container-x py-16">
            <div className="skeleton h-10 w-64 rounded-lg" />
            <div className="mt-8 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {Array.from({ length: 6 }).map((_, i) => (
                <div key={i} className="skeleton aspect-[4/3] rounded-card" />
              ))}
            </div>
          </div>
        </div>
      }
    >
      <BrowseInner />
    </Suspense>
  );
}
