"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { DashboardShell, RequireRole } from "@/components/shell";
import { getData, money, fmtDate } from "@/components/client";
import { Icon } from "@/components/icons";

function BillingInner() {
  const [data, setData] = useState(null);
  const [error, setError] = useState(false);
  const load = useCallback(async () => {
    const r = await getData("/api/me/payments");
    if (r.ok) setData(r.data); else setError(true);
  }, []);
  useEffect(() => { load(); }, [load]);

  const payments = data?.payments || [];
  const credits = data?.credits || [];
  const paidCredits = credits.filter((c) => c.status === "paid" && (!c.expiresAt || c.expiresAt > Date.now())).length;

  return (
    <DashboardShell
      title="Billing"
      subtitle="Agent listing passes, payments and receipts."
      actions={<Link href="/pricing/agent" className="btn btn-accent btn-sm">Buy an agent listing — $8</Link>}
    >
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-card border border-line bg-paper p-5">
          <p className="text-[12px] font-medium text-muted">Available agent credits</p>
          <p className="mt-2 font-display text-[32px] font-black leading-none text-ink">{paidCredits}</p>
          <p className="mt-1 text-[12px] text-muted">Each credit publishes one 28-day listing</p>
        </div>
        <div className="rounded-card border border-line bg-paper p-5">
          <p className="text-[12px] font-medium text-muted">Payments</p>
          <p className="mt-2 font-display text-[32px] font-black leading-none text-ink">{payments.length}</p>
          <p className="mt-1 text-[12px] text-muted">Receipts are sent by Stripe</p>
        </div>
        <div className="rounded-card border border-line bg-paper p-5">
          <p className="text-[12px] font-medium text-muted">Agent plan</p>
          <p className="mt-2 font-display text-[20px] font-black leading-tight text-ink">$8 / 28 days</p>
          <p className="mt-1 text-[12px] text-muted">One listing, one payment, no subscription</p>
        </div>
      </div>

      {error && <p role="alert" className="mt-4 rounded-xl border border-red/30 bg-red-soft px-3.5 py-2.5 text-[13px] text-red">Billing history could not load. Try again.</p>}

      <section className="mt-6 overflow-hidden rounded-card border border-line bg-paper">
        <div className="border-b border-line px-5 py-4"><h2 className="font-display text-[20px] font-black tracking-tight text-ink">Payment history</h2></div>
        {data === null ? (
          <div className="p-5"><div className="skeleton h-24 rounded-xl" /></div>
        ) : payments.length === 0 ? (
          <div className="p-8 text-center">
            <p className="font-display text-[19px] font-black text-ink">No payments yet.</p>
            <p className="mt-1 text-[13px] text-ink-soft">Agent listings are $8 for four weeks. Landlords list free.</p>
            <Link href="/pricing/agent" className="btn btn-accent btn-sm mt-4">See agent listing</Link>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[13px]">
              <thead className="bg-mist text-[10px] uppercase tracking-[.12em] text-muted"><tr><th className="px-5 py-3">Date</th><th className="px-5 py-3">Item</th><th className="px-5 py-3">Listing</th><th className="px-5 py-3">Amount</th><th className="px-5 py-3">Status</th></tr></thead>
              <tbody>
                {payments.map((p) => (
                  <tr key={p.id} className="border-t border-line">
                    <td className="px-5 py-3 text-muted">{fmtDate(p.createdAt)}</td>
                    <td className="px-5 py-3 font-medium text-ink">{p.kind.replaceAll("_", " ")}</td>
                    <td className="px-5 py-3 text-ink-soft">{p.listingTitle || (p.listingId ? "Listing" : "Agent credit")}</td>
                    <td className="px-5 py-3 font-semibold text-ink">{money(p.amountCents)}</td>
                    <td className="px-5 py-3"><span className={`badge ${p.status === "succeeded" ? "badge-verified" : "badge-muted"}`}>{p.status}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="mt-6 overflow-hidden rounded-card border border-line bg-paper">
        <div className="border-b border-line px-5 py-4"><h2 className="font-display text-[20px] font-black tracking-tight text-ink">Listing passes</h2></div>
        {credits.length === 0 ? (
          <p className="p-5 text-[13px] text-ink-soft">No listing passes yet.</p>
        ) : (
          <div className="divide-y divide-line">
            {credits.map((c) => (
              <div key={c.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5">
                <div>
                  <p className="text-[13px] font-semibold text-ink">Agent listing · 28 days</p>
                  <p className="text-[12px] text-muted">Bought {fmtDate(c.createdAt)} · {c.status}</p>
                </div>
                <div className="flex items-center gap-3">
                  <span className="text-[13px] font-semibold text-ink">{money(c.amountCents)}</span>
                  <span className={`badge ${c.status === "paid" ? "badge-verified" : c.status === "consumed" ? "badge-leased" : "badge-muted"}`}>{c.status}</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <p className="mt-5 flex items-start gap-2 text-[12px] leading-relaxed text-muted">
        <Icon name="shield" className="mt-0.5 h-4 w-4 shrink-0" />
        Payments are processed by Stripe. Rent Hub does not store card details. Need a receipt? Check the Stripe receipt email sent at purchase.
      </p>
    </DashboardShell>
  );
}

export default function BillingPage() {
  return <RequireRole roles={["landlord", "agent"]}><BillingInner /></RequireRole>;
}
