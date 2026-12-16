"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { DashboardShell, RequireRole } from "@/components/shell";
import { useAuth, api, getData, money, daysLeft, timeAgo, firstPhoto, fullName, propertyTypeLabel } from "@/components/client";
import { useToast, useConfirm } from "@/components/ui";
import { Icon } from "@/components/icons";
import { ListingCard, ListingCardSkeleton, ListingPhoto, EmptyState } from "@/components/listings";

function StatCard({ label, value, hint, icon }) {
  return (
    <div className="rounded-card bg-paper p-5 shadow-sm">
      <div className="flex items-start justify-between gap-3">
        <p className="text-[13px] font-medium text-muted">{label}</p>
        <span className="flex h-8 w-8 items-center justify-center rounded-full bg-pink-soft text-pink-deep">
          <Icon name={icon} className="h-4 w-4" />
        </span>
      </div>
      <p className="mt-3 font-display text-[32px] font-black leading-none tracking-tight text-ink">
        {value}
      </p>
      {hint && <p className="mt-1.5 text-[12px] text-muted">{hint}</p>}
    </div>
  );
}

function StatusBadge({ status }) {
  if (status === "active") return <span className="badge-verified">Active</span>;
  if (status === "leased") return <span className="badge-leased">Leased</span>;
  if (status === "pending") return <span className="badge-muted">Pending review</span>;
  return <span className="badge-muted">{status || "Draft"}</span>;
}

function ListingActions({ listing: l, onChange, paidAddons = false }) {
  const { toast } = useToast();
  const confirm = useConfirm();
  const [busy, setBusy] = useState("");
  const [menuOpen, setMenuOpen] = useState(false);

  async function request(method, path, label, done, confirmText, confirmLabel) {
    if (confirmText) {
      const ok = await confirm(confirmText, { title: confirmLabel, confirmLabel, cancelLabel: "Cancel" });
      if (!ok) return;
    }
    setBusy(label);
    const r = await api(method, path);
    setBusy("");
    setMenuOpen(false);
    if (r.status >= 200 && r.status < 300) {
      toast(done, "success");
      onChange();
    } else if (r.status === 402 && r.json?.code === "AGENT_PAYMENT_REQUIRED") {
      toast("Agent listings renew with a new $8 four-week credit. Open Pricing to buy one.", "error");
    } else {
      toast(r.json?.error || "That action failed.", "error");
    }
  }

  const call = (path, label, done, confirmText, confirmLabel) =>
    request("POST", path, label, done, confirmText, confirmLabel);
  const menuItem = "block w-full px-3.5 py-2 text-left text-[13px] font-medium text-ink-soft hover:bg-mist hover:text-ink";
  const dangerousItem = "block w-full px-3.5 py-2 text-left text-[13px] font-medium text-red hover:bg-red-soft";

  return (
    <div className="flex flex-nowrap items-center justify-end gap-1.5">
      <Link
        href={`/dashboard/listings/${l.id}/edit`}
        className="btn btn-secondary btn-sm !h-8 shrink-0 !px-3 !text-[12px]"
      >
        Edit
      </Link>
      {l.status === "active" && (
        <>
          <button
            type="button"
            disabled={!!busy}
            onClick={() =>
              call(
                `/api/listings/${l.id}/lease`,
                "lease",
                "Marked as leased. It stays visible for 24 hours.",
                "Mark this listing as leased? It stays visible for 24 hours, then leaves the public feed.",
                "Mark leased"
              )
            }
            title="Mark this listing as leased"
            className="btn btn-secondary btn-sm !h-8 shrink-0 !px-2.5 !text-[12px]"
          >
            {busy === "lease" ? "…" : "Leased"}
          </button>
          <button
            type="button"
            disabled={!!busy}
            onClick={() =>
              call(
                `/api/listings/${l.id}/deposit`,
                "deposit",
                "Marked deposit taken. It stays visible for 24 hours.",
                "Mark this listing deposit taken? It stays visible for 24 hours, then leaves the public feed.",
                "Deposit taken"
              )
            }
            title="Mark this listing deposit taken"
            className="btn btn-secondary btn-sm !h-8 shrink-0 !px-2.5 !text-[12px]"
          >
            {busy === "deposit" ? "…" : "Deposit"}
          </button>
        </>
      )}
      {l.status === "leased" && (
        <button
          type="button"
          disabled={!!busy}
          onClick={() =>
            call(
              `/api/listings/${l.id}/renew`,
              "renew",
              l.listerType === "agent" || l.listingPlan === "agent-4-week"
                ? "Agent listing relisted for 28 days."
                : "Listing relisted.",
              l.listerType === "agent" || l.listingPlan === "agent-4-week"
                ? "Relist this agent listing with a new $8 four-week credit?"
                : "Relist this property for 7 days?",
              "Relist"
            )
          }
          className="btn btn-secondary btn-sm !h-8 shrink-0 !px-2.5 !text-[12px]"
        >
          {busy === "renew" ? "…" : "Relist"}
        </button>
      )}
      <div className="relative">
        <button
          type="button"
          aria-label={`More actions for ${l.title}`}
          aria-expanded={menuOpen}
          onClick={() => setMenuOpen((v) => !v)}
          className="btn btn-ghost btn-sm !h-8 shrink-0 !px-2 !text-[12px]"
        >
          <Icon name="menu" className="h-4 w-4" />
        </button>
        {menuOpen && (
          <>
            <button
              type="button"
              aria-hidden="true"
              tabIndex={-1}
              onClick={() => setMenuOpen(false)}
              className="fixed inset-0 z-20 cursor-default"
            />
            <div className="absolute right-0 top-9 z-30 w-52 overflow-hidden rounded-xl border border-line bg-paper py-1 shadow-md">
              {l.status === "active" && (
                <>
                  <button
                    type="button"
                    disabled={!!busy}
                    onClick={() =>
                      call(
                        `/api/listings/${l.id}/renew`,
                        "renew",
                        l.listerType === "agent" || l.listingPlan === "agent-4-week"
                          ? "Agent listing renewed for 28 days."
                          : "Listing renewed for 7 days.",
                        l.listerType === "agent" || l.listingPlan === "agent-4-week"
                          ? "Renew this agent listing with a new $8 four-week credit?"
                          : "Renew this listing for another 7 days?",
                        "Renew"
                      )
                    }
                    className={menuItem}
                  >
                    {busy === "renew" ? "Renewing…" : "Renew listing"}
                  </button>
                  {paidAddons && (
                    <>
                      <button
                        type="button"
                        disabled={!!busy}
                        onClick={() =>
                          call(
                            `/api/listings/${l.id}/feature`,
                            "feature",
                            "Featured badge added for 7 days.",
                            "Add the $8 featured badge for 7 days? Payment is taken securely after you confirm.",
                            "Feature for $8"
                          )
                        }
                        className={menuItem}
                      >
                        Feature for $8
                      </button>
                      {!l.premium && (
                        <button
                          type="button"
                          disabled={!!busy}
                          onClick={() =>
                            call(
                              `/api/listings/${l.id}/boost`,
                              "boost",
                              "Premium boost applied.",
                              "Add the $19.99 premium boost? Payment is taken securely after you confirm.",
                              "Boost for $19.99"
                            )
                          }
                          className={menuItem}
                        >
                          Boost for $19.99
                        </button>
                      )}
                    </>
                  )}
                </>
              )}
              {l.status !== "archived" ? (
                <button
                  type="button"
                  onClick={() =>
                    request(
                      "PATCH",
                      `/api/listings/${l.id}`,
                      "archive",
                      "Listing archived. It's off the feed.",
                      "Archive this listing? It disappears from the public feed and can be restored later.",
                      "Archive"
                    )
                  }
                  className={menuItem}
                >
                  Archive
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() =>
                    request(
                      "PATCH",
                      `/api/listings/${l.id}`,
                      "restore",
                      "Listing restored to the feed.",
                      "Restore this listing to the public feed?",
                      "Restore"
                    )
                  }
                  className={menuItem}
                >
                  Restore
                </button>
              )}
              <button
                type="button"
                onClick={() =>
                  request(
                    "DELETE",
                    `/api/listings/${l.id}`,
                    "delete",
                    "Listing removed from the feed.",
                    "Delete this listing? It will be removed from the public feed. This can't be undone from your dashboard.",
                    "Delete listing"
                  )
                }
                className={dangerousItem}
              >
                Delete
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function LandlordDashboard() {
  const { user } = useAuth();
  const [data, setData] = useState(null);
  const [notifications, setNotifications] = useState(null);
  const [listFilter, setListFilter] = useState("active");
  const [paidAddons, setPaidAddons] = useState(false);
  useEffect(() => {
    getData("/api/payments/capabilities").then((r) => setPaidAddons(!!r.data?.paidAddons)).catch(() => {});
  }, []);

  const load = useCallback(async () => {
    const [l, i, c, n] = await Promise.all([
      getData("/api/my/listings"),
      getData("/api/my/inspections"),
      getData("/api/conversations"),
      getData("/api/notifications"),
    ]);
    setData({
      listings: l.data?.listings || [],
      inspections: i.data?.inspections || [],
      conversations: c.data?.conversations || [],
    });
    setNotifications(n.data || { notifications: [], unread: 0 });
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  if (!data) {
    return (
      <>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="skeleton h-28 rounded-card" />
          ))}
        </div>
        <div className="skeleton mt-8 h-64 rounded-card" />
      </>
    );
  }

  const active = data.listings.filter((l) => l.status === "active");
  const leased = data.listings.filter((l) => l.status === "leased");
  const views = data.listings.reduce((sum, l) => sum + (l.views || 0), 0);
  const upcoming = data.inspections.filter((i) => i.status === "booked" && i.slotStart > Date.now());

  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Active listings" value={active.length} hint={`${data.listings.length} total this cycle`} icon="home" />
        <StatCard label="Listing views" value={views.toLocaleString("en-AU")} hint="Across all your listings" icon="eye" />
        <StatCard label="Enquiries" value={data.conversations.length} hint="Conversations with renters" icon="message" />
        <StatCard label="Upcoming inspections" value={upcoming.length} hint={upcoming[0] ? `Next: ${new Date(upcoming[0].slotStart).toLocaleDateString("en-AU", { weekday: "short", day: "numeric", month: "short" })}` : "Nothing booked"} icon="calendar" />
      </div>

      {notifications?.notifications?.length > 0 && (
        <section className="mt-6 rounded-card bg-paper p-5 shadow-sm">
          <div className="flex items-center justify-between gap-3">
            <h2 className="flex items-center gap-2 font-display text-[17px] font-black text-ink">
              <Icon name="bell" className="h-4 w-4 text-pink" />
              Notifications
              {notifications.unread > 0 && <span className="badge-new">{notifications.unread} new</span>}
            </h2>
            <button
              type="button"
              onClick={async () => {
                await api("POST", "/api/notifications");
                load();
              }}
              className="text-[12px] font-bold text-pink hover:text-pink-deep"
            >
              Mark all read
            </button>
          </div>
          <ul className="mt-3 divide-y divide-line">
            {notifications.notifications.slice(0, 4).map((n) => (
              <li key={n.id} className="flex items-start gap-3 py-2.5">
                <span className={`mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full ${n.read ? "bg-line" : "bg-pink"}`} />
                <div className="min-w-0">
                  <p className="text-[13px] font-semibold text-ink">{n.title}</p>
                  <p className="text-[12px] text-ink-soft">{n.body}</p>
                </div>
                <span className="ml-auto shrink-0 text-[11px] text-muted">{timeAgo(n.createdAt)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="mt-8" id="listings">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="font-display text-[22px] font-black tracking-tight text-ink">Your listings</h2>
            <p className="mt-1 text-[13px] text-ink-soft">
              Active and leased listings. Each listing runs on a 7-day cycle.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-full border border-line bg-paper p-1" role="tablist" aria-label="Filter listings by status">
              {[
                ["active", `Active (${active.length})`],
                ["leased", `Leased (${leased.length})`],
                ["all", `All (${data.listings.length})`],
              ].map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={listFilter === id}
                  onClick={() => setListFilter(id)}
                  className={`rounded-full px-3 py-1.5 text-[12px] font-semibold transition ${
                    listFilter === id ? "bg-ink text-white" : "text-ink-soft hover:text-ink"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            <Link href="/dashboard/listings/new" className="btn btn-primary btn-sm">
              <Icon name="plus" className="h-4 w-4" />
              New listing
            </Link>
          </div>
        </div>

        {data.listings.length === 0 ? (
          <div className="mt-4">
            <EmptyState
              title="No listings yet"
              body="Publish your first property. It takes about a minute, and the first one is free."
              action={
                <Link href="/dashboard/listings/new" className="btn btn-primary btn-sm">
                  Create a listing
                </Link>
              }
            />
          </div>
        ) : (
          <div className="mt-4 overflow-hidden rounded-card border border-line bg-paper">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[1040px] table-fixed text-left">
                <caption className="sr-only">Your rental listings</caption>
                <thead>
                  <tr className="border-b border-line bg-mist/60 text-[11px] font-bold uppercase tracking-[.1em] text-muted">
                    <th scope="col" className="w-[30%] px-4 py-3 font-bold">Listing</th>
                    <th scope="col" className="w-[92px] px-4 py-3 font-bold">Rent</th>
                    <th scope="col" className="w-[118px] px-4 py-3 font-bold">Status</th>
                    <th scope="col" className="w-[64px] px-4 py-3 font-bold">Views</th>
                    <th scope="col" className="w-[76px] px-4 py-3 font-bold">Cycle</th>
                    <th scope="col" className="w-[300px] whitespace-nowrap px-4 py-3 text-right font-bold">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {data.listings
                    .filter((l) => listFilter === "all" || l.status === listFilter)
                    .map((l) => (
                    <tr key={l.id} className="align-middle">
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-3">
                          <ListingPhoto src={firstPhoto(l)} alt="" className="h-12 w-16 shrink-0 rounded-lg object-cover" iconClass="h-5 w-5" />
                          <div className="min-w-0">
                            <Link href={`/listing/${l.id}`} className="block truncate text-[13px] font-semibold text-ink hover:text-pink">
                              {l.title}
                            </Link>
                            <p className="mt-0.5 text-[12px] text-muted">
                              {l.suburb} · {propertyTypeLabel(l.propertyType)} · {l.beds || "Studio"} bed
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <span className="price text-[17px]">{money(l.rentPerWeek)}</span>
                        <span className="price-suffix">/wk</span>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap items-center gap-1">
                          <StatusBadge status={l.status} />
                          {l.premium && <span className="badge-new">Premium</span>}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-[13px] text-ink-soft">{(l.views || 0).toLocaleString("en-AU")}</td>
                      <td className="px-4 py-3 text-[12px] text-muted">
                        {l.status === "active" ? `${daysLeft(l.expiresAt)}d left` : timeAgo(l.createdAt)}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-nowrap items-center justify-end">
                          <ListingActions listing={l} onChange={load} paidAddons={paidAddons} />
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
        {leased.length > 0 && (
          <p className="mt-3 text-[12px] text-muted">
            {leased.length} leased {leased.length === 1 ? "listing is" : "listings are"} kept visible for 24 hours
            after leasing, then archived.
          </p>
        )}
      </section>

      <section className="mt-8 grid gap-4 lg:grid-cols-2">
        <QuickCard
          title="Inspections"
          icon="calendar"
          href="/dashboard/inspections"
          body={
            upcoming.length
              ? `${upcoming.length} upcoming. Next ${new Date(upcoming[0].slotStart).toLocaleString("en-AU", { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}.`
              : "No inspections booked yet. Applicants book 15-minute slots from your listing page."
          }
          cta="Manage inspections"
        />
        <QuickCard
          title="Messages"
          icon="message"
          href="/dashboard/messages"
          body={
            data.conversations.length
              ? `${data.conversations.length} ${data.conversations.length === 1 ? "conversation" : "conversations"}. Keep the chat on Rent Hub so there's a record.`
              : "No conversations yet. Renters message you from the listing page."
          }
          cta="Open messages"
        />
      </section>
    </>
  );
}

function QuickCard({ title, icon, body, href, cta }) {
  return (
    <div className="rounded-card bg-paper p-5 shadow-sm">
      <div className="flex items-center gap-2 text-ink">
        <Icon name={icon} className="h-4 w-4 text-pink" />
        <h2 className="font-display text-[17px] font-black">{title}</h2>
      </div>
      <p className="mt-2 text-[13px] leading-relaxed text-ink-soft">{body}</p>
      <Link href={href} className="mt-3 inline-flex items-center gap-1.5 text-[13px] font-bold text-pink hover:text-pink-deep">
        {cta}
        <Icon name="arrowRight" className="h-3.5 w-3.5" />
      </Link>
    </div>
  );
}

function TenantDashboard() {
  const { user } = useAuth();
  const [data, setData] = useState(null);
  const { toast } = useToast();

  const load = useCallback(async () => {
    const [fav, posts, insp, conv, notif] = await Promise.all([
      getData("/api/favourites"),
      getData("/api/my/tenant-posts"),
      getData("/api/my/inspections"),
      getData("/api/conversations"),
      getData("/api/notifications"),
    ]);
    setData({
      favourites: fav.data?.listings || [],
      posts: posts.data?.posts || [],
      inspections: insp.data?.inspections || [],
      conversations: conv.data?.conversations || [],
      notifications: notif.data || { notifications: [], unread: 0 },
    });
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function removeFav(id) {
    const r = await api("DELETE", `/api/favourites/${id}`);
    if (r.status < 400) {
      toast("Removed from your shortlist.", "success");
      load();
    }
  }

  if (!data) {
    return (
      <>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="skeleton h-28 rounded-card" />
          ))}
        </div>
        <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <ListingCardSkeleton key={i} />
          ))}
        </div>
      </>
    );
  }

  const upcoming = data.inspections.filter((i) => i.status === "booked" && i.slotStart > Date.now());

  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Saved homes" value={data.favourites.length} hint="Your shortlist" icon="heart" />
        <StatCard label="Upcoming inspections" value={upcoming.length} hint="Booked times" icon="calendar" />
        <StatCard label="Conversations" value={data.conversations.length} hint="Messages with owners" icon="message" />
        <StatCard label="Looking-for posts" value={data.posts.length} hint="Active requests" icon="list" />
      </div>

      <section className="mt-8">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="font-display text-[22px] font-black tracking-tight text-ink">Your shortlist</h2>
            <p className="mt-1 text-[13px] text-ink-soft">Homes you can come back to. Saved privately.</p>
          </div>
          <Link href="/browse" className="btn btn-secondary btn-sm">
            Browse more
            <Icon name="arrowRight" className="h-4 w-4" />
          </Link>
        </div>
        {data.favourites.length === 0 ? (
          <div className="mt-4">
            <EmptyState
              icon="heart"
              title="Nothing saved yet"
              body="Tap the heart on any listing to keep it here."
              action={
                <Link href="/browse" className="btn btn-primary btn-sm">
                  Browse rentals
                </Link>
              }
            />
          </div>
        ) : (
          <div className="mt-4 grid grid-cols-1 gap-x-5 gap-y-8 sm:grid-cols-2 lg:grid-cols-3">
            {data.favourites.map((l) => (
              <ListingCard key={l.id} listing={l} saved onSave={() => removeFav(l.id)} />
            ))}
          </div>
        )}
      </section>

      <section className="mt-8 grid gap-4 lg:grid-cols-2">
        <div className="rounded-card bg-paper p-5 shadow-sm">
          <div className="flex items-center justify-between gap-3">
            <h2 className="flex items-center gap-2 font-display text-[17px] font-black text-ink">
              <Icon name="list" className="h-4 w-4 text-pink" />
              Your looking-for posts
            </h2>
            <Link href="/dashboard/posts/new" className="text-[12px] font-bold text-pink hover:text-pink-deep">
              New post
            </Link>
          </div>
          {data.posts.length === 0 ? (
            <p className="mt-2 text-[13px] text-ink-soft">
              Tell landlords what you need. A short post gets replies from verified owners.
            </p>
          ) : (
            <ul className="mt-3 divide-y divide-line">
              {data.posts.map((p) => (
                <li key={p.id} className="py-2.5">
                  <p className="text-[13px] font-semibold text-ink">
                    {p.beds} in {p.suburb} · up to {money(p.maxRentPerWeek)}/wk
                  </p>
                  <p className="mt-0.5 line-clamp-1 text-[12px] text-muted">{p.bio}</p>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="rounded-card bg-paper p-5 shadow-sm">
          <div className="flex items-center justify-between gap-3">
            <h2 className="flex items-center gap-2 font-display text-[17px] font-black text-ink">
              <Icon name="calendar" className="h-4 w-4 text-pink" />
              Upcoming inspections
            </h2>
            <Link href="/dashboard/inspections" className="text-[12px] font-bold text-pink hover:text-pink-deep">
              All inspections
            </Link>
          </div>
          {upcoming.length === 0 ? (
            <p className="mt-2 text-[13px] text-ink-soft">
              No inspections booked. Open a listing and pick a 15-minute slot.
            </p>
          ) : (
            <ul className="mt-3 divide-y divide-line">
              {upcoming.slice(0, 3).map((i) => (
                <li key={i.id} className="py-2.5">
                  <p className="text-[13px] font-semibold text-ink">{i.listing?.title}</p>
                  <p className="mt-0.5 text-[12px] text-muted">
                    {new Date(i.slotStart).toLocaleString("en-AU", {
                      weekday: "short",
                      day: "numeric",
                      month: "short",
                      hour: "numeric",
                      minute: "2-digit",
                    })}{" "}
                    · {i.listing?.suburb}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>
    </>
  );
}

function DashboardInner() {
  const { user } = useAuth();
  const isLandlord = ["landlord", "agent"].includes(user.role);
  return (
    <DashboardShell
      title={`G'day, ${user.firstName || "there"}`}
      subtitle={
        user.role === "agent"
          ? "Agent console · listings, inspections and enquiries"
          : user.role === "landlord"
            ? "Landlord console · your listings, inspections and enquiries"
            : "Your saved homes, inspections and requests"
      }
      actions={
        <div className="flex flex-wrap items-center gap-2">
          <Link href="/discover" className="btn btn-secondary btn-sm">
            <Icon name="heart" className="h-4 w-4 fill-current text-pink" />
            Discover
          </Link>
          {isLandlord ? (
            <Link href="/dashboard/listings/new" className="btn btn-primary btn-sm">
              <Icon name="plus" className="h-4 w-4" />
              New listing
            </Link>
          ) : (
            <Link href="/dashboard/posts/new" className="btn btn-primary btn-sm">
              <Icon name="plus" className="h-4 w-4" />
              Post what you need
            </Link>
          )}
        </div>
      }
    >
      {isLandlord ? <LandlordDashboard /> : <TenantDashboard />}
    </DashboardShell>
  );
}

export default function DashboardPage() {
  return (
    <RequireRole roles={["landlord", "tenant", "agent"]}>
      <DashboardInner />
    </RequireRole>
  );
}
