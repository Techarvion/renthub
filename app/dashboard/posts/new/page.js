"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { DashboardShell, RequireRole } from "@/components/shell";
import { api } from "@/components/client";
import { useToast } from "@/components/ui";
import { Icon } from "@/components/icons";

const BEDS = [
  ["B1", "1 bed"],
  ["B2", "2 bed"],
  ["B3", "3 bed"],
  ["B4+", "4+ bed"],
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

function wordCount(s) {
  return s.trim() ? s.trim().split(/\s+/).length : 0;
}

function NewPostInner() {
  const router = useRouter();
  const { toast } = useToast();
  const [form, setForm] = useState({
    propertyType: "unit",
    beds: "B2",
    parking: "carspot",
    petFriendly: "no",
    suburb: "",
    maxRentPerWeek: "",
    bio: "",
  });
  const [results, setResults] = useState([]);
  const [errors, setErrors] = useState({});
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const set = (k, v) => {
    setForm((f) => ({ ...f, [k]: v }));
    setErrors((e) => (e[k] ? { ...e, [k]: undefined } : e));
  };
  const wc = wordCount(form.bio);

  async function onSuburb(v) {
    set("suburb", v);
    if (v.trim().length < 2) {
      setResults([]);
      return;
    }
    const r = await api("GET", `/api/suburbs?q=${encodeURIComponent(v.trim())}`);
    setResults(r.json?.data?.suburbs || []);
  }

  function validate() {
    const e = {};
    if (!form.suburb.trim()) e.suburb = "Where are you looking?";
    const rent = Number(form.maxRentPerWeek);
    if (!form.maxRentPerWeek) e.maxRentPerWeek = "Enter your maximum weekly rent.";
    else if (!Number.isFinite(rent) || rent < 50 || rent > 20000)
      e.maxRentPerWeek = "Rent must be between $50 and $20,000 per week.";
    if (wc === 0) e.bio = "Write a short description.";
    else if (wc > 40) e.bio = "Keep it to 40 words or fewer.";
    setErrors(e);
    return Object.keys(e).length === 0;
  }

  async function submit(ev) {
    ev.preventDefault();
    if (!validate()) return;
    setBusy(true);
    setError("");
    const r = await api("POST", "/api/tenant-posts", {
      ...form,
      maxRentPerWeek: Number(form.maxRentPerWeek),
    });
    setBusy(false);
    if (r.status === 201) {
      toast("Your tenant notice is live. Landlords and agents can now find you.", "success");
      router.push("/dashboard");
    } else if (r.status === 401) {
      router.push("/login");
    } else {
      setError(r.json?.error || "Could not publish the request.");
    }
  }

  return (
    <DashboardShell
      title="Post what you need"
      subtitle="Up to 40 words. Verified landlords can find it, and it drops off after two weeks."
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
              <option value="house">House</option>
              <option value="unit">Unit or apartment</option>
              <option value="granny-flat">Granny flat</option>
              <option value="studio">Studio</option>
              <option value="room">Room</option>
              <option value="sharehouse">Sharehouse</option>
            </select>
          </div>
          <div>
            <label htmlFor="post-beds" className="label">Bedrooms</label>
            <select id="post-beds" className="input" value={form.beds} onChange={(e) => set("beds", e.target.value)}>
              {BEDS.map(([v, l]) => (
                <option key={v} value={v}>{l}</option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="post-parking" className="label">Parking</label>
            <select id="post-parking" className="input" value={form.parking} onChange={(e) => set("parking", e.target.value)}>
              {PARKING.map(([v, l]) => (
                <option key={v} value={v}>{l}</option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="post-pets" className="label">Pets</label>
            <select id="post-pets" className="input" value={form.petFriendly} onChange={(e) => set("petFriendly", e.target.value)}>
              {PETS.map(([v, l]) => (
                <option key={v} value={v}>{l}</option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="post-suburb" className="label">Target suburb</label>
            <div className="relative">
              <input
                id="post-suburb"
                className={`input ${errors.suburb ? "input-error" : ""}`}
                value={form.suburb}
                onChange={(e) => onSuburb(e.target.value)}
                placeholder="e.g. Chatswood"
                autoComplete="off"
                aria-invalid={!!errors.suburb || undefined}
              />
              {results.length > 0 && (
                <ul role="listbox" className="absolute z-30 mt-1 max-h-56 w-full overflow-auto rounded-input border border-line bg-paper shadow-md">
                  {results.map((s) => (
                    <li key={`${s.name}-${s.postcode}`} role="option" aria-selected={false}>
                      <button
                        type="button"
                        onMouseDown={() => {
                          set("suburb", s.name);
                          setResults([]);
                        }}
                        className="flex w-full items-center justify-between px-3.5 py-2.5 text-left text-sm hover:bg-mist"
                      >
                        <span className="font-medium text-ink">{s.name}</span>
                        <span className="text-xs text-muted">{s.postcode}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            {errors.suburb && <span className="field-error" role="alert">{errors.suburb}</span>}
          </div>
          <div>
            <label htmlFor="post-rent" className="label">Max rent per week ($)</label>
            <input
              id="post-rent"
              type="number"
              min="50"
              max="20000"
              className={`input ${errors.maxRentPerWeek ? "input-error" : ""}`}
              value={form.maxRentPerWeek}
              onChange={(e) => set("maxRentPerWeek", e.target.value)}
              placeholder="650"
              aria-invalid={!!errors.maxRentPerWeek || undefined}
            />
            {errors.maxRentPerWeek && <span className="field-error" role="alert">{errors.maxRentPerWeek}</span>}
          </div>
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
            {busy ? "Publishing…" : "Publish request for free"}
          </button>
          <p className="text-[12px] text-muted">
            Only verified owners can message you. <Link href="/dashboard" className="link">Back to dashboard</Link>
          </p>
        </div>
      </form>
    </DashboardShell>
  );
}

export default function NewPostPage() {
  return (
    <RequireRole roles={["tenant", "landlord", "agent"]}>
      <NewPostInner />
    </RequireRole>
  );
}
