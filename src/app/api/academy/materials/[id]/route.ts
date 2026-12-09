import {getPool} from "@/lib/db/pool";
import {materialIdentity,MATERIAL_ACCESS} from "@/lib/academy/material-access";
export async function GET(req:Request,{params}:{params:Promise<{id:string}>}){
 const {id}=await params;if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id))return new Response(null,{status:404});
 const args=await materialIdentity();const {rows}=await getPool().query("select m.mime,m.bytes from private.academy_materials m where "+MATERIAL_ACCESS+" and m.id=$6",[...args,id]);const row=rows[0];if(!row)return new Response(null,{status:404});
 const bytes=new Uint8Array(row.bytes),headers={"Content-Type":row.mime,"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff","Content-Security-Policy":"sandbox","Accept-Ranges":"bytes"};
 const range=req.headers.get("range");if(range&&row.mime==="video/mp4"){const match=/^bytes=(\d+)-(\d*)$/.exec(range);if(!match)return new Response(null,{status:416,headers:{"Content-Range":"bytes */"+bytes.length}});const start=Number(match[1]),end=Math.min(bytes.length-1,match[2]?Number(match[2]):bytes.length-1);if(start>end||start>=bytes.length)return new Response(null,{status:416,headers:{"Content-Range":"bytes */"+bytes.length}});return new Response(bytes.slice(start,end+1),{status:206,headers:{...headers,"Content-Range":`bytes ${start}-${end}/${bytes.length}`,"Content-Length":String(end-start+1)}});}
 return new Response(bytes,{headers:{...headers,"Content-Length":String(bytes.length)}});
}