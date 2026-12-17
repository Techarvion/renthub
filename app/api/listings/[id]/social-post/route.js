import { getDb, audit } from "@/lib/db.js";
import { fail, ok, readJson, requireUser } from "@/lib/http.js";
import {
  appBaseUrl,
  buildSharePayload,
  fbPageConfigured,
  fbPageId,
  fbPageUrl,
  instagramConfigured,
  instagramToken,
  instagramUserId,
  pageComposerUrl,
} from "@/lib/share.js";

export const dynamic = "force-dynamic";

const GRAPH_VERSION = "v19.0";

function absoluteMediaUrl(base, path) {
  const raw = String(path || "").trim();
  if (!raw) return "";
  if (/^https?:\/\//i.test(raw)) return raw;
  return `${base}${raw.startsWith("/") ? "" : "/"}${raw}`;
}

async function graphJson(url, body) {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(body),
    signal: AbortSignal.timeout(20000),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const err = new Error(data?.error?.message || `Meta Graph ${res.status}`);
    err.status = 502;
    throw err;
  }
  return data;
}

async function postToFacebookPage(share) {
  const data = await graphJson(`https://graph.facebook.com/${GRAPH_VERSION}/${encodeURIComponent(fbPageId())}/feed`, {
    message: share.caption,
    link: share.url,
    access_token: String(process.env.FB_PAGE_TOKEN || "").trim(),
  });
  return data?.id || null;
}

async function postToInstagram(row, share, base) {
  const photos = (() => {
    try {
      const parsed = JSON.parse(row.photos || "[]");
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  })();
  const imageUrl = absoluteMediaUrl(base, photos[0]);
  if (!imageUrl) {
    const err = new Error("Add a photo before posting to Instagram.");
    err.status = 422;
    err.code = "PHOTO_REQUIRED";
    throw err;
  }
  if (!/^https:\/\//i.test(imageUrl)) {
    const err = new Error("Instagram needs a public HTTPS photo. Set APP_URL to the deployed HTTPS origin.");
    err.status = 422;
    err.code = "PUBLIC_PHOTO_REQUIRED";
    throw err;
  }
  const token = instagramToken();
  const userId = instagramUserId();
  const container = await graphJson(`https://graph.facebook.com/${GRAPH_VERSION}/${encodeURIComponent(userId)}/media`, {
    image_url: imageUrl,
    caption: share.caption,
    access_token: token,
  });
  if (!container?.id) throw new Error("Instagram did not return a media container.");
  const published = await graphJson(
    `https://graph.facebook.com/${GRAPH_VERSION}/${encodeURIComponent(userId)}/media_publish`,
    { creation_id: container.id, access_token: token }
  );
  return published?.id || null;
}

// Owner/admin only: publish a listing to the Facebook Page and/or Instagram
// business account through the official Graph API. Without credentials this
// returns a 200 manual-share fallback (never a 500) so the client can copy the
// caption and link; it never points the client at the facebook.com home feed.
export async function POST(req, ctx) {
  const { id } = await ctx.params;
  const { user, response } = await requireUser(req);
  if (response) return response;

  const db = getDb();
  const row = db.prepare("SELECT * FROM listings WHERE id = ?").get(id);
  if (!row) return fail("Listing not found", 404);
  if (row.landlord_id !== user.id && user.role !== "admin") {
    return fail("Not permitted", 403);
  }

  const { body, error } = await readJson(req);
  if (error) return fail(error);
  const channel = String(body?.channel || "").trim();
  if (!["facebook_page", "instagram"].includes(channel)) {
    return fail("channel must be facebook_page or instagram", 422);
  }

  const base = appBaseUrl(req);
  const share = buildSharePayload(row, base);

  if (channel === "facebook_page") {
    if (!fbPageConfigured()) {
      return ok({
        posted: false,
        configured: false,
        message: "Page posting isn't connected yet. Copy the caption and link and paste them onto the Landlords & Tenants Direct page.",
        composerUrl: pageComposerUrl(),
        pageUrl: fbPageUrl(),
        caption: share.caption,
        channel,
      });
    }
    try {
      const postId = await postToFacebookPage(share);
      audit(user.id, "listing.social_post", "listing", id, { channel, postId });
      return ok({ posted: true, configured: true, postId, channel });
    } catch (e) {
      return fail(`Could not reach Facebook: ${e.message}`, 502, { posted: false, configured: true, channel });
    }
  }

  if (!instagramConfigured()) {
    return ok({
      posted: false,
      configured: false,
      composerUrl: "https://www.instagram.com/",
      caption: share.caption,
      channel,
    });
  }
  try {
    const postId = await postToInstagram(row, share, base);
    audit(user.id, "listing.social_post", "listing", id, { channel, postId });
    return ok({ posted: true, configured: true, postId, channel });
  } catch (e) {
    return fail(`Could not post to Instagram: ${e.message}`, e.status || 502, {
      posted: false,
      configured: true,
      code: e.code,
      channel,
    });
  }
}
