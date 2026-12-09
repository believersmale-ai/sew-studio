"use client";
import {useEffect,useState} from "react";
type Material={id:string;title:string;mime:string;program_id:string|null;training_id:string|null};
export function MaterialLibrary({scope}:{scope:"studio"|"session"}){
 const [items,setItems]=useState<Material[]|null>(null),[error,setError]=useState(false);
 useEffect(()=>{let active=true;fetch("/api/academy/materials",{cache:"no-store"}).then(async r=>{if(!r.ok)throw Error();return r.json()}).then(d=>{if(active)setItems(d)}).catch(()=>{if(active)setError(true)});return()=>{active=false}},[]);
 const shown=items?.filter(m=>scope==="studio"?m.program_id:m.training_id);
 return <section className="my-6 space-y-3 rounded-2xl border border-[#E6D6D8] bg-white p-5"><h2 className="text-xl font-semibold text-[#800020]">{scope==="studio"?"Curriculum booklets & learning materials":"My registered training recordings & materials"}</h2>{error?<p role="alert">Unable to load materials.</p>:!shown?<p role="status">Loading materials…</p>:!shown.length?<p className="text-sm text-stone-600">No assigned materials available yet.</p>:shown.map(m=><article key={m.id} className="rounded-xl border p-4"><h3 className="font-semibold">{m.title}</h3>{m.mime==="video/mp4"?<video controls preload="none" className="mt-3 w-full rounded-lg" src={"/api/academy/materials/"+m.id}/>:<a className="mt-2 inline-block text-sm font-semibold text-[#800020] underline" href={"/api/academy/materials/"+m.id} target="_blank" rel="noopener noreferrer">Open PDF booklet</a>}</article>)}</section>
}