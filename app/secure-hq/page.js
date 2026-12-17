"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { DashboardShell, RequireRole } from "@/components/shell";
import { api, getData, money, timeAgo } from "@/components/client";
import { useToast, useConfirm } from "@/components/ui";
import { Icon, FacebookGlyph } from "@/components/icons";
import { EmptyState, ListingPhoto } from "@/components/listings";

const TABS = [
  ["listings", "Listings"],
  ["sync", "Sync"],
  ["agents", "Agent review"],
  ["tenantposts", "Tenant requests"],
  ["ads", "Advertisers"],
  ["integrations", "Integrations"],
  ["moderation", "Moderation"],
  ["kyc", "KYC"],
  ["payments", "Payments"],
  ["reports", "Reports"],
  ["users", "Users"],
];

function Stat({ label, value, hint }) {
  return (
    <div className="rounded-card border border-line bg-paper p-4">
      <p className="text-[12px] font-medium text-muted">{label}</p>
      <p className="mt-1 font-display text-[26px] font-black leading-none tracking-tight text-ink">{value}</p>
      {hint && <p className="mt-1 text-[11px] text-muted">{hint}</p>}
    </div>
  );
}

/* ------------------------------------------------------------------ sync */
function SyncPanel() {
  const { toast } = useToast();
  const confirm = useConfirm();
  const [sync, setSync] = useState(null);
  const [posts, setPosts] = useState(null);
  const [error, setError] = useState(false);
  const [running, setRunning] = useState(false);
  const [busy, setBusy] = useState("");

  const load = useCallback(async () => {
    setError(false);
    const [s, p] = await Promise.all([
      getData("/api/sync/facebook"),
      getData("/api/admin/fb-posts?status=pending&limit=50"),
    ]);
    if (!s.ok) setError(true);
    setSync(s.ok ? s.data : null);
    setPosts(p.ok ? p.data?.posts || [] : null);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function syncNow() {
    setRunning(true);
    const r = await api("POST", "/api/sync/facebook", {});
    setRunning(false);
    if (r.status >= 200 && r.status < 300) {
      const run = r.json?.data?.run;
      toast(
        `Sync finished: ${run?.imported ?? 0} new, ${run?.updated ?? 0} updated, ${run?.skipped ?? 0} skipped.`,
        "success"
      );
      load();
    } else {
      toast(r.json?.error || "Sync couldn't run.", "error");
    }
  }

  async function act(post, action) {
    const parsed = post.parsed || {};
    // Stored parses may still carry the old "baths not found" warning.
    const warnings = (parsed.warnings || []).filter((w) => w !== "baths not found");
    const rentMissing = !(Number(parsed.rentPerWeek) > 0);
    if (action === "approve" && (parsed.notAListing || rentMissing || warnings.length > 0)) {
      const missing = [...new Set([
        ...(rentMissing ? ["rent"] : []),
        ...warnings.filter((w) => w !== "not a rental listing").map((w) => w.replace(/ not found$/, "")),
      ])];
      const missingText = missing.length ? `Missing: ${missing.join(", ")}.` : "Some details are missing.";
      const rentNote = rentMissing ? ' It would publish at "rent on application"' : "";
      const ok = await confirm(
        `${missingText}${rentNote} with a sparse description. Publish it anyway, or reject it and ask the poster to repost?`,
        { title: "Publish an incomplete post?", confirmLabel: "Publish anyway", cancelLabel: "Keep in queue" }
      );
      if (!ok) return;
    }
    setBusy(`${post.id}:${action}`);
    const r = await api("POST", `/api/admin/fb-posts/${post.id}/${action}`);
    setBusy("");
    if (r.status >= 200 && r.status < 300) {
      toast(
        action === "approve"
          ? "Approved. The listing is live on the feed."
          : action === "reject"
            ? "Rejected. It won't be published."
            : "Re-parsed the post.",
        "success"
      );
      load();
    } else {
      toast(r.json?.error || "That action failed.", "error");
    }
  }

  if (error) {
    return (
      <div className="rounded-card border border-line bg-paper p-6">
        <p className="font-display text-[18px] font-black text-ink">Facebook sync isn&apos;t available</p>
        <p className="mt-1 text-[13px] text-ink-soft">
          The sync service didn&apos;t respond. Check the server environment and try again.
        </p>
        <button type="button" onClick={load} className="btn btn-secondary btn-sm mt-4">
          <Icon name="refresh" className="h-4 w-4" />
          Retry
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="rounded-card bg-paper p-5 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="eyebrow">Facebook group sync</p>
            <h2 className="mt-1.5 font-display text-[22px] font-black tracking-tight text-ink">
              Landlords &amp; Tenants Direct group
            </h2>
            <p className="mt-1 max-w-xl text-[13px] leading-relaxed text-ink-soft">
              New group posts are parsed for rent, beds and suburb, then queued here. Nothing is published until
              an admin approves it.
            </p>
          </div>
          <button type="button" onClick={syncNow} disabled={running || !sync} className="btn btn-primary btn-sm">
            <Icon name="refresh" className={`h-4 w-4 ${running ? "animate-spin" : ""}`} />
            {running ? "Syncing…" : "Sync now"}
          </button>
        </div>

        {sync === null ? (
          <div className="mt-5 grid gap-3 sm:grid-cols-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="skeleton h-20 rounded-xl" />
            ))}
          </div>
        ) : (
          <>
            <div className="mt-5 flex flex-wrap gap-2 text-[12px]">
              <span className={sync.enabled ? "badge-verified" : "badge-muted"}>
                {sync.enabled ? "Sync scheduled" : "Scheduler off"}
              </span>
              <span className={sync.mode === "live" ? "badge-verified" : "badge-agent"}>
                {sync.mode === "demo" || sync.adapter === "fixtures"
                  ? "Demo data (fixtures)"
                  : sync.adapter === "graph"
                    ? "Live: Facebook Graph"
                    : sync.adapter === "capture"
                      ? "Live capture"
                      : `Adapter: ${sync.adapter || "auto"}`}
              </span>
              <span className={sync.mode === "live" && sync.connected ? "badge-verified" : "badge-muted"}>
                {sync.mode === "live" && sync.connected
                  ? "Connected"
                  : sync.mode === "live"
                    ? "Not connected"
                    : "Not connected to Facebook"}
              </span>
              {sync.groupUrl && (
                <a href={sync.groupUrl} target="_blank" rel="noopener noreferrer" className="badge-agent underline">
                  Open group
                </a>
              )}
              <span className="badge-muted">
                Last run {sync.lastRun ? timeAgo(sync.lastRun.startedAt) : "never"}
                {sync.lastRun?.status ? ` · ${sync.lastRun.status}` : ""}
              </span>
            </div>
            <p className="mt-2.5 text-[12px] leading-relaxed text-muted">
              {sync.mode === "live" && sync.connected
                ? "A live read-only capture is connected. Scheduled sync is off, so use Sync now after each capture; nothing is published until you approve it."
                : "Manual Sync now always works. Scheduled sync needs the official Facebook Graph token, or the local read-only capture script; this environment is showing demo fixture data."}
            </p>

            <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
              <Stat label="Posts seen" value={sync.stats?.total ?? 0} />
              <Stat label="Waiting" value={sync.stats?.pending ?? 0} hint="Need approval" />
              <Stat label="Published" value={sync.stats?.published ?? 0} />
              <Stat label="Rejected" value={sync.stats?.rejected ?? 0} />
            </div>
          </>
        )}
      </div>

      <div className="rounded-card bg-paper p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-display text-[18px] font-black text-ink">Pending queue</h2>
          <span className="text-[12px] text-muted">{posts?.length ?? 0} waiting</span>
        </div>

        {posts === null ? (
          <div className="mt-4 space-y-3">
            {Array.from({ length: 2 }).map((_, i) => (
              <div key={i} className="skeleton h-32 rounded-xl" />
            ))}
          </div>
        ) : posts.length === 0 ? (
          <p className="mt-4 rounded-xl border border-dashed border-line p-5 text-[13px] text-ink-soft">
            Nothing waiting. Run a sync to pull new group posts.
          </p>
        ) : (
          <ul className="mt-4 space-y-3">
            {posts.map((post) => {
              const parsed = post.parsed || {};
              const warnings = (parsed.warnings || []).filter((w) => w !== "baths not found");
              const flagged = parsed.notAListing || warnings.length > 0 || !(Number(parsed.rentPerWeek) > 0);
              return (
                <li key={post.id} className="rounded-xl border border-line p-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-2">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#EDF2FB] text-[#1877F2]">
                        <FacebookGlyph className="h-4 w-4" />
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-[13px] font-semibold text-ink">
                          {post.author || "Facebook member"}
                        </p>
                        <p className="text-[11px] text-muted">
                          {post.postedAt ? timeAgo(post.postedAt) : ""} · Group post
                          {post.permalink && (
                            <>
                              {" · "}
                              <a href={post.permalink} target="_blank" rel="noopener noreferrer" className="underline">
                                Original
                              </a>
                            </>
                          )}
                        </p>
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        onClick={() => act(post, "reparse")}
                        disabled={busy === `${post.id}:reparse`}
                        className="btn btn-ghost btn-sm px-2.5"
                      >
                        Reparse
                      </button>
                      <button
                        type="button"
                        onClick={() => act(post, "reject")}
                        disabled={busy === `${post.id}:reject`}
                        className="btn btn-secondary btn-sm text-red"
                      >
                        Reject
                      </button>
                      <button
                        type="button"
                        onClick={() => act(post, "approve")}
                        disabled={busy === `${post.id}:approve`}
                        className="btn btn-primary btn-sm"
                      >
                        {busy === `${post.id}:approve` ? "Approving…" : "Approve"}
                      </button>
                    </div>
                  </div>

                  <p className="mt-3 line-clamp-3 whitespace-pre-line text-[13px] leading-relaxed text-ink-soft">
                    {post.text}
                  </p>

                  {Array.isArray(post.media) && post.media.length > 0 && (
                    <div className="mt-3 flex gap-2">
                      {post.media.slice(0, 3).map((src, i) => (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          key={`${src}-${i}`}
                          src={src}
                          alt=""
                          className="h-14 w-20 rounded-lg object-cover"
                          onError={(e) => {
                            e.currentTarget.style.display = "none";
                          }}
                        />
                      ))}
                      {post.media.length > 3 && (
                        <span className="flex h-14 w-14 items-center justify-center rounded-lg bg-mist text-[12px] font-bold text-muted">
                          +{post.media.length - 3}
                        </span>
                      )}
                    </div>
                  )}

                  <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 rounded-lg bg-mist px-3 py-2 text-[12px] text-ink-soft">
                    <span className="font-semibold text-ink">Parsed</span>
                    <span>{parsed.title || "Not parsed"}</span>
                    {parsed.rentPerWeek ? <span>{money(Math.round(Number(parsed.rentPerWeek) * 100))}/wk</span> : <span>rent not found</span>}
                    {parsed.beds ? <span>{parsed.beds} bed</span> : null}
                    {parsed.suburb ? <span>{parsed.suburb}</span> : null}
                    {flagged && (
                      <span className="rounded-full bg-amber-soft px-2 py-0.5 text-[11px] font-bold text-amber">
                        {parsed.notAListing
                          ? "Not a rental post. Approve will be refused"
                          : `Incomplete parse (${[...new Set([
                              ...(!(Number(parsed.rentPerWeek) > 0) ? ["rent"] : []),
                              ...warnings.filter((w) => w !== "not a rental listing").map((w) => w.replace(/ not found$/, "")),
                            ])].join(", ") || "details missing"}). Publishing needs confirmation`}
                      </span>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {sync?.recentRuns?.length > 0 && (
        <div className="overflow-hidden rounded-card border border-line bg-paper">
          <div className="border-b border-line px-5 py-3.5">
            <h2 className="font-display text-[18px] font-black text-ink">Recent runs</h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-left">
              <thead>
                <tr className="border-b border-line bg-mist/60 text-[11px] font-bold uppercase tracking-[.1em] text-muted">
                  <th scope="col" className="px-4 py-2.5 font-bold">When</th>
                  <th scope="col" className="px-4 py-2.5 font-bold">Adapter</th>
                  <th scope="col" className="px-4 py-2.5 font-bold">Imported</th>
                  <th scope="col" className="px-4 py-2.5 font-bold">Updated</th>
                  <th scope="col" className="px-4 py-2.5 font-bold">Skipped</th>
                  <th scope="col" className="px-4 py-2.5 font-bold">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {sync.recentRuns.slice(0, 8).map((r) => (
                  <tr key={r.id}>
                    <td className="px-4 py-2.5 text-[12px] text-muted">{timeAgo(r.startedAt)}</td>
                    <td className="px-4 py-2.5 text-[12px] text-ink-soft">{r.adapter}</td>
                    <td className="px-4 py-2.5 text-[12px] font-semibold text-ink">{r.imported}</td>
                    <td className="px-4 py-2.5 text-[12px] text-ink-soft">{r.updated}</td>
                    <td className="px-4 py-2.5 text-[12px] text-ink-soft">{r.skipped}</td>
                    <td className="px-4 py-2.5">
                      <span className={r.status === "success" ? "badge-verified" : "badge-leased"}>{r.status}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

/* ------------------------------------------------------------- moderation */
function ReportActions({ report, onChange }) {
  const { toast } = useToast();
  const [busy, setBusy] = useState("");

  async function review(status, removeListing) {
    setBusy(status + String(removeListing));
    const r = await api("PATCH", `/api/admin/reports/${report.id}`, { status, removeListing });
    setBusy("");
    if (r.status >= 200 && r.status < 300) {
      toast(
        removeListing ? "Upheld. The listing was removed." : status === "dismissed" ? "Report dismissed." : "Report reviewed.",
        "success"
      );
      onChange();
    } else {
      toast(r.json?.error || "Couldn't update the report.", "error");
    }
  }

  return (
    <div className="flex flex-wrap gap-1.5">
      {report.listing && (
        <button type="button" disabled={!!busy} onClick={() => review("reviewed", true)} className="btn btn-danger btn-sm">
          Upheld + remove listing
        </button>
      )}
      <button type="button" disabled={!!busy} onClick={() => review("reviewed", false)} className="btn btn-secondary btn-sm">
        Upheld
      </button>
      <button type="button" disabled={!!busy} onClick={() => review("dismissed", false)} className="btn btn-ghost btn-sm">
        Dismiss
      </button>
    </div>
  );
}

function ModerationPanel({ reports, reload }) {
  const open = (reports || []).filter((r) => r.status === "open");
  return (
    <div className="space-y-4">
      <div className="rounded-card bg-paper p-5 shadow-sm">
        <h2 className="font-display text-[20px] font-black tracking-tight text-ink">Reported listings</h2>
        <p className="mt-1 text-[13px] text-ink-soft">
          Reports from renters and the automated bait-price scan. Removing a listing archives it immediately.
        </p>
      </div>
      {reports === null ? (
        <div className="skeleton h-40 rounded-card" />
      ) : open.length === 0 ? (
        <EmptyState icon="shield" title="Moderation queue is clear" body="No open reports right now." />
      ) : (
        open.map((r) => (
          <div key={r.id} className="rounded-card bg-paper p-4 shadow-sm">
            <div className="flex flex-wrap items-center gap-2">
              <span className="badge-leased">{String(r.reason || "report").replace(/_/g, " ")}</span>
              <span className="text-[11px] text-muted">{timeAgo(r.createdAt)}</span>
            </div>
            <p className="mt-2 text-[13px] leading-relaxed text-ink-soft">{r.detail || "No detail supplied."}</p>
            {r.listing && (
              <div className="mt-3 flex items-center gap-3 rounded-xl border border-line p-2.5">
                <ListingPhoto
                  src={r.listing.photo}
                  alt=""
                  className="h-12 w-16 rounded-lg object-cover"
                  iconClass="h-5 w-5"
                />
                <div className="min-w-0">
                  <Link href={`/listing/${r.listing.id}`} className="block truncate text-[13px] font-semibold text-ink hover:text-pink">
                    {r.listing.title}
                  </Link>
                  <p className="text-[12px] text-muted">
                    {r.listing.suburb} · {r.listing.status}
                  </p>
                </div>
              </div>
            )}
            <div className="mt-3">
              <ReportActions report={r} onChange={reload} />
            </div>
          </div>
        ))
      )}
    </div>
  );
}

/* ------------------------------------------------------------------- kyc */
function KycPanel({ kyc, reload }) {
  const { toast } = useToast();
  const [busy, setBusy] = useState("");
  async function review(id, status) {
    setBusy(`${id}:${status}`);
    const r = await api("PATCH", `/api/admin/kyc/${id}`, { status });
    setBusy("");
    if (r.status >= 200 && r.status < 300) {
      toast(status === "approved" ? "KYC approved. The Verified badge is now active." : "KYC rejected.", "success");
      reload();
    } else {
      toast(r.json?.error || "Couldn't update KYC.", "error");
    }
  }
  if (kyc === null) return <div className="skeleton h-40 rounded-card" />;
  return (
    <div className="space-y-4">
      <div className="rounded-card bg-paper p-5 shadow-sm">
        <h2 className="font-display text-[20px] font-black tracking-tight text-ink">Identity checks</h2>
        <p className="mt-1 text-[13px] text-ink-soft">
          Approving KYC adds the Verified badge to a landlord or agent profile.
        </p>
      </div>
      {kyc.length === 0 ? (
        <EmptyState icon="shield" title="No pending KYC" body="Identity checks will appear here when owners submit them." />
      ) : (
        kyc.map((r) => (
          <div key={r.id} className="flex flex-col gap-3 rounded-card bg-paper p-4 shadow-sm sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-[14px] font-semibold text-ink">
                {r.user?.firstName} {r.user?.lastName}
                <span className="ml-2 text-[12px] font-normal text-muted">{r.user?.email}</span>
              </p>
              <p className="mt-0.5 text-[12px] text-muted">
                {r.user?.role} · {r.documentRef} · submitted {timeAgo(r.submittedAt)}
              </p>
            </div>
            <div className="flex gap-2">
              <button type="button" disabled={!!busy} onClick={() => review(r.id, "approved")} className="btn btn-primary btn-sm">
                Approve
              </button>
              <button type="button" disabled={!!busy} onClick={() => review(r.id, "rejected")} className="btn btn-secondary btn-sm">
                Reject
              </button>
            </div>
          </div>
        ))
      )}
    </div>
  );
}

/* --------------------------------------------------------------- reports */
function ReportsPanel({ reports }) {
  const [filter, setFilter] = useState("all");
  const filtered = useMemo(
    () => (reports || []).filter((r) => filter === "all" || r.status === filter),
    [filter, reports]
  );
  if (reports === null) return <div className="skeleton h-48 rounded-card" />;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        {["all", "open", "reviewed", "dismissed"].map((f) => (
          <button
            key={f}
            type="button"
            onClick={() => setFilter(f)}
            aria-pressed={filter === f}
            className={`chip ${filter === f ? "chip-on" : ""}`}
          >
            {f === "all" ? "All reports" : f}
          </button>
        ))}
      </div>
      {filtered.length === 0 ? (
        <EmptyState icon="flag" title="No reports in this view" body="Try another filter." />
      ) : (
        <div className="overflow-hidden rounded-card border border-line bg-paper">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] text-left">
              <thead>
                <tr className="border-b border-line bg-mist/60 text-[11px] font-bold uppercase tracking-[.1em] text-muted">
                  <th scope="col" className="px-4 py-2.5 font-bold">Reason</th>
                  <th scope="col" className="px-4 py-2.5 font-bold">Listing</th>
                  <th scope="col" className="px-4 py-2.5 font-bold">Detail</th>
                  <th scope="col" className="px-4 py-2.5 font-bold">Status</th>
                  <th scope="col" className="px-4 py-2.5 font-bold">When</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {filtered.map((r) => (
                  <tr key={r.id}>
                    <td className="px-4 py-2.5 text-[12px] font-semibold capitalize text-ink">
                      {String(r.reason || "").replace(/_/g, " ")}
                    </td>
                    <td className="px-4 py-2.5 text-[12px] text-ink-soft">
                      {r.listing ? (
                        <Link href={`/listing/${r.listing.id}`} className="hover:text-pink">
                          {r.listing.title}
                        </Link>
                      ) : (
                        "None"
                      )}
                    </td>
                    <td className="max-w-[280px] px-4 py-2.5 text-[12px] text-ink-soft">
                      <span className="line-clamp-2">{r.detail || "None"}</span>
                    </td>
                    <td className="px-4 py-2.5">
                      <span className={r.status === "open" ? "badge-leased" : "badge-muted"}>{r.status}</span>
                    </td>
                    <td className="px-4 py-2.5 text-[12px] text-muted">{timeAgo(r.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

/* ----------------------------------------------------------------- users */
function UsersPanel({ users, reload, query, setQuery }) {
  const { toast } = useToast();
  const [busy, setBusy] = useState("");

  async function patch(user, body, message) {
    setBusy(`${user.id}:${message}`);
    const r = await api("PATCH", `/api/admin/users/${user.id}`, body);
    setBusy("");
    if (r.status >= 200 && r.status < 300) {
      toast(message, "success");
      reload();
    } else {
      toast(r.json?.error || "Couldn't update the user.", "error");
    }
  }

  if (users === null) return <div className="skeleton h-64 rounded-card" />;

  return (
    <div className="space-y-4">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          reload();
        }}
        className="flex gap-2"
      >
        <div className="flex flex-1 items-center gap-2 rounded-full border border-line bg-paper px-4">
          <Icon name="search" className="h-4 w-4 text-muted" />
          <label htmlFor="admin-user-search" className="sr-only">Search users</label>
          <input
            id="admin-user-search"
            className="h-11 w-full bg-transparent text-[14px] outline-none placeholder:text-muted"
            placeholder="Search by name or email"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
        <button type="submit" className="btn btn-secondary btn-sm">Search</button>
      </form>

      <div className="overflow-hidden rounded-card border border-line bg-paper">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[820px] text-left">
            <caption className="sr-only">Rent Hub users</caption>
            <thead>
              <tr className="border-b border-line bg-mist/60 text-[11px] font-bold uppercase tracking-[.1em] text-muted">
                <th scope="col" className="px-4 py-2.5 font-bold">User</th>
                <th scope="col" className="px-4 py-2.5 font-bold">Role</th>
                <th scope="col" className="px-4 py-2.5 font-bold">KYC</th>
                <th scope="col" className="px-4 py-2.5 font-bold">Agent plan</th>
                <th scope="col" className="px-4 py-2.5 font-bold">Status</th>
                <th scope="col" className="px-4 py-2.5 text-right font-bold">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {users.map((u) => (
                <tr key={u.id}>
                  <td className="px-4 py-3">
                    <p className="text-[13px] font-semibold text-ink">{u.firstName} {u.lastName}</p>
                    <p className="text-[12px] text-muted">{u.email}</p>
                  </td>
                  <td className="px-4 py-3 text-[12px] capitalize text-ink-soft">{u.role}</td>
                  <td className="px-4 py-3">
                    <span className={u.kycStatus === "approved" ? "badge-verified" : u.kycStatus === "pending" ? "badge-leased" : "badge-muted"}>
                      {u.kycStatus}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-[12px] text-ink-soft">
                    {u.role === "agent" ? (u.agentSubscribed ? u.agentPlan || "monthly" : "None") : "None"}
                  </td>
                  <td className="px-4 py-3">
                    <span className={u.suspended ? "badge-leased" : "badge-verified"}>
                      {u.suspended ? "Suspended" : "Active"}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex flex-wrap justify-end gap-1.5">
                      {u.role === "agent" && (
                        <button
                          type="button"
                          disabled={!!busy}
                          onClick={() =>
                            patch(
                              u,
                              { agentSubscribed: !u.agentSubscribed, agentPlan: "monthly" },
                              u.agentSubscribed ? "Agent plan revoked." : "Agent plan activated."
                            )
                          }
                          className="btn btn-secondary btn-sm"
                        >
                          {u.agentSubscribed ? "Revoke plan" : "Subscribe"}
                        </button>
                      )}
                      {u.kycStatus === "pending" && (
                        <button
                          type="button"
                          disabled={!!busy}
                          onClick={() => patch(u, { kycStatus: "approved" }, "KYC approved.")}
                          className="btn btn-secondary btn-sm"
                        >
                          Approve KYC
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={!!busy}
                        onClick={() =>
                          patch(u, { suspended: !u.suspended }, u.suspended ? "User reinstated." : "User suspended.")
                        }
                        className={`btn btn-sm ${u.suspended ? "btn-secondary" : "btn-ghost text-red"}`}
                      >
                        {u.suspended ? "Reinstate" : "Suspend"}
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------ agent review */
function AgentReviewPanel({ listings, reload }) {
  const { toast } = useToast();
  const [busy, setBusy] = useState("");
  async function notify(id) {
    setBusy(`${id}:notify`);
    const r = await api("POST", "/api/admin/agent-review/notify", { ids: [id] });
    setBusy("");
    if (r.status >= 200 && r.status < 300) {
      const out = r.json?.data?.results?.[0] || {};
      toast(out.sms?.sent ? "SMS fee notice sent." : out.email?.sent ? "Email fee notice sent." : "SMS/email is not configured yet.", out.sms?.sent || out.email?.sent ? "success" : "info");
    } else toast(r.json?.error || "Could not send the notice.", "error");
  }
  async function act(id, action) {
    setBusy(`${id}:${action}`);
    const r = await api("PATCH", `/api/admin/agent-review/${id}`, { action });
    setBusy("");
    if (r.status >= 200 && r.status < 300) {
      toast(
        action === "allow"
          ? "Kept as a landlord listing — approve it in the Listings queue."
          : action === "reclassify"
            ? "Reclassified as an agent listing. The seller must pay $8 and resubmit before it can go live."
            : "Listing removed.",
        "success"
      );
      reload();
    } else {
      toast(r.json?.error || "That action failed.", "error");
    }
  }
  return (
    <div className="space-y-4">
      <div className="rounded-card bg-paper p-5 shadow-sm">
        <h2 className="font-display text-[20px] font-black tracking-tight text-ink">Possible agent listings</h2>
        <p className="mt-1 text-[13px] text-ink-soft">
          Listings marked as landlord but written with agency branding or wording. Allow them if they are a genuine
          private owner, reclassify them as an agent listing (then the $8 four-week fee applies and the seller must
          pay &amp; resubmit), or remove anything that should not be on the board.
        </p>
      </div>
      {listings === null ? (
        <div className="skeleton h-40 rounded-card" />
      ) : listings.length === 0 ? (
        <EmptyState icon="shield" title="Agent review is clear" body="No suspected undeclared agents right now." />
      ) : (
        listings.map((l) => (
          <div key={l.id} className="rounded-card bg-paper p-4 shadow-sm">
            <div className="flex items-start gap-3">
              <ListingPhoto src={l.photo} alt="" className="h-16 w-20 shrink-0 rounded-lg object-cover" iconClass="h-5 w-5" />
              <div className="min-w-0 flex-1">
                <Link href={`/listing/${l.id}`} className="block truncate text-[14px] font-bold text-ink hover:text-pink">
                  {l.title}
                </Link>
                <p className="text-[12px] text-muted">{l.suburb} · {money(l.rentPerWeek)}/wk · {l.landlord?.firstName} {l.landlord?.lastName}</p>
                {l.landlordCompany && <p className="text-[12px] text-muted">Company: {l.landlordCompany}</p>}
                <p className="mt-1 text-[12px] font-medium text-amber">{l.agentReviewReason || "Agency-like wording"}</p>
              </div>
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              <button type="button" disabled={!!busy} onClick={() => notify(l.id)} className="btn btn-secondary btn-sm">
                {busy === `${l.id}:notify` ? "…" : "Send $8 notice"}
              </button>
              <button type="button" disabled={!!busy} onClick={() => act(l.id, "allow")} className="btn btn-secondary btn-sm">
                {busy === `${l.id}:allow` ? "…" : "It's a landlord — allow"}
              </button>
              <button type="button" disabled={!!busy} onClick={() => act(l.id, "reclassify")} className="btn btn-secondary btn-sm">
                {busy === `${l.id}:reclassify` ? "…" : "Reclassify as agent — $8"}
              </button>
              <button type="button" disabled={!!busy} onClick={() => act(l.id, "remove")} className="btn btn-ghost btn-sm text-red">
                {busy === `${l.id}:remove` ? "…" : "Remove listing"}
              </button>
            </div>
          </div>
        ))
      )}
    </div>
  );
}

/* --------------------------------------------------------------- listings */
// PRD 4.3 listing statuses (plus the internal Archived state for take-downs).
const LISTING_STATUS_CHIPS = [
  ["pending_review", "Pending Review"],
  ["active", "Active"],
  ["deposit_taken", "Deposit Taken"],
  ["rented", "Rented"],
  ["expired", "Expired"],
  ["rejected", "Rejected"],
  ["archived", "Archived"],
];

function ListingsPanel({ reloadShared }) {
  const { toast } = useToast();
  const [status, setStatus] = useState("pending_review");
  const [data, setData] = useState(null);
  const [busy, setBusy] = useState("");
  const [rejectId, setRejectId] = useState(null);
  const [reason, setReason] = useState("");

  const load = useCallback(async () => {
    const r = await getData(`/api/admin/listings?status=${status}`);
    setData(r.ok ? r.data : { listings: [], counts: {} });
  }, [status]);
  useEffect(() => {
    load();
  }, [load]);

  async function act(l, action, extra = {}) {
    setBusy(`${l.id}:${action}`);
    const r = await api("PATCH", `/api/admin/listings/${l.id}`, { action, ...extra });
    setBusy("");
    if (r.status >= 200 && r.status < 300) {
      toast(
        action === "approve" ? "Approved — the listing is live." : action === "reject" ? "Rejected — the seller was notified." : "Listing taken down.",
        "success"
      );
      setRejectId(null);
      setReason("");
      load();
      reloadShared?.();
    } else {
      toast(r.json?.error || "That action failed.", "error");
    }
  }

  const counts = data?.counts || {};
  const listings = data?.listings || [];

  const rejectForm = (l) => (
    <div className="rounded-xl border border-line bg-mist/60 p-3">
      <label htmlFor={`reject-${l.id}`} className="label">Reason sent to the seller</label>
      <textarea
        id={`reject-${l.id}`}
        className="input min-h-20"
        maxLength={300}
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        placeholder="e.g. Photos don't match the address; please add the bond and resubmit."
      />
      <div className="mt-2 flex flex-wrap gap-2">
        <button type="button" disabled={!!busy} onClick={() => act(l, "reject", { reason })} className="btn btn-primary btn-sm text-red">
          {busy === `${l.id}:reject` ? "Rejecting…" : "Confirm reject"}
        </button>
        <button type="button" onClick={() => { setRejectId(null); setReason(""); }} className="btn btn-ghost btn-sm">
          Cancel
        </button>
      </div>
    </div>
  );

  return (
    <div className="space-y-4">
      <div className="rounded-card bg-paper p-5 shadow-sm">
        <h2 className="font-display text-[20px] font-black tracking-tight text-ink">Listing approvals</h2>
        <p className="mt-1 max-w-2xl text-[13px] leading-relaxed text-ink-soft">
          New listings are hidden from the public until an admin approves them. Sellers are notified when you approve
          or reject; rejected listings can be edited and resubmitted.
        </p>
        <div className="mt-4 flex flex-wrap gap-1.5" role="tablist" aria-label="Listing status">
          {LISTING_STATUS_CHIPS.map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={status === id}
              onClick={() => setStatus(id)}
              className={`chip ${status === id ? "chip-on" : ""}`}
            >
              {label}
              {counts[id] ? (
                <span
                  className={`ml-0.5 flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 text-[10px] font-bold ${
                    status === id ? "bg-white text-ink" : "bg-pink text-white"
                  }`}
                >
                  {counts[id]}
                </span>
              ) : null}
            </button>
          ))}
        </div>
      </div>

      {data === null ? (
        <div className="skeleton h-40 rounded-card" />
      ) : listings.length === 0 ? (
        <EmptyState icon="home" title="Nothing in this view" body="Listings will appear here as sellers submit them." />
      ) : (
        listings.map((l) => {
          const priceUnpaid = l.listerType === "agent" && !l.listingPaidAt;
          return (
            <div key={l.id} className="rounded-card bg-paper p-4 shadow-sm">
              <div className="flex flex-wrap items-start gap-3">
                <ListingPhoto src={l.photo} alt="" className="h-20 w-28 shrink-0 rounded-lg object-cover" iconClass="h-5 w-5" />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Link href={`/listing/${l.id}`} className="truncate text-[14px] font-bold text-ink hover:text-pink">
                      {l.title}
                    </Link>
                    <span
                      className={
                        l.status === "active" ? "badge-verified"
                          : l.status === "rejected" ? "badge-leased"
                          : l.status === "deposit_taken" || l.status === "rented" || l.status === "pending_review" ? "badge-leased"
                          : "badge-muted"
                      }
                    >
                      {l.statusLabel || l.status.replace(/_/g, " ")}
                    </span>
                    {l.listerType === "agent" ? <span className="badge-agent">Agent</span> : <span className="badge-muted">Landlord</span>}
                    {priceUnpaid && <span className="badge-leased">$8 fee unpaid</span>}
                    {l.agentReviewStatus === "reclassified" && <span className="badge-leased">Reclassified</span>}
                  </div>
                  <p className="mt-1 text-[12px] text-muted">
                    {l.suburb} · {money(l.rentPerWeek)}/wk · {l.ownerName || "Unknown owner"}
                    {l.ownerEmail ? ` (${l.ownerEmail})` : ""}
                    {l.ownerCompany ? ` · ${l.ownerCompany}` : ""}
                  </p>
                  <p className="mt-0.5 text-[11.5px] text-muted">
                    Submitted {timeAgo(l.createdAt)}
                    {l.status === "deposit_taken" && l.depositUntil
                      ? ` · deposit grace ends ${new Date(l.depositUntil).toLocaleString("en-AU", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}`
                      : l.status === "rented" && (l.rentedUntil || l.leasedUntil)
                        ? ` · rented grace ends ${new Date(l.rentedUntil || l.leasedUntil).toLocaleString("en-AU", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}`
                        : l.expiresAt
                          ? ` · ${l.status === "expired" ? "expired" : "expires"} ${new Date(l.expiresAt).toLocaleDateString("en-AU", { day: "numeric", month: "short" })}`
                          : ""}
                  </p>
                  {l.agentReviewReason && <p className="mt-1 text-[12px] font-medium text-amber">Agent signal: {l.agentReviewReason}</p>}
                  {l.rejectionReason && <p className="mt-1 text-[12px] font-medium text-red">Rejection reason: {l.rejectionReason}</p>}
                </div>
              </div>
              {l.status === "pending_review" ? (
                <div className="mt-3">
                  {rejectId === l.id ? (
                    rejectForm(l)
                  ) : (
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={!!busy || priceUnpaid}
                        onClick={() => act(l, "approve")}
                        className="btn btn-primary btn-sm"
                        title={priceUnpaid ? "The seller must pay the $8 agent fee first" : undefined}
                      >
                        {busy === `${l.id}:approve` ? "Approving…" : "Approve — go live"}
                      </button>
                      <button type="button" disabled={!!busy} onClick={() => { setRejectId(l.id); setReason(""); }} className="btn btn-secondary btn-sm text-red">
                        Reject…
                      </button>
                      {priceUnpaid && <span className="self-center text-[12px] text-amber">Waiting for the seller to pay $8 — approve unlocks once paid.</span>}
                    </div>
                  )}
                </div>
              ) : ["active", "deposit_taken", "rented"].includes(l.status) ? (
                <div className="mt-3">
                  {rejectId === l.id ? (
                    rejectForm(l)
                  ) : (
                    <div className="flex flex-wrap gap-2">
                      <button type="button" disabled={!!busy} onClick={() => act(l, "archive")} className="btn btn-secondary btn-sm text-red">
                        {busy === `${l.id}:archive` ? "…" : "Take down"}
                      </button>
                      <button type="button" disabled={!!busy} onClick={() => { setRejectId(l.id); setReason(""); }} className="btn btn-secondary btn-sm text-red">
                        Reject…
                      </button>
                    </div>
                  )}
                </div>
              ) : null}
            </div>
          );
        })
      )}
    </div>
  );
}

/* ------------------------------------------------------- tenant requests */
const TENANT_POST_CHIPS = [
  ["", "All"],
  ["active", "Open"],
  ["fulfilled", "Fulfilled"],
  ["closed", "Closed"],
];

function TenantPostsPanel() {
  const { toast } = useToast();
  const [status, setStatus] = useState("active");
  const [data, setData] = useState(null);
  const [busy, setBusy] = useState("");

  const load = useCallback(async () => {
    const r = await getData(`/api/admin/tenant-posts${status ? `?status=${status}` : ""}`);
    setData(r.ok ? r.data : { posts: [], counts: {} });
  }, [status]);
  useEffect(() => {
    load();
  }, [load]);

  async function act(p, action) {
    setBusy(`${p.id}:${action}`);
    const r = await api("PATCH", `/api/admin/tenant-posts/${p.id}`, { action });
    setBusy("");
    if (r.status >= 200 && r.status < 300) {
      toast(
        action === "delete"
          ? "Request deleted."
          : action === "hide"
            ? "Request hidden from the public."
            : action === "show"
              ? "Request is public again."
              : action === "fulfill"
                ? "Marked fulfilled."
                : action === "close"
                  ? "Request closed."
                  : "Request reopened.",
        "success"
      );
      load();
    } else {
      toast(r.json?.error || "That action failed.", "error");
    }
  }

  const posts = data?.posts || [];
  const counts = data?.counts || {};
  return (
    <div className="space-y-4">
      <div className="rounded-card bg-paper p-5 shadow-sm">
        <h2 className="font-display text-[20px] font-black tracking-tight text-ink">Tenant requests</h2>
        <p className="mt-1 max-w-2xl text-[13px] leading-relaxed text-ink-soft">
          Moderate what tenants are asking for. Hidden requests stay private to the tenant; fulfilled or closed
          requests leave the public feed.
        </p>
        <div className="mt-4 flex flex-wrap gap-1.5" role="tablist" aria-label="Tenant request status">
          {TENANT_POST_CHIPS.map(([id, label]) => (
            <button
              key={id || "all"}
              type="button"
              role="tab"
              aria-selected={status === id}
              onClick={() => setStatus(id)}
              className={`chip ${status === id ? "chip-on" : ""}`}
            >
              {label}
              {id && counts[id] ? (
                <span
                  className={`ml-0.5 flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 text-[10px] font-bold ${
                    status === id ? "bg-white text-ink" : "bg-pink text-white"
                  }`}
                >
                  {counts[id]}
                </span>
              ) : null}
            </button>
          ))}
        </div>
      </div>
      {data === null ? (
        <div className="skeleton h-40 rounded-card" />
      ) : posts.length === 0 ? (
        <EmptyState icon="list" title="No tenant requests here" body="Nothing matches this filter." />
      ) : (
        posts.map((p) => (
          <div key={p.id} className="rounded-card bg-paper p-4 shadow-sm">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <Link href={`/enquiries?post=${encodeURIComponent(p.id)}`} className="text-[14px] font-bold text-ink hover:text-pink">
                    {String(p.beds || "").replace(/^B/, "")} bed in {p.suburb}
                  </Link>
                  <span className={p.status === "active" ? "badge-verified" : "badge-muted"}>{p.status}</span>
                  {p.visibility === "hidden" && <span className="badge-leased">Hidden</span>}
                </div>
                <p className="mt-1 text-[12px] text-muted">
                  {p.owner?.name || "Tenant"}
                  {p.owner?.email ? ` (${p.owner.email})` : ""}
                  {p.owner?.verified ? " · Verified" : ""} · {money(p.maxRentPerWeek)}/wk max
                  {p.minRentPerWeek ? ` (min ${money(p.minRentPerWeek)})` : ""}
                  {p.occupants ? ` · ${p.occupants} occupants` : ""}
                  {p.moveInDate ? ` · move in ${p.moveInDate}` : ""}
                  {p.contactPreference ? ` · prefers ${p.contactPreference}` : ""}
                </p>
                <p className="mt-2 text-[13px] leading-relaxed text-ink-soft">{p.bio}</p>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {p.visibility === "hidden" ? (
                  <button type="button" disabled={!!busy} onClick={() => act(p, "show")} className="btn btn-secondary btn-sm">
                    Show
                  </button>
                ) : (
                  <button type="button" disabled={!!busy} onClick={() => act(p, "hide")} className="btn btn-secondary btn-sm">
                    Hide
                  </button>
                )}
                {p.status === "active" ? (
                  <>
                    <button type="button" disabled={!!busy} onClick={() => act(p, "fulfill")} className="btn btn-secondary btn-sm">
                      Fulfilled
                    </button>
                    <button type="button" disabled={!!busy} onClick={() => act(p, "close")} className="btn btn-secondary btn-sm">
                      Close
                    </button>
                  </>
                ) : (
                  <button type="button" disabled={!!busy} onClick={() => act(p, "reopen")} className="btn btn-secondary btn-sm">
                    Reopen
                  </button>
                )}
                <button type="button" disabled={!!busy} onClick={() => act(p, "delete")} className="btn btn-ghost btn-sm text-red">
                  Delete
                </button>
              </div>
            </div>
          </div>
        ))
      )}
    </div>
  );
}

/* -------------------------------------------------------------- payments */
function PaymentsPanel() {
  const [data, setData] = useState(null);
  useEffect(() => {
    getData("/api/admin/payments").then((r) => setData(r.ok ? r.data : { payments: [], totals: [], revenueCents: 0, succeededCount: 0 }));
  }, []);
  if (data === null) return <div className="skeleton h-40 rounded-card" />;
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-3">
        <Stat label="Revenue collected" value={money(data.revenueCents || 0)} hint={`${data.succeededCount || 0} successful payments`} />
        {(data.totals || []).slice(0, 3).map((t) => (
          <Stat key={t.kind} label={String(t.kind).replace(/_/g, " ")} value={money(t.amountCents)} hint={`${t.count} payment${t.count === 1 ? "" : "s"}`} />
        ))}
      </div>
      <div className="overflow-hidden rounded-card border border-line bg-paper">
        <div className="border-b border-line px-5 py-3.5">
          <h2 className="font-display text-[18px] font-black text-ink">Transactions</h2>
          <p className="mt-0.5 text-[12px] text-muted">Most recent 100 payments across listing fees, Featured, Boost and Agent badges.</p>
        </div>
        {(data.payments || []).length === 0 ? (
          <p className="px-5 py-8 text-center text-[13px] text-muted">No payments yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-left">
              <thead>
                <tr className="border-b border-line bg-mist/60 text-[11px] font-bold uppercase tracking-[.1em] text-muted">
                  <th scope="col" className="px-4 py-2.5 font-bold">When</th>
                  <th scope="col" className="px-4 py-2.5 font-bold">What</th>
                  <th scope="col" className="px-4 py-2.5 font-bold">Amount</th>
                  <th scope="col" className="px-4 py-2.5 font-bold">Status</th>
                  <th scope="col" className="px-4 py-2.5 font-bold">Customer</th>
                  <th scope="col" className="px-4 py-2.5 font-bold">Listing</th>
                  <th scope="col" className="px-4 py-2.5 font-bold">Receipt</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {data.payments.map((p) => (
                  <tr key={p.id}>
                    <td className="px-4 py-2.5 text-[12px] text-muted">{timeAgo(p.createdAt)}</td>
                    <td className="px-4 py-2.5 text-[12px] font-semibold text-ink">{String(p.kind).replace(/_/g, " ")}</td>
                    <td className="px-4 py-2.5 text-[12px] font-semibold text-ink">{money(p.amountCents)}</td>
                    <td className="px-4 py-2.5">
                      <span className={p.status === "succeeded" ? "badge-verified" : p.status === "pending" || p.status === "requires_confirmation" ? "badge-agent" : "badge-leased"}>
                        {p.status}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-[12px] text-ink-soft">{p.userName || p.userEmail || "—"}</td>
                    <td className="px-4 py-2.5 text-[12px] text-ink-soft">{p.listingTitle || "—"}</td>
                    <td className="px-4 py-2.5">
                      {p.receiptUrl ? (
                        <a href={p.receiptUrl} className="btn btn-secondary btn-sm !h-7 !px-2.5 !text-[11px]" title="Download PDF receipt">
                          Receipt PDF
                        </a>
                      ) : (
                        <span className="text-[12px] text-muted">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

/* --------------------------------------------------------------- advertisers */
function AdReviewPanel() {
  const { toast } = useToast();
  const [ads, setAds] = useState(null);
  const [filter, setFilter] = useState("pending");
  const [busy, setBusy] = useState("");
  const load = useCallback(async () => {
    const r = await getData(`/api/admin/ads?status=${filter}`);
    setAds(r.data?.advertisements || []);
  }, [filter]);
  useEffect(() => { load(); }, [load]);
  async function act(id, action) {
    setBusy(`${id}:${action}`);
    const r = await api("PATCH", `/api/admin/ads/${id}`, { action });
    setBusy("");
    if (r.status >= 200 && r.status < 300) { toast(action === "approve" ? "Ad live for 90 days." : action === "reject" ? "Application rejected." : "Ad updated.", "success"); load(); }
    else toast(r.json?.error || "That action failed.", "error");
  }
  const cats = { trades: "Trades", cleaning: "Cleaning", lawn: "Lawn & garden", builders: "Builders", vendors: "Vendors", other: "Other" };
  return (
    <div className="space-y-4">
      <div className="rounded-card bg-paper p-5 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="font-display text-[20px] font-black tracking-tight text-ink">Local services advertising</h2>
            <p className="mt-1 max-w-2xl text-[13px] text-ink-soft">Trades, cleaners and local businesses applying for the homepage strip. Approved ads run for 90 days; packages and payment are confirmed manually for now.</p>
          </div>
          <div className="flex gap-1 rounded-full border border-line bg-mist p-1">
            {["pending", "active", "rejected"].map((f) => <button key={f} type="button" onClick={() => setFilter(f)} className={`rounded-full px-3 py-1.5 text-[12px] font-bold capitalize ${filter === f ? "bg-ink text-white" : "text-ink-soft"}`}>{f}</button>)}
          </div>
        </div>
      </div>
      {ads === null ? <div className="skeleton h-40 rounded-card" /> : ads.length === 0 ? (
        <EmptyState icon="grid" title={`No ${filter} ads`} body="Applications from local trades and services will appear here." />
      ) : ads.map((ad) => (
        <div key={ad.id} className="rounded-card bg-paper p-4 shadow-sm">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="font-display text-[16px] font-black text-ink">{ad.business_name}</p>
              <p className="text-[12px] text-muted">{cats[ad.category] || ad.category} · {ad.suburb || "Sydney"} · {ad.contact_name} · {ad.email}{ad.phone ? ` · ${ad.phone}` : ""}</p>
            </div>
            <span className="badge bg-mist-2 text-ink-soft capitalize">{ad.status}</span>
          </div>
          <p className="mt-2 text-[14px] font-semibold text-ink">{ad.headline}</p>
          <p className="mt-1 text-[13px] leading-relaxed text-ink-soft">{ad.body}</p>
          {ad.website && <a href={ad.website} target="_blank" rel="noopener noreferrer" className="mt-1 inline-block text-[12px] font-bold text-pink">{ad.website}</a>}
          <div className="mt-3 flex flex-wrap gap-2">
            {ad.status === "pending" && <button type="button" disabled={!!busy} onClick={() => act(ad.id, "approve")} className="btn btn-secondary btn-sm">{busy === `${ad.id}:approve` ? "…" : "Approve & publish"}</button>}
            {ad.status === "pending" && <button type="button" disabled={!!busy} onClick={() => act(ad.id, "reject")} className="btn btn-ghost btn-sm text-red">Reject</button>}
            {ad.status === "active" && <button type="button" disabled={!!busy} onClick={() => act(ad.id, "pause")} className="btn btn-secondary btn-sm">Pause</button>}
            {ad.status === "paused" && <button type="button" disabled={!!busy} onClick={() => act(ad.id, "resume")} className="btn btn-secondary btn-sm">Resume</button>}
          </div>
        </div>
      ))}
    </div>
  );
}

/* -------------------------------------------------------------- integrations */
function IntegrationsPanel() {
  const [ready, setReady] = useState(null);
  const load = useCallback(async () => { const r = await getData("/api/ready"); setReady(r.data || null); }, []);
  useEffect(() => { load(); }, [load]);
  const items = [
    { key: "database", label: "Database", env: "JWT_SECRET / data volume", docs: "PRODUCTION_LAUNCH.md" },
    { key: "uploads", label: "Photo uploads", env: "storage volume", docs: "PRODUCTION_LAUNCH.md" },
    { key: "appUrlSet", label: "Public app URL", env: "APP_URL", docs: "GO_LIVE_CHECKLIST.md", bool: true },
    { key: "payments", label: "Stripe checkout", env: "STRIPE_SECRET_KEY", docs: "PRODUCTION_LAUNCH.md" },
    { key: "stripeWebhook", label: "Stripe webhook", env: "STRIPE_WEBHOOK_SECRET", docs: "PRODUCTION_LAUNCH.md" },
    { key: "email", label: "Password-reset email", env: "RESEND_API_KEY / EMAIL_FROM", docs: "PRODUCTION_LAUNCH.md" },
    { key: "google", label: "Google sign-in", env: "GOOGLE_OAUTH_CLIENT_ID / SECRET", docs: "GOOGLE_SIGN_IN.md" },
    { key: "sms", label: "Agent SMS notices", env: "TWILIO_ACCOUNT_SID / AUTH_TOKEN / FROM", docs: "PRODUCTION_LAUNCH.md" },
    { key: "facebookPage", label: "Facebook Page posting", env: "FB_PAGE_ID / FB_PAGE_TOKEN", docs: "PRODUCTION_LAUNCH.md" },
    { key: "instagram", label: "Instagram posting", env: "IG_USER_ID / IG_ACCESS_TOKEN", docs: "PRODUCTION_LAUNCH.md" },
    { key: "facebookGroup", label: "Facebook group sync", env: "FB_GROUP_ID / FB_GROUP_TOKEN", docs: "PRODUCTION_LAUNCH.md" },
  ];
  const good = (item) => {
    if (!ready) return null;
    const value = ready[item.key];
    if (item.bool) return Boolean(value);
    if (value === "ok" || value === "configured" || value === true) return true;
    return false;
  };
  const configured = ready ? items.filter((i) => good(i)).length : 0;
  return (
    <div className="space-y-4">
      <div className="rounded-card bg-paper p-5 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="font-display text-[20px] font-black tracking-tight text-ink">Integration readiness</h2>
            <p className="mt-1 max-w-2xl text-[13px] text-ink-soft">What is wired in this deployment right now. Values are never shown; only configured / missing. Full setup: <span className="font-mono text-ink">docs/INTEGRATIONS.md</span>.</p>
          </div>
          <button type="button" onClick={load} className="btn btn-secondary btn-sm">Recheck</button>
        </div>
        <p className="mt-3 text-[12px] font-semibold text-ink-soft">{ready ? `${configured} of ${items.length} checks configured` : "Checking…"}</p>
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        {items.map((item) => {
          const ok = good(item);
          return (
            <div key={item.key} className="rounded-card border border-line bg-paper p-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-[14px] font-bold text-ink">{item.label}</p>
                  <p className="mt-1 font-mono text-[11px] leading-relaxed text-muted">{item.env}</p>
                </div>
                <span className={`badge ${ok ? "badge-verified" : "badge-muted"}`}>{ready === null ? "…" : ok ? "ready" : "missing"}</span>
              </div>
            </div>
          );
        })}
      </div>
      <p className="text-[12px] text-muted">A missing integration does not break email/password login. It only disables that feature until its keys are added and the service is restarted.</p>
    </div>
  );
}

/* ----------------------------------------------------------------- shell */
function AdminInner() {
  const [tab, setTab] = useState("sync");
  const [stats, setStats] = useState(null);
  const [reports, setReports] = useState(null);
  const [kyc, setKyc] = useState(null);
  const [users, setUsers] = useState(null);
  const [agentReviews, setAgentReviews] = useState(null);
  const [query, setQuery] = useState("");

  const loadShared = useCallback(async () => {
    const [s, r, k, u, a] = await Promise.all([
      getData("/api/admin/stats"),
      getData("/api/admin/reports"),
      getData("/api/admin/kyc"),
      getData(`/api/admin/users${query ? `?q=${encodeURIComponent(query)}` : ""}`),
      getData("/api/admin/agent-review"),
    ]);
    setStats(s.data || null);
    setReports(r.data?.reports || []);
    setKyc(k.data?.requests || []);
    setUsers(u.data?.users || []);
    setAgentReviews(a.data?.listings || []);
  }, [query]);

  useEffect(() => {
    loadShared();
  }, [loadShared]);

  return (
    <DashboardShell
      title="Admin console"
      subtitle="Listing approvals, Facebook sync, agent review, tenant requests, advertisers, moderation, KYC, payments and users. Admin only."
      actions={
        <div className="flex gap-2">
          <Link href="/promote" className="btn btn-secondary btn-sm">Launch kit</Link>
          <Link href="/" className="btn btn-secondary btn-sm">Back to the site</Link>
        </div>
      }
    >
      {stats && (
        <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          <Stat label="Members" value={stats.users} hint={`${stats.landlords} landlords · ${stats.agents} agents`} />
          <Stat
            label="Live listings"
            value={stats.listingsActive}
            hint={`${stats.listingsDepositTaken ?? 0} deposit · ${stats.listingsRented ?? 0} rented · ${stats.listingsExpired ?? 0} expired`}
          />
          <Stat label="Agent listings" value={stats.agentListingsActive ?? 0} hint="Active paid 4-week" />
          <Stat label="Agent revenue" value={money(stats.agentRevenueCents ?? 0)} hint="Collected all time" />
          <Stat label="Agent review" value={stats.agentReviewPending ?? 0} hint="Suspected agents" />
          <Stat label="Pending KYC" value={stats.pendingKyc} hint="Identity checks" />
          <Stat label="Pending listings" value={stats.listingsPending ?? 0} hint={`${stats.listingsRejected ?? 0} rejected`} />
        </div>
      )}

      <div className="no-scrollbar mb-6 flex gap-1.5 overflow-x-auto" role="tablist" aria-label="Admin sections">
        {TABS.map(([id, label]) => {
          const active = tab === id;
          const count =
            id === "moderation" ? (reports || []).filter((r) => r.status === "open").length
            : id === "kyc" ? kyc?.length ?? 0
            : id === "agents" ? agentReviews?.length ?? 0
            : id === "listings" ? stats?.listingsPending ?? 0
            : null;
          return (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setTab(id)}
              className={`chip ${active ? "chip-on" : ""}`}
            >
              {label}
              {count ? (
                <span className={`ml-0.5 flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 text-[10px] font-bold ${active ? "bg-white text-ink" : "bg-pink text-white"}`}>
                  {count}
                </span>
              ) : null}
            </button>
          );
        })}
      </div>

      {tab === "listings" && <ListingsPanel reloadShared={loadShared} />}
      {tab === "sync" && <SyncPanel />}
      {tab === "agents" && <AgentReviewPanel listings={agentReviews} reload={loadShared} />}
      {tab === "tenantposts" && <TenantPostsPanel />}
      {tab === "payments" && <PaymentsPanel />}
      {tab === "ads" && <AdReviewPanel />}
      {tab === "integrations" && <IntegrationsPanel />}
      {tab === "moderation" && <ModerationPanel reports={reports} reload={loadShared} />}
      {tab === "kyc" && <KycPanel kyc={kyc} reload={loadShared} />}
      {tab === "reports" && <ReportsPanel reports={reports} />}
      {tab === "users" && (
        <UsersPanel
          users={users}
          reload={loadShared}
          query={query}
          setQuery={setQuery}
        />
      )}
    </DashboardShell>
  );
}

export default function AdminPage() {
  return (
    <RequireRole roles={["admin"]}>
      <AdminInner />
    </RequireRole>
  );
}
