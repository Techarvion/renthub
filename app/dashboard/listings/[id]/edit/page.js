"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { DashboardShell, RequireRole } from "@/components/shell";
import { useAuth, api, getData, money } from "@/components/client";
import { useToast, useConfirm } from "@/components/ui";
import { Icon } from "@/components/icons";
import { EmptyState, ListingPhoto } from "@/components/listings";
import { SuburbPicker } from "@/components/suburb-picker";
import { AMENITIES } from "@/lib/amenities.js";

const TYPES = [
  ["unit", "Unit or apartment"],
  ["house", "House"],
  ["studio", "Studio"],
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

function readDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error("Could not read that file"));
    reader.readAsDataURL(file);
  });
}

function SuburbField({ value, onChange, invalid, error }) {
  return (
    <div>
      <label htmlFor="edit-suburb" className="label">Suburb</label>
      <SuburbPicker id="edit-suburb" value={value} onChange={onChange} invalid={invalid} placeholder="Choose a suburb" />
      {error && <span className="field-error" role="alert">{error}</span>}
    </div>
  );
}
function EditListingInner() {
  const { id } = useParams();
  const router = useRouter();
  const { user } = useAuth();
  const { toast } = useToast();
  const confirm = useConfirm();
  const fileRef = useRef(null);

  const [listing, setListing] = useState(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [forbidden, setForbidden] = useState(false);
  const [form, setForm] = useState(null);
  const [photos, setPhotos] = useState([]);
  const [tracks, setTracks] = useState([]);
  const [musicTrackId, setMusicTrackId] = useState("");
  const [errors, setErrors] = useState({});
  const [photoError, setPhotoError] = useState("");
  const [uploading, setUploading] = useState(false);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    const r = await getData(`/api/listings/${id}`);
    if (!r.ok || !r.data?.listing) {
      setLoading(false);
      setNotFound(true);
      return;
    }
    const l = r.data.listing;
    setListing(l);
    setForm({
      title: l.title || "",
      propertyType: l.propertyType || "unit",
      beds: String(l.beds ?? 2),
      baths: String(l.baths ?? 1),
      parking: l.parking || "none",
      condition: l.condition || "like-new",
      petFriendly: !!l.petFriendly,
      rentPerWeek: l.rentPerWeek ? String(Math.round(l.rentPerWeek / 100)) : "",
      bond: l.bond ? String(Math.round(l.bond / 100)) : "0",
      suburb: l.suburb || "",
      address: l.address || "",
      availableDate: l.availableDate || "Available now",
      description: l.description || "",
      amenities: Array.isArray(l.amenities) ? l.amenities : [],
      contactName: l.contactName || "",
      contactPhone: l.contactPhone || "",
      contactEmail: l.contactEmail || "",
    });
    setPhotos(Array.isArray(l.photos) ? l.photos.filter(Boolean).slice(0, MAX_PHOTOS) : []);
    setMusicTrackId(l.music?.id || "");
    setLoading(false);
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    getData("/api/music").then(({ ok, data }) => setTracks(ok ? data?.tracks || [] : []));
  }, []);

  useEffect(() => {
    if (listing && user && listing.landlord?.id !== user.id && user.role !== "admin") setForbidden(true);
  }, [listing, user]);

  const set = (k, v) => {
    setForm((f) => ({ ...f, [k]: v }));
    setErrors((e) => (e[k] ? { ...e, [k]: undefined } : e));
  };

  async function isKnownSuburb(name) {
    if (!name.trim()) return false;
    const r = await getData(`/api/suburbs?q=${encodeURIComponent(name.trim())}`);
    return (r.data?.suburbs || []).some((s) => s.name.toLowerCase() === name.trim().toLowerCase());
  }

  async function validate() {
    const e = {};
    if (!form.title.trim()) e.title = "Give the listing a title.";
    else if (form.title.trim().length > 120) e.title = "Keep the title under 120 characters.";
    const rent = Number(form.rentPerWeek);
    if (!form.rentPerWeek) e.rentPerWeek = "Enter the weekly rent.";
    else if (!Number.isFinite(rent) || rent < 50 || rent > 20000) e.rentPerWeek = "Rent must be between $50 and $20,000 per week.";
    const bond = Number(form.bond);
    if (form.bond === "") e.bond = "Enter the bond (0 if there isn't one).";
    else if (!Number.isFinite(bond) || bond < 0 || bond > 80000) e.bond = "Bond must be between $0 and $80,000.";
    if (!form.address.trim()) e.address = "Enter the street address.";
    if (!form.availableDate.trim()) e.availableDate = "Add an available date.";
    if (form.description.trim().length < 10) e.description = "Write at least 10 characters.";
    if (!form.suburb.trim()) e.suburb = "Pick a suburb.";
    else if (!(await isKnownSuburb(form.suburb))) e.suburb = "Pick a suburb from the list. That one isn't recognised.";
    setErrors(e);
    return Object.keys(e).length === 0;
  }

  async function addFiles(fileList) {
    const files = [...fileList];
    if (!files.length) return;
    setPhotoError("");
    if (photos.length + files.length > MAX_PHOTOS) {
      setPhotoError(`You can have ${MAX_PHOTOS} photos at most. Remove one first.`);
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
      } else {
        setPhotoError(
          r.json?.code === "PHOTO_LIMIT"
            ? r.json.error
            : r.json?.code === "FILE_TOO_LARGE"
              ? r.json.error
              : r.json?.error || "That upload didn't work."
        );
      }
    } catch {
      setPhotoError("That upload didn't work. Try again.");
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

  async function save(e) {
    e.preventDefault();
    setError("");
    if (!(await validate())) return;
    setBusy("save");
    const r = await api("PATCH", `/api/listings/${listing.id}`, {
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
      amenities: form.amenities,
      contactName: form.contactName.trim(),
      contactPhone: form.contactPhone.trim(),
      contactEmail: form.contactEmail.trim(),
    });
    setBusy("");
    if (r.status >= 200 && r.status < 300) {
      toast("Listing updated.", "success");
      router.push("/dashboard");
    } else {
      setError(r.json?.error || "Couldn't save the listing.");
    }
  }

  async function statusAction(method, body, label, done, confirmText) {
    const ok = await confirm(confirmText, { title: label, confirmLabel: label, cancelLabel: "Cancel" });
    if (!ok) return;
    setBusy(label);
    const r = method === "DELETE"
      ? await api("DELETE", `/api/listings/${listing.id}`)
      : await api("PATCH", `/api/listings/${listing.id}`, body);
    setBusy("");
    if (r.status >= 200 && r.status < 300) {
      toast(done, "success");
      router.push("/dashboard");
    } else {
      toast(r.json?.error || "That action failed.", "error");
    }
  }

  if (loading) {
    return (
      <DashboardShell title="Edit listing">
        <div className="skeleton h-8 w-64 rounded-lg" />
        <div className="skeleton mt-4 h-96 rounded-card" />
      </DashboardShell>
    );
  }
  if (notFound) {
    return (
      <DashboardShell title="Edit listing">
        <EmptyState title="Listing not found" body="It may have been deleted." action={<Link href="/dashboard" className="btn btn-primary btn-sm">Back to dashboard</Link>} />
      </DashboardShell>
    );
  }
  if (forbidden) {
    return (
      <DashboardShell title="Edit listing">
        <EmptyState icon="shield" title="You can't edit this listing" body="Only the owner or an admin can change it." action={<Link href="/dashboard" className="btn btn-primary btn-sm">Back to dashboard</Link>} />
      </DashboardShell>
    );
  }
  if (!form) return null;

  return (
    <DashboardShell
      title="Edit listing"
      subtitle={`${money(listing.rentPerWeek)}/wk · ${listing.suburb} · ${
        listing.status === "rejected" ? "saving resubmits it for admin review"
          : listing.status === "pending_review" ? "waiting for admin review"
          : listing.status === "expired" || listing.status === "archived" ? "saving resubmits it for admin review"
          : listing.status === "deposit_taken" ? "Deposit Taken — visible until the grace period ends"
          : listing.status === "rented" ? "Rented — visible until the grace period ends"
          : "changes go live immediately"
      }`}
      actions={
        <Link href="/dashboard" className="btn btn-ghost btn-sm">
          Cancel
        </Link>
      }
    >
      <form onSubmit={save} className="max-w-4xl" noValidate>
        {error && (
          <p role="alert" className="mb-4 rounded-xl border border-red/30 bg-red-soft px-3.5 py-2.5 text-[13px] font-medium text-red">
            {error}
          </p>
        )}

        <div className="rounded-card bg-paper p-5 shadow-sm sm:p-7">
          <div>
            <label htmlFor="edit-title" className="label">Listing title</label>
            <input
              id="edit-title"
              className={`input ${errors.title ? "input-error" : ""}`}
              value={form.title}
              maxLength={120}
              onChange={(e) => set("title", e.target.value)}
              aria-invalid={!!errors.title || undefined}
            />
            {errors.title && <span className="field-error" role="alert">{errors.title}</span>}
          </div>

          <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label htmlFor="edit-type" className="label">Property type</label>
              <select id="edit-type" className="input" value={form.propertyType} onChange={(e) => set("propertyType", e.target.value)}>
                {TYPES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select>
            </div>
            <div>
              <label htmlFor="edit-beds" className="label">Bedrooms</label>
              <select id="edit-beds" className="input" value={form.beds} onChange={(e) => set("beds", e.target.value)}>
                {[0, 1, 2, 3, 4, 5, 6].map((n) => <option key={n} value={n}>{n === 0 ? "Studio" : n}</option>)}
              </select>
            </div>
            <div>
              <label htmlFor="edit-baths" className="label">Bathrooms</label>
              <select id="edit-baths" className="input" value={form.baths} onChange={(e) => set("baths", e.target.value)}>
                {[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n}</option>)}
              </select>
            </div>
            <div>
              <label htmlFor="edit-parking" className="label">Parking</label>
              <select id="edit-parking" className="input" value={form.parking} onChange={(e) => set("parking", e.target.value)}>
                {PARKING.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select>
            </div>
          </div>

          <div className="mt-4 grid gap-4 sm:grid-cols-3">
            <div>
              <label htmlFor="edit-rent" className="label">Rent per week ($)</label>
              <input
                id="edit-rent"
                type="number"
                min="50"
                max="20000"
                className={`input ${errors.rentPerWeek ? "input-error" : ""}`}
                value={form.rentPerWeek}
                onChange={(e) => set("rentPerWeek", e.target.value)}
                aria-invalid={!!errors.rentPerWeek || undefined}
              />
              {errors.rentPerWeek && <span className="field-error" role="alert">{errors.rentPerWeek}</span>}
            </div>
            <div>
              <label htmlFor="edit-bond" className="label">Bond ($)</label>
              <input
                id="edit-bond"
                type="number"
                min="0"
                max="80000"
                className={`input ${errors.bond ? "input-error" : ""}`}
                value={form.bond}
                onChange={(e) => set("bond", e.target.value)}
                aria-invalid={!!errors.bond || undefined}
              />
              {errors.bond && <span className="field-error" role="alert">{errors.bond}</span>}
            </div>
            <div>
              <label htmlFor="edit-available" className="label">Available</label>
              <input
                id="edit-available"
                className={`input ${errors.availableDate ? "input-error" : ""}`}
                value={form.availableDate}
                onChange={(e) => set("availableDate", e.target.value)}
              />
              {errors.availableDate && <span className="field-error" role="alert">{errors.availableDate}</span>}
            </div>
          </div>

          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <SuburbField value={form.suburb} onChange={(v) => set("suburb", v)} invalid={!!errors.suburb} error={errors.suburb} />
            <div>
              <label htmlFor="edit-address" className="label">Street address</label>
              <input
                id="edit-address"
                className={`input ${errors.address ? "input-error" : ""}`}
                value={form.address}
                onChange={(e) => set("address", e.target.value)}
                aria-invalid={!!errors.address || undefined}
              />
              {errors.address && <span className="field-error" role="alert">{errors.address}</span>}
            </div>
          </div>

          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="edit-condition" className="label">Condition</label>
              <select id="edit-condition" className="input" value={form.condition} onChange={(e) => set("condition", e.target.value)}>
                {CONDITIONS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select>
            </div>
            <div className="flex items-end pb-1">
              <label className="flex cursor-pointer items-center gap-2.5 text-[14px] font-medium text-ink-soft">
                <input type="checkbox" className="checkbox" checked={form.petFriendly} onChange={(e) => set("petFriendly", e.target.checked)} />
                Pets allowed
              </label>
            </div>
          </div>

          <div className="mt-4">
            <label htmlFor="edit-description" className="label">Description</label>
            <textarea
              id="edit-description"
              className={`input min-h-32 ${errors.description ? "input-error" : ""}`}
              maxLength={5000}
              value={form.description}
              onChange={(e) => set("description", e.target.value)}
              aria-invalid={!!errors.description || undefined}
            />
            {errors.description && <span className="field-error" role="alert">{errors.description}</span>}
          </div>

          <div className="mt-4">
            <p className="label">Additional features <span className="font-normal text-muted">(optional)</span></p>
            <p className="hint mb-2">Tick everything that applies — tenants filter on these.</p>
            <div className="flex flex-wrap gap-2">
              {AMENITIES.map((a) => {
                const active = form.amenities.includes(a);
                return (
                  <button
                    key={a}
                    type="button"
                    aria-pressed={active}
                    onClick={() =>
                      set("amenities", active ? form.amenities.filter((x) => x !== a) : [...form.amenities, a])
                    }
                    className={`rounded-full border px-3 py-1.5 text-[12.5px] font-semibold transition ${
                      active ? "border-ink bg-ink text-white" : "border-line bg-paper text-ink-soft hover:border-[#d6d2ca]"
                    }`}
                  >
                    {a}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="mt-4 grid gap-4 sm:grid-cols-3">
            <div>
              <label htmlFor="edit-contact-name" className="label">Contact name <span className="font-normal text-muted">(optional)</span></label>
              <input id="edit-contact-name" className="input" value={form.contactName} onChange={(e) => set("contactName", e.target.value)} placeholder="Shown to tenants" />
            </div>
            <div>
              <label htmlFor="edit-contact-phone" className="label">Contact phone <span className="font-normal text-muted">(optional)</span></label>
              <input id="edit-contact-phone" className="input" value={form.contactPhone} onChange={(e) => set("contactPhone", e.target.value)} placeholder="04xx xxx xxx" />
            </div>
            <div>
              <label htmlFor="edit-contact-email" className="label">Contact email <span className="font-normal text-muted">(optional)</span></label>
              <input id="edit-contact-email" type="email" className="input" value={form.contactEmail} onChange={(e) => set("contactEmail", e.target.value)} placeholder="you@example.com" />
            </div>
          </div>
        </div>

        <div className="mt-4 rounded-card bg-paper p-5 shadow-sm sm:p-7">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="font-display text-[18px] font-black text-ink">Photos</h2>
              <p className="mt-1 text-[12px] text-muted">The first photo is the cover. {photos.length} of {MAX_PHOTOS}.</p>
            </div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-mist px-3 py-1.5 text-[12px] font-bold text-ink">
              <Icon name="camera" className="h-3.5 w-3.5" />
              {photos.length} of {MAX_PHOTOS}
            </span>
          </div>
          {photoError && (
            <p role="alert" className="mt-3 rounded-xl border border-red/30 bg-red-soft px-3.5 py-2.5 text-[13px] font-medium text-red">
              {photoError}
            </p>
          )}
          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
            {photos.map((src, i) => (
              <div key={`${src}-${i}`} className="relative overflow-hidden rounded-card border border-line bg-mist-2">
                <ListingPhoto src={src} alt={`Photo ${i + 1}`} className="aspect-[4/3] w-full object-cover" />
                {i === 0 && (
                  <span className="absolute left-2 top-2 rounded-full bg-ink/85 px-2 py-1 text-[10px] font-bold uppercase tracking-wide text-white">Cover</span>
                )}
                <div className="absolute inset-x-0 bottom-0 flex items-center justify-between gap-1 bg-gradient-to-t from-ink/75 to-transparent p-2">
                  <div className="flex gap-1">
                    <button type="button" onClick={() => movePhoto(i, -1)} disabled={i === 0} aria-label={`Move photo ${i + 1} left`} className="flex h-7 w-7 items-center justify-center rounded-full bg-paper/95 text-ink disabled:opacity-40">
                      <Icon name="chevronLeft" className="h-3.5 w-3.5" />
                    </button>
                    <button type="button" onClick={() => movePhoto(i, 1)} disabled={i === photos.length - 1} aria-label={`Move photo ${i + 1} right`} className="flex h-7 w-7 items-center justify-center rounded-full bg-paper/95 text-ink disabled:opacity-40">
                      <Icon name="chevronRight" className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <div className="flex gap-1">
                    {i !== 0 && (
                      <button type="button" onClick={() => setCover(i)} aria-label={`Set photo ${i + 1} as cover`} className="flex h-7 w-7 items-center justify-center rounded-full bg-paper/95 text-ink">
                        <Icon name="star" className="h-3.5 w-3.5" />
                      </button>
                    )}
                    <button type="button" onClick={() => setPhotos((p) => p.filter((_, idx) => idx !== i))} aria-label={`Remove photo ${i + 1}`} className="flex h-7 w-7 items-center justify-center rounded-full bg-paper/95 text-red">
                      <Icon name="trash" className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            ))}
            {photos.length < MAX_PHOTOS && (
              <button type="button" onClick={() => fileRef.current?.click()} disabled={uploading} className="flex aspect-[4/3] flex-col items-center justify-center gap-1.5 rounded-card border-2 border-dashed border-line bg-mist/40 text-center transition hover:border-ink hover:bg-mist disabled:opacity-60">
                {uploading ? (
                  <>
                    <span className="h-5 w-5 animate-spin rounded-full border-2 border-pink/30 border-t-pink" />
                    <span className="text-[12px] font-semibold text-ink-soft">Uploading…</span>
                  </>
                ) : (
                  <>
                    <Icon name="camera" className="h-6 w-6 text-muted" />
                    <span className="text-[13px] font-semibold text-ink">Add photos</span>
                  </>
                )}
              </button>
            )}
          </div>
          <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" multiple className="sr-only" onChange={(e) => addFiles(e.target.files)} aria-label="Add photos" />
        </div>

        <div className="mt-4 rounded-card bg-paper p-5 shadow-sm sm:p-7">
          <h2 className="font-display text-[18px] font-black text-ink">Soundtrack</h2>
          <p className="mt-1 text-[12px] text-muted">One optional track. Never autoplays.</p>
          <select
            className="input mt-3 max-w-md"
            value={musicTrackId}
            onChange={(e) => setMusicTrackId(e.target.value)}
            aria-label="Soundtrack"
          >
            <option value="">No soundtrack</option>
            {tracks.map((t) => (
              <option key={t.id} value={t.id}>{t.title} · {t.mood}</option>
            ))}
            {listing.music && !tracks.some((t) => t.id === listing.music.id) && (
              <option value={listing.music.id}>{listing.music.title}</option>
            )}
          </select>
        </div>

        <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={!!busy}
              onClick={() => statusAction("PATCH", { status: "archived" }, "Archive", "Listing archived. It's off the feed.", "Archive this listing? It disappears from the public feed and can be restored later.")}
              className="btn btn-secondary btn-sm"
            >
              Archive
            </button>
            <button
              type="button"
              disabled={!!busy}
              onClick={() => statusAction("DELETE", null, "Delete", "Listing deleted.", "Delete this listing? It will be removed from the public feed.")}
              className="btn btn-danger btn-sm"
            >
              Delete
            </button>
          </div>
          <div className="flex items-center gap-2">
            <Link href="/dashboard" className="btn btn-ghost">Cancel</Link>
            <button type="submit" disabled={!!busy} className="btn btn-primary">
              {busy === "save" ? "Saving…" : "Save changes"}
            </button>
          </div>
        </div>
      </form>
    </DashboardShell>
  );
}

export default function EditListingPage() {
  return (
    <RequireRole roles={["landlord", "agent", "admin"]}>
      <EditListingInner />
    </RequireRole>
  );
}
