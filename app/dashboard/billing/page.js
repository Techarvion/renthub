"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { DashboardShell, RequireRole } from "@/components/shell";
import { getData, money, fmtDate, useAuth } from "@/components/client";
import { Icon } from "@/components/icons";

function BillingInner() {
  const { user } = useAuth();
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
  const isTenant = user?.role === "tenant";

  return (
    <DashboardShell
      title="Billing"
      subtitle={isTenant ? "Lease holding fees, payments and PDF receipts." : "Agent listing passes, payments and receipts."}
      actions={isTenant ? undefined : <Link href="/pricing/agent" className="btn btn-accent btn-sm">Buy an agent listing — $8</Link>}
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
          <p className="mt-1 text-[12px] text-muted">PDF receipts can be downloaded any time</p>
        </div>
        <div className="rounded-card border border-line bg-paper p-5">
          <p className="text-[12px] font-medium text-muted">Agent plan</p>
          <p className="mt-2 font-display text-[20px] font-black leading-tight text-ink">$8 / 28 days</p>
          <p className="mt-1 text-[12px] text-muted">One listing, one payment, no subscription</p>
        </div>
      </div>

      <p className="mt-4 flex items-start gap-2 rounded-card border border-line bg-paper px-4 py-3 text-[12px] leading-relaxed text-ink-soft">
        <Icon name="list" className="mt-0.5 h-4 w-4 shrink-0 text-pink" />
        <span>
          <span className="font-semibold text-ink">Billing &amp; receipts</span> — every paid transaction includes a downloadable PDF receipt
          with the item, amount, payment method and reference. Receipt links are valid for 7 days; reopen this page for a fresh link.
        </span>
      </p>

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
              <thead className="bg-mist text-[10px] uppercase tracking-[.12em] text-muted"><tr><th className="px-5 py-3">Date</th><th className="px-5 py-3">Item</th><th className="px-5 py-3">Listing</th><th className="px-5 py-3">Amount</th><th className="px-5 py-3">Status</th><th className="px-5 py-3">Receipt</th></tr></thead>
              <tbody>
                {payments.map((p) => {
                  const paid = p.status === "succeeded" || p.status === "paid";
                  return (
                    <tr key={p.id} className="border-t border-line">
                      <td className="px-5 py-3 text-muted">{fmtDate(p.createdAt)}</td>
                      <td className="px-5 py-3 font-medium text-ink">{p.kind.replaceAll("_", " ")}</td>
                      <td className="px-5 py-3 text-ink-soft">{p.listingTitle || (p.listingId ? "Listing" : "Agent credit")}</td>
                      <td className="px-5 py-3 font-semibold text-ink">{money(p.amountCents)}</td>
                      <td className="px-5 py-3"><span className={`badge ${paid ? "badge-verified" : p.status === "refunded" ? "badge-leased" : "badge-muted"}`}>{p.status}</span></td>
                      <td className="px-5 py-3">
                        {p.receiptUrl ? (
                          <a
                            href={p.receiptUrl}
                            className="inline-flex items-center gap-1.5 rounded-full border border-line bg-paper px-2.5 py-1 text-[11.5px] font-semibold text-ink transition hover:border-ink hover:bg-mist-2"
                            title="Download PDF receipt"
                          >
                            <Icon name="external" className="h-3.5 w-3.5" /> Receipt PDF
                          </a>
                        ) : (
                          <span className="text-muted">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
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
                  {c.receiptUrl && (
                    <a
                      href={c.receiptUrl}
                      className="inline-flex items-center gap-1.5 rounded-full border border-line bg-paper px-2.5 py-1 text-[11.5px] font-semibold text-ink transition hover:border-ink hover:bg-mist-2"
                      title="Download PDF receipt"
                    >
                      <Icon name="external" className="h-3.5 w-3.5" /> Receipt PDF
                    </a>
                  )}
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
        Payments are processed by Stripe. Rent Hub does not store card details. PDF receipts can be downloaded any time from any paid
        payment above. Questions? <a className="font-semibold text-ink underline underline-offset-2" href="mailto:hello@renthub.arviontech.org">hello@renthub.arviontech.org</a>
      </p>
    </DashboardShell>
  );
}

export default function BillingPage() {
  // Tenants can pay a lease holding fee, so their billing history (and PDF
  // receipts) lives on the same page as agents' listing passes.
  return <RequireRole roles={["landlord", "agent", "tenant"]}><BillingInner /></RequireRole>;
}
