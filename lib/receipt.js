// Payment receipts: signed, single-payment download links + a tiny dependency-
// free PDF 1.4 writer.
//
// Why a hand-written PDF? Receipts must work in every deployment (including
// the sandbox and the standalone Flutter app) without pulling a PDF library
// into the Next.js bundle. A single A4 page of uncompressed Helvetica text is
// enough: it opens in every viewer and stays searchable.
//
// The HMAC secret mirrors lib/auth.js: JWT_SECRET when set, otherwise the
// per-install key in data/secret.key. Do not import lib/auth.js from here so
// the module stays usable from plain `node` (unit tests, scripts) without
// booting the database layer.
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const SECRET_PATH = path.join(process.cwd(), "data", "secret.key");
const TOKEN_DOMAIN = "receipt";

/** Signed receipt links stay valid for 7 days (matching mobile session TTL). */
export const RECEIPT_TOKEN_TTL_MS = 7 * 24 * 60 * 60 * 1000;

/** Statuses that represent money actually received (refunded rows stay receiptable). */
const RECEIPTABLE_STATUSES = new Set(["succeeded", "paid", "refunded"]);

export const SUPPORT_EMAIL = "hello@renthub.arviontech.org";

/* ────────────────────────────── status helpers ─────────────────────────── */

export function isReceiptableStatus(status) {
  return RECEIPTABLE_STATUSES.has(String(status || "").trim().toLowerCase());
}

export function paymentStatusLabel(status) {
  const s = String(status || "").trim().toLowerCase();
  if (s === "succeeded" || s === "paid") return "Paid";
  if (s === "refunded") return "Refunded";
  if (s === "partially_refunded") return "Partially refunded";
  if (!s) return "Unknown";
  return humaniseKind(s);
}

function humaniseKind(value) {
  const text = String(value || "")
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!text) return "Payment";
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/* ───────────────────────────── signed tokens ───────────────────────────── */

let cachedFileSecret = null;

function loadSecret() {
  if (process.env.JWT_SECRET) return process.env.JWT_SECRET;
  if (cachedFileSecret) return cachedFileSecret;
  try {
    const s = fs.readFileSync(SECRET_PATH, "utf8").trim();
    if (s) {
      cachedFileSecret = s;
      return s;
    }
  } catch {
    /* first run: create the same key lib/auth.js would create */
  }
  const fresh = randomBytes(32).toString("hex");
  try {
    fs.mkdirSync(path.dirname(SECRET_PATH), { recursive: true });
    fs.writeFileSync(SECRET_PATH, fresh, { mode: 0o600 });
  } catch {
    /* read-only filesystem: the key still works for this process */
  }
  cachedFileSecret = fresh;
  return fresh;
}

/**
 * Sign a short-lived token bound to one payment id.
 * Message format (domain-separated): `receipt:<paymentId>:<expUnixMs>`, HMAC-SHA256.
 * Returns `<expUnixMs>.<base64url signature>`.
 */
export function signReceiptToken(paymentId, { ttlMs = RECEIPT_TOKEN_TTL_MS, nowMs = Date.now() } = {}) {
  const id = String(paymentId || "");
  if (!id) throw new Error("paymentId is required");
  const exp = Math.floor(Number(nowMs) + Math.max(0, Number(ttlMs) || 0));
  const sig = createHmac("sha256", loadSecret())
    .update(`${TOKEN_DOMAIN}:${id}:${exp}`)
    .digest("base64url");
  return `${exp}.${sig}`;
}

/**
 * Verify a token for exactly one payment id. Survives timing-safe comparison
 * and rejects tampered, malformed and expired tokens. Tokens are only ever
 * accepted for the payment embedded in the URL path.
 */
export function verifyReceiptToken(paymentId, token, { nowMs = Date.now() } = {}) {
  const id = String(paymentId || "");
  const raw = typeof token === "string" ? token : "";
  if (!id || !raw) return false;
  const dot = raw.indexOf(".");
  if (dot <= 0 || dot !== raw.lastIndexOf(".")) return false;
  const exp = Number(raw.slice(0, dot));
  const sig = raw.slice(dot + 1);
  if (!Number.isFinite(exp) || !sig || exp <= Number(nowMs)) return false;
  const expected = createHmac("sha256", loadSecret())
    .update(`${TOKEN_DOMAIN}:${id}:${exp}`)
    .digest();
  let supplied;
  try {
    supplied = Buffer.from(sig, "base64url");
  } catch {
    return false;
  }
  return supplied.length === expected.length && timingSafeEqual(supplied, expected);
}

/**
 * Build the receipt URL for a payment row. Returns null for pending/failed/
 * expired transactions. The signed query token lets a browser (or the Flutter
 * app, which cannot attach a Bearer header when opening an external browser
 * link) download the PDF without an authenticated request.
 */
export function receiptUrlForPayment(payment, options = {}) {
  if (!payment || !payment.id || !isReceiptableStatus(payment.status)) return null;
  const token = signReceiptToken(payment.id, options);
  return `/api/payments/${encodeURIComponent(payment.id)}/receipt?t=${encodeURIComponent(token)}`;
}

export function receiptNumber(paymentId) {
  const short = String(paymentId || "").slice(0, 8).toUpperCase();
  return `RH-${short || "UNKNOWN"}`;
}

export function receiptFilename(paymentId) {
  const short = String(paymentId || "")
    .replace(/[^a-z0-9]/gi, "")
    .slice(0, 8)
    .toUpperCase();
  return `RentHub-Receipt-${short || "UNKNOWN"}.pdf`;
}

/* ─────────────────────────── receipt content ───────────────────────────── */

const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

/** e.g. "17 December 2026, 2:05 pm" in Sydney time (fallback: UTC). */
export function formatReceiptDate(ms) {
  const n = Number(ms);
  if (!Number.isFinite(n) || n <= 0) return "Not recorded";
  try {
    const parts = new Intl.DateTimeFormat("en-AU", {
      timeZone: "Australia/Sydney",
      day: "numeric",
      month: "long",
      year: "numeric",
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
    }).formatToParts(new Date(n));
    const get = (type) => parts.find((p) => p.type === type)?.value || "";
    const hour = get("hour");
    const minute = get("minute");
    const period = String(get("dayPeriod") || "").toLowerCase();
    if (get("day") && get("month") && get("year") && hour) {
      return `${get("day")} ${get("month")} ${get("year")}, ${hour}:${minute}${period ? ` ${period}` : ""}`;
    }
  } catch {
    /* Intl unavailable: fall through to UTC */
  }
  const d = new Date(n);
  if (Number.isNaN(d.getTime())) return "Not recorded";
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}, ${String(d.getUTCHours() % 12 || 12)}:${String(d.getUTCMinutes()).padStart(2, "0")} ${d.getUTCHours() >= 12 ? "pm" : "am"} UTC`;
}

/** "$8.00" in the payment's currency, e.g. "A$8.00 (AUD)". */
export function formatAmount(amountCents, currency = "aud") {
  const code = String(currency || "aud").toUpperCase();
  const cents = Number(amountCents) || 0;
  const value = (Math.abs(cents) / 100).toLocaleString("en-AU", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  const symbol = { AUD: "A$", USD: "US$", NZD: "NZ$", GBP: "GBP ", EUR: "EUR " }[code] || `${code} `;
  return `${cents < 0 ? "-" : ""}${symbol}${value} (${code})`;
}

export function paymentMethodLabel(provider) {
  const p = String(provider || "").trim().toLowerCase();
  if (p === "stripe") return "Card via Stripe";
  if (p === "sandbox" || p === "stripe-sandbox") return "Test payment (sandbox)";
  if (!p) return "Not recorded";
  return humaniseKind(p);
}

/**
 * Human description of the purchased item. Mirrors the labels used by the
 * add-on catalogue, and includes the listing title where one is attached.
 */
export function describePayment(payment, listingTitle = null) {
  const kind = String(payment?.kind || "").trim();
  const title = toAscii(listingTitle).replace(/\s+/g, " ").trim();
  const labels = {
    agent_listing: "Agent listing credit — 4-week listing (28 days)",
    featured_badge: "Featured badge — 7 days",
    boost: "Premium Boost",
    agent_badge: "Agent badge — 7 days",
  };
  if (kind === "lease") {
    return title ? `Lease holding fee — ${title}` : "Lease holding fee";
  }
  let label = labels[kind] || humaniseKind(kind);
  if (title && !label.toLowerCase().includes(title.toLowerCase())) {
    label += ` — Listing: ${title}`;
  }
  return label;
}

/* ─────────────────────────── PDF text utilities ────────────────────────── */

// Standard Helvetica / Helvetica-Bold advance widths (1/1000 em) for ASCII
// 32..126. Used for wrapping and right/centre alignment.
const HELVETICA_WIDTHS = [
  278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278,
  556, 556, 556, 556, 556, 556, 556, 556, 556, 556,
  278, 278, 584, 584, 584, 556, 1015,
  667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611,
  278, 278, 278, 469, 556, 333,
  556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500,
  334, 260, 334, 584,
];

const HELVETICA_BOLD_WIDTHS = [
  278, 333, 474, 556, 556, 889, 722, 238, 333, 333, 389, 584, 278, 333, 278, 278,
  556, 556, 556, 556, 556, 556, 556, 556, 556, 556,
  333, 333, 584, 584, 584, 611, 975,
  722, 722, 722, 722, 667, 611, 778, 722, 278, 556, 722, 611, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611,
  333, 278, 333, 584, 556, 333,
  556, 611, 556, 611, 556, 333, 611, 611, 278, 278, 556, 278, 889, 611, 611, 611, 611, 389, 556, 333, 611, 556, 778, 556, 556, 500,
  389, 280, 389, 584,
];

const FONT_WIDTHS = { F1: HELVETICA_WIDTHS, F2: HELVETICA_BOLD_WIDTHS };

const CHAR_MAP = {
  "\u00a0": " ",
  "\u2013": "-",
  "\u2014": "-",
  "\u2012": "-",
  "\u2212": "-",
  "\u2018": "'",
  "\u2019": "'",
  "\u201a": "'",
  "\u201b": "'",
  "\u201c": '"',
  "\u201d": '"',
  "\u201e": '"',
  "\u2026": "...",
  "\u00b7": "-",
  "\u2022": "-",
  "\u00a9": "(c)",
  "\u00ae": "(R)",
  "\u2122": "TM",
  "\u00d7": "x",
  "\u00a3": "GBP ",
  "\u20ac": "EUR ",
  "\u2192": "->",
  "\u00df": "ss",
  "\u00e6": "ae",
  "\u00c6": "AE",
  "\u0153": "oe",
  "\u0152": "OE",
  "\u00f8": "o",
  "\u00d8": "O",
  "\u0142": "l",
  "\u0141": "L",
  "\u0111": "d",
  "\u0110": "D",
};

/** Transliterate/strip non-ASCII so the PDF uses only the built-in Type1 fonts. */
function toAscii(value) {
  const input = String(value ?? "");
  let decomposed;
  try {
    decomposed = input.normalize("NFKD");
  } catch {
    decomposed = input;
  }
  let out = "";
  for (const ch of decomposed) {
    const mapped = CHAR_MAP[ch];
    if (mapped !== undefined) {
      out += mapped;
      continue;
    }
    const code = ch.charCodeAt(0);
    if (code >= 32 && code <= 126) {
      out += ch;
    } else if (code === 10 || code === 9 || code === 13) {
      out += " ";
    } else if (code >= 0x300 && code <= 0x36f) {
      // combining diacritic removed by NFKD (é -> e + U+0301)
    } else {
      out += "?";
    }
  }
  return out;
}

function cleanText(value) {
  return toAscii(value).replace(/\s+/g, " ").trim();
}

function pdfEscape(text) {
  return String(text).replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
}

function textWidth(text, font, size) {
  const widths = FONT_WIDTHS[font] || HELVETICA_WIDTHS;
  let units = 0;
  for (const ch of String(text)) {
    const code = ch.charCodeAt(0);
    units += code >= 32 && code <= 126 ? widths[code - 32] : 500;
  }
  return (units / 1000) * size;
}

function truncateToWidth(text, font, size, maxWidth) {
  if (textWidth(text, font, size) <= maxWidth) return text;
  let s = text;
  while (s.length > 1 && textWidth(`${s}...`, font, size) > maxWidth) s = s.slice(0, -1);
  return `${s.replace(/\s+$/, "")}...`;
}

function wrapText(text, font, size, maxWidth, maxLines = Infinity) {
  const clean = cleanText(text);
  if (!clean) return [""];
  const words = clean.split(" ");
  const lines = [];
  let line = "";
  const flush = () => {
    lines.push(line);
    line = "";
  };
  for (const word of words) {
    if (textWidth(word, font, size) > maxWidth) {
      if (line) flush();
      let part = "";
      for (const ch of word) {
        if (part && textWidth(part + ch, font, size) > maxWidth) {
          lines.push(part);
          part = ch;
        } else {
          part += ch;
        }
      }
      line = part;
      continue;
    }
    const candidate = line ? `${line} ${word}` : word;
    if (textWidth(candidate, font, size) <= maxWidth) {
      line = candidate;
    } else {
      if (line) flush();
      line = word;
    }
  }
  if (line || lines.length === 0) lines.push(line);
  if (lines.length > maxLines) {
    const kept = lines.slice(0, maxLines);
    kept[maxLines - 1] = truncateToWidth(kept[maxLines - 1], font, size, maxWidth);
    return kept;
  }
  return lines;
}

/* ───────────────────────────── PDF writer ──────────────────────────────── */

export const PDF_PAGE = Object.freeze({ width: 595, height: 842, margin: 48 });

const INK = [0.043, 0.043, 0.047];
const INK_SOFT = [0.263, 0.263, 0.29];
const MUTED = [0.443, 0.443, 0.478];
const LINE = [0.914, 0.906, 0.886];
const PINK = [0.839, 0.082, 0.498];
const GREEN = [0.043, 0.62, 0.435];
const AMBER = [0.718, 0.475, 0.122];
const RED = [0.871, 0.231, 0.251];
const WHITE = [1, 1, 1];

const num = (n) => {
  const rounded = Math.round(Number(n) * 1000) / 1000;
  return Number.isFinite(rounded) ? String(rounded) : "0";
};

function makeCanvas() {
  const ops = [];
  const fill = ([r, g, b]) => ops.push(`${num(r)} ${num(g)} ${num(b)} rg`);
  const stroke = ([r, g, b]) => ops.push(`${num(r)} ${num(g)} ${num(b)} RG`);
  return {
    ops,
    fillRect(x, y, w, h, color) {
      fill(color);
      ops.push(`${num(x)} ${num(y)} ${num(w)} ${num(h)} re f`);
    },
    strokeRect(x, y, w, h, color, width = 1) {
      stroke(color);
      ops.push(`${num(width)} w`);
      ops.push(`${num(x)} ${num(y)} ${num(w)} ${num(h)} re S`);
    },
    line(x1, y1, x2, y2, color = LINE, width = 0.7) {
      stroke(color);
      ops.push(`${num(width)} w`);
      ops.push(`${num(x1)} ${num(y1)} m ${num(x2)} ${num(y2)} l S`);
    },
    text(value, { x, y, font = "F1", size = 10, color = INK, align = "left" } = {}) {
      const str = cleanText(value);
      if (!str) return;
      let drawX = Number(x);
      if (align === "right") drawX -= textWidth(str, font, size);
      else if (align === "center") drawX -= textWidth(str, font, size) / 2;
      fill(color);
      ops.push("BT");
      ops.push(`/${font} ${num(size)} Tf`);
      ops.push(`1 0 0 1 ${num(drawX)} ${num(y)} Tm`);
      ops.push(`(${pdfEscape(str)}) Tj`);
      ops.push("ET");
    },
    /** Draw a wrapped block; returns the next baseline y. */
    paragraph(value, { x, y, font = "F1", size = 10, color = INK, maxWidth, lineHeight = 13, maxLines = Infinity } = {}) {
      const lines = wrapText(value, font, size, maxWidth, maxLines);
      let cursor = y;
      for (const lineText of lines) {
        this.text(lineText, { x, y: cursor, font, size, color });
        cursor -= lineHeight;
      }
      return cursor;
    },
  };
}

function statusColor(status) {
  const s = String(status || "").toLowerCase();
  if (s === "succeeded" || s === "paid") return GREEN;
  if (s === "refunded" || s === "partially_refunded") return AMBER;
  return MUTED;
}

function customerName(customer) {
  const first = customer?.first_name ?? customer?.firstName ?? "";
  const last = customer?.last_name ?? customer?.lastName ?? "";
  const name = cleanText(`${first} ${last}`);
  return name || cleanText(customer?.email) || "Rent Hub customer";
}

/**
 * Build the receipt PDF. `payment` and `customer` are raw DB rows (snake_case
 * columns); `listingTitle` is the linked listing's title, when there is one.
 * Returns a Buffer containing a complete, valid PDF 1.4 document.
 */
export function generateReceiptPdf({ payment, customer = null, listingTitle = null } = {}) {
  if (!payment || typeof payment !== "object") throw new TypeError("payment is required");
  const paymentId = String(payment.id || "");
  const page = makeCanvas();

  const W = PDF_PAGE.width;
  const H = PDF_PAGE.height;
  const M = PDF_PAGE.margin;
  const RIGHT = W - M;
  const CONTENT_W = RIGHT - M;

  const status = String(payment.status || "").toLowerCase();
  const statusLabel = paymentStatusLabel(status);
  const receiptNo = receiptNumber(paymentId);
  const amountText = formatAmount(payment.amount_cents, payment.currency || "aud");
  const dateMs = Number(payment.updated_at || payment.created_at) || 0;
  const receiptDate = formatReceiptDate(dateMs);
  const description = describePayment(payment, listingTitle);
  const method = paymentMethodLabel(payment.provider);
  const reference = cleanText(payment.intent_id || payment.id || "");
  const account = customer || {};
  const holder = customerName(account);
  const email = cleanText(account.email);
  const company = cleanText(account.company);

  /* Header */
  page.fillRect(M, 796, CONTENT_W, 4, PINK);
  page.text("RENT HUB", { x: M, y: 762, font: "F2", size: 17, color: INK });
  page.text("RECEIPT NO.", { x: RIGHT, y: 768, font: "F2", size: 8.5, color: MUTED, align: "right" });
  page.text(receiptNo, { x: RIGHT, y: 751, font: "F2", size: 12, color: INK, align: "right" });
  page.text("Payment receipt", { x: M, y: 720, font: "F2", size: 30, color: INK });

  // Status stamp: a quiet outlined box on the right, aligned with the title.
  const stampColor = statusColor(status);
  const stampText = statusLabel.toUpperCase();
  const stampFontSize = stampText.length > 6 ? 11 : 15;
  const stampW = Math.max(86, Math.ceil(textWidth(stampText, "F2", stampFontSize)) + 28);
  const stampX = RIGHT - stampW;
  page.fillRect(stampX, 703, stampW, 34, status === "refunded" || status === "partially_refunded" ? [0.984, 0.953, 0.902] : [0.902, 0.965, 0.941]);
  page.strokeRect(stampX, 703, stampW, 34, stampColor, 1.4);
  page.text(stampText, {
    x: stampX + stampW / 2,
    y: 714,
    font: "F2",
    size: stampFontSize,
    color: stampColor,
    align: "center",
  });

  // Issuer block
  page.text("Rent Hub - Arvion Technology, Sydney NSW, Australia", { x: M, y: 690, font: "F1", size: 9.5, color: INK_SOFT });
  page.text(`Support: ${SUPPORT_EMAIL}`, { x: M, y: 676, font: "F1", size: 9.5, color: MUTED });
  page.line(M, 660, RIGHT, 660, LINE, 0.8);

  /* Billed to + amount summary */
  page.text("BILLED TO", { x: M, y: 640, font: "F2", size: 8.5, color: MUTED });
  page.text(holder, { x: M, y: 620, font: "F2", size: 12, color: INK });
  let billedY = 604;
  if (email) {
    page.text(email, { x: M, y: billedY, font: "F1", size: 10, color: INK_SOFT });
    billedY -= 15;
  }
  if (company) {
    page.text(company, { x: M, y: billedY, font: "F1", size: 10, color: INK_SOFT });
    billedY -= 15;
  }

  page.text("AMOUNT PAID", { x: RIGHT, y: 640, font: "F2", size: 8.5, color: MUTED, align: "right" });
  page.text(amountText, { x: RIGHT, y: 618, font: "F2", size: 17, color: INK, align: "right" });

  /* Payment details rows */
  const LABEL_X = M;
  const VALUE_X = M + 132;
  const VALUE_W = RIGHT - VALUE_X;
  let y = 570;
  page.text("PAYMENT DETAILS", { x: M, y, font: "F2", size: 8.5, color: MUTED });
  y -= 12;
  page.line(M, y, RIGHT, y, LINE, 0.8);
  y -= 12;

  const rows = [
    { label: "Receipt date", value: receiptDate },
    { label: "Description", value: description, maxLines: 3 },
    { label: "Amount", value: amountText, bold: true },
    { label: "Payment method", value: method },
    { label: "Payment reference", value: reference || "Not recorded", maxLines: 2 },
    { label: "Status", value: statusLabel, bold: true, color: statusColor(status) },
  ];

  for (const row of rows) {
    const font = row.bold ? "F2" : "F1";
    const size = row.bold ? 10.5 : 10;
    const lines = wrapText(row.value, font, size, VALUE_W, row.maxLines ?? 2);
    const rowHeight = Math.max(28, lines.length * 13 + 14);
    page.text(row.label, { x: LABEL_X, y: y - 12, font: "F2", size: 8.5, color: MUTED });
    let lineY = y - 12;
    for (const lineText of lines) {
      page.text(lineText, { x: VALUE_X, y: lineY, font, size, color: row.color || INK });
      lineY -= 13;
    }
    y -= rowHeight;
    page.line(M, y, RIGHT, y, LINE, 0.6);
  }

  /* Footer */
  const footerTop = Math.min(140, Math.max(80, y - 24));
  page.line(M, footerTop, RIGHT, footerTop, LINE, 0.8);
  const footerNote =
    "This receipt confirms payment received for the item above. All amounts in Australian dollars (AUD), GST inclusive where applicable. " +
    `Questions? ${SUPPORT_EMAIL}`;
  let footerY = footerTop - 18;
  for (const lineText of wrapText(footerNote, "F1", 8.5, CONTENT_W, 3)) {
    page.text(lineText, { x: M, y: footerY, font: "F1", size: 8.5, color: MUTED });
    footerY -= 12;
  }
  page.text("RentHub - renthub.arviontech.org", { x: M, y: Math.max(46, footerY - 10), font: "F1", size: 8, color: MUTED });
  page.text("Thank you for using Rent Hub.", { x: RIGHT, y: Math.max(46, footerY - 10), font: "F1", size: 8, color: MUTED, align: "right" });

  /* Assemble the PDF: one page, two Type1 fonts, uncompressed content. */
  const content = `${page.ops.join("\n")}\n`;
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> /Contents 6 0 R >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>",
    `<< /Length ${Buffer.byteLength(content, "latin1")} >>\nstream\n${content}endstream`,
  ];

  const chunks = [];
  let offset = 0;
  const push = (str) => {
    const buf = Buffer.from(str, "latin1");
    chunks.push(buf);
    offset += buf.length;
  };
  const offsets = [];
  push("%PDF-1.4\n");
  objects.forEach((body, index) => {
    offsets.push(offset);
    push(`${index + 1} 0 obj\n${body}\nendobj\n`);
  });
  const xrefOffset = offset;
  push(`xref\n0 ${objects.length + 1}\n`);
  push("0000000000 65535 f \n");
  for (const off of offsets) push(`${String(off).padStart(10, "0")} 00000 n \n`);
  push(`trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`);
  return Buffer.concat(chunks);
}

export default generateReceiptPdf;
