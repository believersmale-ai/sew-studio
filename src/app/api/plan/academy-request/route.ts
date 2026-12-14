import {NextResponse} from "next/server";
import {getTenant} from "@/lib/db/session";
import {getPool} from "@/lib/db/pool";
export async function GET(){
 const t=await getTenant();if(!t||t.role!=="madam")return NextResponse.json({error:"Forbidden"},{status:403});
 const {rows}=await getPool().query("select coalesce(s.academy_enabled,exists(select 1 from public.profiles p where p.shop_id=s.id and p.role in ('trainer','trainee') and p.is_active=true)) as enabled,(select status from private.academy_access_requests where shop_id=s.id::text order by id desc limit 1) as status from public.shops s where s.id=$1",[t.shopId]);
 return NextResponse.json(rows[0]??{enabled:false,status:null});
}
export async function POST(){
 const t=await getTenant();if(!t||t.role!=="madam")return NextResponse.json({error:"Forbidden"},{status:403});
 const {rows}=await getPool().query("insert into private.academy_access_requests(shop_id,requested_by) select id::text,$2 from public.shops where id=$1 and not coalesce(academy_enabled,exists(select 1 from public.profiles p where p.shop_id=shops.id and p.role in ('trainer','trainee') and p.is_active=true)) on conflict(shop_id) where status='pending' do nothing returning id::text",[t.shopId,t.userId]);
 return rows.length?NextResponse.json({ok:true},{status:201}):NextResponse.json({error:"Academy already enabled or request pending."},{status:409});
}
