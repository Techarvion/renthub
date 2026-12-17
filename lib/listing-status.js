// Canonical listing lifecycle, aligned to the PRD (section 4.3):
//   Pending Review → Active → Deposit Taken → Rented → Expired / Rejected.
// `archived` is an internal state for listings a seller or admin has taken
// down; it is not part of the public status vocabulary but is kept so existing
// removed listings remain addressable.
export const LISTING_STATUSES = Object.freeze([
  "pending_review",
  "active",
  "deposit_taken",
  "rented",
  "expired",
  "rejected",
  "archived",
]);

export const LISTING_STATUS_LABELS = Object.freeze({
  pending_review: "Pending Review",
  active: "Active",
  deposit_taken: "Deposit Taken",
  rented: "Rented",
  expired: "Expired",
  rejected: "Rejected",
  archived: "Archived",
});

// Statuses that may appear in the public marketplace (deposit-taken and rented
// listings stay visible for their configured grace period before removal).
export const PUBLIC_LISTING_STATUSES = Object.freeze(["active", "deposit_taken", "rented"]);

export function listingStatusLabel(status) {
  return LISTING_STATUS_LABELS[status] || String(status || "");
}

// SQL predicate for publicly visible listings. Callers must bind the current
// timestamp for each `?` (three times) and call `ensureFresh()` first.
export const PUBLIC_LISTING_WHERE =
  "((status = 'active' AND expires_at IS NOT NULL AND expires_at > ?) " +
  "OR (status = 'deposit_taken' AND deposit_until IS NOT NULL AND deposit_until > ?) " +
  "OR (status = 'rented' AND rented_until IS NOT NULL AND rented_until > ?))";

/** True when a listing row is currently visible in the public marketplace. */
export function isPubliclyVisible(row, t = Date.now()) {
  if (!row) return false;
  if (row.status === "active") return row.expires_at != null && row.expires_at > t;
  if (row.status === "deposit_taken") return row.deposit_until != null && row.deposit_until > t;
  if (row.status === "rented") return row.rented_until != null && row.rented_until > t;
  return false;
}
