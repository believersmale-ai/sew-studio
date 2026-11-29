"use client";
import {useState} from "react";
import {apiPost,apiErrorMessage} from "@/lib/api";
export function DesignReviewLink({orderId}:{orderId:string}){
 const [link,setLink]=useState(""),[busy,setBusy]=useState(false),[message,setMessage]=useState("");
 async function act(action:string){if(busy)return;setBusy(true);setLink("");try{const d=await apiPost<{token:string|null}>("/api/orders/"+orderId+"/design-link",{action});if(d.token)setLink(window.location.origin+"/design-review#"+d.token);setMessage(action==="issue"?"Link created; previous unused links revoked.":"Unused links revoked.");}catch(e){setMessage(apiErrorMessage(e,"Unable to confirm operation"));}finally{setBusy(false);}}
 return <div className="my-3 rounded-lg border p-3 space-y-2"><p className="text-sm">Private 48-hour design description review link. Anyone with the link can respond. Share images separately.</p><button disabled={busy} className="mr-3 underline" onClick={()=>void act("issue")}>Create review link</button><button disabled={busy} className="underline" onClick={()=>void act("revoke")}>Revoke unused links</button>{link&&<><input readOnly aria-label="Private design review link" value={link} className="w-full rounded border p-2"/><button onClick={async()=>{try{await navigator.clipboard.writeText(link);setMessage("Copied.");}catch{setMessage("Copy the link manually.");}}}>Copy link</button></>}<p role="status">{message}</p></div>
}
