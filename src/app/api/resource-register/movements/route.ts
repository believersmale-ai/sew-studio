import {getTenant} from "@/lib/db/session";
import {getPool} from "@/lib/db/pool";
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export async function POST(req:Request){
 if(req.headers.get("sec-fetch-site")==="cross-site"||!req.headers.get("content-type")?.startsWith("application/json"))return Response.json({error:"Invalid request"},{status:403});
 const ctx=await getTenant();if(!ctx||ctx.role!=="madam")return Response.json({error:"Owner access required"},{status:403});
 const b=await req.json().catch(()=>null);
 if(!b||typeof b.id!=="string"||!uuid.test(b.id)||typeof b.resourceId!=="string"||!uuid.test(b.resourceId)||typeof b.quantity!=="number"||!Number.isFinite(b.quantity)||b.quantity<=0||b.quantity>100000000||typeof b.note!=="string"||!b.note.trim()||b.note.length>500)return Response.json({error:"Invalid movement"},{status:400});
 if(b.action==="payment"&&(typeof b.postExpense!=="boolean"||typeof b.date!=="string"||!/^20\d{2}-\d{2}-\d{2}$/.test(b.date)))return Response.json({error:"Choose payment date and cash expense posting option"},{status:400});
 if(b.action==="payment"){const d=new Date(b.date+"T00:00:00Z");if(!Number.isFinite(d.getTime())||d.toISOString().slice(0,10)!==b.date||b.date>new Date().toISOString().slice(0,10))return Response.json({error:"Invalid payment date"},{status:400});}
 const c=await getPool().connect();
 try{
 await c.query("begin");
 const {rows:[entry]}=await c.query("select * from private.studio_resource_register where id=$1 and shop_id=$2 for update",[b.resourceId,ctx.shopId]);
 if(!entry){await c.query("rollback");return Response.json({error:"Entry not found"},{status:404});}
 const scale=entry.kind==="remnant"?1000:100;
 if(!(entry.kind==="remnant"?["reuse","disposal"].includes(b.action):b.action==="payment")||Math.abs(b.quantity*scale-Math.round(b.quantity*scale))>0.0001){await c.query("rollback");return Response.json({error:"Invalid action or precision"},{status:400});}
 const {rows:[prior]}=await c.query("select resource_id,action,quantity,note from private.studio_resource_movements where id=$1",[b.id]);
 if(prior){await c.query("rollback");return prior.resource_id===entry.id&&prior.action===b.action&&Number(prior.quantity)===b.quantity&&prior.note===b.note.trim()?Response.json({ok:true}):Response.json({error:"Duplicate request ID"},{status:409});}
 const {rows:[balance]}=await c.query("select ($2::numeric-coalesce(sum(quantity),0))::text as remaining from private.studio_resource_movements where resource_id=$1",[entry.id,entry.quantity]);
 if(entry.state!=="open"||Math.round(b.quantity*scale)>Math.round(Number(balance.remaining)*scale)){await c.query("rollback");return Response.json({error:"Amount exceeds remaining balance or entry is closed"},{status:409});}
 let expenseId:string|null=null;
 if(b.action==="payment"&&b.postExpense===true){
 const {rows:[expense]}=await c.query("insert into private.studio_cash_expenses(shop_id,created_by,spent_on,category,description,amount,currency) values($1,$2,$3,$4,$5,$6,$7) returning id",[ctx.shopId,ctx.userId,b.date,entry.kind==="wage"?"Labour":"Other",("Settlement: "+entry.description+" — "+b.note.trim()).slice(0,500),b.quantity,entry.unit]);
 expenseId=expense.id;
 }
 await c.query("insert into private.studio_resource_movements(id,resource_id,action,quantity,note,cash_expense_id) values($1,$2,$3,$4,$5,$6)",[b.id,entry.id,b.action,b.quantity,b.note.trim(),expenseId]);
 if(Math.round(b.quantity*scale)===Math.round(Number(balance.remaining)*scale))await c.query("update private.studio_resource_register set state='closed',closed_at=now() where id=$1 and shop_id=$2",[entry.id,ctx.shopId]);
 await c.query("commit");return Response.json({ok:true},{status:201});
 }catch(e){await c.query("rollback");throw e;}finally{c.release();}
}
