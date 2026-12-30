import { getPool } from "@/lib/db/pool";
import { requireAccess } from "@/lib/role-access.guard";
import { isInventoryFabric, nextSku, skuPrefix, variantItemName } from "@/lib/inventory-workflow";
const clean=(x:unknown,max=120)=>String(x??"").trim().slice(0,max);
const amount=(x:unknown)=>typeof x==="number"&&Number.isFinite(x)&&x>=0?x:null;
export async function GET() {
 const auth=await requireAccess("assets","view");if("error" in auth)return auth.error;
 const {ctx}=auth;
 const [items,movements]=await Promise.all([
  ctx.db.from("inventory_items").select("*").eq("shop_id",ctx.shopId).order("name"),
  ctx.db.from("inventory_movements").select("*").eq("shop_id",ctx.shopId).order("created_at",{ascending:false}).limit(100),
 ]);
 if(items.error||movements.error)return Response.json({error:"Could not load inventory."},{status:500});
 const preference=(await ctx.db.run("select sku_prefix from public.inventory_preferences where shop_id=$1",[ctx.shopId]))[0];
 const photosEnabled=process.env.SEW_INVENTORY_PHOTOS_ENABLED==="1";
 const photoRows=photosEnabled?(await getPool().query("select item_id,updated_at from private.inventory_item_photos where shop_id=$1",[ctx.shopId])).rows:[];
 const map=new Map(photoRows.map(p=>[p.item_id,String(p.updated_at)]));
 return Response.json({items:(items.data??[]).map(i=>({...i,photoVersion:map.get(i.id)??null})),movements:movements.data??[],photosEnabled,skuPrefix:preference?.sku_prefix??"FAB"},{headers:{"Cache-Control":"private, no-store"}});
}
export async function POST(req:Request){
 const auth=await requireAccess("assets","edit");if("error" in auth)return auth.error;
 const {ctx}=auth,b=await req.json().catch(()=>({}));
 const name=clean(b.name),quantity=amount(b.openingQuantity),reorder=amount(b.reorderLevel),cost=amount(b.unitCost);
 const color=clean(b.variantColor,45),size=clean(b.variantSize,45),category=clean(b.category,60)||"Other";
 const width=b.widthInches==null||b.widthInches===""?null:amount(b.widthInches);
 const prefix=skuPrefix(b.skuPrefix??(isInventoryFabric(category)?"FAB":"STK"));
 if(!name||quantity===null||reorder===null||cost===null||quantity>100000000||reorder>100000000||cost>10000000||!prefix||
    (b.widthInches!=null&&b.widthInches!==""&&(width===null||width<=0||width>1000))||(width!==null&&!isInventoryFabric(category)))
  return Response.json({error:"Enter a name, valid quantities and cost, valid code prefix, and applicable width."},{status:400});
 const variantName=variantItemName(name,color,size);
 try {
  return await ctx.db.withTransaction(async db=>{
   // Serialize the allocation and explicit codes within this studio, not across studios.
   await db.run("select pg_advisory_xact_lock(hashtextextended('inventory-sku:'||$1,0))",[ctx.shopId]);
   const rows=await db.run("select sku from public.inventory_items where shop_id=$1 and sku is not null",[ctx.shopId]);
   const codes=rows.map(x=>String(x.sku));
   const requested=clean(b.sku,60);
   if(requested&&codes.some(code=>code.toUpperCase()===requested.toUpperCase()))
     return Response.json({error:"This stock code already exists in your studio."},{status:409});
   const code=requested||nextSku(prefix,codes);
   const {data,error}=await db.from("inventory_items").insert({
    shop_id:ctx.shopId,name:variantName,sku:code,category,unit:clean(b.unit,20)||"pcs",
    quantity,reorder_level:reorder,unit_cost:cost,location:clean(b.location)||null,
    supplier:clean(b.supplier)||null,notes:clean(b.notes,500)||null,
    variant_group:color||size?name:null,variant_color:color||null,variant_size:size||null,width_inches:width,
   }).select("id,sku").single();
   if(error)throw error;
   if(!requested&&ctx.role==="madam")await db.run("insert into public.inventory_preferences(shop_id,sku_prefix) values($1,$2) on conflict(shop_id) do update set sku_prefix=excluded.sku_prefix",[ctx.shopId,prefix]);
   return Response.json(data,{status:201});
  });
 }catch{return Response.json({error:"Could not create this stock item. Check the item name and code for duplicates."},{status:400});}
}
