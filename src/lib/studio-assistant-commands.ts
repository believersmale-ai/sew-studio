import type {ViewKey} from "@/stores/nav";
import type {MenuKey} from "@/lib/menu-config";
import type {NavigationItem} from "@/lib/workspace-navigation";
export type StudioCommand={destination:ViewKey;label:string;params?:Record<string,string>;requireWrite?:MenuKey;menu:ViewKey};
const open=(destination:ViewKey,label:string,params?:Record<string,string>):StudioCommand=>({destination,menu:destination,label,params});
const commands:Record<string,StudioCommand>={
  dashboard:open("dashboard","Dashboard"),home:open("dashboard","Dashboard"),orders:open("orders","Orders"),
  "overdue orders":open("orders","Overdue orders",{deadline:"late"}),"late orders":open("orders","Overdue orders",{deadline:"late"}),"orders due soon":open("orders","Orders due soon",{deadline:"soon"}),
  customers:open("customers","Customers"),measurements:open("customers","Customers (open a customer’s measurements)"),
  "production board":open("board","Production board"),fittings:open("fittings","Fittings"),tasks:open("tasks","Tasks"),
  costing:open("costing","Costing"),"true cost":open("costing","Costing"),finance:open("payments","Finance"),payments:open("payments","Finance"),
  inventory:open("assets","Inventory"),stock:open("assets","Inventory"),academy:open("curriculum","Academy courses"),courses:open("curriculum","Academy courses"),
  "training progress":open("progress","Training progress"),"style assist":open("style-assist","Style Assist"),
  "new order":{destination:"new-order",menu:"orders",label:"New order form",requireWrite:"orders"},
  "add customer":{destination:"customers",menu:"customers",label:"Customer form",params:{add:"1"},requireWrite:"customers"},
  "take measurement":{destination:"customers",menu:"customers",label:"Choose customer for measurement",params:{measure:"1"},requireWrite:"customers"},
  "record payment":open("payments","Finance (choose the payment record yourself)"),
};
const normalize=(value:string)=>value.toLowerCase().trim().replace(/[.?!]+$/g,"").replace(/\s+/g," ").replace(/^(?:please )?(?:open|show me|show|take me to|go to|view) (?:the )?/,"");
export function resolveStudioCommand(text:string,visible:readonly NavigationItem[],mayWrite:(key:MenuKey)=>boolean){
  // Explicit exact allowlist only. Never extract or execute commands from an
  // AI response, arbitrary URL, unrecognized instruction or free-form object.
  if(text.length>160)return null;
  const key=normalize(text);if(!Object.hasOwn(commands,key))return null;
  const item=commands[key];if(!visible.some(v=>v.to===item.menu&&!v.params))return null;
  if(item.requireWrite&&!mayWrite(item.requireWrite))return null;
  return item;
}
