"use client";
import {useState} from "react";
import {apiPost,apiErrorMessage} from "@/lib/api";
export function MeasurementLink({customerId}:{customerId:string}){
 const [link,setLink]=useState(""),[busy,setBusy]=useState(false),[message,setMessage]=useState("");
 async function act(action:string){if(busy)return;setBusy(true);setLink("");try{const result=await apiPost<{token:string|null}>("/api/customers/"+customerId+"/measurement-link",{action});if(result.token)setLink(window.location.origin+"/remote-measurements#"+result.token);setMessage(action==="issue"?"Private link created. Previous unused links revoked.":"Unused links revoked.");}catch(e){setMessage(apiErrorMessage(e,"Unable to confirm link operation"));}finally{setBusy(false);}}
 return <div className="my-3 space-y-2 rounded-lg border p-3"><p className="text-sm">Create a single-use link valid for 48 hours. Share privately with the intended customer; anyone holding the link can submit.</p><button disabled={busy} className="mr-3 underline" onClick={()=>void act("issue")}>Create new link</button><button disabled={busy} className="underline" onClick={()=>void act("revoke")}>Revoke unused links</button>{link&&<><input readOnly value={link} className="w-full rounded border p-2 text-sm" aria-label="Private submission link"/><button onClick={async()=>{try{await navigator.clipboard.writeText(link);setMessage("Copied.");}catch{setMessage("Select and copy the link manually.");}}}>Copy link</button></>}<p role="status">{message}</p></div>
}
