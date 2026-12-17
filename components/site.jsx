"use client";

import Link from "next/link";
import Image from "next/image";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { useAuth, fullName } from "@/components/client";
import { Brand, BrandImage } from "@/components/brand";
import { Icon } from "@/components/icons";

// "Post what I need" is the tenant-request action (PRD 1.1/5.1/FR-04): logged
// out → sign up as a tenant then land on the form; a signed-in tenant → form;
// landlords/agents/admins don't see it (a tenant request belongs to tenants).
export function postNeedHref(user, loading = false) {
  if (loading) return null;
  if (!user) return "/register?role=tenant&next=%2Fdashboard%2Fposts%2Fnew";
  if (user.role === "tenant") return "/dashboard/posts/new";
  return null;
}

export function listPropertyHref(user) {
  if (user && ["landlord", "agent", "admin"].includes(user.role)) return "/dashboard/listings/new";
  return "/register?role=landlord";
}

export function SiteHeader() {
  const { user, loading } = useAuth();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const nav = [
    { href: "/browse", label: "Find a Rental" },
    { href: listPropertyHref(user), label: "List a Property" },
    { href: "/enquiries", label: "Tenant requests" },
    { href: "/#how", label: "How it works" },
    { href: "/discover", label: "Discover", icon: "heart" },
    { href: "/#pricing", label: "Pricing" },
    { href: "/#synced", label: "Facebook group" },
  ];
  const needHref = postNeedHref(user, loading);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  return (
    <header
      className={`sticky top-0 z-50 border-b bg-paper/95 backdrop-blur transition-colors ${
        scrolled ? "border-line" : "border-transparent"
      }`}
    >
      <div className="container-x flex h-[68px] items-center justify-between gap-6">
        <Link href="/" aria-label="Rent Hub home" className="shrink-0">
          <Brand />
        </Link>

        <nav aria-label="Main" className="hidden items-center gap-1 xl:flex">
          {nav.map((n) => (
            <Link
              key={n.label}
              href={n.href}
              className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-[14px] font-semibold transition hover:bg-mist ${
                n.href === "/discover" ? "text-ink" : "text-ink-soft"
              }`}
            >
              {n.icon && <Icon name={n.icon} className="h-4 w-4 fill-current text-pink" />}
              {n.label}
            </Link>
          ))}
        </nav>

        <div className="flex items-center gap-2">
          {!loading && user ? (
            <>
              <span className="hidden text-sm font-semibold text-ink-soft sm:block">
                {fullName(user) || user.email}
              </span>
              <Link href={user.role === "admin" ? "/secure-hq" : "/dashboard"} className="btn btn-secondary btn-sm hidden sm:inline-flex">
                Dashboard
              </Link>
            </>
          ) : (
            <Link href="/login" className="hidden rounded-full px-4 py-2 text-[14px] font-semibold text-ink-soft transition hover:bg-mist hover:text-ink sm:inline-flex">
              Log in
            </Link>
          )}
          {needHref && (
            <Link href={needHref} className="btn btn-secondary btn-sm hidden sm:inline-flex">
              Post what I need
            </Link>
          )}
          <Link href={listPropertyHref(user)} className="btn btn-primary btn-sm px-4 sm:h-11 sm:px-5">
            List a Property
          </Link>
          <button
            type="button"
            className="flex h-11 w-11 items-center justify-center rounded-full text-ink transition hover:bg-mist xl:hidden"
            aria-label={open ? "Close menu" : "Open menu"}
            aria-expanded={open}
            onClick={() => setOpen((v) => !v)}
          >
            <Icon name={open ? "x" : "menu"} className="h-5 w-5" />
          </button>
        </div>
      </div>

      {open && (
        <div className="border-t border-line bg-paper xl:hidden">
          <nav aria-label="Mobile" className="container-x flex flex-col py-3">
            {nav.map((n) => (
              <Link key={n.label} href={n.href} className="flex items-center gap-2 rounded-xl px-3 py-3 text-[15px] font-semibold text-ink">
                {n.icon && <Icon name={n.icon} className="h-4 w-4 fill-current text-pink" />}
                {n.label}
              </Link>
            ))}
            <div className="my-2 h-px bg-line" />
            {user ? (
              <Link href={user.role === "admin" ? "/secure-hq" : "/dashboard"} className="rounded-xl px-3 py-3 text-[15px] font-semibold text-ink">
                Dashboard
              </Link>
            ) : (
              <Link href="/login" className="rounded-xl px-3 py-3 text-[15px] font-semibold text-ink">
                Log in
              </Link>
            )}
            {needHref ? (
              <Link href={needHref} className="mt-2 mb-1 rounded-full bg-ink px-4 py-3 text-center text-[15px] font-bold text-white">
                Post what I need
              </Link>
            ) : null}
            {!user ? (
              <Link href="/register" className="mb-1 mt-2 rounded-full border border-line px-4 py-3 text-center text-[15px] font-bold text-ink">
                Create a free account
              </Link>
            ) : null}
          </nav>
        </div>
      )}
    </header>
  );
}

export function SiteFooter() {
  return (
    <footer className="border-t border-line bg-paper">
      <div className="container-x grid gap-10 py-14 sm:grid-cols-2 lg:grid-cols-[1.6fr_1fr_1fr_1fr]">
        <div>
          <Brand />
          <p className="mt-5 max-w-xs text-sm leading-relaxed text-ink-soft">
            Rent direct from Sydney owners and agents. No agency fees, no middlemen, plain-English listings.
          </p>
          <p className="mt-4 text-[13px] text-muted">Sydney, NSW · Australia</p>
        </div>
        <FooterCol
          title="Rent"
          links={[
            ["Find a rental", "/browse"],
            ["Tenant requests", "/enquiries"],
            ["Post what I need", "/register?role=tenant&next=%2Fdashboard%2Fposts%2Fnew"],
            ["Saved homes", "/dashboard"],
            ["Inspections", "/dashboard/inspections"],
            ["Messages", "/dashboard/messages"],
          ]}
        />
        <FooterCol
          title="List"
          links={[
            ["List a Property", "/register?role=landlord"],
            ["For agents", "/register?role=agent"],
            ["Pricing", "/#pricing"],
            ["How it works", "/#how"],
          ]}
        />
        <FooterCol
          title="About"
          links={[
            ["Facebook group", "/#synced"],
            ["Advertise", "/advertise"],
            ["Launch kit", "/promote"],
            ["Safety and scams", "/#safety"],
            ["Log in", "/login"],
            ["Create account", "/register"],
          ]}
        />
      </div>
      <div className="border-t border-line">
        <div className="container-x flex flex-col gap-3 py-6 text-[13px] text-muted sm:flex-row sm:items-center sm:justify-between">
          <p>© 2026 Landlords &amp; Tenants Direct. Rent Hub is a trading name.</p>
          <p className="flex gap-5">
            <Link href="/privacy" className="transition hover:text-pink">Privacy</Link>
            <Link href="/terms" className="transition hover:text-pink">Terms</Link>
            <span>Fair Trading compliance</span>
          </p>
        </div>
      </div>
    </footer>
  );
}

function FooterCol({ title, links }) {
  return (
    <div>
      <p className="text-[13px] font-bold uppercase tracking-[.12em] text-ink">{title}</p>
      <ul className="mt-4 space-y-2.5">
        {links.map(([label, href]) => (
          <li key={label}>
            <Link href={href} className="text-sm text-ink-soft transition hover:text-pink">
              {label}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

// Auth pages use a split layout: quiet photo panel on the left, form on the right.
export function AuthShell({ children, photo = "/photos-real/syd-living-warm.jpg", title, sub }) {
  return (
    <div className="grid min-h-screen bg-paper lg:grid-cols-[1.05fr_1fr]">
      <aside className="relative hidden overflow-hidden bg-ink lg:block">
        <Image
          src={photo}
          alt=""
          fill
          priority
          sizes="(max-width: 1024px) 100vw, 52vw"
          className="object-cover opacity-80"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-ink via-ink/30 to-transparent" />
        <div className="relative flex h-full flex-col justify-between p-10 xl:p-14">
          <Link href="/" aria-label="Rent Hub home" className="inline-flex">
            <BrandImage dark className="h-16 w-auto sm:h-20" />
          </Link>
          <div className="max-w-md">
            <p className="eyebrow text-white/60">Landlords &amp; Tenants Direct</p>
            <h2 className="mt-3 font-display text-[40px] font-black leading-[1.02] tracking-[-0.03em] text-white xl:text-[46px]">
              {title || "Rent direct. Skip the agency."}
            </h2>
            <p className="mt-4 text-[15px] leading-relaxed text-white/75">
              {sub ||
                "71,000 Sydney renters and owners in the Landlords & Tenants Direct community. Verified identities, plain listings, no runaround."}
            </p>
            <div className="mt-8 flex gap-8">
              {[
                ["6", "photos per listing"],
                ["0%", "agency fees"],
                ["100%", "group posts moderated"],
              ].map(([v, l]) => (
                <div key={l}>
                  <p className="font-display text-2xl font-black text-white">{v}</p>
                  <p className="mt-0.5 text-xs text-white/60">{l}</p>
                </div>
              ))}
            </div>
          </div>
          <p className="text-xs text-white/50">© 2026 Landlords &amp; Tenants Direct · Sydney</p>
        </div>
      </aside>
      <main className="flex min-h-screen flex-col">
        <div className="flex items-center justify-between px-5 py-5 sm:px-8 lg:hidden">
          <Link href="/" aria-label="Rent Hub home">
            <Brand size="sm" />
          </Link>
          <Link href="/browse" className="text-sm font-semibold text-ink-soft hover:text-ink">
            Browse rentals
          </Link>
        </div>
        <div className="flex flex-1 items-center justify-center px-5 py-8 sm:px-8 lg:py-12">
          <div className="w-full max-w-[420px]">{children}</div>
        </div>
      </main>
    </div>
  );
}
