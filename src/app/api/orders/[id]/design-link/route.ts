import {randomBytes,createHash} from "node:crypto";
import {getTenant} from "@/lib/db/session";
import {getPool} from "@/lib/db/pool";
export async function POST(req:Request,{params}:{params:Promise<{id:string}>}){
 if(req.headers.get("sec-fetch-site")==="cross-site"||!req.headers.get("content-type")?.startsWith("application/json"))return Response.json({error:"Invalid request"},{status:403});
 const ctx=await getTenant();if(!ctx||ctx.role!=="madam")return Response.json({error:"Owner access required"},{status:403});
 const {id}=await params;const b=await req.json().catch(()=>null);
 if(!b||!["issue","revoke"].includes(b.action))return Response.json({error:"Invalid action"},{status:400});
 const db=await getPool().connect();
 try{await db.query("begin");
 const {rows}=await db.query("select id,garment_design,design_image from public.orders where id::text=$1 and shop_id=$2 for update",[id,ctx.shopId]);
 if(!rows.length){await db.query("rollback");return Response.json({error:"Order not found"},{status:404});}
 await db.query("update private.design_review_links set revoked_at=now() where order_id=$1 and used_at is null and revoked_at is null",[id]);
 let token:string|null=null;
 if(b.action==="issue"){token=randomBytes(32).toString("hex");await db.query("insert into private.design_review_links(token_hash,order_id,issued_by,design_snapshot,image_snapshot) values($1,$2,$3,$4,$5)",[createHash("sha256").update(token).digest("hex"),id,ctx.userId,rows[0].garment_design,rows[0].design_image]);}
 await db.query("commit");return Response.json({token},{headers:{"Cache-Control":"no-store"}});
 }catch(e){await db.query("rollback");throw e;}finally{db.release();}
}
