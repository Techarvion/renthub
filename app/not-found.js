import Link from "next/link";

export default function NotFound() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-mist px-5 py-16">
      <div className="w-full max-w-xl rounded-[24px] border border-line bg-paper p-8 text-center shadow-sm sm:p-12">
        <p className="text-[11px] font-bold uppercase tracking-[.16em] text-pink">404</p>
        <h1 className="mt-3 font-display text-[38px] font-black leading-[0.98] tracking-[-0.04em] text-ink">
          This page has moved on.
        </h1>
        <p className="mx-auto mt-4 max-w-md text-[15px] leading-relaxed text-ink-soft">
          The listing or page you were looking for is no longer here. Browse current Sydney rentals or head back to your dashboard.
        </p>
        <div className="mt-7 flex flex-wrap justify-center gap-3">
          <Link href="/browse" className="btn btn-accent">Browse rentals</Link>
          <Link href="/" className="btn btn-secondary">Rent Hub home</Link>
        </div>
      </div>
    </main>
  );
}
