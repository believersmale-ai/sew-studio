import type { NextRequest } from "next/server";
import { privateJson, privateResponseHeaders } from "@/lib/private-response";
import { recordPreparedExport } from "@/lib/studio-export-audit.server";
import { getTenant } from "@/lib/db/session";

// GET /api/export/customers | /api/export/orders  →  CSV download.
// Owner-only, read-only. Remains available for view-only studios.

const CUSTOMER_COLUMNS: [string, string][] = [
  ["Name", "name"], ["Phone", "phone"], ["WhatsApp", "whatsapp"], ["Email", "email"],
  ["Gender", "gender"], ["City", "city"], ["Country", "country"], ["Customer type", "customer_type"],
  ["Status", "status"], ["Entry source", "entry_source"], ["Referred by", "referred_by"],
  ["Notes", "notes"], ["Created", "created_at"],
];

// Cells starting with = + - @ are treated as formulas by spreadsheets; neutralise them.
function cell(value: unknown): string {
  if (value === null || value === undefined) return "";
  let text = String(value);
  if (/^[\s\uFEFF]*[=+\-@]/.test(text) || /^[\u0000-\u001f\u007f]/.test(text)) text = `'${text}`;
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}
const row = (values: unknown[]) => values.map(cell).join(",");

export async function GET(_req: NextRequest, { params }: { params: Promise<{ kind: string }> }) {
  const { kind } = await params;
  // Block unsolicited cross-site browser downloads; direct/older clients may
  // not have Fetch Metadata headers, but still need the owner session.
  if (_req.headers.get("sec-fetch-site")==="cross-site") return privateJson({error:"Forbidden"},403);
  const ctx=await getTenant();
  if(!ctx) return privateJson({error:"Unauthorized"},401);
  if(ctx.role!=="madam") return privateJson({error:"Only the studio owner can export customer or order data."},403);
  if(kind!=="customers" && kind!=="orders") return privateJson({error:"Unknown export."},404);
  try {
    let lines:string[];
    if(kind==="customers"){
      const {data,error}=await ctx.db.from("customers").select(CUSTOMER_COLUMNS.map(([,k])=>k).join(",")).eq("shop_id",ctx.shopId).order("created_at",{ascending:false});
      if(error) throw Error("export-read");
      lines=[row(CUSTOMER_COLUMNS.map(([h])=>h)),...(data??[]).map((c:Record<string,unknown>)=>row(CUSTOMER_COLUMNS.map(([,k])=>c[k])))];
    }else{
      const {data,error}=await ctx.db.from("orders")
        .select("garment_design,status,priority,order_date,delivery_date,selling_price,fabric_cost,labour_cost,other_cost,markup_percent,notes,customer:customers(name,phone),payments(amount)")
        .eq("shop_id",ctx.shopId).order("created_at",{ascending:false});
      if(error) throw Error("export-read");
      const header=["Customer","Phone","Garment","Status","Priority","Order date","Delivery date","Selling price","Paid","Balance","Fabric cost","Labour cost","Other cost","Mark-up %","Notes"];
      lines=[row(header),...(data??[]).map((o:Record<string,any>)=>{
        const paid=Array.isArray(o.payments)?o.payments.reduce((n:number,p:{amount:number})=>n+Number(p.amount||0),0):0;
        return row([o.customer?.name,o.customer?.phone,o.garment_design,o.status,o.priority,o.order_date,o.delivery_date,
          o.selling_price,paid,Number(o.selling_price||0)-paid,o.fabric_cost,o.labour_cost,o.other_cost,o.markup_percent,o.notes]);
      })];
    }
    // No bytes are released when audit storage is unavailable or ownership
    // has been revoked during the read. Do not log query or CSV contents.
    if(!await recordPreparedExport(ctx,kind,lines.length-1)) return privateJson({error:"Export is no longer authorized."},403);
    const stamp=new Date().toISOString().slice(0,10);
    return new Response("\uFEFF"+lines.join("\r\n"),{headers:{
      ...privateResponseHeaders,
      "Content-Type":"text/csv; charset=utf-8",
      "Content-Disposition":`attachment; filename="sewsiness-${kind}-${stamp}.csv"`,
    }});
  }catch{
    console.warn("[studio-export] Could not prepare audited export.");
    return privateJson({error:"Could not prepare a secure export. Try again later."},503);
  }
}
