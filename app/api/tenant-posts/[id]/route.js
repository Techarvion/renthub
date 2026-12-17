import { getDb, now, audit } from "@/lib/db.js";
import { requireUser, readJson, fail, ok, publicTenantPost } from "@/lib/http.js";
import { validateTenantPost, TENANT_POST_STATUSES, TENANT_POST_VISIBILITIES } from "@/lib/validate.js";

export const dynamic = "force-dynamic";

export async function PATCH(req, ctx) {
  const { id } = await ctx.params;
  const { user, response } = await requireUser(req);
  if (response) return response;
  const db = getDb();
  const row = db.prepare("SELECT * FROM tenant_posts WHERE id = ?").get(id);
  if (!row) return fail("Post not found", 404);
  if (row.tenant_id !== user.id && user.role !== "admin") return fail("Not permitted", 403);
  const { body, error } = await readJson(req);
  if (error) return fail(error);
  if (!body || typeof body !== "object") return fail("Invalid body", 422);

  // Merge incoming edits over the stored row and re-run the same validation as
  // create, so a partial update can never store an invalid request.
  const merged = {
    propertyType: body.propertyType !== undefined ? body.propertyType : row.property_type,
    beds: body.beds !== undefined ? body.beds : row.beds,
    parking: body.parking !== undefined ? body.parking : row.parking,
    petFriendly: body.petFriendly !== undefined ? body.petFriendly : row.pet_friendly,
    suburb: body.suburb !== undefined ? body.suburb : row.suburb,
    maxRentPerWeek: body.maxRentPerWeek !== undefined ? body.maxRentPerWeek : Math.round(row.max_rent_per_week / 100),
    baths: body.baths !== undefined ? body.baths : row.baths,
    minRentPerWeek: body.minRentPerWeek !== undefined
      ? body.minRentPerWeek
      : (row.min_rent_per_week != null ? Math.round(row.min_rent_per_week / 100) : undefined),
    moveInDate: body.moveInDate !== undefined ? body.moveInDate : row.move_in_date,
    occupants: body.occupants !== undefined ? body.occupants : row.occupants,
    contactPreference: body.contactPreference !== undefined ? body.contactPreference : row.contact_preference,
    bio: body.bio !== undefined ? body.bio : row.bio,
  };
  if (body.minRentPerWeek === null) merged.minRentPerWeek = undefined;
  const { errors, value } = validateTenantPost(merged);
  if (errors.length) return fail(errors[0], 422, { errors });

  let status = row.status;
  let fulfilledAt = row.fulfilled_at ?? null;
  if (body.status !== undefined) {
    if (!TENANT_POST_STATUSES.includes(body.status)) return fail("status must be active|fulfilled|closed", 422);
    status = body.status;
    if (status === "fulfilled") fulfilledAt = row.fulfilled_at || now();
    else fulfilledAt = null;
  }
  let visibility = row.visibility || "public";
  if (body.visibility !== undefined) {
    if (!TENANT_POST_VISIBILITIES.includes(body.visibility)) return fail("visibility must be public|hidden", 422);
    visibility = body.visibility;
  }
  let expiresAt = row.expires_at;
  if (status === "active" && (!expiresAt || expiresAt <= now())) expiresAt = now() + 14 * 24 * 60 * 60 * 1000;

  db.prepare(
    `UPDATE tenant_posts SET property_type = ?, beds = ?, parking = ?, pet_friendly = ?, suburb = ?, postcode = ?,
       lat = ?, lng = ?, max_rent_per_week = ?, min_rent_per_week = ?, baths = ?, move_in_date = ?, occupants = ?,
       contact_preference = ?, bio = ?, status = ?, visibility = ?, fulfilled_at = ?, expires_at = ?
     WHERE id = ?`
  ).run(
    value.propertyType, value.beds, value.parking, value.petFriendly, value.suburb, value.postcode, value.lat,
    value.lng, value.maxRentPerWeek, value.minRentPerWeek, value.baths, value.moveInDate, value.occupants,
    value.contactPreference, value.bio, status, visibility, fulfilledAt, expiresAt, id
  );
  audit(user.id, "tenant_post.update", "tenant_post", id, { status, visibility });
  const updated = db.prepare("SELECT * FROM tenant_posts WHERE id = ?").get(id);
  return ok({ post: publicTenantPost(updated) });
}

export async function DELETE(req, ctx) {
  const { id } = await ctx.params;
  const { user, response } = await requireUser(req);
  if (response) return response;
  const db = getDb();
  const row = db.prepare("SELECT * FROM tenant_posts WHERE id = ?").get(id);
  if (!row) return fail("Post not found", 404);
  if (row.tenant_id !== user.id && user.role !== "admin") return fail("Not permitted", 403);
  db.prepare("DELETE FROM tenant_posts WHERE id = ?").run(id);
  audit(user.id, "tenant_post.delete", "tenant_post", id, { suburb: row.suburb });
  return ok({ deleted: true, id });
}
