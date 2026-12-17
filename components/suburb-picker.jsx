"use client";

import { useEffect, useMemo, useRef, useState } from "react";

let cachedSuburbs = null;

async function fetchAllSuburbs() {
  if (cachedSuburbs) return cachedSuburbs;
  try {
    const res = await fetch("/api/suburbs?all=1&limit=500");
    const json = await res.json();
    cachedSuburbs = Array.isArray(json?.data?.suburbs) ? json.data.suburbs : [];
  } catch {
    cachedSuburbs = [];
  }
  return cachedSuburbs;
}

/**
 * Sydney suburb picker: the full list opens on focus (no typing needed) and
 * filters as you type. Used by the listing wizard, edit form and tenant request
 * form so every suburb field behaves the same way.
 */
export function SuburbPicker({
  id = "suburb",
  value,
  onChange,
  invalid = false,
  placeholder = "Choose a suburb",
  hint = "Start typing or pick from the full Sydney list.",
}) {
  const [all, setAll] = useState(cachedSuburbs || []);
  const [open, setOpen] = useState(false);
  const wrapRef = useRef(null);

  useEffect(() => {
    let alive = true;
    fetchAllSuburbs().then((list) => {
      if (alive) setAll(list);
    });
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    function onDocPointer(e) {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) setOpen(false);
    }
    document.addEventListener("mousedown", onDocPointer);
    return () => document.removeEventListener("mousedown", onDocPointer);
  }, []);

  const q = String(value || "").trim().toLowerCase();
  const options = useMemo(() => {
    const list = q
      ? all.filter((s) => s.name.toLowerCase().includes(q) || s.postcode.startsWith(q))
      : all;
    return list.slice(0, 300);
  }, [all, q]);

  return (
    <div ref={wrapRef} className="relative">
      <input
        id={id}
        className={`input ${invalid ? "input-error" : ""}`}
        value={value}
        onChange={(e) => {
          onChange(e.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        placeholder={placeholder}
        autoComplete="off"
        role="combobox"
        aria-expanded={open}
        aria-controls={`${id}-listbox`}
        aria-autocomplete="list"
        aria-invalid={invalid || undefined}
      />
      {open && (
        <ul
          id={`${id}-listbox`}
          role="listbox"
          className="absolute z-40 mt-1 max-h-64 w-full overflow-auto rounded-input border border-line bg-paper shadow-md"
        >
          {all.length === 0 ? (
            <li className="px-3.5 py-2.5 text-sm text-muted">Loading suburbs…</li>
          ) : options.length === 0 ? (
            <li className="px-3.5 py-2.5 text-sm text-muted">
              No matching Sydney suburb — pick one from the list.
            </li>
          ) : (
            options.map((s) => (
              <li key={`${s.name}-${s.postcode}`} role="option" aria-selected={s.name.toLowerCase() === q}>
                <button
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    onChange(s.name);
                    setOpen(false);
                  }}
                  className={`flex w-full items-center justify-between gap-2 px-3.5 py-2.5 text-left text-sm hover:bg-mist ${
                    s.name.toLowerCase() === q ? "bg-mist font-semibold text-ink" : "text-ink"
                  }`}
                >
                  <span className="font-medium">{s.name}</span>
                  <span className="text-xs text-muted">{s.postcode}</span>
                </button>
              </li>
            ))
          )}
        </ul>
      )}
      {hint ? <p className="hint mt-1">{hint}</p> : null}
    </div>
  );
}
