/** Pure inventory rules shared by the form, API and tests. */
export const INVENTORY_ORDER_STATUSES = ["Confirmed","Deposit Paid","In Production","Fitting","Alterations","Ready"] as const;
export const eligibleInventoryOrder = (s: unknown) => INVENTORY_ORDER_STATUSES.some(x=>x===s);
export const isInventoryFabric = (category: unknown) => ["Fabric","Lining","Interfacing"].includes(String(category));
export const roundMoney = (n:number) => Math.round((n+Number.EPSILON)*100)/100;
export const roundQuantity = (n:number) => Math.round((n+Number.EPSILON)*1000)/1000;
export function weightedReceiptCost(beforeQuantity:number,beforeCost:number,receivedQuantity:number,receivedCost:number) {
  return roundMoney((beforeQuantity*beforeCost+receivedQuantity*receivedCost)/(beforeQuantity+receivedQuantity));
}
export function skuPrefix(value:unknown):string|null {
  const s=String(value??"").trim().toUpperCase();
  return /^[A-Z][A-Z0-9]{0,11}$/.test(s)?s:null;
}
export function nextSku(prefix:string,existing:string[]):string {
  const pattern=new RegExp("^"+prefix+"-([0-9]+)$","i");
  let largest=0;
  const used=new Set(existing.map(x=>x.toUpperCase()));
  for(const sku of existing){const match=sku.match(pattern);const n=match?Number(match[1]):0;if(Number.isSafeInteger(n)&&n<1e12)largest=Math.max(largest,n);}
  let i=largest+1;while(used.has(prefix+"-"+String(i).padStart(3,"0")))i++;
  return prefix+"-"+String(i).padStart(3,"0");
}
export function variantItemName(name:string,color:string,size:string) {
  return [name,color,size].filter(Boolean).join(" · ");
}
export function stockCountDelta(expected:number,counted:number) {
  return roundQuantity(counted-expected);
}

/** Track physical consumption separately from agreed estimates. When the owner
 * chooses ledger-based reconciliation, replace (never add to) the materials
 * and wastage lines. Untracked materials can be added explicitly by the owner. */
export function applyTrackedMaterialCost<T extends {key:string;amount:number;label:string}>(lines:T[],tracked:number):T[]{
 if(!Number.isFinite(tracked)||tracked<0||!lines.some(line=>line.key==="materials"))throw Error("Invalid material cost reconciliation.");
 return lines.map(line=>line.key==="materials"?{...line,amount:roundMoney(tracked)}:line.key==="wastage"?{...line,amount:0}:line);
}

/** Inventory valuations must show the actual pesewas/cents, not the rounded
 * dashboard display used elsewhere in the app. */
export function formatInventoryMoney(value:number,currency="GHS"){
 const code=/^[A-Z]{3}$/.test(currency)?currency:"GHS";
 return new Intl.NumberFormat("en-GB",{style:"currency",currency:code,minimumFractionDigits:2,maximumFractionDigits:2}).format(value);
}
