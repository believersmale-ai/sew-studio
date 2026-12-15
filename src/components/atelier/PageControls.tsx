"use client";
import {useState,useEffect} from "react";
export function usePage<T>(items:T[],size:number,filterKey:string){
 const [index,setIndex]=useState(0);
 useEffect(()=>setIndex(0),[filterKey,size]);
 const pages=Math.max(1,Math.ceil(items.length/size));
 const page=Math.min(index,pages-1);
 return {items:items.slice(page*size,(page+1)*size),page,pages,total:items.length,setPage:setIndex};
}
export function PageControls({page,pages,total,setPage}:{page:number;pages:number;total:number;setPage:(n:number)=>void}){
 return <nav aria-label="Record pages" className="flex items-center justify-between gap-2 border-t px-3 py-2 text-xs"><button type="button" disabled={page===0} onClick={()=>setPage(page-1)} className="min-h-11 rounded border px-3 disabled:opacity-40">Previous</button><span aria-live="polite">{page+1} / {pages} · {total}</span><button type="button" disabled={page>=pages-1} onClick={()=>setPage(page+1)} className="min-h-11 rounded border px-3 disabled:opacity-40">Next</button></nav>;
}
