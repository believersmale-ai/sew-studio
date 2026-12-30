import {requireAccess} from "@/lib/role-access.guard";
import {getPool} from "@/lib/db/pool";
import sharp from "sharp";
const enabled=()=>process.env.SEW_INVENTORY_PHOTOS_ENABLED==="1";
const MAX_INPUT=2*1024*1024,MAX_OUTPUT=256*1024,STUDIO_QUOTA=25*1024*1024;
const headers={"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"};
async function boundedBody(req:Request){
 const reader=req.body?.getReader();if(!reader)throw Error("Choose a photo.");
 const chunks:Uint8Array[]=[];let size=0;
 try{for(;;){const next=await reader.read();if(next.done)break;size+=next.value.byteLength;if(size>MAX_INPUT){await reader.cancel();throw Error("Choose a photo up to 2 MB.");}chunks.push(next.value);}}finally{reader.releaseLock();}
 if(!size)throw Error("Choose a photo.");
 return Buffer.concat(chunks);
}
export async function GET(_req:Request,{params}:{params:Promise<{id:string}>}){
 const auth=await requireAccess("assets","view");if("error" in auth)return auth.error;
 if(!enabled())return Response.json({error:"Photos are not enabled."},{status:404,headers});
 const {ctx}=auth,{id}=await params;
 const {rows}=await getPool().query("select p.content from private.inventory_item_photos p join public.inventory_items i on i.id=p.item_id and i.shop_id=p.shop_id where i.id=$1 and i.shop_id=$2",[id,ctx.shopId]);
 if(!rows[0])return Response.json({error:"Photo not found."},{status:404,headers});
 return new Response(new Uint8Array(rows[0].content),{headers:{...headers,"Content-Type":"image/jpeg"}});
}
export async function PUT(req:Request,{params}:{params:Promise<{id:string}>}){
 const auth=await requireAccess("assets","edit");if("error" in auth)return auth.error;
 if(!enabled())return Response.json({error:"Private fabric photo storage is not enabled."},{status:403,headers});
 if(req.headers.get("sec-fetch-site")==="cross-site")return Response.json({error:"Invalid origin."},{status:403,headers});
 const {ctx}=auth,{id}=await params;
 let output:Buffer;
 try{
  const bytes=await boundedBody(req);
  const image=sharp(bytes,{limitInputPixels:16000000,failOn:"error"});
  const meta=await image.metadata();
  if(!["jpeg","png","webp"].includes(meta.format??"")||(meta.pages??1)>1)throw Error();
  output=await image.rotate().resize(1024,1024,{fit:"inside",withoutEnlargement:true}).flatten({background:"#ffffff"}).jpeg({quality:75}).toBuffer();
  if(output.byteLength>MAX_OUTPUT)throw Error();
 }catch{return Response.json({error:"Use a JPG, PNG or WebP fabric photo up to 2 MB."},{status:400,headers});}
 const db=await getPool().connect();
 try{
  await db.query("begin");
  await db.query("select pg_advisory_xact_lock(hashtextextended('inventory-photo:'||$1,0))",[ctx.shopId]);
  const item=await db.query("select id from public.inventory_items where id=$1 and shop_id=$2 for update",[id,ctx.shopId]);
  if(!item.rowCount){await db.query("rollback");return Response.json({error:"Stock item not found."},{status:404,headers});}
  const used=await db.query("select coalesce(sum(octet_length(content)),0) as used from private.inventory_item_photos where shop_id=$1 and item_id<>$2",[ctx.shopId,id]);
  if(Number(used.rows[0].used)+output.length>STUDIO_QUOTA){await db.query("rollback");return Response.json({error:"This studio has reached its private photo allowance."},{status:409,headers});}
  await db.query("insert into private.inventory_item_photos(item_id,shop_id,content) values($1,$2,$3) on conflict(item_id) do update set content=excluded.content,updated_at=now() where private.inventory_item_photos.shop_id=excluded.shop_id",[id,ctx.shopId,output]);
  await db.query("commit");return Response.json({ok:true},{headers});
 }catch{await db.query("rollback").catch(()=>{});return Response.json({error:"Could not save the photo."},{status:500,headers});}finally{db.release();}
}
export async function DELETE(req:Request,{params}:{params:Promise<{id:string}>}){
 const auth=await requireAccess("assets","edit");if("error" in auth)return auth.error;
 if(req.headers.get("sec-fetch-site")==="cross-site")return Response.json({error:"Invalid origin."},{status:403,headers});
 const {ctx}=auth,{id}=await params;
 await getPool().query("delete from private.inventory_item_photos where item_id=$1 and shop_id=$2",[id,ctx.shopId]);
 return Response.json({ok:true},{headers});
}
