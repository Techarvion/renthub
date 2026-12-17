"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect } from "react";
import { useAuth, fullName } from "@/components/client";
import { Brand } from "@/components/brand";
import { Icon } from "@/components/icons";

// Every nav item declares which roles can actually open it, so a role never
// sees a link that lands on a page it is not allowed to use.
const PRIMARY = [
  { href: "/secure-hq", label: "Admin console", icon: "shield", exact: true, roles: ["admin"] },
  { href: "/dashboard", label: "Overview", icon: "home", exact: true, roles: ["landlord", "tenant", "agent"] },
  { href: "/discover", label: "Discover", icon: "heart", roles: ["landlord", "tenant", "agent"] },
  { href: "/dashboard/inspections", label: "Inspections", icon: "calendar", roles: ["landlord", "tenant", "agent"] },
  { href: "/dashboard/messages", label: "Messages", icon: "message", roles: ["landlord", "tenant", "agent"] },
];

const CREATE = [
  { href: "/dashboard/listings/new", label: "New listing", icon: "plus", roles: ["landlord", "agent"] },
  { href: "/dashboard/billing", label: "Billing & receipts", icon: "list", roles: ["landlord", "agent", "tenant"] },
  { href: "/dashboard/posts/new", label: "Post a request", icon: "list", roles: ["tenant"] },
];

export function DashboardShell({ children, title, subtitle, actions }) {
  const { user, loading, logout } = useAuth();
  const pathname = usePathname();

  const nav = [...PRIMARY, ...CREATE].filter((c) => c.roles.includes(user?.role));

  return (
    <div className="min-h-screen bg-mist">
      {/* desktop sidebar */}
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-[264px] flex-col border-r border-line bg-paper lg:flex">
        <div className="flex h-[68px] items-center px-5">
          <Link href="/" aria-label="Rent Hub home">
            <Brand size="sm" />
          </Link>
        </div>
        <nav aria-label="Dashboard" className="flex-1 overflow-y-auto px-3 py-3">
          <p className="px-2 pb-1.5 pt-2 text-[10px] font-bold uppercase tracking-[.14em] text-muted">Your account</p>
          {nav.map((n) => (
            <NavLink key={n.href} {...n} pathname={pathname} />
          ))}
          <div className="mt-4 border-t border-line pt-3">
            <p className="px-2 pb-1.5 pt-1 text-[10px] font-bold uppercase tracking-[.14em] text-muted">Rent Hub</p>
            <NavLink href="/browse" label="Browse rentals" icon="search" pathname={pathname} />
            <NavLink href="/" label="Back to the site" icon="arrowRight" pathname={pathname} />
          </div>
        </nav>
        <div className="border-t border-line p-3">
          <div className="flex items-center gap-2.5 rounded-xl px-2 py-2">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-mist-2 font-display text-sm font-black text-ink">
              {user?.firstName?.[0] || "?"}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[13px] font-semibold text-ink">
                {fullName(user) || "Account"}
              </span>
              <span className="block text-[11px] capitalize text-muted">
                {user?.role === "agent" ? "Agent" : user?.role || ""}
                {user?.verified ? " · Verified" : ""}
              </span>
            </span>
          </div>
          <button
            type="button"
            onClick={logout}
            className="mt-1 flex w-full items-center gap-2 rounded-xl px-2 py-2 text-[13px] font-semibold text-muted transition hover:bg-mist hover:text-ink"
          >
            <Icon name="logout" className="h-4 w-4" />
            Sign out
          </button>
        </div>
      </aside>

      {/* mobile header + nav */}
      <div className="sticky top-0 z-40 border-b border-line bg-paper lg:hidden">
        <div className="flex h-[60px] items-center justify-between px-5">
          <Link href="/" aria-label="Rent Hub home">
            <Brand size="sm" />
          </Link>
          <div className="flex items-center gap-2">
            <span className="flex h-9 w-9 items-center justify-center rounded-full bg-mist-2 font-display text-sm font-black text-ink">
              {user?.firstName?.[0] || "?"}
            </span>
            <button
              type="button"
              onClick={logout}
              aria-label="Sign out"
              className="flex h-9 w-9 items-center justify-center rounded-full text-muted hover:bg-mist hover:text-ink"
            >
              <Icon name="logout" className="h-5 w-5" />
            </button>
          </div>
        </div>
        <nav aria-label="Dashboard" className="no-scrollbar flex gap-1.5 overflow-x-auto px-4 pb-3">
          {nav.map((n) => {
            const active = n.exact ? pathname === n.href : pathname.startsWith(n.href);
            return (
              <Link
                key={n.href}
                href={n.href}
                aria-current={active ? "page" : undefined}
                className={`chip ${active ? "chip-on" : ""}`}
              >
                <Icon name={n.icon} className="h-4 w-4" />
                {n.label}
              </Link>
            );
          })}
        </nav>
      </div>

      <div className="lg:pl-[264px]">
        <main className="mx-auto w-full max-w-[1200px] px-5 py-6 sm:px-8 sm:py-8 lg:py-10">
          {(title || actions) && (
            <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
              <div>
                {title && (
                  <h1 className="font-display text-[28px] font-black leading-tight tracking-[-0.025em] text-ink sm:text-[34px]">
                    {title}
                  </h1>
                )}
                {subtitle && <p className="mt-1.5 text-[15px] text-ink-soft">{subtitle}</p>}
              </div>
              {actions}
            </div>
          )}
          {children}
        </main>
      </div>
    </div>
  );
}

function NavLink({ href, label, icon, pathname, exact = false }) {
  const active = exact ? pathname === href : pathname === href || pathname.startsWith(`${href}/`);
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={`mb-0.5 flex items-center gap-2.5 rounded-xl px-2.5 py-2.5 text-[14px] font-semibold transition ${
        active ? "bg-mist text-ink" : "text-ink-soft hover:bg-mist/70 hover:text-ink"
      }`}
    >
      <Icon name={icon} className={`h-[18px] w-[18px] ${active ? "text-pink" : "text-muted"}`} />
      {label}
    </Link>
  );
}

// Auth + role gate for dashboard pages. If the signed-in role cannot use this
// area, send the user to the dashboard for their role instead of rendering an
// access-denied dead end.
export function RequireRole({ children, roles }) {
  const { user, loading } = useAuth();
  const router = useRouter();
  const allowed = !!user && (!roles || roles.includes(user.role));

  useEffect(() => {
    if (loading) return;
    if (!user) {
      router.replace("/login");
      return;
    }
    if (!allowed) router.replace(user.role === "admin" ? "/secure-hq" : "/dashboard");
  }, [allowed, loading, router, user]);

  if (loading || !allowed) {
    return (
      <div className="min-h-screen bg-mist" aria-busy="true">
        <div className="mx-auto max-w-[1200px] px-5 py-10">
          <div className="skeleton h-9 w-56 rounded-lg" />
          <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="skeleton h-28 rounded-card" />
            ))}
          </div>
          <div className="skeleton mt-8 h-72 rounded-card" />
        </div>
      </div>
    );
  }
  return children;
}

