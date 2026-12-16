"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { DashboardShell, RequireRole } from "@/components/shell";
import { useAuth, api, getData, timeAgo } from "@/components/client";
import { useToast } from "@/components/ui";
import { Icon } from "@/components/icons";
import { EmptyState, ListingPhoto } from "@/components/listings";

function fmt(ts) {
  return new Date(ts).toLocaleString("en-AU", {
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  });
}

function InspectionCard({ item, onChange }) {
  const { user } = useAuth();
  const { toast } = useToast();
  const [busy, setBusy] = useState("");
  const isHost = item.role === "landlord";

  async function update(status) {
    setBusy(status);
    const r = await api("PATCH", `/api/inspections/${item.id}`, { status });
    setBusy("");
    if (r.status >= 200 && r.status < 300) {
      toast(status === "completed" ? "Marked as completed." : "Inspection cancelled.", "success");
      onChange();
    } else {
      toast(r.json?.error || "That didn't work.", "error");
    }
  }

  const statusBadge =
    item.status === "booked" ? "badge-verified" : item.status === "completed" ? "badge-muted" : "badge-leased";

  return (
    <div className="flex flex-col gap-3 rounded-card bg-paper p-4 shadow-sm sm:flex-row sm:items-center">
      <Link href={`/listing/${item.listingId}`} className="shrink-0">
        <ListingPhoto
          src={item.listing?.photo}
          alt=""
          className="h-16 w-24 rounded-lg object-cover"
          iconClass="h-5 w-5"
        />
      </Link>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <Link href={`/listing/${item.listingId}`} className="truncate text-[14px] font-semibold text-ink hover:text-pink">
            {item.listing?.title || "Listing"}
          </Link>
          <span className={statusBadge}>{item.status === "booked" ? "Upcoming" : item.status}</span>
          <span className="badge-agent">{isHost ? "You're hosting" : "You're attending"}</span>
        </div>
        <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[13px] text-ink-soft">
          <span className="inline-flex items-center gap-1">
            <Icon name="calendar" className="h-3.5 w-3.5 text-muted" />
            {fmt(item.slotStart)}
          </span>
          <span className="text-muted">· {item.listing?.suburb}</span>
        </p>
        <p className="mt-0.5 text-[12px] text-muted">
          {isHost ? "Applicant" : "Host"}: {item.other?.firstName || "Rent Hub member"}
          {item.other?.verified ? " · Verified" : ""}
          {" · booked "}
          {timeAgo(item.createdAt || item.slotStart)}
        </p>
      </div>
      {item.status === "booked" && (
        <div className="flex flex-wrap gap-1.5">
          <button type="button" disabled={!!busy} onClick={() => update("completed")} className="btn btn-secondary btn-sm">
            {busy === "completed" ? "Saving…" : isHost ? "Mark done" : "Mark attended"}
          </button>
          <button
            type="button"
            disabled={!!busy}
            onClick={() => update("cancelled")}
            className="btn btn-ghost btn-sm text-red"
          >
            {busy === "cancelled" ? "Saving…" : "Cancel"}
          </button>
        </div>
      )}
    </div>
  );
}

function InspectionsInner() {
  const [items, setItems] = useState(null);

  const load = useCallback(async () => {
    const r = await getData("/api/my/inspections");
    setItems(r.data?.inspections || []);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const { upcoming, past } = useMemo(() => {
    const list = items || [];
    const now = Date.now();
    return {
      upcoming: list
        .filter((i) => i.status === "booked" && i.slotStart >= now)
        .sort((a, b) => a.slotStart - b.slotStart),
      past: list
        .filter((i) => i.status !== "booked" || i.slotStart < now)
        .sort((a, b) => b.slotStart - a.slotStart),
    };
  }, [items]);

  return (
    <DashboardShell
      title="Inspections"
      subtitle="15-minute slots at the property. Cancel if plans change so the owner can rebook."
      actions={
        <Link href="/browse" className="btn btn-secondary btn-sm">
          Find a rental
        </Link>
      }
    >
      {items === null ? (
        <div className="space-y-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="skeleton h-24 rounded-card" />
          ))}
        </div>
      ) : upcoming.length === 0 && past.length === 0 ? (
        <EmptyState
          icon="calendar"
          title="No inspections yet"
          body="Open a listing and pick a 15-minute slot. The time shows up here and in the owner's dashboard."
          action={
            <Link href="/browse" className="btn btn-primary btn-sm">
              Browse rentals
            </Link>
          }
        />
      ) : (
        <div className="space-y-8">
          <section>
            <h2 className="font-display text-[20px] font-black tracking-tight text-ink">Upcoming</h2>
            <div className="mt-3 space-y-2.5">
              {upcoming.length === 0 ? (
                <p className="rounded-card border border-dashed border-line bg-paper p-4 text-[13px] text-ink-soft">
                  Nothing booked. Pick a slot from any listing page.
                </p>
              ) : (
                upcoming.map((i) => <InspectionCard key={i.id} item={i} onChange={load} />)
              )}
            </div>
          </section>
          {past.length > 0 && (
            <section>
              <h2 className="font-display text-[20px] font-black tracking-tight text-ink">Past</h2>
              <div className="mt-3 space-y-2.5 opacity-90">
                {past.map((i) => (
                  <InspectionCard key={i.id} item={i} onChange={load} />
                ))}
              </div>
            </section>
          )}
        </div>
      )}
    </DashboardShell>
  );
}

export default function InspectionsPage() {
  return (
    <RequireRole roles={["landlord", "tenant", "agent"]}>
      <InspectionsInner />
    </RequireRole>
  );
}
