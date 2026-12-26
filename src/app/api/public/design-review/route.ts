import {getPlanEntitlements} from "@/lib/plans";
import {createHash,randomUUID} from "node:crypto";
import {getPool} from "@/lib/db/pool";
const headers={"Cache-Control":"no-store"};
export async function POST(req:Request){
 if(req.headers.get("sec-fetch-site")==="cross-site"||!req.headers.get("content-type")?.startsWith("application/json"))return Response.json({error:"Invalid request"},{status:403,headers});
 const b=await req.json().catch(()=>null);
 if(!b||typeof b.token!=="string"||!/^[a-f0-9]{64}$/.test(b.token)||!["view","respond"].includes(b.action))return Response.json({error:"Invalid request"},{status:400,headers});
 const hash=createHash("sha256").update(b.token).digest("hex");
 const db=await getPool().connect();
 try{await db.query("begin");
 const {rows}=await db.query("select l.order_id,l.issued_by,l.design_snapshot,l.image_snapshot,o.status,s.plan,s.trial_ends_at,s.subscription_ends_at from private.design_review_links l join public.orders o on o.id=l.order_id join public.shops s on s.id=o.shop_id where l.token_hash=$1 and l.used_at is null and l.revoked_at is null and l.expires_at>now() and s.suspended_at is null and l.design_snapshot=o.garment_design and l.image_snapshot is not distinct from o.design_image for update of o,l for share of s",[hash]);
 if(!rows.length){await db.query("rollback");return Response.json({error:"Link unavailable or design changed. Contact your studio."},{status:410,headers});}
 const row=rows[0];
 if(b.action==="view"){await db.query("commit");return Response.json({design:row.design_snapshot,status:row.status,hasImage:!!row.image_snapshot},{headers});}
 if(!getPlanEntitlements(row.plan,row.trial_ends_at,new Date(),null,row.subscription_ends_at).canWrite("orders")){await db.query("rollback");return Response.json({error:"This studio cannot receive new design responses. Contact the studio."},{status:409,headers});}
 if(!["approved","changes_requested"].includes(b.decision)||typeof b.note!=="string"||b.note.length>1500||(b.decision==="changes_requested"&&!b.note.trim())||b.design!==row.design_snapshot){await db.query("rollback");return Response.json({error:"Review the design and provide a valid response"},{status:400,headers});}
 await db.query("insert into private.order_design_decisions(id,order_id,recorded_by,design_snapshot,image_snapshot,decision,evidence,source) values($1,$2,$3,$4,$5,$6,$7,'private_link')",[randomUUID(),row.order_id,row.issued_by,row.design_snapshot,row.image_snapshot,b.decision,"Private link response (identity not independently verified): "+(b.note.trim()||"Confirmed design description")]);
 await db.query("update private.design_review_links set used_at=now() where token_hash=$1",[hash]);await db.query("commit");return Response.json({ok:true},{headers});
 }catch(e){await db.query("rollback");throw e;}finally{db.release();}
}
