import { getPool } from "@/lib/db/pool";
import type { TenantContext } from "@/lib/db/session";
import { serializeTrainingProgram } from "@/lib/db/serializers";

/** Explicit scope for both metadata and cohort membership, including preserved historic shared assignments. */
export async function studioProgrammes(ctx: TenantContext, id: string|null = null) {
  const { rows } = await getPool().query(`
    select p.*,
      coalesce((select jsonb_agg(to_jsonb(u) order by u.order_index,u.id)
      from public.competency_units u where u.program_id=p.id and u.shop_id is not distinct from p.shop_id),'[]'::jsonb) as units,
      coalesce((select jsonb_agg(jsonb_build_object('id',u.id,'fullName',u.full_name) order by u.id)
      from public.profiles u where u.shop_id=$1 and u.program_id=p.id and u.role='trainee' and u.is_active
      and ($3 in ('madam','trainer') or u.id=$2)),'[]'::jsonb) as cohort
      from public.training_programs p
      where ($4::uuid is null or p.id=$4)
      and (p.shop_id=$1 or p.shop_id is null)
      and (
        (p.shop_id=$1 and p.withdrawn_at is null and $3 in ('madam','trainer'))
        or exists(select 1 from public.profiles u where u.shop_id=$1 and u.program_id=p.id and u.role='trainee'
          and u.is_active and ($3 in ('madam','trainer') or u.id=$2))
      )
      order by p.created_at desc,p.id`, [ctx.shopId,ctx.userId,ctx.role,id]);
  return rows.map(p => ({ ...serializeTrainingProgram({...p, _traineeCount:p.cohort.length}), trainees:p.cohort }));
}
