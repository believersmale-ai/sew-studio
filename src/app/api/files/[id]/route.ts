import { getPool } from "@/lib/db/pool";
import { getTenant } from "@/lib/db/session";
import { bearerPortalToken,isPortalToken } from "@/lib/customer-portal-token";
import { privateResponseHeaders } from "@/lib/private-response";

// GET /api/files/<id> — serves an uploaded picture.
// Access rules (the UUID alone is NOT a credential):
//   1. a signed-in, active member of the shop that owns the upload; or
//   2. a customer-portal visitor presenting ?t=<portal token>, but only for
//      pictures attached to that customer's own orders.
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const notFound = () => new Response("Not found", { status: 404, headers:privateResponseHeaders });

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID.test(id)) return notFound();
  const pool = getPool();
  const { rows } = await pool.query(
    `select shop_id, content_type, bytes from public.uploads where id = $1`,
    [id]
  );
  const row = rows[0];
  if (!row) return notFound();

  let allowed = false;
  const ctx = await getTenant();
  if (ctx && ctx.shopId === row.shop_id) allowed = true;

  if (!allowed) {
    const token = req.headers.has("authorization") ? bearerPortalToken(req) : new URL(req.url).searchParams.get("t");
    if (isPortalToken(token)) {
      const { rows: hit } = await pool.query(
        `select 1
           from public.customers c
           join public.shops sh on sh.id=c.shop_id and sh.suspended_at is null
           join public.orders o on o.customer_id=c.id and o.shop_id=c.shop_id
          where c.portal_token = $1 and c.shop_id = $2
            and split_part(o.design_image, '?', 1) = $3
          limit 1`,
        [token, row.shop_id, `/api/files/${id}`]
      );
      allowed = hit.length > 0;
    }
  }
  // Public catalogue photos only: the upload must belong to the publishing
  // studio and be explicitly referenced by a currently visible product.
  // Never grant anonymous access to arbitrary studio uploads.
  if (!allowed && ["image/jpeg", "image/png", "image/webp", "image/gif"].includes(row.content_type)) {
    const { rows: published } = await pool.query(
      `select 1 from public.rtw_products p
        join public.shops s on s.id = p.shop_id
        where p.shop_id = $1 and p.published = true
          and p.archived_at is null and s.suspended_at is null
          and (split_part(p.image_url, '?', 1) = $2
            or exists (
              select 1 from jsonb_array_elements_text(
                case when jsonb_typeof(to_jsonb(p.gallery_images)) = 'array'
                  then to_jsonb(p.gallery_images) else '[]'::jsonb end
              ) as photo(url)
              where split_part(photo.url, '?', 1) = $2
            ))
        limit 1`,
      [row.shop_id, `/api/files/${id}`]
    );
    allowed = published.length > 0;
  }
  if (!allowed) return notFound(); // don't reveal whether the file exists

  return new Response(new Uint8Array(row.bytes), {
    headers: {
      "Content-Type": row.content_type,
      ...privateResponseHeaders,
    },
  });
}
