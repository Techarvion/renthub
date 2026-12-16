"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { api, getData, money, propertyTypeLabel } from "@/components/client";
import { useToast } from "@/components/ui";
import { Icon, FacebookGlyph } from "@/components/icons";

const HINTS = {
  facebook_feed: "Share the listing link to your own feed",
  facebook_page: "Post to the Landlords & Tenants Direct page",
  marketplace: "Create a Facebook Marketplace rental listing",
  instagram: "Copy the caption, then paste it into a post or story",
  whatsapp: "Send the listing to a group or a friend",
  copy: "Copy the listing link",
};

function channelIcon(id) {
  switch (id) {
    case "facebook_feed":
    case "facebook_page":
      return <FacebookGlyph className="h-5 w-5" />;
    case "marketplace":
      return <Icon name="marketplace" className="h-5 w-5" />;
    case "instagram":
      return <Icon name="instagram" className="h-5 w-5" />;
    case "whatsapp":
      return <Icon name="whatsapp" className="h-5 w-5" />;
    default:
      return <Icon name="link" className="h-5 w-5" />;
  }
}

function channelTint(id) {
  if (id === "instagram") return "bg-[#FDF0F5] text-[#C13584]";
  if (id === "whatsapp") return "bg-[#E9F7EF] text-[#128C4A]";
  if (id === "copy") return "bg-mist-2 text-ink-soft";
  return "bg-[#EDF2FB] text-[#1877F2]";
}

export function buildCaption(l) {
  const line = [l.beds ? `${l.beds} bed` : "Studio", String(l.propertyType || "unit")].join(" ");
  const first = (l.description || "").split("\n")[0];
  return [
    `${line} in ${l.suburb} at ${money(l.rentPerWeek)}/wk`,
    first,
    "",
    "Rent direct on Rent Hub. No agent fees.",
  ]
    .filter((v) => v !== undefined)
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

// Client-side fallback used only while GET /api/listings/:id/share is not
// available: channel ids and labels match the API contract, so the sheet
// still works and the UI does not crash on a 404.
export function fallbackShare(l) {
  const origin = typeof window !== "undefined" ? window.location.origin : "";
  const url = `${origin}/listing/${l.id}`;
  const caption = buildCaption(l);
  const e = encodeURIComponent;
  return {
    url,
    caption,
    channels: [
      { id: "facebook_feed", label: "Facebook feed", kind: "link", url: `https://www.facebook.com/sharer/sharer.php?u=${e(url)}` },
      { id: "facebook_page", label: "Landlords & Tenants Direct page", kind: "server_or_composer", composerUrl: null, configured: false },
      { id: "marketplace", label: "Facebook Marketplace", kind: "composer", composerUrl: "https://www.facebook.com/marketplace/create/rental" },
      { id: "instagram", label: "Instagram", kind: "copy", hint: "Caption copied. Paste into your Instagram post or story", url: "https://www.instagram.com/" },
      { id: "whatsapp", label: "WhatsApp", kind: "link", url: `https://wa.me/?text=${e(`${caption}\n${url}`)}` },
      { id: "copy", label: "Copy link", kind: "copy" },
    ],
  };
}

export async function copyText(text) {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* fall through to the legacy path */
  }
  try {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

// Share sheet: four primary rows (FB feed / page / Marketplace / Instagram),
// then WhatsApp and copy link. Bottom sheet on mobile, dialog on desktop.
export function ShareSheet({ open, onClose, listing, suggested = null }) {
  const { toast } = useToast();
  const [payload, setPayload] = useState(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState("");
  const panelRef = useRef(null);
  const closeRef = useRef(null);

  useEffect(() => {
    if (!open || !listing?.id) return;
    let alive = true;
    setLoading(true);
    setPayload(null);
    getData(`/api/listings/${listing.id}/share`).then(({ ok, data }) => {
      if (!alive) return;
      setPayload(ok && data?.channels?.length ? data : fallbackShare(listing));
      setLoading(false);
    });
    return () => {
      alive = false;
    };
  }, [open, listing]);

  useEffect(() => {
    if (!open) return;
    closeRef.current?.focus();
    const onKey = (e) => {
      if (e.key === "Escape") onClose?.();
      if (e.key === "Tab" && panelRef.current) {
        const nodes = panelRef.current.querySelectorAll(
          'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'
        );
        if (!nodes.length) return;
        const first = nodes[0];
        const last = nodes[nodes.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [open, onClose]);

  const log = useCallback(
    (channel) => {
      if (!listing?.id) return;
      api("POST", `/api/listings/${listing.id}/share`, { channel }).catch(() => {});
    },
    [listing]
  );

  const run = useCallback(
    async (ch) => {
      if (!payload) return;
      setBusy(ch.id);
      log(ch.id);
      try {
        if (ch.kind === "link" && ch.url) {
          window.open(ch.url, "_blank", "noopener,noreferrer");
          return;
        }
        if (ch.kind === "copy") {
          const ok = await copyText(payload.url);
          toast(ok ? "Link copied to your clipboard." : "Could not copy the link.", ok ? "success" : "error");
          return;
        }
        if (ch.kind === "server_or_composer") {
          const r = await api("POST", `/api/listings/${listing.id}/social-post`, { channel: ch.id });
          if (r.json?.data?.posted) {
            toast("Posted to the Landlords & Tenants Direct page.", "success");
            return;
          }
          const copied = await copyText(payload.caption);
          toast(
            r.json?.data?.configured === false
              ? "Page posting isn't connected in this environment. The caption is copied, ready to paste."
              : "Caption copied. Paste it into your Facebook page post.",
            "info"
          );
          if (ch.composerUrl) window.open(ch.composerUrl, "_blank", "noopener,noreferrer");
          else if (copied) window.open("https://www.facebook.com/", "_blank", "noopener,noreferrer");
          return;
        }
        if (ch.kind === "composer") {
          const ok = await copyText(payload.caption);
          toast(
            ok
              ? "Caption copied. Paste it into the Facebook Marketplace listing."
              : "Could not copy the caption. Select it below.",
            ok ? "info" : "error"
          );
          if (ch.composerUrl) window.open(ch.composerUrl, "_blank", "noopener,noreferrer");
          return;
        }
        const ok = await copyText(payload.caption);
        toast(ok ? ch.hint || "Copied." : "Could not copy.", ok ? "success" : "error");
      } catch {
        toast("That share channel didn't open. Try copy link.", "error");
      } finally {
        setBusy("");
      }
    },
    [log, listing, payload, toast]
  );

  if (!open) return null;

  const channels = payload?.channels || [];
  const primary = channels.filter((c) => ["facebook_feed", "facebook_page", "marketplace", "instagram"].includes(c.id));
  const secondary = channels.filter((c) => !["facebook_feed", "facebook_page", "marketplace", "instagram"].includes(c.id));

  return (
    <div className="fixed inset-0 z-[110] flex items-end justify-center sm:items-center">
      <div className="absolute inset-0 bg-ink/40 animate-fade-in" onClick={onClose} aria-hidden="true" />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="share-title"
        className="relative max-h-[92vh] w-full overflow-y-auto rounded-t-sheet bg-paper p-5 shadow-lg animate-sheet-up sm:max-w-lg sm:rounded-sheet sm:p-6"
      >
        <div className="mx-auto mb-4 h-1 w-10 rounded-full bg-line sm:hidden" />
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 id="share-title" className="font-display text-[24px] font-black tracking-[-0.02em] text-ink">
              Share this rental
            </h2>
            <p className="mt-1 text-sm text-ink-soft">
              {listing?.suburb ? `${listing.suburb} · ${money(listing.rentPerWeek)}/wk` : "Send it to someone looking."}
            </p>
          </div>
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            aria-label="Close share sheet"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-muted transition hover:bg-mist hover:text-ink"
          >
            <Icon name="x" className="h-5 w-5" />
          </button>
        </div>

        {loading && (
          <div className="mt-5 space-y-2" aria-live="polite" aria-busy="true">
            <div className="skeleton h-16 w-full rounded-xl" />
            <div className="skeleton h-16 w-full rounded-xl" />
            <div className="skeleton h-16 w-full rounded-xl" />
          </div>
        )}

        {!loading && payload && (
          <>
            <div className="mt-5 space-y-2">
              {primary.map((ch) => (
                <button
                  key={ch.id}
                  type="button"
                  onClick={() => run(ch)}
                  disabled={busy === ch.id}
                  className="flex w-full items-center gap-3.5 rounded-xl border border-line px-3.5 py-3 text-left transition hover:border-[#d6d2ca] hover:bg-mist/60 disabled:opacity-60"
                >
                  <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${channelTint(ch.id)}`}>
                    {channelIcon(ch.id)}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-2">
                      <span className="block text-[15px] font-semibold text-ink">{ch.label}</span>
                      {suggested && ((suggested.facebook && ["facebook_feed", "facebook_page", "marketplace"].includes(ch.id)) || (suggested.instagram && ch.id === "instagram")) && (
                        <span className="badge-synced">Suggested</span>
                      )}
                    </span>
                    <span className="mt-0.5 block truncate text-[13px] text-muted">
                      {ch.id === "facebook_page" && ch.configured === false
                        ? "Copies the caption. Page posting isn't connected yet"
                        : HINTS[ch.id] || "Share the listing"}
                    </span>
                  </span>
                  <Icon name="chevronRight" className="h-4 w-4 shrink-0 text-muted" />
                </button>
              ))}
            </div>

            <div className="mt-4 grid grid-cols-2 gap-2">
              {secondary.map((ch) => (
                <button
                  key={ch.id}
                  type="button"
                  onClick={() => run(ch)}
                  disabled={busy === ch.id}
                  className="flex items-center gap-2.5 rounded-xl border border-line px-3.5 py-3 text-left transition hover:border-[#d6d2ca] hover:bg-mist/60 disabled:opacity-60"
                >
                  <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${channelTint(ch.id)}`}>
                    {channelIcon(ch.id)}
                  </span>
                  <span className="text-[14px] font-semibold text-ink">{ch.label}</span>
                </button>
              ))}
              <button
                type="button"
                onClick={async () => {
                  const ok = await copyText(payload.caption);
                  toast(ok ? "Caption copied. Paste it into your post." : "Could not copy the caption.", ok ? "success" : "error");
                }}
                className="flex items-center gap-2.5 rounded-xl border border-line px-3.5 py-3 text-left transition hover:border-[#d6d2ca] hover:bg-mist/60"
              >
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-mist-2 text-ink-soft">
                  <Icon name="copy" className="h-4 w-4" />
                </span>
                <span className="text-[14px] font-semibold text-ink">Copy caption</span>
              </button>
            </div>

            <div className="mt-4 rounded-xl bg-mist p-3.5">
              <div className="flex items-center justify-between gap-3">
                <p className="text-[12px] font-bold uppercase tracking-[.12em] text-muted">Caption</p>
                <button
                  type="button"
                  onClick={async () => {
                    const ok = await copyText(payload.caption);
                    toast(ok ? "Caption copied." : "Could not copy the caption.", ok ? "success" : "error");
                  }}
                  className="inline-flex items-center gap-1.5 text-[12px] font-bold text-pink hover:text-pink-deep"
                >
                  <Icon name="copy" className="h-3.5 w-3.5" />
                  Copy
                </button>
              </div>
              <p className="mt-2 max-h-24 overflow-y-auto whitespace-pre-line text-[13px] leading-relaxed text-ink-soft">
                {payload.caption}
              </p>
            </div>
            <p className="mt-3 text-[12px] leading-relaxed text-muted">
              Facebook group posts need admin approval before they go live, per the group rules.
            </p>
          </>
        )}
      </div>
    </div>
  );
}
