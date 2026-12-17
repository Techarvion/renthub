"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { DashboardShell, RequireRole } from "@/components/shell";
import { api, getData } from "@/components/client";
import { useToast, useConfirm } from "@/components/ui";
import { Icon } from "@/components/icons";
import { SuburbPicker } from "@/components/suburb-picker";

const TYPES = [
  ["house", "House"],
  ["unit", "Unit or apartment"],
  ["granny-flat", "Granny flat"],
  ["studio", "Studio"],
  ["room", "Room"],
  ["sharehouse", "Sharehouse"],
];
const BEDS = [
  ["B1", "1 bed"],
  ["B2", "2 bed"],
  ["B3", "3 bed"],
  ["B4+", "4+ bed"],
];
const BATHS = [
  ["", "Any / not sure"],
  ["1", "1 bathroom"],
  ["2", "2 bathrooms"],
  ["3", "3 bathrooms"],
  ["4", "4 bathrooms"],
  ["5", "5+ bathrooms"],
];
const PARKING = [
  ["carspot", "Car spot"],
  ["garage", "Garage"],
  ["on-street", "Street parking"],
  ["none", "No parking"],
];
const PETS = [
  ["no", "No pets"],
  ["yes", "Pet friendly"],
  ["must-have", "Need pet friendly"],
];
const CONTACT = [
  ["message", "Message me on Rent Hub (recommended)"],
  ["phone", "Phone call"],
  ["email", "Email"],
];
const STATUSES = [
  ["active", "Open — still looking"],
  ["fulfilled", "Fulfilled — found a place"],
  ["closed", "Closed"],
];

const EMPTY = {
  propertyType: "unit",
  beds: "B2",
  baths: "",
  parking: "carspot",
  petFriendly: "no",
  suburb: "",
  minRentPerWeek: "",
  maxRentPerWeek: "",
  moveInDate: "",
  occupants: "",
  contactPreference: "message",
  bio: "",
  status: "active",
  visibility: "public",
};

function wordCount(s) {
  return s.trim() ? s.trim().split(/\s+/).length : 0;
}

function TenantPostForm({ mode = "new", postId = null }) {
  const router = useRouter();
  const { toast } = useToast();
  const confirm = useConfirm();
  const editing = mode === "edit";
  const [form, setForm] = useState(EMPTY);
  const [loading, setLoading] = useState(editing);
  const [notFound, setNotFound] = useState(false);
  const [errors, setErrors] = useState({});
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const set = (k, v) => {
    setForm((f) => ({ ...f, [k]: v }));
    setErrors((e) => (e[k] ? { ...e, [k]: undefined } : e));
  };
  const wc = wordCount(form.bio);

  useEffect(() => {
    if (!editing || !postId) return;
    let alive = true;
    getData("/api/my/tenant-posts").then((r) => {
      if (!alive) return;
      const p = (r.data?.posts || []).find((x) => x.id === postId);
      if (!p) {
        setNotFound(true);
        setLoading(false);
        return;
      }
      setForm({
        propertyType: p.propertyType || "unit",
        beds: p.beds || "B2",
        baths: p.baths == null ? "" : String(p.baths),
        parking: p.parking || "carspot",
        petFriendly: p.petFriendly || "no",
        suburb: p.suburb || "",
        minRentPerWeek: p.minRentPerWeek ? String(Math.round(p.minRentPerWeek / 100)) : "",
        maxRentPerWeek: p.maxRentPerWeek ? String(Math.round(p.maxRentPerWeek / 100)) : "",
        moveInDate: p.moveInDate || "",
        occupants: p.occupants == null ? "" : String(p.occupants),
        contactPreference: p.contactPreference || "message",
        bio: p.bio || "",
        status: p.status || "active",
        visibility: p.visibility || "public",
      });
      setLoading(false);
    });
    return () => {
      alive = false;
    };
  }, [editing, postId]);

  function validate() {
    const e = {};
    if (!form.suburb.trim()) e.suburb = "Where are you looking?";
    const min = form.minRentPerWeek === "" ? null : Number(form.minRentPerWeek);
    const max = Number(form.maxRentPerWeek);
    if (!form.maxRentPerWeek) e.maxRentPerWeek = "Enter your maximum weekly rent.";
    else if (!Number.isFinite(max) || max < 50 || max > 10000)
      e.maxRentPerWeek = "Rent must be between $50 and $10,000 per week.";
    if (min !== null && (!Number.isFinite(min) || min < 50 || min > 10000)) e.minRentPerWeek = "Minimum rent must be between $50 and $10,000.";
    else if (min !== null && Number.isFinite(max) && min > max) e.minRentPerWeek = "Minimum can't be higher than the maximum.";
    if (form.occupants !== "") {
      const n = Number(form.occupants);
      if (!Number.isInteger(n) || n < 1 || n > 20) e.occupants = "Occupants must be between 1 and 20.";
    }
    if (wc === 0) e.bio = "Write a short description.";
    else if (wc > 40) e.bio = "Keep it to 40 words or fewer.";
    setErrors(e);
    return Object.keys(e).length === 0;
  }

  function payload() {
    return {
      propertyType: form.propertyType,
      beds: form.beds,
      baths: form.baths === "" ? null : Number(form.baths),
      parking: form.parking,
      petFriendly: form.petFriendly,
      suburb: form.suburb.trim(),
      minRentPerWeek: form.minRentPerWeek === "" ? null : Number(form.minRentPerWeek),
      maxRentPerWeek: Number(form.maxRentPerWeek),
      moveInDate: form.moveInDate || null,
      occupants: form.occupants === "" ? null : Number(form.occupants),
      contactPreference: form.contactPreference,
      bio: form.bio,
      ...(editing ? { status: form.status, visibility: form.visibility } : {}),
    };
  }

  async function submit(ev) {
    ev.preventDefault();
    if (!validate()) return;
    setBusy(true);
    setError("");
    const r = editing
      ? await api("PATCH", `/api/tenant-posts/${postId}`, payload())
      : await api("POST", "/api/tenant-posts", payload());
    setBusy(false);
    if (r.status === 200 || r.status === 201) {
      const post = r.json?.data?.post;
      toast(editing ? "Your tenant request was updated." : "Your tenant request is live. Verified landlords can now message you.", "success");
      router.push(editing ? "/dashboard" : post?.id ? `/enquiries?post=${encodeURIComponent(post.id)}` : "/enquiries");
    } else if (r.status === 401) {
      router.push("/login?next=%2Fdashboard%2Fposts%2Fnew");
    } else {
      setError(r.json?.error || "Could not save the request.");
    }
  }

  async function remove() {
    const ok = await confirm("Delete this request permanently? Landlords won't be able to see or message about it.", {
      title: "Delete request",
      confirmLabel: "Delete",
      cancelLabel: "Keep it",
    });
    if (!ok) return;
    setBusy("delete");
    const r = await api("DELETE", `/api/tenant-posts/${postId}`);
    setBusy("");
    if (r.status === 200) {
      toast("Request deleted.", "success");
      router.push("/dashboard");
    } else {
      toast(r.json?.error || "Could not delete the request.", "error");
    }
  }

  if (loading) {
    return (
      <DashboardShell title="Edit tenant request">
        <div className="skeleton h-8 w-64 rounded-lg" />
        <div className="skeleton mt-4 h-96 rounded-card" />
      </DashboardShell>
    );
  }
  if (notFound) {
    return (
      <DashboardShell title="Edit tenant request">
        <div className="rounded-card bg-paper p-6 shadow-sm">
          <p className="font-display text-[18px] font-black text-ink">Request not found</p>
          <p className="mt-1 text-[13px] text-ink-soft">It may have been deleted. Go back to your dashboard to see your requests.</p>
          <Link href="/dashboard" className="btn btn-primary btn-sm mt-4">Back to dashboard</Link>
        </div>
      </DashboardShell>
    );
  }

  return (
    <DashboardShell
      title={editing ? "Edit tenant request" : "Post what I need"}
      subtitle="Up to 40 words. Verified landlords can find it and message you; it drops off after two weeks."
      actions={
        <Link href="/dashboard" className="btn btn-ghost btn-sm">
          Cancel
        </Link>
      }
    >
      <form onSubmit={submit} className="max-w-2xl rounded-card bg-paper p-5 shadow-sm sm:p-7" noValidate>
        {error && (
          <p role="alert" className="mb-4 rounded-xl border border-red/30 bg-red-soft px-3.5 py-2.5 text-[13px] font-medium text-red">
            {error}
          </p>
        )}

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="post-type" className="label">Property type</label>
            <select id="post-type" className="input" value={form.propertyType} onChange={(e) => set("propertyType", e.target.value)}>
              {TYPES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor="post-beds" className="label">Bedrooms</label>
            <select id="post-beds" className="input" value={form.beds} onChange={(e) => set("beds", e.target.value)}>
              {BEDS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor="post-baths" className="label">Bathrooms</label>
            <select id="post-baths" className="input" value={form.baths} onChange={(e) => set("baths", e.target.value)}>
              {BATHS.map(([v, l]) => <option key={v || "any"} value={v}>{l}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor="post-parking" className="label">Parking</label>
            <select id="post-parking" className="input" value={form.parking} onChange={(e) => set("parking", e.target.value)}>
              {PARKING.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor="post-pets" className="label">Pets</label>
            <select id="post-pets" className="input" value={form.petFriendly} onChange={(e) => set("petFriendly", e.target.value)}>
              {PETS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor="post-suburb" className="label">Target suburb</label>
            <SuburbPicker
              id="post-suburb"
              value={form.suburb}
              onChange={(v) => set("suburb", v)}
              invalid={!!errors.suburb}
              placeholder="Choose a suburb"
              hint="Pick from the list — landlords within 10 km are alerted."
            />
            {errors.suburb && <span className="field-error" role="alert">{errors.suburb}</span>}
          </div>
          <div>
            <label htmlFor="post-min-rent" className="label">Budget minimum ($/wk) <span className="font-normal text-muted">(optional)</span></label>
            <input
              id="post-min-rent"
              type="number"
              min="50"
              max="10000"
              className={`input ${errors.minRentPerWeek ? "input-error" : ""}`}
              value={form.minRentPerWeek}
              onChange={(e) => set("minRentPerWeek", e.target.value)}
              placeholder="e.g. 450"
              aria-invalid={!!errors.minRentPerWeek || undefined}
            />
            {errors.minRentPerWeek && <span className="field-error" role="alert">{errors.minRentPerWeek}</span>}
          </div>
          <div>
            <label htmlFor="post-rent" className="label">Budget maximum ($/wk)</label>
            <input
              id="post-rent"
              type="number"
              min="50"
              max="10000"
              className={`input ${errors.maxRentPerWeek ? "input-error" : ""}`}
              value={form.maxRentPerWeek}
              onChange={(e) => set("maxRentPerWeek", e.target.value)}
              placeholder="650"
              aria-invalid={!!errors.maxRentPerWeek || undefined}
            />
            {errors.maxRentPerWeek && <span className="field-error" role="alert">{errors.maxRentPerWeek}</span>}
          </div>
          <div>
            <label htmlFor="post-move" className="label">Move-in date <span className="font-normal text-muted">(optional)</span></label>
            <input
              id="post-move"
              type="date"
              className="input"
              value={form.moveInDate}
              onChange={(e) => set("moveInDate", e.target.value)}
            />
            <p className="hint mt-1">Leave blank if you&apos;re flexible.</p>
          </div>
          <div>
            <label htmlFor="post-occupants" className="label">Number of occupants <span className="font-normal text-muted">(optional)</span></label>
            <input
              id="post-occupants"
              type="number"
              min="1"
              max="20"
              className={`input ${errors.occupants ? "input-error" : ""}`}
              value={form.occupants}
              onChange={(e) => set("occupants", e.target.value)}
              placeholder="e.g. 2"
              aria-invalid={!!errors.occupants || undefined}
            />
            {errors.occupants && <span className="field-error" role="alert">{errors.occupants}</span>}
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="post-contact" className="label">Preferred contact</label>
            <select id="post-contact" className="input" value={form.contactPreference} onChange={(e) => set("contactPreference", e.target.value)}>
              {CONTACT.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          </div>
          {editing && (
            <>
              <div>
                <label htmlFor="post-status" className="label">Status</label>
                <select id="post-status" className="input" value={form.status} onChange={(e) => set("status", e.target.value)}>
                  {STATUSES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                </select>
              </div>
              <div>
                <label htmlFor="post-visibility" className="label">Visibility</label>
                <select id="post-visibility" className="input" value={form.visibility} onChange={(e) => set("visibility", e.target.value)}>
                  <option value="public">Public — visible to landlords</option>
                  <option value="hidden">Hidden — only me</option>
                </select>
              </div>
            </>
          )}
        </div>

        <div className="mt-4">
          <label htmlFor="post-bio" className="label">Short description</label>
          <textarea
            id="post-bio"
            className={`input min-h-28 ${errors.bio ? "input-error" : ""}`}
            maxLength={320}
            value={form.bio}
            onChange={(e) => set("bio", e.target.value)}
            placeholder="Quiet working couple looking for a 2-bed unit near the train, no pets."
            aria-invalid={!!errors.bio || undefined}
          />
          <div className="mt-1 flex items-center justify-between">
            {errors.bio ? <span className="field-error !mt-0" role="alert">{errors.bio}</span> : <span className="hint">Keep it plain: who you are, what you need.</span>}
            <span className={`text-[12px] font-semibold ${wc > 40 ? "text-red" : "text-muted"}`}>{wc}/40 words</span>
          </div>
        </div>

        <div className="mt-5 flex flex-wrap items-center gap-3">
          <button type="submit" disabled={busy || wc > 40} className="btn btn-accent">
            {busy ? "Saving…" : editing ? "Save changes" : "Publish request for free"}
          </button>
          <p className="text-[12px] text-muted">
            Only KYC-verified landlords can message you. <Link href="/dashboard" className="link">Back to dashboard</Link>
          </p>
          {editing && (
            <button
              type="button"
              onClick={remove}
              disabled={busy === "delete"}
              className="ml-auto inline-flex items-center gap-1.5 text-[12.5px] font-bold text-red hover:underline disabled:opacity-50"
            >
              <Icon name="trash" className="h-3.5 w-3.5" />
              {busy === "delete" ? "Deleting…" : "Delete request"}
            </button>
          )}
        </div>
      </form>
    </DashboardShell>
  );
}

export function NewTenantPost() {
  return (
    <RequireRole roles={["tenant"]}>
      <TenantPostForm mode="new" />
    </RequireRole>
  );
}

export function EditTenantPost({ postId }) {
  return (
    <RequireRole roles={["tenant"]}>
      <TenantPostForm mode="edit" postId={postId} />
    </RequireRole>
  );
}
