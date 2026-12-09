"use client";
import {useEffect,useState} from "react";
type Certificate={id:string;verification_code:string;recipient_name:string;programme_title:string;issued_at:string;revoked_at:string|null};
export function MyCertificates(){
 const [rows,setRows]=useState<Certificate[]|null>(null),[error,setError]=useState("");
 useEffect(()=>{let active=true;fetch("/api/academy/certificates",{cache:"no-store"}).then(async r=>{if(!r.ok)throw Error("Unable to load certificates");return r.json()}).then(d=>{if(active)setRows(d)}).catch(e=>{if(active)setError(e.message)});return()=>{active=false}},[]);
 return <section className="my-5 space-y-3 rounded-xl border bg-white p-5"><h2 className="text-xl font-semibold text-[#800020]">My certificates</h2>{error?<p role="alert">{error}</p>:!rows?<p role="status">Loading certificates…</p>:rows.length===0?<p>Your certificates will appear here after Academy Administrator approval.</p>:<div className="grid gap-3 sm:grid-cols-2">{rows.map(c=><article key={c.id} className="space-y-2 rounded-lg border border-[#b89548] p-4"><p className="text-xs font-semibold text-[#800020]">SEWSINESS ACADEMY</p><h3 className="font-semibold">{c.programme_title}</h3><p>{c.recipient_name}</p><p className="text-sm">Issued: {new Date(c.issued_at).toLocaleDateString()}</p><p className="text-sm font-semibold">{c.revoked_at?"Revoked":"Issued"}</p><p className="break-all text-xs">Certificate ID: {c.id}</p></article>)}</div>}</section>
}
