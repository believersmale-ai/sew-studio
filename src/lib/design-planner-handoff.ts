"use client";
import {useAuth} from "@/stores/auth";
import {useNav} from "@/stores/nav";
import type {DesignPlanning,DesignDocument} from "@/lib/design-planner";
type Scope={ownerId:string;studioId:string};
type Payload={title:string;garment:DesignDocument["garment"];neckline:string;sleeve:string;length:string;planning:DesignPlanning;image:string|null};
type Transfer={scope:Scope;payload:Payload;expires:number;targetId?:string};
let pending:Transfer|null=null, returnTo:{scope:Scope;id:string;expires:number}|null=null;
const now=()=>Date.now();
const active=({ownerId,studioId}:Scope)=>{const user=useAuth.getState().user;return user?.role==="madam"&&user.id===ownerId&&user.shopId===studioId;};
function same(a:Scope,b:Scope){return a.ownerId===b.ownerId&&a.studioId===b.studioId;}
useAuth.subscribe(()=>{if(pending&&!active(pending.scope))pending=null;if(returnTo&&!active(returnTo.scope))returnTo=null;});
useNav.subscribe(state=>{if(returnTo&&state.view!=="style-assist")returnTo=null;});
export function markDesignReturn(scope:Scope,id:string){if(active(scope))returnTo={scope,id,expires:now()+10*60_000};}
export function queueDesignConcept(scope:Scope,payload:Payload){if(!active(scope))return false;const targetId=returnTo&&same(returnTo.scope,scope)&&returnTo.expires>now()?returnTo.id:undefined;returnTo=null;pending={scope,payload,targetId,expires:now()+2*60_000};return true;}
export function takeDesignConcept(scope:Scope){const value=pending;pending=null;return value&&same(value.scope,scope)&&active(scope)&&value.expires>now()?value:null;}
// No names, measurements, customer contact, URL or external request. Only the
// selected garment fields and optional bounded, already-existing data URI move.
export function acceptedConceptSketch(value:unknown):string|null{
 if(typeof value!=="string"||value.length>8_000_030||!/^data:image\/(jpeg|png);base64,[A-Za-z0-9+/]+={0,2}$/.test(value))return null;
 return value;
}
