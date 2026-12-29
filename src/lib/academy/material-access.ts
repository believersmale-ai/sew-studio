import { studioAcademyAccess } from "@/lib/academy/studio-access";
import {getVerifiedEmailLearner} from "@/lib/academy/auth";
import {getTenant,getSystemAdminSession} from "@/lib/db/session";
import {adminHasArea} from "@/lib/admin-access";
export async function materialIdentity(){
 const [learner,tenant,admin]=await Promise.all([getVerifiedEmailLearner(),getTenant(),getSystemAdminSession()]);
 const allowedTenant=tenant && await studioAcademyAccess(tenant) ? tenant : null;
 return [!!admin&&adminHasArea(admin,"academy"),allowedTenant?.shopId??null,allowedTenant?.userId??null,allowedTenant?.role??null,learner && (!tenant || learner.email.toLowerCase() === tenant.email.toLowerCase()) ? learner.email : null];
}
export const MATERIAL_ACCESS=`(m.withdrawn_at is null and ($1::boolean or exists(select 1 from public.training_programs p where p.id=m.program_id and ($2::uuid is not null and (p.shop_id is null or p.shop_id=$2::uuid)) and (($4::text='trainer' and ((p.shop_id=$2::uuid and p.withdrawn_at is null) or exists(select 1 from public.profiles enrolled where enrolled.shop_id=$2::uuid and enrolled.program_id=p.id and enrolled.role='trainee' and enrolled.is_active))) or ($4::text='trainee' and m.audience in ('training','assignment','pattern','booklet') and exists(select 1 from public.profiles u where u.id=$3::uuid and u.shop_id=$2::uuid and u.program_id=p.id)))) or exists(select 1 from private.training_interest_allocations a join private.training_interest i on i.id=a.interest_id where a.training_id=m.training_id and i.status='admitted' and lower(i.email)=lower($5::text))))`;
