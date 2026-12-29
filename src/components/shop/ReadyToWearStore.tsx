"use client";
import { BrandLogo } from "@/components/atelier/BrandMark";
import { useEffect, useRef, useState } from "react";
import { ReadyToWearCheckout, type CheckoutProduct as Product, type DeliveryDetails } from "./ReadyToWearCheckout";
export default function ReadyToWearStore({shopId}:{shopId:string}){
 const [paymentMethod,setPaymentMethod]=useState<"manual"|"paystack">("manual"),[manualOrder,setManualOrder]=useState<{id:string;phone:string}|null>(null),[manualChannel,setManualChannel]=useState("Mobile Money"),[manualReference,setManualReference]=useState(""),[manualNote,setManualNote]=useState(""),[checkoutEnabled,setCheckoutEnabled]=useState(false),[products,setProducts]=useState<Product[]>([]),[loading,setLoading]=useState(true),[selected,setSelected]=useState<Product|null>(null),[variant,setVariant]=useState(""),[qty,setQty]=useState(1),[busy,setBusy]=useState(false),[error,setError]=useState(""),[confirmation,setConfirmation]=useState("");
 const [atelier,setAtelier]=useState("");
 const working=useRef(false);
 const returnFocus=useRef<HTMLElement|null>(null);
 const shopHeading=useRef<HTMLHeadingElement>(null);
 const [saved,setSaved]=useState<string[]>([]);
 const [savedOnly,setSavedOnly]=useState(false);
 const [size,setSize]=useState("all");
 useEffect(()=>{setSaved([]);setSavedOnly(false);setSize("all");},[shopId]);
  function toggleSaved(id:string){setSaved(old=>old.includes(id)?old.filter(x=>x!==id):[...old,id]);}

 const [search,setSearch]=useState(""),[category,setCategory]=useState("all"),[availableOnly,setAvailableOnly]=useState(true),[sort,setSort]=useState("default"),[retry,setRetry]=useState(0),[loadFailed,setLoadFailed]=useState(false);
 const shown=products.filter(p=>(!savedOnly||saved.includes(p.id))&&(size==="all"||p.variants.some(v=>v.size===size&&v.stock>0))&&(category==="all"||p.category===category)&&(!availableOnly||p.variants.some(v=>v.stock>0))&&`${p.title} ${p.description} ${p.category} ${p.collection_name||""}`.toLowerCase().includes(search.trim().toLowerCase())).sort((a,b)=>sort==="low"?Number(a.price)-Number(b.price):sort==="high"?Number(b.price)-Number(a.price):0);
 const [form,setForm]=useState<DeliveryDetails>({name:"",phone:"",email:"",address:"",city:"",notes:""});
 useEffect(()=>{let active=true;setLoading(true);setLoadFailed(false);setError("");fetch(`/api/ready-to-wear/shop/${shopId}`).then(async r=>{const d=await r.json();if(!r.ok)throw Error(d.error||"Unable to load shop");return d;}).then(d=>{if(!active)return;if(Array.isArray(d.products)){setProducts(d.products);setAtelier(typeof d.shopName==="string"?d.shopName:"");setCheckoutEnabled(d.checkoutEnabled===true);if(d.checkoutEnabled!==true)setPaymentMethod("manual");const requested=new URLSearchParams(window.location.search).get("product");const chosen=d.products.find((p:Product)=>p.id===requested);if(chosen){returnFocus.current=shopHeading.current;setSelected(chosen);setVariant("");setQty(1)}}else throw Error(d.error||"Unable to load shop")}).catch(()=>{if(active){setLoadFailed(true);setError("Unable to load shop");}}).finally(()=>{if(active)setLoading(false)});return()=>{active=false}},[shopId,retry]);
 function openProduct(product:Product, trigger:HTMLElement){
   if(!product.variants.some(v=>v.stock>0))return;
   returnFocus.current=trigger;setSelected(product);setVariant("");setQty(1);setError("");
 }
 async function checkout(event: React.FormEvent<HTMLFormElement>) {
  event.preventDefault();
  if (working.current || busy || !selected || !variant) return;
  const stock = selected.variants.find(option => option.id === variant)?.stock ?? 0;
  if (!Number.isInteger(qty) || qty < 1 || qty > Math.min(20, stock)) {
    setError("Choose a valid quantity for the available stock.");
    return;
  }
  if (paymentMethod === "paystack" && !checkoutEnabled) {
    setError("Online checkout is unavailable. Choose manual payment.");
    return;
  }
  working.current = true;
  setBusy(true);
  setError("");
  let savedOrderId: string | null = null;
  try {
    const response = await fetch(`/api/ready-to-wear/shop/${shopId}`, {
      method:"POST", headers:{"Content-Type":"application/json"},
      body:JSON.stringify({...form,productId:selected.id,variantId:variant,quantity:qty,expectedUnitMinor:Math.round(Number(selected.price)*100),paymentMethod}),
    });
    const order = await response.json();
    if (!response.ok) throw Error(order.error || "Order failed");
    savedOrderId = order.orderId;
    returnFocus.current = shopHeading.current;
    setSelected(null);
    setProducts(items=>items.map(p=>({...p,variants:p.variants.map(v=>v.id===variant?{...v,stock:Math.max(0,v.stock-qty)}:v)})));
    if (paymentMethod === "manual") {
      setManualOrder({id:order.orderId,phone:form.phone});
      setConfirmation(`Order ${order.orderId} placed for GHS ${order.total}. Contact the atelier for verified payment instructions. Submit your transaction reference only after transferring funds.`);
      window.scrollTo({ top: 0 });
      return;
    }
    setConfirmation(`Order ${order.orderId} created. Redirecting to secure Paystack checkout…`);
    const pay = await fetch("/api/ready-to-wear/payments/initialize", {
      method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify({orderId:order.orderId,phone:form.phone}),
    });
    const payment = await pay.json();
    if (!pay.ok || !payment.authorizationUrl) throw Error("Payment could not start");
    window.location.assign(payment.authorizationUrl);
  } catch (error) {
    if (savedOrderId) {
      setConfirmation(`Order ${savedOrderId} was saved. Do not place it again. Use Track my order to check its status and contact the atelier for payment help.`);
      setError("Paystack could not start.");
      window.scrollTo({ top: 0 });
    } else {
      setError(error instanceof Error ? error.message : "The order could not be placed.");
    }
  } finally {
    working.current = false;
    setBusy(false);
  }
 }

 return <main className="min-h-screen bg-[#faf5f5] text-[#351322]"><header className="border-b-[3px] border-b-[#C79A45] bg-[#35121D] px-5 py-4 text-center text-white"><a href="/" aria-label="Sewsiness home" className="mx-auto mb-2 inline-block rounded-md bg-white px-2 py-1"><BrandLogo width={96}/></a><p className="text-xs font-bold text-[#E6C58D]">Sewsiness</p><h1 ref={shopHeading} tabIndex={-1} className="mt-1 break-words font-sans text-3xl font-semibold">{atelier || "Ready to wear"}</h1><div className="mt-3 flex flex-wrap justify-center gap-4"><a href="/ready-to-wear" className="text-sm font-semibold text-white underline">All collections</a><a href="/ready-to-wear/track" className="text-sm font-semibold text-white underline">Track my order</a></div></header><div className="mx-auto max-w-6xl px-4 py-8">{confirmation&&<div role="status" className="mb-5 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm">{confirmation}</div>}{manualOrder&&<form onSubmit={async e=>{e.preventDefault();setBusy(true);setError("");try{const response=await fetch("/api/ready-to-wear/payments/manual",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({orderId:manualOrder.id,phone:manualOrder.phone,channel:manualChannel,reference:manualReference,note:manualNote})});const data=await response.json();if(!response.ok)throw Error(data.error||"Could not submit payment details");setConfirmation("Payment reference received. The studio will verify the transfer before preparing your order. You can check its progress using Track an order.");setManualOrder(null)}catch(err){setError(err instanceof Error?err.message:"Submission failed")}finally{setBusy(false)}}} className="mb-5 space-y-3 rounded-xl border bg-white p-4"><h2 className="font-semibold">Submit manual payment details</h2><p className="text-sm text-stone-600">Order: {manualOrder.id}. Only submit after paying to the studio’s verified account. A reference is not proof of payment.</p><label className="block text-sm">Payment channel<select value={manualChannel} onChange={e=>setManualChannel(e.target.value)} className="mt-1 w-full rounded-lg border p-2"><option>Mobile Money</option><option>Bank transfer</option></select></label><label className="block text-sm">Transaction reference<input required minLength={4} maxLength={120} value={manualReference} onChange={e=>setManualReference(e.target.value)} className="mt-1 w-full rounded-lg border p-2"/></label><label className="block text-sm">Payment notes (optional)<textarea maxLength={500} value={manualNote} onChange={e=>setManualNote(e.target.value)} className="mt-1 w-full rounded-lg border p-2"/></label><button disabled={busy} className="rounded-lg bg-[#800020] px-4 py-2 text-white">Submit for verification</button></form>}{error&&!selected&&<p role="alert" className="mb-5 rounded-xl bg-red-50 p-3 text-sm text-red-800">{error}</p>}{!checkoutEnabled&&!loading&&<p className="mb-5 rounded-xl border border-[#eedfe3] bg-white p-4 text-sm text-stone-600">Order now and arrange payment directly with the studio. Online checkout is not yet available.</p>}{!loading&&!loadFailed&&products.length>0&&<div className="mb-5 grid gap-3 rounded-xl border bg-white p-3 sm:grid-cols-2 lg:grid-cols-4 clean-surface"><input aria-label="Search garments" placeholder="Search garments…" value={search} onChange={e=>setSearch(e.target.value)} className="min-w-0 min-h-11 rounded-md border bg-white px-3 text-sm"/><select aria-label="Category" value={category} onChange={e=>setCategory(e.target.value)} className="min-h-11 rounded-md border bg-white px-3 text-sm"><option value="all">All categories</option>{Array.from(new Set(products.map(p=>p.category))).map(c=><option key={c}>{c}</option>)}</select><select aria-label="Sort by price" value={sort} onChange={e=>setSort(e.target.value)} className="min-h-11 rounded-md border bg-white px-3 text-sm"><option value="default">Featured</option><option value="low">Price: low to high</option><option value="high">Price: high to low</option></select><label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={availableOnly} onChange={e=>setAvailableOnly(e.target.checked)}/> In stock only</label></div>}{!loading&&!loadFailed&&products.length>0&&<div className="mb-4 flex flex-wrap items-center gap-3"><button type="button" aria-pressed={savedOnly} onClick={()=>setSavedOnly(v=>!v)} className={`rounded-md border px-4 py-2 text-sm font-semibold ${savedOnly?"bg-[#800020] text-white":"bg-white text-[#800020]"}`}>Saved pieces ({saved.length})</button><select aria-label="Available size" value={size} onChange={e=>setSize(e.target.value)} className="min-h-10 rounded-md border bg-white px-3 text-sm"><option value="all">All sizes</option>{Array.from(new Set(products.flatMap(p=>p.variants.filter(v=>v.stock>0).map(v=>v.size)))).sort().map(v=><option key={v} value={v}>{v}</option>)}</select><button type="button" onClick={()=>{setSearch("");setCategory("all");setSort("default");setAvailableOnly(true);setSavedOnly(false);setSize("all")}} className="text-sm text-[#800020] underline">Reset filters</button><span role="status" className="ml-auto text-xs text-stone-500">{shown.length} pieces</span></div>}{loading?<p>Loading collection…</p>:loadFailed?<button onClick={()=>setRetry(v=>v+1)} className="rounded-lg border p-3">Retry loading collection</button>:products.length===0?<p className="py-20 text-center text-stone-500">No ready-to-wear pieces are available yet.</p>:<div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">{shown.map(p=><article key={p.id} className="relative overflow-hidden rounded-xl border border-[#E4DEDD] bg-white shadow-sm"><button type="button" aria-label={saved.includes(p.id)?"Remove "+p.title+" from saved pieces":"Save "+p.title} aria-pressed={saved.includes(p.id)} onClick={()=>toggleSaved(p.id)} className="absolute right-2 top-2 z-10 grid size-11 place-items-center rounded-full border bg-white text-xl text-[#800020] shadow-sm">{saved.includes(p.id)?"♥":"♡"}</button><button type="button" disabled={!p.variants.some(v=>v.stock>0)} aria-label={`Order ${p.title}`} onClick={event=>openProduct(p,event.currentTarget)} className="block w-full text-left focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#800020] disabled:cursor-not-allowed">{p.image_url?<img src={p.image_url} alt={p.title} loading="lazy" className="aspect-[3/4] w-full object-cover"/>:<div className="grid aspect-[3/4] place-items-center bg-[#f2e6e9] text-sm text-stone-400">Image coming soon</div>}</button><div className="space-y-2 p-3"><p className="text-xs text-stone-500">{p.category}{p.collection_name&&` · ${p.collection_name}`}</p><h2 className="line-clamp-2 text-sm font-semibold">{p.title}</h2><p className="font-semibold text-[#800020]">GHS {Number(p.price).toFixed(2)} {Number(p.regular_price)>Number(p.price)&&<del className="ml-1 text-xs text-stone-500">GHS {Number(p.regular_price).toFixed(2)}</del>}</p><button disabled={!p.variants.some(v=>v.stock>0)} onClick={event=>openProduct(p,event.currentTarget)} className="w-full min-h-11 rounded-md bg-[#800020] px-3 py-2.5 text-sm font-semibold text-white disabled:opacity-40">{!p.variants.some(v=>v.stock>0)?"Sold out":"Order now"}</button></div></article>)}</div>}{!loading&&!loadFailed&&products.length>0&&!shown.length&&<p className="py-8 text-center">No garments match your filters.</p>}{selected && <ReadyToWearCheckout key={selected.id} product={selected} atelier={atelier} checkoutEnabled={checkoutEnabled} busy={busy} error={error}
   variant={variant} quantity={qty} method={paymentMethod} details={form}
   onVariant={value=>{setVariant(value);setQty(1)}} onQuantity={setQty} onMethod={setPaymentMethod}
   onField={(key,value)=>setForm(previous=>({...previous,[key]:value}))}
   onSubmit={checkout} onClose={()=>{if(!busy){setSelected(null);setError("")}}}
   onRefresh={()=>{setSelected(null);setRetry(v=>v+1)}} returnFocus={returnFocus}
 />}</div></main>
}
