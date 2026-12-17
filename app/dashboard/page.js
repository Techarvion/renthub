"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { DashboardShell, RequireRole } from "@/components/shell";
import { useAuth, api, getData, money, daysLeft, timeAgo, firstPhoto, fmtDate, propertyTypeLabel } from "@/components/client";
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
  // PRD 4.3 statuses: Pending Review, Active, Deposit Taken, Rented, Expired, Rejected.
  if (status === "active") return <span className="badge-verified">Active</span>;
  if (status === "pending_review" || status === "pending") return <span className="badge-leased">Pending Review</span>;
  if (status === "deposit_taken") return <span className="badge-leased">Deposit Taken</span>;
  if (status === "rented" || status === "leased") return <span className="badge-leased">Rented</span>;
  if (status === "expired") return <span className="badge-muted">Expired</span>;
  if (status === "rejected") return <span className="badge bg-red-soft text-red">Rejected</span>;
  if (status === "archived") return <span className="badge-muted">Archived</span>;
  return <span className="badge-muted">{status || "Draft"}</span>;
}

const DAY_MS = 24 * 60 * 60 * 1000;
const PAYMENTS_NOT_CONFIGURED_MESSAGE =
  "Payments aren't configured yet. Please try again later or contact support.";

function paymentErrorMessage(r, fallback) {
  if (r.json?.code === "PAYMENTS_NOT_CONFIGURED") return PAYMENTS_NOT_CONFIGURED_MESSAGE;
  return r.json?.error || fallback;
}

function isAgentListing(l) {
  return l.listerType === "agent" || l.listingPlan === "agent-4-week";
}

// A landlord listing reclassified as an agent listing stays pending and unpaid
// until the seller covers the $8 four-week fee (with a credit or at checkout).
function agentFeeRequired(l) {
  return (
    (l.status === "pending_review" || l.status === "pending") &&
    l.listerType === "agent" &&
    !l.listingPaidAt
  );
}

function listingStatusNotice(l) {
  if (l.status === "pending_review" || l.status === "pending") {
    const lines = [];
    if (agentFeeRequired(l)) lines.push({ text: "Agent listing — $8 fee required to submit", tone: "fee" });
    lines.push({ text: "An admin is reviewing this listing — it isn't public yet.", tone: "muted" });
    return lines;
  }
  if (l.status === "rejected") {
    const lines = [
      { text: "An admin didn't approve this listing. Edit it and resubmit, or contact support.", tone: "muted" },
    ];
    if (l.rejectionReason) lines.push({ text: `Reason: ${l.rejectionReason}`, tone: "error" });
    return lines;
  }
  if (l.status === "deposit_taken") {
    return [{ text: "A deposit has been taken. The listing stays visible in the marketplace for the deposit grace period, then becomes Expired.", tone: "muted" }];
  }
  if (l.status === "rented" || l.status === "leased") {
    return [{ text: "Marked as Rented. It stays visible for the rented grace period, then becomes Expired.", tone: "muted" }];
  }
  if (l.status === "expired") {
    return [{ text: "This listing's run has ended and it is off the marketplace. Renew it to put it back on the market.", tone: "muted" }];
  }
  return null;
}

function expiryInfo(l) {
  if (l.status === "pending_review" || l.status === "pending") return { text: "Not public yet" };
  if (l.status === "rejected") return { text: "Not public" };
  if (l.status === "archived") return { text: "Archived" };
  if (l.status === "expired") return { text: "Expired — renew to relist", soon: true };
  if (l.status === "deposit_taken") {
    const until = l.depositUntil;
    const ms = until ? until - Date.now() : 0;
    return ms > 0
      ? { text: `Deposit taken · leaves feed in ${Math.max(1, Math.ceil(ms / 3600000))}h`, soon: true }
      : { text: "Deposit taken", soon: true };
  }
  if (l.status === "rented" || l.status === "leased") {
    const until = l.rentedUntil || l.leasedUntil;
    const ms = until ? until - Date.now() : 0;
    return ms > 0
      ? { text: `Rented · leaves feed in ${Math.max(1, Math.ceil(ms / 3600000))}h`, soon: true }
      : { text: "Rented", soon: true };
  }
  if (!l.expiresAt) return { text: "No expiry" };
  const ms = l.expiresAt - Date.now();
  if (ms <= 0) return { text: "Expired", soon: true };
  if (ms < DAY_MS) {
    const hours = Math.max(1, Math.ceil(ms / 3600000));
    return { text: hours <= 1 ? "Expires today" : `Expires in ${hours} hours`, soon: true };
  }
  const days = daysLeft(l.expiresAt);
  return { text: `Expires in ${days} ${days === 1 ? "day" : "days"} · ${fmtDate(l.expiresAt, { weekday: undefined })}` };
}

function AgentBadgeCard({ badge, onReload }) {
  const { toast } = useToast();
  const confirm = useConfirm();
  const [busy, setBusy] = useState(false);
  const active = !!badge?.agentBadge;
  const until = badge?.agentBadgeUntil;

  async function purchase() {
    const ok = await confirm(
      active
        ? "Renew the $8 agent badge for another 7 days? You'll be taken to Stripe's secure checkout to pay."
        : "Add the $8 agent badge for 7 days? You'll be taken to Stripe's secure checkout to pay.",
      { title: "Agent badge", confirmLabel: "Continue to checkout", cancelLabel: "Cancel" }
    );
    if (!ok) return;
    setBusy(true);
    const r = await api("POST", "/api/account/agent-badge");
    setBusy(false);
    if (r.status >= 200 && r.status < 300) {
      const data = r.json?.data;
      if (data?.checkoutUrl) {
        window.location.href = data.checkoutUrl;
        return;
      }
      toast(active ? "Agent badge renewed for 7 days." : "Agent badge added for 7 days.", "success");
      onReload();
      return;
    }
    toast(paymentErrorMessage(r, "The agent badge could not be purchased."), "error");
  }

  return (
    <section className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-card border border-line bg-paper px-5 py-4 shadow-sm">
      <div className="flex min-w-0 items-start gap-3">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-pink-soft text-pink-deep">
          <Icon name="shield" className="h-4 w-4" />
        </span>
        <div className="min-w-0">
          <h2 className="flex flex-wrap items-center gap-2 font-display text-[17px] font-black text-ink">
            Agent badge
            <span className="text-[13px] font-semibold text-muted">· $8 / 7 days</span>
            {active && <span className="badge-agent">Active</span>}
          </h2>
          <p className="mt-0.5 text-[13px] text-ink-soft">
            {active && until
              ? `Active until ${fmtDate(until)}. Shown on every listing you publish while active.`
              : "Show an Agent badge on every listing you publish while active."}
          </p>
        </div>
      </div>
      <button type="button" disabled={busy} onClick={purchase} className="btn btn-primary btn-sm shrink-0">
        {busy ? "Opening checkout…" : active ? "Renew badge · $8" : "Get agent badge · $8"}
      </button>
    </section>
  );
}

function ListingActions({ listing: l, onChange, creditAvailable = false }) {
  const { toast } = useToast();
  const confirm = useConfirm();
  const [busy, setBusy] = useState("");
  const [menuOpen, setMenuOpen] = useState(false);
  const agentRenewal = isAgentListing(l);
  const renewDone = agentRenewal ? "Agent listing renewed for 28 days." : "Listing renewed for 7 days.";
  const relistDone = agentRenewal ? "Agent listing relisted for 28 days." : "Listing relisted.";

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
      const data = r.json?.data;
      // Paid add-ons go through Stripe Checkout: hand the seller to the hosted
      // payment page. The webhook applies the benefit once Stripe confirms it.
      if (data?.checkoutUrl) {
        window.location.href = data.checkoutUrl;
        return;
      }
      toast(done, "success");
      onChange();
    } else if (r.status === 402 && r.json?.code === "AGENT_PAYMENT_REQUIRED") {
      toast(r.json?.error || "Agent listings need a paid $8 four-week credit. Opening Pricing…", "error");
      window.location.href = r.json?.checkoutUrl || "/pricing/agent";
    } else {
      toast(paymentErrorMessage(r, "That action failed."), "error");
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
      {agentFeeRequired(l) &&
        (creditAvailable ? (
          <button
            type="button"
            disabled={!!busy}
            onClick={() =>
              call(
                `/api/listings/${l.id}/use-credit`,
                "use-credit",
                "Agent listing fee paid — submitted for review."
              )
            }
            title="Use one paid $8 agent listing credit to submit this listing for review"
            className="btn btn-primary btn-sm !h-8 shrink-0 !px-3 !text-[12px]"
          >
            {busy === "use-credit" ? "…" : "Use credit & submit"}
          </button>
        ) : (
          <Link
            href="/pricing/agent"
            title="Buy an $8 four-week agent listing credit"
            className="btn btn-primary btn-sm !h-8 shrink-0 !px-3 !text-[12px]"
          >
            Buy $8 credit
          </Link>
        ))}
      {l.status === "active" && (
        <>
          <button
            type="button"
            disabled={!!busy}
            onClick={() => call(`/api/listings/${l.id}/renew`, "renew", renewDone)}
            title={
              agentRenewal
                ? "Renew this agent listing with a new $8 four-week credit"
                : "Renew this listing for another 7 days"
            }
            className="btn btn-primary btn-sm !h-8 shrink-0 !px-3 !text-[12px]"
          >
            {busy === "renew" ? "…" : "Renew"}
          </button>
          <button
            type="button"
            disabled={!!busy}
            onClick={() =>
              call(
                `/api/listings/${l.id}/deposit`,
                "deposit",
                "Marked as Deposit Taken. It stays visible for the grace period.",
                "Mark this listing as Deposit Taken? It stays visible to renters for the deposit grace period, then becomes Expired.",
                "Mark Deposit Taken"
              )
            }
            title="Mark this listing as Deposit Taken"
            className="btn btn-secondary btn-sm !h-8 shrink-0 !px-2.5 !text-[12px]"
          >
            {busy === "deposit" ? "…" : "Deposit taken"}
          </button>
          <button
            type="button"
            disabled={!!busy}
            onClick={() =>
              call(
                `/api/listings/${l.id}/lease`,
                "lease",
                "Marked as Rented. It stays visible for the grace period.",
                "Mark this listing as Rented? It stays visible to renters for the rented grace period, then becomes Expired.",
                "Mark Rented"
              )
            }
            title="Mark this listing as Rented"
            className="btn btn-secondary btn-sm !h-8 shrink-0 !px-2.5 !text-[12px]"
          >
            {busy === "lease" ? "…" : "Mark Rented"}
          </button>
        </>
      )}
      {l.status === "deposit_taken" && (
        <button
          type="button"
          disabled={!!busy}
          onClick={() =>
            call(
              `/api/listings/${l.id}/lease`,
              "lease",
              "Marked as Rented. It stays visible for the grace period.",
              "Mark this listing as Rented? It stays visible to renters for the rented grace period, then becomes Expired.",
              "Mark Rented"
            )
          }
          title="Mark this listing as Rented"
          className="btn btn-secondary btn-sm !h-8 shrink-0 !px-2.5 !text-[12px]"
        >
          {busy === "lease" ? "…" : "Mark Rented"}
        </button>
      )}
      {l.status === "expired" && (
        <button
          type="button"
          disabled={!!busy}
          onClick={() =>
            call(
              `/api/listings/${l.id}/renew`,
              "renew",
              relistDone,
              agentRenewal
                ? "Renew this expired agent listing with a new $8 four-week credit?"
                : "Renew this expired listing for another 7 days?",
              "Renew"
            )
          }
          title={agentRenewal ? "Renew this agent listing with a new $8 four-week credit" : "Renew this listing for another 7 days"}
          className="btn btn-primary btn-sm !h-8 shrink-0 !px-3 !text-[12px]"
        >
          {busy === "renew" ? "…" : "Renew"}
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
              {["active", "expired"].includes(l.status) && (
                <>
                  <button
                    type="button"
                    disabled={!!busy}
                    onClick={() =>
                      call(
                        `/api/listings/${l.id}/renew`,
                        "renew",
                        l.status === "expired" ? relistDone : renewDone,
                        agentRenewal
                          ? "Renew this agent listing with a new $8 four-week credit?"
                          : "Renew this listing for another 7 days?",
                        "Renew"
                      )
                    }
                    className={menuItem}
                  >
                    {busy === "renew" ? "Renewing…" : "Renew listing"}
                  </button>
                  {l.status === "active" && (
                    <>
                      <button
                        type="button"
                        disabled={!!busy}
                        onClick={() =>
                          call(
                            `/api/listings/${l.id}/feature`,
                        "feature",
                            "Featured badge added for 7 days.",
                            "Add the $8 featured badge for 7 days? You'll be taken to Stripe's secure checkout to pay.",
                            "Feature for $8"
                          )
                        }
                        className={menuItem}
                      >
                        {busy === "feature" ? "Opening checkout…" : "Feature for $8"}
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
                              "Add the $19.99 premium boost? You'll be taken to Stripe's secure checkout to pay.",
                              "Boost for $19.99"
                            )
                          }
                          className={menuItem}
                        >
                          {busy === "boost" ? "Opening checkout…" : "Boost for $19.99"}
                        </button>
                      )}
                    </>
                  )}
                </>
              )}
              {["deposit_taken", "rented"].includes(l.status) && (
                <button
                  type="button"
                  disabled={!!busy}
                  onClick={() =>
                    request(
                      "PATCH",
                      `/api/listings/${l.id}`,
                      "reopen",
                      "Listing is Active again.",
                      "Reopen this listing as Active? The deposit/rented grace window is cleared.",
                      "Reopen listing"
                    )
                  }
                  className={menuItem}
                >
                  Reopen as Active
                </button>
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
                      "Listing submitted for review.",
                      "Resubmit this archived listing for review? It goes back to Pending Review and an admin approves it before it is public again.",
                      "Resubmit for review"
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
  const { toast } = useToast();
  const [data, setData] = useState(null);
  const [notifications, setNotifications] = useState(null);
  const [badge, setBadge] = useState(null);
  const [creditAvailable, setCreditAvailable] = useState(false);
  const [listFilter, setListFilter] = useState("all");

  const load = useCallback(async () => {
    const [l, i, c, n, credits, badgeData] = await Promise.all([
      getData("/api/my/listings"),
      getData("/api/my/inspections"),
      getData("/api/conversations"),
      getData("/api/notifications"),
      getData("/api/listing-credits"),
      user?.role === "agent" ? getData("/api/account/agent-badge") : Promise.resolve({ ok: false, data: null }),
    ]);
    setData({
      listings: l.data?.listings || [],
      inspections: i.data?.inspections || [],
      conversations: c.data?.conversations || [],
    });
    setNotifications(n.data || { notifications: [], unread: 0 });
    setCreditAvailable(Number(credits.data?.available || 0) > 0);
    if (badgeData.ok) setBadge(badgeData.data || null);
  }, [user?.role]);

  useEffect(() => {
    load();
  }, [load]);

  // Stripe Checkout returns here with ?checkout=success|cancelled. Acknowledge
  // the return once, clean the URL, and refresh again in case the webhook is
  // still in flight (the webhook is the source of truth for the benefit).
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const status = params.get("checkout");
    if (status !== "success" && status !== "cancelled") return;
    const kind = params.get("kind");
    window.history.replaceState({}, "", window.location.pathname);
    if (status === "cancelled") {
      toast("Checkout cancelled — no charge was made.", "info");
      return;
    }
    const labels = { featured_badge: "featured badge", boost: "premium boost", agent_badge: "agent badge" };
    toast(`Payment received — activating your ${labels[kind] || "purchase"}. This page will refresh shortly.`, "success");
    window.setTimeout(() => {
      load();
    }, 1800);
  }, [load, toast]);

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
  const pendingReview = data.listings.filter((l) => l.status === "pending_review" || l.status === "pending");
  const rejected = data.listings.filter((l) => l.status === "rejected");
  const depositTaken = data.listings.filter((l) => l.status === "deposit_taken");
  const rented = data.listings.filter((l) => l.status === "rented" || l.status === "leased");
  const expired = data.listings.filter((l) => l.status === "expired");
  const archived = data.listings.filter((l) => l.status === "archived");
  const views = data.listings.reduce((sum, l) => sum + (l.views || 0), 0);
  const upcoming = data.inspections.filter((i) => i.status === "booked" && i.slotStart > Date.now());
  // The badge endpoint is authoritative; fall back to the auth user shape when
  // it isn't available yet.
  const badgeState = {
    agentBadge: badge?.agentBadge ?? !!user?.agentBadge,
    agentBadgeUntil: badge?.agentBadgeUntil ?? user?.agentBadgeUntil ?? null,
  };
  const filters = [
    ["all", `All (${data.listings.length})`],
    ["active", `Active (${active.length})`],
    ...(pendingReview.length ? [["pending_review", `Pending Review (${pendingReview.length})`]] : []),
    ...(depositTaken.length ? [["deposit_taken", `Deposit Taken (${depositTaken.length})`]] : []),
    ...(rented.length ? [["rented", `Rented (${rented.length})`]] : []),
    ...(expired.length ? [["expired", `Expired (${expired.length})`]] : []),
    ...(rejected.length ? [["rejected", `Rejected (${rejected.length})`]] : []),
    ...(archived.length ? [["archived", `Archived (${archived.length})`]] : []),
  ];
  const currentFilter = filters.some(([id]) => id === listFilter) ? listFilter : "all";
  const visibleListings = data.listings.filter((l) =>
    currentFilter === "all"
      ? true
      : currentFilter === "pending_review"
        ? l.status === "pending_review" || l.status === "pending"
        : currentFilter === "rented"
          ? l.status === "rented" || l.status === "leased"
          : l.status === currentFilter
  );

  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Active listings"
          value={active.length}
          hint={
            pendingReview.length || depositTaken.length || rented.length
              ? `${pendingReview.length} pending · ${depositTaken.length + rented.length} in grace · ${data.listings.length} total`
              : `${data.listings.length} total`
          }
          icon="home"
        />
        <StatCard label="Listing views" value={views.toLocaleString("en-AU")} hint="Across all your listings" icon="eye" />
        <StatCard label="Enquiries" value={data.conversations.length} hint="Conversations with renters" icon="message" />
        <StatCard label="Upcoming inspections" value={upcoming.length} hint={upcoming[0] ? `Next: ${new Date(upcoming[0].slotStart).toLocaleDateString("en-AU", { weekday: "short", day: "numeric", month: "short" })}` : "Nothing booked"} icon="calendar" />
      </div>

      {user?.role === "agent" && <AgentBadgeCard badge={badgeState} onReload={load} />}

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
              Review status and expiry at a glance. Landlord listings run for 7 days; agent listings run for 28 days.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-full border border-line bg-paper p-1" role="tablist" aria-label="Filter listings by status">
              {filters.map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={currentFilter === id}
                  onClick={() => setListFilter(id)}
                  className={`rounded-full px-3 py-1.5 text-[12px] font-semibold transition ${
                    currentFilter === id ? "bg-ink text-white" : "text-ink-soft hover:text-ink"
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
              <table className="w-full min-w-[1160px] table-fixed text-left">
                <caption className="sr-only">Your rental listings</caption>
                <thead>
                  <tr className="border-b border-line bg-mist/60 text-[11px] font-bold uppercase tracking-[.1em] text-muted">
                    <th scope="col" className="w-[30%] px-4 py-3 font-bold">Listing</th>
                    <th scope="col" className="w-[92px] px-4 py-3 font-bold">Rent</th>
                    <th scope="col" className="w-[118px] px-4 py-3 font-bold">Status</th>
                    <th scope="col" className="w-[64px] px-4 py-3 font-bold">Views</th>
                    <th scope="col" className="w-[170px] px-4 py-3 font-bold">Expiry</th>
                    <th scope="col" className="w-[360px] whitespace-nowrap px-4 py-3 text-right font-bold">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {visibleListings.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-8 text-center text-[13px] text-muted">
                        No listings in this view.
                        {currentFilter !== "all" && (
                          <button
                            type="button"
                            onClick={() => setListFilter("all")}
                            className="ml-1.5 font-bold text-pink hover:text-pink-deep"
                          >
                            Show all listings
                          </button>
                        )}
                      </td>
                    </tr>
                  ) : (
                    visibleListings.map((l) => {
                      const expiry = expiryInfo(l);
                      const notice = listingStatusNotice(l);
                      const isPrivate = l.status === "pending_review" || l.status === "pending" || l.status === "rejected";
                      return (
                        <tr key={l.id} className="align-middle">
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-3">
                              <ListingPhoto src={firstPhoto(l)} alt="" className="h-12 w-16 shrink-0 rounded-lg object-cover" iconClass="h-5 w-5" />
                              <div className="min-w-0">
                                {isPrivate ? (
                                  <span className="block truncate text-[13px] font-semibold text-ink">{l.title}</span>
                                ) : (
                                  <Link href={`/listing/${l.id}`} className="block truncate text-[13px] font-semibold text-ink hover:text-pink">
                                    {l.title}
                                  </Link>
                                )}
                                <p className="mt-0.5 text-[12px] text-muted">
                                  {l.suburb} · {propertyTypeLabel(l.propertyType)} · {l.beds || "Studio"} bed
                                </p>
                                {notice && (
                                  <div className="mt-1 space-y-0.5">
                                    {notice.map((line, idx) => (
                                      <p
                                        key={idx}
                                        className={`text-[12px] leading-snug ${
                                          line.tone === "fee"
                                            ? "font-semibold text-amber"
                                            : line.tone === "error"
                                              ? "text-red"
                                              : "text-ink-soft"
                                        }`}
                                      >
                                        {line.text}
                                      </p>
                                    ))}
                                  </div>
                                )}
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
                            <span className={expiry.soon ? "font-medium text-amber" : l.status === "active" ? "text-ink-soft" : ""}>
                              {expiry.text}
                            </span>
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex flex-nowrap items-center justify-end">
                              <ListingActions listing={l} onChange={load} creditAvailable={creditAvailable} />
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}
        {(depositTaken.length > 0 || rented.length > 0 || expired.length > 0) && (
          <p className="mt-3 text-[12px] text-muted">
            {depositTaken.length > 0 && `${depositTaken.length} deposit-taken `}
            {rented.length > 0 && `${rented.length} rented `}
            {(depositTaken.length > 0 || rented.length > 0) && "stay visible for their grace period then become Expired. "}
            {expired.length > 0 && `${expired.length} expired ${expired.length === 1 ? "listing is" : "listings are"} off the marketplace — renew to relist.`}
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

function moveInLabel(value) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value || ""));
  const ts = match
    ? new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3])).getTime()
    : Date.parse(value);
  return Number.isFinite(ts) ? fmtDate(ts, { weekday: undefined }) : value;
}

function postBudgetLabel(p) {
  const min = p.minRentPerWeek;
  const max = p.maxRentPerWeek;
  if (min != null && Number(min) < Number(max)) return `${money(min)}–${money(max)}/wk`;
  return `Up to ${money(max)}/wk`;
}

function TenantPostBadges({ post }) {
  return (
    <>
      {post.status === "fulfilled" ? (
        <span className="badge-leased">Fulfilled</span>
      ) : post.status === "closed" ? (
        <span className="badge-muted">Closed</span>
      ) : (
        <span className="badge-verified">Open</span>
      )}
      {post.visibility === "hidden" && <span className="badge-agent">Hidden</span>}
    </>
  );
}

function TenantDashboard() {
  const { user } = useAuth();
  const [data, setData] = useState(null);
  const [postBusy, setPostBusy] = useState("");
  const { toast } = useToast();
  const confirm = useConfirm();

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

  async function updatePost(id, patch, message) {
    setPostBusy(id);
    const r = await api("PATCH", `/api/tenant-posts/${id}`, patch);
    setPostBusy("");
    if (r.status >= 200 && r.status < 300) {
      toast(message, "success");
      load();
    } else {
      toast(r.json?.error || "That request could not be updated.", "error");
    }
  }

  async function deletePost(id) {
    const ok = await confirm(
      "Delete this request? It will be removed from your dashboard and the public feed. This can't be undone.",
      { title: "Delete request", confirmLabel: "Delete", cancelLabel: "Cancel" }
    );
    if (!ok) return;
    setPostBusy(id);
    const r = await api("DELETE", `/api/tenant-posts/${id}`);
    setPostBusy("");
    if (r.status >= 200 && r.status < 300) {
      toast("Request deleted.", "success");
      load();
    } else {
      toast(r.json?.error || "That request could not be deleted.", "error");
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
  const activePosts = data.posts.filter((p) => p.status === "active" && p.visibility !== "hidden");

  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Saved homes" value={data.favourites.length} hint="Your shortlist" icon="heart" />
        <StatCard label="Upcoming inspections" value={upcoming.length} hint="Booked times" icon="calendar" />
        <StatCard label="Conversations" value={data.conversations.length} hint="Messages with owners" icon="message" />
        <StatCard
          label="Looking-for posts"
          value={activePosts.length}
          hint={data.posts.length ? `${data.posts.length} total` : "No requests yet"}
          icon="list"
        />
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
              Post what I need
            </Link>
          </div>
          {data.posts.length === 0 ? (
            <p className="mt-2 text-[13px] text-ink-soft">
              No requests yet. Tell landlords what you need — a short post gets replies from verified owners.
            </p>
          ) : (
            <ul className="mt-3 divide-y divide-line">
              {data.posts.map((p) => {
                const details = [];
                if (p.baths) details.push(`${p.baths} bath${p.baths === 1 ? "" : "s"}`);
                if (p.occupants) details.push(`${p.occupants} occupant${p.occupants === 1 ? "" : "s"}`);
                if (p.moveInDate) details.push(`Move-in ${moveInLabel(p.moveInDate)}`);
                const busy = postBusy === p.id;
                const hidden = p.visibility === "hidden";
                return (
                  <li key={p.id} className="py-3 first:pt-0 last:pb-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <p className="text-[13px] font-semibold text-ink">
                        {p.beds ? `${p.beds}-bed` : "Studio"} in {p.suburb}
                      </p>
                      <TenantPostBadges post={p} />
                    </div>
                    <p className="mt-0.5 text-[12px] text-ink-soft">
                      {postBudgetLabel(p)}
                      {details.length ? ` · ${details.join(" · ")}` : ""}
                    </p>
                    {p.bio && <p className="mt-0.5 line-clamp-1 text-[12px] text-muted">{p.bio}</p>}
                    <div className="mt-2 flex flex-wrap items-center gap-1.5">
                      <Link
                        href={`/dashboard/posts/${p.id}/edit`}
                        className="btn btn-secondary btn-sm !h-7 !px-2.5 !text-[11px]"
                      >
                        Edit
                      </Link>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          updatePost(
                            p.id,
                            { status: p.status === "active" ? "fulfilled" : "active" },
                            p.status === "active" ? "Marked as fulfilled — congratulations!" : "Request reopened."
                          )
                        }
                        className="btn btn-secondary btn-sm !h-7 !px-2.5 !text-[11px]"
                      >
                        {busy ? "…" : p.status === "active" ? "Mark fulfilled" : "Reopen"}
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          updatePost(
                            p.id,
                            { visibility: hidden ? "public" : "hidden" },
                            hidden ? "Request is visible again." : "Request hidden from the public feed."
                          )
                        }
                        className="btn btn-secondary btn-sm !h-7 !px-2.5 !text-[11px]"
                      >
                        {busy ? "…" : hidden ? "Show" : "Hide"}
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => deletePost(p.id)}
                        className="btn btn-ghost btn-sm !h-7 !px-2.5 !text-[11px] text-red hover:bg-red-soft"
                      >
                        {busy ? "…" : "Delete"}
                      </button>
                    </div>
                  </li>
                );
              })}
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
              Post what I need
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
