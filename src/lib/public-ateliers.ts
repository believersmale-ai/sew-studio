import { getPool } from "@/lib/db/pool";

export type PublicAtelier = { id: string; name: string; slug: string | null; items: number; preview: string | null; preview_product_id: string | null; preview_title: string | null };

export async function listPublicAteliers(limit = 60, order: "name" | "recent" = "name"): Promise<PublicAtelier[]> {
  const { rows } = await getPool().query<PublicAtelier>(
    `select s.id, s.name, s.slug, count(p.id)::integer as items,
       (array_agg(p.image_url order by p.created_at desc, p.id) filter (where nullif(p.image_url, '') is not null))[1] as preview,
       (array_agg(p.id order by p.created_at desc, p.id) filter (where nullif(p.image_url, '') is not null))[1] as preview_product_id,
       (array_agg(p.title order by p.created_at desc, p.id) filter (where nullif(p.image_url, '') is not null))[1] as preview_title
     from public.shops s join public.rtw_products p on p.shop_id=s.id
     where p.published=true and p.archived_at is null and s.suspended_at is null
       and exists (select 1 from public.rtw_variants v where v.product_id=p.id and v.stock>0)
     group by s.id,s.name,s.slug
     order by ${order === "recent" ? "max(p.created_at) desc, " : ""}s.name asc, s.id
     limit $1`, [limit]
  );
  return rows;
}
