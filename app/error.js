"use client";

import { useEffect } from "react";

export default function ErrorPage({ error, reset }) {
  useEffect(() => {
    // Keep the diagnostic in the browser console; do not render internals.
    console.error("Rent Hub page error", error?.digest || error?.message);
  }, [error]);

  return (
    <main className="flex min-h-screen items-center justify-center bg-mist px-5 py-16">
      <div className="w-full max-w-xl rounded-[24px] border border-line bg-paper p-8 text-center shadow-sm sm:p-12">
        <p className="text-[11px] font-bold uppercase tracking-[.16em] text-pink">Something went wrong</p>
        <h1 className="mt-3 font-display text-[36px] font-black leading-[0.98] tracking-[-0.04em] text-ink">
          We hit a snag.
        </h1>
        <p className="mx-auto mt-4 max-w-md text-[15px] leading-relaxed text-ink-soft">
          Nothing was lost. Try the page again, or return home and keep browsing.
        </p>
        <div className="mt-7 flex flex-wrap justify-center gap-3">
          <button type="button" onClick={() => reset()} className="btn btn-accent">Try again</button>
          <a href="/" className="btn btn-secondary">Rent Hub home</a>
        </div>
      </div>
    </main>
  );
}
