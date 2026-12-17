"use client";

import { createContext, useContext, useEffect, useState, useCallback } from "react";

export async function api(method, path, body) {
  const headers = {};
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (typeof document !== "undefined" && !["GET", "HEAD", "OPTIONS"].includes(String(method).toUpperCase())) {
    const csrf = document.cookie.match(/(?:^|; )rh_csrf=([^;]+)/)?.[1];
    if (csrf) headers["X-CSRF-Token"] = decodeURIComponent(csrf);
  }
  let res;
  try {
    // Web sessions are HttpOnly cookies, set by the login response. Credentials
    // are explicit so this still works if the web app is served cross-origin.
    res = await fetch(path, {
      method,
      headers,
      credentials: "include",
      body: body !== undefined ? JSON.stringify(body) : undefined,
      cache: "no-store",
    });
  } catch {
    return { status: 0, json: { ok: false, error: "Network unavailable" } };
  }
  let json = null;
  try {
    json = await res.json();
  } catch {
    json = null;
  }
  return { status: res.status, json };
}

// GET helper that never throws: pages render loading/empty/error states from
// this shape even when an endpoint is not deployed yet.
export async function getData(path) {
  const r = await api("GET", path);
  const data = r.json?.data ?? null;
  const ok = r.status >= 200 && r.status < 300 && r.json?.ok !== false;
  return { ok, status: r.status, data, error: r.json?.error || (ok ? null : "Could not load"), json: r.json };
}

// Login/register redirect target: only same-site relative paths are allowed
// (never an absolute URL or protocol-relative "//evil.example").
export function safeNextPath(raw, fallback = "/dashboard") {
  const s = String(raw || "").trim();
  if (!s || !s.startsWith("/") || s.startsWith("//") || s.includes("://") || s.includes("\\")) return fallback;
  return s.slice(0, 300);
}

/* ----------------------------- formatting ------------------------------ */
// Rent is stored in cents per week; the product shows whole dollars.
export const money = (cents) => `$${Math.round((Number(cents) || 0) / 100).toLocaleString("en-AU")}`;
export const rent = (cents) => money(cents);
export const priceParts = (cents) => ({ amount: money(cents), suffix: "/wk" });

export const timeAgo = (ts) => {
  if (!ts) return "";
  const s = Math.floor((Date.now() - ts) / 1000);
  if (s < 60) return "just now";
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  const d = Math.floor(h / 24);
  if (d < 30) return `${d}d ago`;
  return new Date(ts).toLocaleDateString("en-AU", { day: "numeric", month: "short" });
};

export const daysLeft = (expiresAt) => Math.max(0, Math.ceil((expiresAt - Date.now()) / 86400000));

export const fmtDate = (ts, opts) =>
  new Date(ts).toLocaleDateString("en-AU", { weekday: "short", day: "numeric", month: "short", ...opts });

export const fmtDateTime = (ts) =>
  new Date(ts).toLocaleString("en-AU", {
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  });

/* ------------------------------ listing utils --------------------------- */
export const FALLBACK_PHOTOS = [
  "/photos-real/syd-living-bright.jpg",
  "/photos-real/syd-house-modern.jpg",
  "/photos-real/syd-apartment-city.jpg",
  "/photos-real/syd-kitchen-white.jpg",
  "/photos-real/syd-bedroom-light.jpg",
  "/photos-real/syd-house-white.jpg",
  "/photos-real/syd-living-cosy.jpg",
  "/photos-real/syd-bathroom-clean.jpg",
  "/photos-real/syd-apartment-tower.jpg",
];

export function fallbackPhoto(seed = "") {
  const n = String(seed)
    .split("")
    .reduce((a, c) => a + c.charCodeAt(0), 0);
  return FALLBACK_PHOTOS[n % FALLBACK_PHOTOS.length];
}

export function listingPhotos(l) {
  const photos = Array.isArray(l?.photos) ? l.photos.filter(Boolean) : [];
  if (photos.length) return photos.slice(0, 6);
  return [l?.photo || fallbackPhoto(l?.id || "")];
}

export function firstPhoto(l) {
  return listingPhotos(l)[0];
}

export function photoCount(l) {
  const n = Number(l?.photoCount);
  if (Number.isFinite(n) && n > 0) return Math.min(n, 6);
  return Math.min(listingPhotos(l).length, 6);
}

export const propertyTypeLabel = (t) =>
  ({ studio: "Studio", unit: "Unit or apartment", house: "House", "granny-flat": "Granny flat", room: "Room", sharehouse: "Sharehouse" })[t] || "Home";

export const parkingLabel = (p) =>
  ({ garage: "Garage", carspot: "Car spot", "on-street": "Street parking", none: "No parking" })[p] || p;

export const fullName = (u) => [u?.firstName, u?.lastName].filter(Boolean).join(" ").trim();

/* -------------------------------- auth --------------------------------- */
const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    // Logged-out visitors have neither cookie. rh_session is HttpOnly and
    // rh_csrf is the readable companion set/cleared with it, so when that is
    // absent there is no session to check — skip /api/auth/me instead of
    // logging a 401 in the console on every public page.
    const hasSessionHint = typeof document !== "undefined" && /(?:^|; )rh_csrf=/.test(document.cookie);
    if (typeof document !== "undefined" && !hasSessionHint) {
      setUser(null);
      setLoading(false);
      return;
    }
    const { status, json } = await api("GET", "/api/auth/me");
    setUser(status === 200 ? json?.data?.user || null : null);
    setLoading(false);
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const login = async (email, password) => {
    const r = await api("POST", "/api/auth/login", { email, password });
    if (r.status === 200) {
      // The server also sets an HttpOnly cookie; the token is not stored in JS.
      setUser(r.json.data.user);
      return { ok: true, user: r.json.data.user };
    }
    return { ok: false, error: r.json?.error || "Login failed" };
  };

  const register = async (payload) => {
    const r = await api("POST", "/api/auth/register", payload);
    if (r.status === 201) {
      setUser(r.json.data.user);
      return { ok: true, user: r.json.data.user };
    }
    return { ok: false, error: r.json?.error || "Registration failed" };
  };

  const logout = () => {
    // Revoke this session server-side, then clear the browser copy.
    api("POST", "/api/auth/logout").catch(() => {});
    setUser(null);
    window.location.href = "/";
  };

  return (
    <AuthContext.Provider value={{ user, loading, login, register, logout, refresh }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
