"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { DashboardShell, RequireRole } from "@/components/shell";
import { useAuth, api, getData, money, propertyTypeLabel, parkingLabel, firstPhoto } from "@/components/client";
import { useToast } from "@/components/ui";
import { Icon } from "@/components/icons";
import { ListingCard } from "@/components/listings";
import { ShareSheet } from "@/components/share";
import { TrackPreviewButton } from "@/components/music";

const STEPS = [
  { n: 1, label: "Photos" },
  { n: 2, label: "Details" },
  { n: 3, label: "Review & publish" },
];

const TYPES = [
  ["unit", "Unit or apartment"],
  ["house", "House"],
  ["granny-flat", "Granny flat"],
  ["studio", "Studio"],
  ["room", "Room"],
  ["sharehouse", "Sharehouse"],
];
const CONDITIONS = [
  ["new", "New"],
  ["like-new", "Like new"],
  ["renovated", "Renovated"],
  ["original", "Original"],
];
const PARKING = [
  ["carspot", "Car spot"],
  ["garage", "Garage"],
  ["on-street", "Street parking"],
  ["none", "No parking"],
];
const MAX_PHOTOS = 6;
const MAX_BYTES = 12 * 1024 * 1024;

const EMPTY_FORM = {
  title: "",
  propertyType: "unit",
  beds: "2",
  baths: "1",
  parking: "carspot",
  condition: "like-new",
  rentPerWeek: "",
  bond: "",
  suburb: "",
  address: "",
  availableDate: "Available now",
  description: "",
  petFriendly: false,
};

function readDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error("Could not read that file"));
    reader.readAsDataURL(file);
  });
}

function SuburbInput({ value, onChange, invalid }) {
  const [results, setResults] = useState([]);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    let alive = true;
    if (value.trim().length < 2) {
      setResults([]);
      return;
    }
    const t = setTimeout(async () => {
      const r = await getData(`/api/suburbs?q=${encodeURIComponent(value.trim())}`);
      if (alive) setResults((r.data?.suburbs || []).slice(0, 8));
    }, 200);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [value]);

  return (
    <div className="relative">
      <label htmlFor="wizard-suburb" className="label">Suburb</label>
      <input
        id="wizard-suburb"
        className={`input ${invalid ? "input-error" : ""}`}
        value={value}
        onChange={(e) => {
          onChange(e.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        placeholder="Start typing, e.g. Chatswood"
        autoComplete="off"
        aria-invalid={invalid || undefined}
        role="combobox"
        aria-expanded={open && results.length > 0}
      />
      {open && results.length > 0 && (
        <ul role="listbox" className="absolute z-30 mt-1 max-h-56 w-full overflow-auto rounded-input border border-line bg-paper shadow-md">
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
  );
}

function Field({ label, htmlFor, error, hint, children, className = "" }) {
  return (
    <div className={className}>
      <label htmlFor={htmlFor} className="label">{label}</label>
      {children}
      {error ? (
        <span className="field-error" role="alert">{error}</span>
      ) : hint ? (
        <span className="hint">{hint}</span>
      ) : null}
    </div>
  );
}

function Toggle({ checked, onChange, label, description, id }) {
  return (
    <label htmlFor={id} className="flex cursor-pointer items-start justify-between gap-4 rounded-xl border border-line p-3.5">
      <span>
        <span className="block text-[14px] font-semibold text-ink">{label}</span>
        <span className="mt-0.5 block text-[12px] leading-relaxed text-muted">{description}</span>
      </span>
      <span className="relative mt-0.5 shrink-0">
        <input id={id} type="checkbox" className="peer sr-only" checked={checked} onChange={(e) => onChange(e.target.checked)} />
        <span className="block h-6 w-11 rounded-full bg-line transition peer-checked:bg-pink peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-pink" />
        <span className="pointer-events-none absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-white shadow-sm transition peer-checked:translate-x-5" />
      </span>
    </label>
  );
}

function Wizard() {
  const { user } = useAuth();
  const router = useRouter();
  const { toast } = useToast();
  const fileRef = useRef(null);

  const [step, setStep] = useState(1);
  const [photos, setPhotos] = useState([]);
  const [uploading, setUploading] = useState(false);
  const [photoError, setPhotoError] = useState("");
  const [form, setForm] = useState(EMPTY_FORM);
  const [errors, setErrors] = useState({});
  const [tracks, setTracks] = useState(null);
  const [tracksUnavailable, setTracksUnavailable] = useState(false);
  const [musicTrackId, setMusicTrackId] = useState("");
  const [social, setSocial] = useState({ facebook: true, instagram: false });
  const [publishing, setPublishing] = useState(false);
  const [publishError, setPublishError] = useState("");
  const [published, setPublished] = useState(null);
  const [shareOpen, setShareOpen] = useState(false);
  const [autoPost, setAutoPost] = useState(null);
  const [listerType, setListerType] = useState(user?.role === "agent" ? "agent" : "landlord");
  const [credits, setCredits] = useState(null);
  const [creditBusy, setCreditBusy] = useState(false);
  const isAgent = listerType === "agent";
  const paidAgentCredits = credits?.available || 0;

  const set = useCallback((k, v) => {
    setForm((f) => ({ ...f, [k]: v }));
    setErrors((e) => (e[k] ? { ...e, [k]: undefined } : e));
  }, []);

  const loadCredits = useCallback(async () => {
    if (!user) return;
    const r = await getData("/api/listing-credits");
    if (r.ok) setCredits(r.data);
  }, [user]);

  useEffect(() => {
    if (!user) return;
    setListerType(user.role === "agent" ? "agent" : "landlord");
    loadCredits();
  }, [user, loadCredits]);

  useEffect(() => {
    if (!user) return;
    const params = new URLSearchParams(window.location.search);
    const creditId = params.get("credit");
    if (!creditId) return;
    getData(`/api/listing-credits/${encodeURIComponent(creditId)}`).then((r) => {
      if (r.ok) {
        loadCredits();
        if (r.data?.credit?.status === "paid") toast("Agent listing paid — you can publish now.", "success");
      }
    });
  }, [user, loadCredits, toast]);

  useEffect(() => {
    const raw = sessionStorage.getItem("rh_agent_listing_draft");
    if (!raw) return;
    try {
      const draft = JSON.parse(raw);
      if (draft?.form) setForm((current) => ({ ...current, ...draft.form }));
      if (Array.isArray(draft?.photos)) setPhotos(draft.photos.slice(0, MAX_PHOTOS));
      if (draft?.step) setStep(Math.min(3, Math.max(1, Number(draft.step) || 1)));
      if (draft?.listerType === "agent") setListerType("agent");
      if (draft?.musicTrackId) setMusicTrackId(draft.musicTrackId);
    } catch {
      // Corrupt draft is ignored.
    } finally {
      sessionStorage.removeItem("rh_agent_listing_draft");
    }
  }, []);

  async function buyAgentListing() {
    setCreditBusy(true);
    setPublishError("");
    const r = await api("POST", "/api/listing-credits", { plan: "agent-4-week" });
    setCreditBusy(false);
    if (r.status === 200 && r.json?.data?.checkoutUrl) {
      try {
        sessionStorage.setItem("rh_agent_listing_draft", JSON.stringify({
          form, photos, step, listerType, musicTrackId,
        }));
      } catch {
        // If storage is unavailable, checkout still works; the wizard is empty on return.
      }
      window.location.href = r.json.data.checkoutUrl;
      return;
    }
    if (r.status === 200 && r.json?.data?.paid) {
      await loadCredits();
      toast("Agent listing paid in sandbox — you can publish now.", "success");
      return;
    }
    setPublishError(r.json?.error || "Checkout could not be started.");
  }

  useEffect(() => {
    getData("/api/music").then(({ ok, data }) => {
      if (!ok) {
        setTracks([]);
        setTracksUnavailable(true);
        return;
      }
      setTracks(data?.tracks || []);
      setTracksUnavailable(false);
    });
  }, []);

  const selectedTrack = useMemo(
    () => (tracks || []).find((t) => t.id === musicTrackId) || null,
    [musicTrackId, tracks]
  );

  /* -------------------------------- photos -------------------------------- */
  async function addFiles(fileList) {
    const files = [...fileList];
    if (!files.length) return;
    setPhotoError("");
    if (photos.length + files.length > MAX_PHOTOS) {
      setPhotoError(
        `You can have ${MAX_PHOTOS} photos at most. You have ${photos.length}. Add ${Math.max(
          0,
          MAX_PHOTOS - photos.length
        )} more or remove one first.`
      );
      return;
    }
    for (const f of files) {
      if (!/^image\/(jpeg|png|webp)$/.test(f.type)) {
        setPhotoError(`${f.name || "That file"} isn't a JPEG, PNG or WebP photo.`);
        return;
      }
      if (f.size > MAX_BYTES) {
        setPhotoError(`${f.name} is larger than 12 MB. Resize it and try again.`);
        return;
      }
    }
    setUploading(true);
    try {
      const dataUrls = await Promise.all(files.map(readDataUrl));
      const r = await api("POST", "/api/upload", { dataUrls });
      if (r.status === 200) {
        setPhotos((prev) => [...prev, ...(r.json.data.urls || [])].slice(0, MAX_PHOTOS));
      } else if (r.json?.code === "PHOTO_LIMIT") {
        setPhotoError(r.json.error || "Maximum 6 photos per listing.");
      } else if (r.json?.code === "FILE_TOO_LARGE") {
        setPhotoError(r.json.error || "One of those photos is larger than 12 MB.");
      } else {
        setPhotoError(r.json?.error || "That upload didn't work. Try again.");
      }
    } catch {
      setPhotoError("That upload didn't work. Check your connection and try again.");
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  function movePhoto(i, dir) {
    const j = i + dir;
    if (j < 0 || j >= photos.length) return;
    setPhotos((prev) => {
      const next = [...prev];
      [next[i], next[j]] = [next[j], next[i]];
      return next;
    });
  }
  function setCover(i) {
    setPhotos((prev) => {
      const next = [...prev];
      const [p] = next.splice(i, 1);
      return [p, ...next];
    });
  }
  function removePhoto(i) {
    setPhotos((prev) => prev.filter((_, idx) => idx !== i));
    setPhotoError("");
  }

  /* ------------------------------ validation ------------------------------ */
  async function isKnownSuburb(name) {
    if (!name.trim()) return false;
    const r = await getData(`/api/suburbs?q=${encodeURIComponent(name.trim())}`);
    return (r.data?.suburbs || []).some((s) => s.name.toLowerCase() === name.trim().toLowerCase());
  }

  async function validateDetails() {
    const e = {};
    if (!form.title.trim()) e.title = "Give the listing a title.";
    else if (form.title.trim().length > 120) e.title = "Keep the title under 120 characters.";
    const rent = Number(form.rentPerWeek);
    if (!form.rentPerWeek) e.rentPerWeek = "Enter the weekly rent.";
    else if (!Number.isFinite(rent) || rent < 50 || rent > 20000)
      e.rentPerWeek = "Rent must be between $50 and $20,000 per week.";
    const bond = Number(form.bond);
    if (form.bond === "") e.bond = "Enter the bond (use 0 if there isn't one).";
    else if (!Number.isFinite(bond) || bond < 0 || bond > 80000) e.bond = "Bond must be between $0 and $80,000.";
    if (!form.suburb.trim()) e.suburb = "Pick a suburb from the list.";
    else if (!(await isKnownSuburb(form.suburb)))
      e.suburb = "Pick a suburb from the list. That one isn't a recognised Sydney suburb.";
    if (!form.address.trim()) e.address = "Enter the street address.";
    if (form.description.trim().length < 10) e.description = "Write at least 10 characters. A couple of honest sentences is plenty.";
    if (!form.availableDate.trim()) e.availableDate = "Add an available date.";
    setErrors(e);
    return Object.keys(e).length === 0;
  }

  async function goNext() {
    if (step === 1) {
      if (photos.length === 0) {
        setPhotoError("Add at least one photo. Photos are what renters look at first.");
        return;
      }
      setPhotoError("");
      setStep(2);
      return;
    }
    if (step === 2) {
      if (!(await validateDetails())) return;
      setStep(3);
    }
  }

  function goBack() {
    setPublishError("");
    setStep((s) => Math.max(1, s - 1));
  }

  async function jumpTo(n) {
    if (n < step) {
      setStep(n);
      return;
    }
    if (n === step) return;
    await goNext();
  }

  /* ------------------------------- publish -------------------------------- */
  async function publish() {
    setPublishError("");
    if (!photos.length) {
      setStep(1);
      setPhotoError("Add at least one photo before publishing.");
      return;
    }
    if (!(await validateDetails())) {
      setStep(2);
      return;
    }
    if (isAgent && paidAgentCredits < 1) {
      setStep(3);
      setPublishError("Agent listings are $8 for four weeks. Buy an agent listing pass before publishing.");
      return;
    }
    setPublishing(true);
    const payload = {
      title: form.title.trim(),
      propertyType: form.propertyType,
      beds: Number(form.beds),
      baths: Number(form.baths),
      parking: form.parking,
      condition: form.condition,
      petFriendly: !!form.petFriendly,
      rentPerWeek: Number(form.rentPerWeek),
      bond: Number(form.bond),
      suburb: form.suburb.trim(),
      address: form.address.trim(),
      availableDate: form.availableDate.trim(),
      description: form.description.trim(),
      photos,
      musicTrackId: musicTrackId || null,
      listerType,
    };
    const r = await api("POST", "/api/listings", payload);
    if (r.status === 201) {
      const listing = r.json.data.listing;
      const socialResults = {};
      // Publish to the selected Meta channels through the server-side Graph
      // adapters. A missing credential returns a composer fallback, never a
      // failed listing.
      for (const [channel, wanted] of [["facebook_page", social.facebook], ["instagram", social.instagram]]) {
        if (!wanted) continue;
        const sp = await api("POST", `/api/listings/${encodeURIComponent(listing.id)}/social-post`, { channel });
        socialResults[channel] = sp.status === 200 ? { ...(sp.json?.data || {}), attemptOk: true } : { posted: false, configured: false, attemptOk: false };
      }
      const allPosted =
        (!social.facebook || socialResults.facebook_page?.posted) &&
        (!social.instagram || socialResults.instagram?.posted);
      setPublishing(false);
      setAutoPost(socialResults);
      setPublished(listing);
      setShareOpen(!allPosted && (social.facebook || social.instagram));
      window.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }
    setPublishing(false);
    const code = r.json?.code;
    if (code === "PHOTO_LIMIT") {
      setStep(1);
      setPhotoError(r.json.error || "Maximum 6 photos per listing.");
      setPublishError(r.json.error || "Maximum 6 photos per listing.");
    } else if (code === "BAD_MUSIC") {
      setStep(3);
      setPublishError("That soundtrack isn't available. Pick another or choose no soundtrack.");
    } else if (code === "AGENT_PAYMENT_REQUIRED") {
      setStep(3);
      setPublishError(r.json?.error || "Buy an agent listing pass before publishing.");
      loadCredits();
    } else if (r.status === 401) {
      router.push("/login");
    } else {
      setPublishError(r.json?.error || "The listing couldn't be published. Check the details and try again.");
    }
  }

  /* ------------------------------- preview -------------------------------- */
  const previewListing = useMemo(
    () => ({
      id: "preview",
      title: form.title || "Your listing title",
      rentPerWeek: Number(form.rentPerWeek) * 100 || 0,
      suburb: form.suburb || "Suburb",
      postcode: "",
      propertyType: form.propertyType,
      beds: Number(form.beds),
      baths: Number(form.baths),
      parking: form.parking,
      photos,
      photoCount: photos.length,
      source: "native",
      status: "active",
      listerType,
      listingFeeCents: isAgent ? 800 : 0,
      listingPlan: isAgent ? "agent-4-week" : "landlord-free",
      landlord: {
        firstName: user?.firstName,
        lastName: user?.lastName,
        verified: user?.verified,
        isAgent,
        role: user?.role,
      },
    }),
    [form, photos, user, isAgent, listerType]
  );

  /* ------------------------------- success -------------------------------- */
  if (published) {
    return (
      <DashboardShell
        title="Your listing is live"
        subtitle="It's on the browse page now. Share it to the Facebook group, Marketplace or a group chat."
      >
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
          <div className="rounded-card bg-paper p-5 shadow-sm sm:p-6">
            <div className="flex items-center gap-2 text-green">
              <span className="flex h-7 w-7 items-center justify-center rounded-full bg-green-soft">
                <Icon name="check" className="h-4 w-4" />
              </span>
              <p className="text-[14px] font-bold">Published ({published.source === "facebook" ? "synced" : "direct"})</p>
            </div>
            <h2 className="mt-3 font-display text-[24px] font-black tracking-tight text-ink">{published.title}</h2>
            <p className="mt-1 text-[14px] text-ink-soft">
              {published.suburb} NSW {published.postcode} · {money(published.rentPerWeek)}/wk
            </p>
            <p className="mt-1 text-[12px] text-muted">
              {published.listerType === "agent" || published.landlord?.isAgent
                ? "Agent listing · $8 paid · 4-week cycle"
                : "Private landlord listing · free · 7-day cycle"}
            </p>
            <div className="mt-5 flex flex-wrap gap-2">
              <Link href={`/listing/${published.id}`} className="btn btn-primary btn-sm">
                View listing
              </Link>
              <button type="button" onClick={() => setShareOpen(true)} className="btn btn-accent btn-sm">
                <Icon name="share" className="h-4 w-4" />
                Share it
              </button>
              <Link href="/dashboard" className="btn btn-secondary btn-sm">
                Back to dashboard
              </Link>
            </div>
            {autoPost?.facebook_page?.posted && (
              <p className="mt-4 rounded-xl border border-green/20 bg-green-soft p-3.5 text-[13px] leading-relaxed text-ink-soft">
                Posted to the Landlords &amp; Tenants Direct Facebook Page
                {autoPost.facebook_page.postId ? ` (${autoPost.facebook_page.postId})` : ""}.
              </p>
            )}
            {autoPost?.instagram?.posted && (
              <p className="mt-4 rounded-xl border border-green/20 bg-green-soft p-3.5 text-[13px] leading-relaxed text-ink-soft">
                Posted to Instagram
                {autoPost.instagram.postId ? ` (${autoPost.instagram.postId})` : ""}.
              </p>
            )}
            {social.facebook && autoPost && !autoPost.facebook_page?.posted && (
              <p className="mt-4 rounded-xl bg-mist p-3.5 text-[13px] leading-relaxed text-ink-soft">
                Facebook Page posting is not connected in this environment. The share sheet is open with the caption ready.
              </p>
            )}
            {social.instagram && autoPost && !autoPost.instagram?.posted && (
              <p className="mt-4 rounded-xl bg-mist p-3.5 text-[13px] leading-relaxed text-ink-soft">
                Instagram needs a connected business account and a public HTTPS listing photo. The share sheet is open with the caption ready.
              </p>
            )}
          </div>
          <div className="rounded-card bg-paper p-4 shadow-sm">
            <ListingCard listing={published} />
          </div>
        </div>
        <ShareSheet open={shareOpen} onClose={() => setShareOpen(false)} listing={published} suggested={social} />
      </DashboardShell>
    );
  }

  return (
    <DashboardShell
      title="I'm listing a rental"
      subtitle="Three steps. Six photos. Landlords publish free; agents pay $8 for four weeks."
      actions={
        <Link href="/dashboard" className="btn btn-ghost btn-sm">
          Cancel
        </Link>
      }
    >
      <div className="mb-5 grid gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(300px,420px)]">
        <div className="rounded-card border border-line bg-paper p-4">
          <p className="text-[11px] font-bold uppercase tracking-[.14em] text-muted">List as</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setListerType("landlord")}
              disabled={user?.role === "agent"}
              aria-pressed={listerType === "landlord"}
              className={`rounded-full border px-4 py-2 text-[13px] font-bold transition ${
                listerType === "landlord" ? "border-ink bg-ink text-white" : "border-line bg-paper text-ink"
              } disabled:cursor-not-allowed disabled:opacity-40`}
            >
              I&apos;m the landlord
            </button>
            <button
              type="button"
              onClick={() => setListerType("agent")}
              aria-pressed={listerType === "agent"}
              className={`rounded-full border px-4 py-2 text-[13px] font-bold transition ${
                listerType === "agent" ? "border-pink bg-pink text-white" : "border-line bg-paper text-ink"
              }`}
            >
              I&apos;m an agent
            </button>
          </div>
          <p className="mt-2 text-[12px] leading-relaxed text-muted">
            {listerType === "agent"
              ? "Agent listings show the Agent badge and cost $8 for four weeks."
              : "Private landlord listings are free and run for 7 days."}
          </p>
        </div>
        <div className={`rounded-card border p-4 ${isAgent && paidAgentCredits < 1 ? "border-pink/30 bg-pink-soft" : "border-line bg-paper"}`}>
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-[.14em] text-muted">Listing plan</p>
              <p className="mt-1 font-display text-[21px] font-black tracking-tight text-ink">
                {isAgent ? "$8 · 4 weeks" : "Free · 7 days"}
              </p>
            </div>
            {isAgent && <span className="badge-agent">Agent</span>}
          </div>
          {isAgent ? (
            <>
              <p className="mt-1.5 text-[12px] leading-relaxed text-ink-soft">
                {paidAgentCredits > 0
                  ? `${paidAgentCredits} paid agent listing${paidAgentCredits === 1 ? "" : "s"} ready to publish.`
                  : "Pay once, then publish one listing for 28 days. The Agent badge and receipt are included."}
              </p>
              <button
                type="button"
                onClick={buyAgentListing}
                disabled={creditBusy}
                className="btn btn-accent btn-sm mt-3 w-full"
              >
                {creditBusy ? "Starting checkout…" : paidAgentCredits > 0 ? "Buy another listing — $8" : "Buy agent listing — $8"}
              </button>
              <p className="mt-2 text-[10.5px] leading-relaxed text-muted">
                Secure Stripe checkout. Listing expires after 28 days or 24 hours after it is marked rented.
              </p>
            </>
          ) : (
            <p className="mt-1.5 text-[12px] leading-relaxed text-muted">
              Free for private landlords. You can upgrade to the agent plan at any time before publishing.
            </p>
          )}
        </div>
      </div>

      {/* step indicator */}
      <ol className="mb-6 flex flex-wrap items-center gap-2" aria-label="Create listing steps">
        {STEPS.map((s, i) => {
          const active = step === s.n;
          const done = step > s.n;
          return (
            <li key={s.n} className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => jumpTo(s.n)}
                aria-current={active ? "step" : undefined}
                className={`inline-flex items-center gap-2 rounded-full border px-3.5 py-2 text-[13px] font-semibold transition ${
                  active
                    ? "border-ink bg-ink text-white"
                    : done
                      ? "border-line bg-paper text-ink"
                      : "border-line bg-paper text-muted"
                }`}
              >
                <span
                  className={`flex h-5 w-5 items-center justify-center rounded-full text-[11px] font-black ${
                    active ? "bg-white text-ink" : done ? "bg-green-soft text-green" : "bg-mist text-muted"
                  }`}
                >
                  {done ? <Icon name="check" className="h-3 w-3" /> : s.n}
                </span>
                {s.label}
              </button>
              {i < STEPS.length - 1 && <span className="h-px w-4 bg-line sm:w-8" aria-hidden="true" />}
            </li>
          );
        })}
      </ol>

      {publishError && (
        <div role="alert" className="mb-5 rounded-card border border-red/30 bg-red-soft px-4 py-3 text-[13px] font-medium text-red">
          {publishError}
        </div>
      )}

      <div className="rounded-card bg-paper p-5 shadow-sm sm:p-7">
        {/* ------------------------------------------------ step 1: photos */}
        {step === 1 && (
          <div>
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <h2 className="font-display text-[22px] font-black tracking-tight text-ink">Photos</h2>
                <p className="mt-1 text-[13px] text-ink-soft">
                  Up to six photos. The first is your cover photo. Drag order with the arrows.
                </p>
              </div>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-mist px-3 py-1.5 text-[12px] font-bold text-ink">
                <Icon name="camera" className="h-3.5 w-3.5" />
                {photos.length} of {MAX_PHOTOS}
              </span>
            </div>

            {photoError && (
              <p role="alert" className="mt-4 rounded-xl border border-red/30 bg-red-soft px-3.5 py-2.5 text-[13px] font-medium text-red">
                {photoError}
              </p>
            )}

            <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3">
              {photos.map((src, i) => (
                <div key={`${src}-${i}`} className="group relative overflow-hidden rounded-card border border-line bg-mist-2">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={src} alt={`Photo ${i + 1}`} className="aspect-[4/3] w-full object-cover" />
                  {i === 0 && (
                    <span className="absolute left-2 top-2 rounded-full bg-ink/85 px-2 py-1 text-[10px] font-bold uppercase tracking-wide text-white">
                      Cover
                    </span>
                  )}
                  <div className="absolute inset-x-0 bottom-0 flex items-center justify-between gap-1 bg-gradient-to-t from-ink/75 to-transparent p-2">
                    <div className="flex gap-1">
                      <button
                        type="button"
                        onClick={() => movePhoto(i, -1)}
                        disabled={i === 0}
                        aria-label={`Move photo ${i + 1} left`}
                        className="flex h-7 w-7 items-center justify-center rounded-full bg-paper/95 text-ink disabled:opacity-40"
                      >
                        <Icon name="chevronLeft" className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => movePhoto(i, 1)}
                        disabled={i === photos.length - 1}
                        aria-label={`Move photo ${i + 1} right`}
                        className="flex h-7 w-7 items-center justify-center rounded-full bg-paper/95 text-ink disabled:opacity-40"
                      >
                        <Icon name="chevronRight" className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    <div className="flex gap-1">
                      {i !== 0 && (
                        <button
                          type="button"
                          onClick={() => setCover(i)}
                          aria-label={`Set photo ${i + 1} as cover`}
                          className="flex h-7 w-7 items-center justify-center rounded-full bg-paper/95 text-ink"
                        >
                          <Icon name="star" className="h-3.5 w-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => removePhoto(i)}
                        aria-label={`Remove photo ${i + 1}`}
                        className="flex h-7 w-7 items-center justify-center rounded-full bg-paper/95 text-red"
                      >
                        <Icon name="trash" className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              ))}

              {photos.length < MAX_PHOTOS && (
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  disabled={uploading}
                  className="flex aspect-[4/3] flex-col items-center justify-center gap-1.5 rounded-card border-2 border-dashed border-line bg-mist/40 text-center transition hover:border-ink hover:bg-mist disabled:opacity-60"
                >
                  {uploading ? (
                    <>
                      <span className="h-5 w-5 animate-spin rounded-full border-2 border-pink/30 border-t-pink" />
                      <span className="text-[12px] font-semibold text-ink-soft">Uploading…</span>
                    </>
                  ) : (
                    <>
                      <Icon name="camera" className="h-6 w-6 text-muted" />
                      <span className="text-[13px] font-semibold text-ink">Add photos</span>
                      <span className="px-2 text-[11px] leading-snug text-muted">JPEG, PNG or WebP, up to 12 MB each</span>
                    </>
                  )}
                </button>
              )}
            </div>
            <input
              ref={fileRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              multiple
              className="sr-only"
              onChange={(e) => addFiles(e.target.files)}
              aria-label="Add photos"
            />
            <p className="mt-3 text-[12px] text-muted">
              No video in this version. Photos stay on Rent Hub and are not watermarked.
            </p>
          </div>
        )}

        {/* ----------------------------------------------- step 2: details */}
        {step === 2 && (
          <div>
            <h2 className="font-display text-[22px] font-black tracking-tight text-ink">Details</h2>
            <p className="mt-1 text-[13px] text-ink-soft">
              Plain facts renters can search on. You can edit any of this later.
            </p>

            <div className="mt-5 space-y-4">
              <Field label="Listing title" htmlFor="wizard-title" error={errors.title} hint="e.g. Bright 2-bed unit two streets from the beach">
                <input
                  id="wizard-title"
                  className={`input ${errors.title ? "input-error" : ""}`}
                  value={form.title}
                  maxLength={120}
                  onChange={(e) => set("title", e.target.value)}
                  placeholder="Bright 2-bed unit, 3 minutes to the beach"
                  aria-invalid={!!errors.title || undefined}
                />
              </Field>

              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <Field label="Property type" htmlFor="wizard-type">
                  <select id="wizard-type" className="input" value={form.propertyType} onChange={(e) => set("propertyType", e.target.value)}>
                    {TYPES.map(([v, l]) => (
                      <option key={v} value={v}>{l}</option>
                    ))}
                  </select>
                </Field>
                <Field label="Bedrooms" htmlFor="wizard-beds">
                  <select id="wizard-beds" className="input" value={form.beds} onChange={(e) => set("beds", e.target.value)}>
                    {[0, 1, 2, 3, 4, 5, 6].map((n) => (
                      <option key={n} value={n}>{n === 0 ? "Studio" : n}</option>
                    ))}
                  </select>
                </Field>
                <Field label="Bathrooms" htmlFor="wizard-baths">
                  <select id="wizard-baths" className="input" value={form.baths} onChange={(e) => set("baths", e.target.value)}>
                    {[1, 2, 3, 4, 5].map((n) => (
                      <option key={n} value={n}>{n}</option>
                    ))}
                  </select>
                </Field>
                <Field label="Parking" htmlFor="wizard-parking">
                  <select id="wizard-parking" className="input" value={form.parking} onChange={(e) => set("parking", e.target.value)}>
                    {PARKING.map(([v, l]) => (
                      <option key={v} value={v}>{l}</option>
                    ))}
                  </select>
                </Field>
              </div>

              <div className="grid gap-4 sm:grid-cols-3">
                <Field label="Rent per week ($)" htmlFor="wizard-rent" error={errors.rentPerWeek}>
                  <input
                    id="wizard-rent"
                    type="number"
                    min="50"
                    max="20000"
                    inputMode="numeric"
                    className={`input ${errors.rentPerWeek ? "input-error" : ""}`}
                    value={form.rentPerWeek}
                    onChange={(e) => set("rentPerWeek", e.target.value)}
                    placeholder="780"
                    aria-invalid={!!errors.rentPerWeek || undefined}
                  />
                </Field>
                <Field label="Bond ($)" htmlFor="wizard-bond" error={errors.bond}>
                  <input
                    id="wizard-bond"
                    type="number"
                    min="0"
                    max="80000"
                    inputMode="numeric"
                    className={`input ${errors.bond ? "input-error" : ""}`}
                    value={form.bond}
                    onChange={(e) => set("bond", e.target.value)}
                    placeholder="3120"
                    aria-invalid={!!errors.bond || undefined}
                  />
                </Field>
                <Field label="Available" htmlFor="wizard-available" error={errors.availableDate}>
                  <input
                    id="wizard-available"
                    className={`input ${errors.availableDate ? "input-error" : ""}`}
                    value={form.availableDate}
                    onChange={(e) => set("availableDate", e.target.value)}
                    placeholder="Available now"
                  />
                </Field>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <SuburbInput value={form.suburb} onChange={(v) => set("suburb", v)} invalid={!!errors.suburb} />
                  {errors.suburb && <span className="field-error" role="alert">{errors.suburb}</span>}
                </div>
                <Field label="Street address" htmlFor="wizard-address" error={errors.address}>
                  <input
                    id="wizard-address"
                    className={`input ${errors.address ? "input-error" : ""}`}
                    value={form.address}
                    onChange={(e) => set("address", e.target.value)}
                    placeholder="12/58 Hall Street"
                    aria-invalid={!!errors.address || undefined}
                  />
                </Field>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Condition" htmlFor="wizard-condition">
                  <select id="wizard-condition" className="input" value={form.condition} onChange={(e) => set("condition", e.target.value)}>
                    {CONDITIONS.map(([v, l]) => (
                      <option key={v} value={v}>{l}</option>
                    ))}
                  </select>
                </Field>
                <div className="flex items-end pb-1">
                  <label className="flex cursor-pointer items-center gap-2.5 text-[14px] font-medium text-ink-soft">
                    <input
                      type="checkbox"
                      className="checkbox"
                      checked={form.petFriendly}
                      onChange={(e) => set("petFriendly", e.target.checked)}
                    />
                    Pets allowed
                  </label>
                </div>
              </div>

              <Field
                label="Description"
                htmlFor="wizard-description"
                error={errors.description}
                hint={`${form.description.trim().length}/5000 · be honest about the good and the not-so-good`}
              >
                <textarea
                  id="wizard-description"
                  className={`input min-h-32 ${errors.description ? "input-error" : ""}`}
                  maxLength={5000}
                  value={form.description}
                  onChange={(e) => set("description", e.target.value)}
                  placeholder="Light-filled two-bedroom unit with a north-facing balcony, gas kitchen and a secure car space. Two streets from the beach and express buses to the city."
                  aria-invalid={!!errors.description || undefined}
                />
              </Field>
            </div>

            <p className="mt-4 text-[12px] leading-relaxed text-muted">
              Listings are scanned for discriminatory language under NSW Fair Trading rules. That includes phrases
              like &quot;no students&quot; or &quot;no children&quot;.
            </p>
          </div>
        )}

        {/* ----------------------------------------------- step 3: review */}
        {step === 3 && (
          <div>
            <h2 className="font-display text-[22px] font-black tracking-tight text-ink">Review and publish</h2>
            <p className="mt-1 text-[13px] text-ink-soft">
              Check the listing, pick an optional soundtrack, then publish. It goes live immediately.
            </p>

            <div className="mt-5 grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
              <div>
                <div className="max-w-sm">
                  <ListingCard listing={previewListing} />
                </div>
                <dl className="mt-6 divide-y divide-line rounded-xl border border-line">
                  {[
                    ["Rent", `${money(previewListing.rentPerWeek)}/wk`],
                    ["Bond", form.bond === "" ? "Not set" : money(Number(form.bond) * 100)],
                    ["Property", `${propertyTypeLabel(form.propertyType)} · ${Number(form.beds) === 0 ? "Studio" : `${form.beds} bed`} · ${form.baths} bath`],
                    ["Parking", parkingLabel(form.parking)],
                    ["Available", form.availableDate],
                    ["Address", `${form.address}${form.suburb ? `, ${form.suburb}` : ""}`],
                    ["Photos", `${photos.length} of ${MAX_PHOTOS}`],
                    ["Pets", form.petFriendly ? "Allowed" : "Not allowed"],
                  ].map(([k, v]) => (
                    <div key={k} className="flex items-start justify-between gap-4 px-3.5 py-2.5 text-[13px]">
                      <dt className="text-muted">{k}</dt>
                      <dd className="text-right font-semibold text-ink">{v}</dd>
                    </div>
                  ))}
                </dl>
                <p className="mt-3 line-clamp-3 text-[13px] leading-relaxed text-ink-soft">{form.description}</p>
                <button
                  type="button"
                  onClick={() => setStep(2)}
                  className="mt-2 text-[13px] font-bold text-pink hover:text-pink-deep"
                >
                  Edit details
                </button>
              </div>

              <div>
                <fieldset className="rounded-xl border border-line p-4">
                  <legend className="px-1 text-[13px] font-bold text-ink">Soundtrack (optional)</legend>
                  <p className="mt-1 text-[12px] leading-relaxed text-muted">
                    One track, never autoplays. It shows as a small player on your listing.
                  </p>
                  {tracks === null && (
                    <div className="mt-3 space-y-2">
                      {Array.from({ length: 3 }).map((_, i) => (
                        <div key={i} className="skeleton h-11 rounded-lg" />
                      ))}
                    </div>
                  )}
                  {tracks !== null && (
                    <div className="mt-3 space-y-1.5">
                      <label className="flex cursor-pointer items-center gap-2.5 rounded-lg px-2 py-1.5 hover:bg-mist">
                        <input
                          type="radio"
                          name="music"
                          className="h-4 w-4 accent-pink"
                          checked={musicTrackId === ""}
                          onChange={() => setMusicTrackId("")}
                        />
                        <span className="text-[13px] font-medium text-ink">No soundtrack</span>
                      </label>
                      {tracks.map((t) => (
                        <div
                          key={t.id}
                          className={`flex items-center gap-2.5 rounded-lg px-2 py-1.5 ${
                            musicTrackId === t.id ? "bg-mist" : "hover:bg-mist/60"
                          }`}
                        >
                          <input
                            id={`track-${t.id}`}
                            type="radio"
                            name="music"
                            className="h-4 w-4 accent-pink"
                            checked={musicTrackId === t.id}
                            onChange={() => setMusicTrackId(t.id)}
                          />
                          <label htmlFor={`track-${t.id}`} className="min-w-0 flex-1 cursor-pointer">
                            <span className="block truncate text-[13px] font-medium text-ink">{t.title}</span>
                            <span className="block text-[11px] text-muted">
                              {t.mood} · {Math.round(t.durationSec || 0)}s
                            </span>
                          </label>
                          <TrackPreviewButton url={t.url} label={t.title} />
                        </div>
                      ))}
                    </div>
                  )}
                  {tracksUnavailable && (
                    <p className="mt-3 text-[12px] text-muted">
                      Soundtracks aren&apos;t available right now. You can publish without one.
                    </p>
                  )}
                </fieldset>

                <div className="mt-4">
                  <p className="eyebrow">Publish to social</p>
                  <p className="mt-1 text-[12px] leading-relaxed text-muted">
                    Choose where this rental should appear when you publish. If a channel is not connected yet, we open the share sheet with the caption ready instead.
                  </p>
                  <div className="mt-3 space-y-2">
                    <Toggle
                      id="social-facebook"
                      checked={social.facebook}
                      onChange={(v) => setSocial((s) => ({ ...s, facebook: v }))}
                      label="List on Facebook"
                      description="Posts to the Rent Hub Facebook Page when connected."
                    />
                    <Toggle
                      id="social-instagram"
                      checked={social.instagram}
                      onChange={(v) => setSocial((s) => ({ ...s, instagram: v }))}
                      label="List on Instagram"
                      description="Publishes through the linked Instagram Business account when connected."
                    />
                  </div>
                </div>

                <button
                  type="button"
                  onClick={publish}
                  disabled={publishing || (isAgent && paidAgentCredits < 1)}
                  className="btn btn-accent btn-block mt-5 disabled:cursor-not-allowed disabled:opacity-45"
                >
                  {publishing ? "Publishing…" : isAgent ? "Publish agent listing" : "Publish landlord listing — free"}
                </button>
                <p className="mt-2 text-center text-[11px] leading-relaxed text-muted">
                  By publishing you confirm the details are accurate and you have the right to lease the property.
                </p>
                <p className="mt-1 text-center text-[11px] leading-relaxed text-muted">
                  * Agent fee applies to all agent listings: $8 AUD for a 28-day listing, shown before checkout.
                </p>
              </div>
            </div>
          </div>
        )}
      </div>

      <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
        <button type="button" onClick={goBack} disabled={step === 1} className="btn btn-ghost btn-sm disabled:opacity-40">
          <Icon name="chevronLeft" className="h-4 w-4" />
          Back
        </button>
        {step < 3 && (
          <button type="button" onClick={goNext} className="btn btn-primary">
            Continue
            <Icon name="arrowRight" className="h-4 w-4" />
          </button>
        )}
        {step === 3 && (
          <button
            type="button"
            onClick={publish}
            disabled={publishing || (isAgent && paidAgentCredits < 1)}
            className="btn btn-accent disabled:cursor-not-allowed disabled:opacity-45"
          >
            {publishing ? "Publishing…" : isAgent ? "Publish agent listing" : "Publish listing"}
          </button>
        )}
      </div>
    </DashboardShell>
  );
}

export default function NewListingPage() {
  return (
    <RequireRole roles={["landlord", "agent", "admin"]}>
      <Wizard />
    </RequireRole>
  );
}
