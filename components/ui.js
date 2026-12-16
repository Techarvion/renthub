"use client";

// Light, restrained UI primitives: toasts, confirm dialog, offline banner.
import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";

/* ------------------------------- Toasts -------------------------------- */
const ToastCtx = createContext(null);

export function useToast() {
  const ctx = useContext(ToastCtx);
  if (!ctx) throw new Error("useToast must be used inside <UIProvider>");
  return ctx;
}

function ToastHost({ items, dismiss }) {
  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed inset-x-0 top-4 z-[130] flex flex-col items-center gap-2 px-4"
    >
      {items.map((t) => (
        <div
          key={t.id}
          className={`pointer-events-auto flex w-full max-w-sm items-start gap-3 rounded-2xl border bg-paper p-3.5 text-sm text-ink shadow-md animate-fade-up ${
            t.kind === "error"
              ? "border-red/30"
              : t.kind === "success"
                ? "border-green/30"
                : "border-line"
          }`}
          role={t.kind === "error" ? "alert" : "status"}
        >
          <span
            className={`mt-[1px] flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-bold ${
              t.kind === "success"
                ? "bg-green-soft text-green"
                : t.kind === "error"
                  ? "bg-red-soft text-red"
                  : "bg-pink-soft text-pink-deep"
            }`}
            aria-hidden="true"
          >
            {t.kind === "success" ? "✓" : t.kind === "error" ? "!" : "i"}
          </span>
          <div className="min-w-0 flex-1 leading-snug">{t.message}</div>
          <button
            aria-label="Dismiss"
            onClick={() => dismiss(t.id)}
            className="-mr-1 shrink-0 rounded-full px-1.5 text-muted transition hover:text-ink"
          >
            <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M18 6 6 18M6 6l12 12" /></svg>
          </button>
        </div>
      ))}
    </div>
  );
}

/* ----------------------------- Confirm dialog --------------------------- */
const ConfirmCtx = createContext(null);
export function useConfirm() {
  const ctx = useContext(ConfirmCtx);
  if (!ctx) throw new Error("useConfirm must be used inside <UIProvider>");
  return ctx;
}

function ConfirmHost({ state, respond }) {
  const cancelRef = useRef(null);
  useEffect(() => {
    if (state) cancelRef.current?.focus();
    const onKey = (e) => {
      if (e.key === "Escape") respond(false);
    };
    if (state) window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [state, respond]);
  if (!state) return null;
  return (
    <div className="fixed inset-0 z-[120] flex items-end justify-center p-4 sm:items-center">
      <div className="absolute inset-0 bg-ink/35 animate-fade-in" onClick={() => respond(false)} />
      <div role="dialog" aria-modal="true" aria-labelledby="confirm-title" className="sheet relative w-full max-w-sm p-6 animate-sheet-up">
        {state.title && (
          <h2 id="confirm-title" className="font-display text-xl font-black tracking-tight text-ink">
            {state.title}
          </h2>
        )}
        <p className="mt-2 text-sm leading-relaxed text-ink-soft">{state.message}</p>
        <div className="mt-6 flex justify-end gap-2">
          <button ref={cancelRef} className="btn btn-ghost" onClick={() => respond(false)}>
            {state.cancelLabel || "Cancel"}
          </button>
          <button className="btn btn-primary" onClick={() => respond(true)}>
            {state.confirmLabel || "Confirm"}
          </button>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------ Offline banner -------------------------- */
export function OfflineBanner() {
  const [offline, setOffline] = useState(false);
  useEffect(() => {
    const on = () => setOffline(false);
    const off = () => setOffline(true);
    setOffline(!navigator.onLine);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    return () => {
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
    };
  }, []);
  if (!offline) return null;
  return (
    <div className="fixed inset-x-0 top-0 z-[140] bg-ink px-4 py-1.5 text-center text-xs font-semibold text-white">
      You&apos;re offline. We&apos;ll reconnect when you are.
    </div>
  );
}

/* --------------------------------- Provider ----------------------------- */
let toastSeq = 0;

export function UIProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const [confirmState, setConfirmState] = useState(null);
  const confirmResolve = useRef(null);

  const dismiss = useCallback((id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const toast = useCallback(
    (message, kind = "info", opts = {}) => {
      const id = ++toastSeq;
      setToasts((prev) => [...prev.slice(-4), { id, message, kind, icon: opts.icon }]);
      window.setTimeout(() => dismiss(id), opts.duration || 4200);
    },
    [dismiss]
  );

  const confirm = useCallback((message, opts = {}) => {
    return new Promise((resolve) => {
      confirmResolve.current = resolve;
      setConfirmState({ message, ...opts });
    });
  }, []);

  const respond = useCallback((ok) => {
    setConfirmState(null);
    if (confirmResolve.current) confirmResolve.current(ok);
    confirmResolve.current = null;
  }, []);

  return (
    <ConfirmCtx.Provider value={confirm}>
      <ToastCtx.Provider value={{ toast, dismiss }}>
        {children}
        <ToastHost items={toasts} dismiss={dismiss} />
        <ConfirmHost state={confirmState} respond={respond} />
        <OfflineBanner />
      </ToastCtx.Provider>
    </ConfirmCtx.Provider>
  );
}
