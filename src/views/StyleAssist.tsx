"use client";

import * as React from "react";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { v4 as uuidv4 } from "uuid";
import {
  Sparkles,
  ArrowLeft,
  Check,
  X,
  Loader2,
  Wand2,
  ShoppingBag,
  Star,
  Palette,
  Shirt,
  Scissors,
  ChevronDown,
  ShieldCheck,
  ImageIcon,
  FileText,
  PenTool,
} from "lucide-react";

import { useCurrentAIConsent, confirmStandingConsent } from "@/components/atelier/useCurrentAIConsent";
import { AccountPrivacySettings } from "@/components/atelier/AccountPrivacySettings";
import { StylistConversation } from "@/components/atelier/StylistConversation";
import { PageHeader } from "@/components/atelier/PageHeader";
import { SectionCard } from "@/components/atelier/SectionCard";
import { EmptyState, SkeletonCard } from "@/components/atelier/EmptyState";
import { PremiumButton } from "@/components/atelier/PremiumButton";
import { StatusBadge } from "@/components/atelier/StatusBadge";

import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Separator } from "@/components/ui/separator";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

import { api, apiGet, apiPost, apiPatch, apiErrorMessage } from "@/lib/api";
import { useNav } from "@/stores/nav";
import { useAuth } from "@/stores/auth";
import {useMenuSettings} from "@/stores/menu-settings";
import {useRoleAccess} from "@/stores/role-access";
import {getPlanEntitlements} from "@/lib/plans";
import {blankPlanning,type DesignDocument} from "@/lib/design-planner";
import {acceptedConceptSketch,queueDesignConcept} from "@/lib/design-planner-handoff";
import type {
  Customer,
  Order,
  MeasurementSet,
  CustomerFeedback,
  StyleConcept,
} from "@/lib/types";
import { shortDate } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { GarmentAudience } from "@/lib/style-assist-policy";

// ============================================================
// Types
// ============================================================

interface DesignRequest {
  garmentAudience: GarmentAudience;
  garmentType: string;
  occasion: string;
  desiredLook: string;
  season: string;
  budget: string;
  fabricAvailable: string;
  colourPreference: string;
  designerDirection: string;
}

interface ConceptDraft {
  tempId: string;
  originalRequest?: DesignRequest;
  originalConfidence?: DataConfidence;
  conceptName: string;
  silhouette?: string | null;
  neckline?: string | null;
  sleeveStyle?: string | null;
  length?: string | null;
  fabric?: string | null;
  colour?: string | null;
  detailing?: string | null;
  embellishment?: string | null;
  whyThisMayWork?: string | null;
  fitConsiderations?: string | null;
  matchPercent?: number | null;
  designDirection?: string | null;
  imageUrl?: string | null;
}

type DataConfidence = "Limited" | "Good" | "Complete";
type StyleUsage = {plan:string;textProvider:string|null;imageProvider:string|null;period:string;imagePeriod:string;textReady:boolean;imageReady:boolean;textRemaining:number;imageRemaining:number;visualBatchRemaining?:number;visualBatchImagesPerRequest?:number;conversationEnabled?:boolean;sharedDailyCapacityLimited?:boolean;consentRequired?:boolean};
type VisualBatch = {target:number;completed:number;active:boolean;stopping:boolean;message:string};

interface CustomerDetail {
  customer: Customer;
  orders: Order[];
  measurements: MeasurementSet[];
  feedback: CustomerFeedback[];
  styleConcepts: StyleConcept[];
}

interface ConceptFields {
  occasion?:string|null;
  originalRequest?: DesignRequest;
  garmentType?: string;
  id?: string;
  tempId?: string;
  conceptName: string;
  silhouette?: string | null;
  neckline?: string | null;
  sleeveStyle?: string | null;
  length?: string | null;
  fabric?: string | null;
  colour?: string | null;
  detailing?: string | null;
  embellishment?: string | null;
  whyThisMayWork?: string | null;
  fitConsiderations?: string | null;
  matchPercent?: number | null;
  designDirection?: string | null;
  imageUrl?: string | null;
  status?: string;
}

// ============================================================
// Constants
// ============================================================

const EMPTY_REQUEST: DesignRequest = {
  garmentAudience: "unspecified",
  garmentType: "",
  occasion: "",
  desiredLook: "",
  season: "",
  budget: "",
  fabricAvailable: "",
  colourPreference: "",
  designerDirection: "",
};

const GARMENT_AUDIENCES: Array<{value:GarmentAudience;label:string;example:string}> = [
  {value:"unspecified",label:"Any",example:"Evening gown, Agbada, suit…"},
  {value:"menswear",label:"Menswear",example:"Kaftan, Agbada, tailored suit…"},
  {value:"womenswear",label:"Womenswear",example:"Kaba and slit, dress, trouser suit…"},
  {value:"unisex",label:"Unisex",example:"Shirt, tunic, jacket, trousers…"},
];

// Keep the canonical garment type untouched. Retain an explicitly selected
// collection as a human-readable footer in the existing free-text design notes.
function savedDesignDirection(brief:DesignRequest,direction?:string|null):string|undefined {
  if(brief.garmentAudience==="unspecified")return direction??undefined;
  const label=GARMENT_AUDIENCES.find(x=>x.value===brief.garmentAudience)?.label;
  return [direction,label?"[Studio garment collection: "+label+"]":""].filter(Boolean).join("\n");
}
function conceptGarmentContext(concept:ConceptFields,request:DesignRequest):{garmentAudience:GarmentAudience;garmentType:string} {
  if(concept.originalRequest) return {garmentAudience:concept.originalRequest.garmentAudience,garmentType:concept.originalRequest.garmentType};
  if(typeof concept.garmentType==="string"){
    const note=concept.designDirection?.match(/(?:^|\n)\[Studio garment collection: (Menswear|Womenswear|Unisex)\]$/)?.[1];
    const audience=GARMENT_AUDIENCES.find(x=>x.label===note)?.value??"unspecified";
    return {garmentAudience:audience,garmentType:concept.garmentType};
  }
  return {garmentAudience:request.garmentAudience,garmentType:request.garmentType};
}

const GARMENT_PRESETS: Record<GarmentAudience, string[]> = {
  unspecified: ["Dress", "Kaftan", "Shirt", "Jacket"],
  menswear: ["Kaftan", "Agbada", "Suit", "Shirt"],
  womenswear: ["Kaba and slit", "Dress", "Gown", "Trouser suit"],
  unisex: ["Shirt", "Tunic", "Jacket", "Trousers"],
};

const SEASONS = [
  "Dry Season",
  "Harmattan",
  "Raining Season",
  "Festive",
  "Year-round",
];

const REJECT_REASONS = [
  "Too bold",
  "Wrong colour",
  "Wrong silhouette",
  "Over budget",
  "Too fitted",
  "Too loose",
  "Fabric unavailable",
  "Other",
];

// ============================================================
// Helpers
// ============================================================

function styleTimeout(ms:number):AbortSignal{
  if(typeof AbortSignal.timeout==="function") return AbortSignal.timeout(ms);
  const controller=new AbortController();
  setTimeout(()=>controller.abort(new DOMException("Request timed out","TimeoutError")),ms);
  return controller.signal;
}

function listToChips(s?: string | null): string[] {
  if (!s) return [];
  return s
    .split(/[,;]/)
    .map((x) => x.trim())
    .filter(Boolean);
}

function conceptKey(c: ConceptFields): string {
  return c.id ?? c.tempId ?? "";
}

function initials(name: string): string {
  return name
    .split(/\s+/)
    .slice(0, 2)
    .map((s) => s[0]?.toUpperCase() ?? "")
    .join("");
}

// ============================================================
// Main view
// ============================================================

export default function StyleAssist() {
  const { selectedId, go } = useNav();
  const user = useAuth(s=>s.user);

  if (!selectedId) {
    return <CustomerPicker onPick={(id) => go("style-assist", { id })} />;
  }

  return <StyleAssistForCustomer key={[user?.id,user?.shopId,user?.role,selectedId].join(":")} customerId={selectedId} />;
}

// ============================================================
// Customer Picker — premium centered
// ============================================================

function CustomerPicker({ onPick }: { onPick: (id: string) => void }) {
  const [search,setSearch]=useState("");
  const { data: customers, isLoading, isError, refetch } = useQuery<Customer[]>({
    queryKey: ["customers"],
    queryFn: () => apiGet<Customer[]>("/api/customers"),
  });

  return (
    <div className="p-3 sm:p-5 lg:p-7 max-w-[1300px] mx-auto w-full min-w-0">
      <PageHeader
        eyebrow="Design Studio"
        eyebrowIcon={Sparkles}
        title="Style assist"
        subtitle="Choose a customer to start designing."
      />

      <div className="flex items-start justify-center">
        <div className="w-full max-w-lg">
          <SectionCard bodyClassName="p-0 overflow-hidden">
            <div className="border-b border-[#E4DEDD] pb-4">
              <h2 className="text-base font-semibold">Choose a customer</h2>
              <p className="mt-1 text-sm text-stone-600">Start with a garment description. Choose an idea, then save it or make an order.</p>
            </div>

            {/* Picker body */}
            <div className="py-4 space-y-3">
              <Label className="text-sm text-stone-700 font-medium">
                Select customer
              </Label>
              <Input aria-label="Search customers" placeholder="Search by customer name" value={search} onChange={e=>setSearch(e.target.value)}/>
              <Select onValueChange={onPick} disabled={isLoading || isError}>
                <SelectTrigger aria-label="Choose a customer" className="w-full h-11 rounded-md text-sm">
                  <SelectValue
                    placeholder={
                      isError
                        ? "Could not load customers"
                        : isLoading
                        ? "Loading customers…"
                        : "Choose a customer…"
                    }
                  />
                </SelectTrigger>
                <SelectContent>
                  {customers?.filter(c=>c.name.toLowerCase().includes(search.trim().toLowerCase())).map((c) => (
                    <SelectItem key={c.id} value={c.id}>
                      <span className="flex items-center gap-2">
                        <span className="w-5 h-5 rounded-full bg-[#800020]/10 text-[#800020] text-[11px] font-semibold inline-flex items-center justify-center">
                          {initials(c.name)}
                        </span>
                        {c.name}
                      </span>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {isError && (
                <p className="text-xs text-red-600">
                  We couldn&apos;t reach the customer list. <button type="button" className="underline" onClick={()=>void refetch()}>Retry</button>
                </p>
              )}

            </div>
          </SectionCard>
        </div>
      </div>
    </div>
  );
}

// ============================================================
// Style Assist for a selected customer
// ============================================================

function StyleAssistForCustomer({ customerId }: { customerId: string }) {
  const { go } = useNav();
  const user = useAuth(s=>s.user);
  const menu=useMenuSettings(s=>s.enabled),menuError=useMenuSettings(s=>s.error),academyPaidUntil=useMenuSettings(s=>s.academyPaidUntil),roleAccess=useRoleAccess(s=>s.data);
  const canPlan=!!user?.shop&&user.role==="madam"&&!menuError&&menu?.orders===true&&roleAccess?.access.orders?.view===true&&roleAccess?.access.orders?.edit===true&&getPlanEntitlements(user.shop.plan,user.shop.trial_ends_at,new Date(),academyPaidUntil).canWrite("orders");
  const sameScope=()=>{const active=useAuth.getState().user;return !!user&&active?.id===user.id&&active?.shopId===user.shopId&&active?.role===user.role;};

  const { data, isLoading, isError, refetch } = useQuery<CustomerDetail>({
    queryKey: ["customer", customerId],
    queryFn: () => apiGet<CustomerDetail>(`/api/customers/${customerId}`),
  });

  // local UI state
  const usage = useQuery<StyleUsage>({
    queryKey:["style-assist-status",customerId,user?.id,user?.shopId],queryFn:()=>apiGet("/api/style-assist/status"),retry:false,staleTime:0,enabled:!!user,gcTime:0,
  });
  const privacy=useCurrentAIConsent();
  const textStanding=usage.data?.textProvider==="cloudflare"?privacy.revision("aiText"):null;
  const imageStanding=usage.data?.imageProvider==="cloudflare"?privacy.revision("aiDesign"):null;
  const [consent,setConsent]=useState(false);
  const [reviewing, setReviewing] = useState(false);
  const [expandedConcept,setExpandedConcept]=useState<string|null>(null);
  const ideasRef = React.useRef<HTMLElement>(null);
  const jumpToStep = (id:string) => {
    const section=document.getElementById(id);
    section?.scrollIntoView({block:"start",behavior:"instant"});
    section?.focus({preventScroll:true});
  };
  const [visualBatch,setVisualBatch]=useState<VisualBatch|null>(null);
  const batchStop=React.useRef(false), generationLock=React.useRef(false);
  React.useEffect(()=>()=>{batchStop.current=true;},[]);
  const [source,setSource]=useState<"guide"|"ai"|null>(null);
  const [request, setRequest] = useState<DesignRequest>(EMPTY_REQUEST);
  const [drafts, setDrafts] = useState<ConceptDraft[]>([]);
  const [dataConfidence, setDataConfidence] = useState<DataConfidence | null>(
    null
  );
  const [confidenceNote, setConfidenceNote] = useState<string>("");
  const [generating, setGenerating] = useState(false);
  const [generationError, setGenerationError] = useState("");
  const [visualizingKeys, setVisualizingKeys] = useState<Set<string>>(
    new Set()
  );
  const [savingKey, setSavingKey] = useState<string | null>(null);

  const customer = data?.customer;
  const measurements = data?.measurements ?? [];
  const orders = data?.orders ?? [];
  const feedback = data?.feedback ?? [];
  const savedConcepts = (data?.styleConcepts ?? []).filter(
    (c) => c.status !== "Rejected"
  );

  const latestSet = measurements
    .slice()
    .sort(
      (a, b) =>
        new Date(b.dateTaken).getTime() - new Date(a.dateTaken).getTime()
    )[0];

  const requestSketchImage=async (concept:ConceptFields,brief:DesignRequest,revision:string|null,manual:boolean,signal:AbortSignal,batch?:{id:string;index:number})=>{
    const res=await api<{imageUrl:string}>("/api/style-assist/visualize",{
      method:"POST",signal,headers:revision?{"X-Sewsiness-Standing-Revision":revision}:undefined,
      body:JSON.stringify({consent:Boolean(manual||revision),...(batch?{batch}:{}),concept:{
        conceptName:concept.conceptName,silhouette:concept.silhouette??"",fabric:concept.fabric??"",colour:concept.colour??"",
        neckline:concept.neckline??"",sleeveStyle:concept.sleeveStyle??"",length:concept.length??"",embellishment:concept.embellishment??"",
        ...conceptGarmentContext(concept,brief)
      }})
    });
    if(!res.imageUrl)throw Error("No concept image was returned.");
    return res.imageUrl;
  };

  // ---------- generate ----------
  const handleGenerate = async (mode:"guide"|"ai",withVisuals=false) => {
    if(mode==="ai" && ((!consent&&!textStanding) || !usage.data?.textReady || (!withVisuals&&!usage.data?.textRemaining) || usage.data?.consentRequired)) return;
    const target=mode==="ai"&&withVisuals?Math.min(3,Math.max(0,Math.floor(usage.data?.visualBatchImagesPerRequest??0))):0;
    if(withVisuals&&(!target||!usage.data?.visualBatchRemaining||!usage.data?.imageReady||(!consent&&!imageStanding)))return;
    if (generationLock.current || generating || savingKey || visualizingKeys.size) return;
    if (request.budget.trim() && (!Number.isFinite(Number(request.budget)) || Number(request.budget)<0)) { toast.error("Enter a valid non-negative budget."); return; }
    if (!request.garmentType.trim()) {
      toast.error("Please specify a garment type.");
      return;
    }
    if (drafts.length && !window.confirm("Replace unsaved concepts with a new generation?")) return;
    const originalRequest={...request}, initialImageRevision=imageStanding, manualPermission=consent, initialImageProvider=usage.data?.imageProvider;
    generationLock.current=true;batchStop.current=false;
    let imagesCompleted=0,manualBatchRevision:string|null=null;
    const batchId=withVisuals?uuidv4():null;
    let requestedImages=target;
    setVisualBatch(withVisuals?{target,completed:0,active:true,stopping:false,message:"Preparing your style ideas…"}:null);
    setGenerationError("");
    setGenerating(true);
    if(withVisuals)requestAnimationFrame(()=>jumpToStep("style-choose-style"));
    try {
      const signal=styleTimeout(60_000);
      const revision=mode==="ai"?textStanding:null;
      if(mode==="ai"&&(revision?!await confirmStandingConsent(privacy.current,revision,["aiText"],signal):!(await privacy.current(signal))?.adultEligible)){setGenerationError("Your AI privacy choice changed. Reopen the page and review your privacy settings.");return;}
      if(withVisuals){
        const fresh=await api<StyleUsage>("/api/style-assist/status",{signal,cache:"no-store"});
        const ownConsent=await privacy.current(signal);
        manualBatchRevision=ownConsent?.record?.revision??null;
        const imageAllowed=Boolean(ownConsent?.adultEligible&&ownConsent.record&&(initialImageRevision
          ?ownConsent.record.revision===initialImageRevision&&ownConsent.choices.aiDesign
          :manualPermission&&manualBatchRevision));
        if(batchStop.current||!sameScope()||!imageAllowed||fresh.consentRequired||!fresh.imageReady||fresh.imageProvider!==initialImageProvider||!fresh.visualBatchRemaining||!fresh.visualBatchImagesPerRequest){
          setVisualBatch(prev=>prev?{...prev,active:false,message:"Visual generation stopped before requesting ideas. Review your permission and remaining allowance."}:prev);return;
        }
        requestedImages=Math.min(target,fresh.visualBatchImagesPerRequest);
      }
      if(!sameScope())return;
      const payload = {
        customerId,mode,consent:mode==="ai"?Boolean(consent||revision):consent,
        ...(batchId?{visualBatch:{id:batchId,maxImages:requestedImages,designConsent:true}}:{}),
        request: {
          ...request,
          budget: request.budget ? Number(request.budget) : undefined,
        },
      };
      const res = await api<{
        source:"guide"|"ai";
        dataConfidence: DataConfidence;
        confidenceNote: string;
        concepts: Omit<ConceptDraft, "tempId">[];
        visualBatch?:{id:string;imageIndices:number[]};
      }>("/api/style-assist/generate", {method:"POST",body:JSON.stringify(payload),signal,headers:{...(revision?{"X-Sewsiness-Standing-Revision":revision}:{}),...(batchId&&initialImageRevision?{"X-Sewsiness-Design-Revision":initialImageRevision}:{})}});

      if(!sameScope())return;
      setSource(res.source);
      setDataConfidence(res.dataConfidence);
      setConfidenceNote(res.confidenceNote ?? "");
      const newDrafts: ConceptDraft[] = (res.concepts ?? []).map((c, i) => ({
        ...c,
        tempId: `draft-${Date.now()}-${i}`,
        originalRequest,
        originalConfidence: res.dataConfidence,
      }));
      setDrafts(newDrafts);
      setReviewing(newDrafts.length > 0);
      if (newDrafts.length > 0) requestAnimationFrame(() => { ideasRef.current?.scrollIntoView({block:"start", behavior:"instant"}); ideasRef.current?.focus({preventScroll:true}); });
      if(withVisuals){
        // Only the explicit batch action can trigger sketch requests. All
        // dispatch uses the existing server quota and consent checks; never retry.
        const allowedIndices=batchId&&res.visualBatch?.id===batchId&&Array.isArray(res.visualBatch.imageIndices)
          ?[...new Set(res.visualBatch.imageIndices)].filter(i=>Number.isInteger(i)&&i>=0&&i<requestedImages&&i<newDrafts.length):[];
        const planned=allowedIndices.length;
        let stopReason=planned<requestedImages?"Some designs could not be authorized for a sketch.":"";
        for(const index of allowedIndices){
          const draft=newDrafts[index];
          if(batchStop.current||!sameScope()){stopReason="Stopped after the current request.";break;}
          const key=draft.tempId;
          try{
            const signal=styleTimeout(70_000);
            // Refresh actual server availability: another studio user may have
            // used allowance after the button displayed the original estimate.
            const currentUsage=await api<StyleUsage>("/api/style-assist/status",{signal,cache:"no-store"});
            if(batchStop.current||!sameScope()){stopReason="Stopped after the current request.";break;}
            if(currentUsage.consentRequired||!currentUsage.imageReady||currentUsage.imageProvider!==initialImageProvider){stopReason="Sketch availability or permission changed. No further sketches were requested.";break;}
            const ownConsent=await privacy.current(signal);
            const allowed=Boolean(ownConsent?.adultEligible&&ownConsent.record&&(initialImageRevision
              ?ownConsent.record.revision===initialImageRevision&&ownConsent.choices.aiDesign
              :manualPermission&&manualBatchRevision&&ownConsent.record.revision===manualBatchRevision));
            if(!allowed||batchStop.current||!sameScope()){stopReason="Sketch processing stopped. Review your permission before requesting another sketch.";break;}
            setVisualBatch(prev=>prev?{...prev,message:`Creating sketch ${imagesCompleted+1} of ${planned}…`}:prev);
            setVisualizingKeys(new Set([key]));
            const imageUrl=await requestSketchImage(draft,originalRequest,initialImageRevision,manualPermission,signal,{id:batchId!,index});
            if(!sameScope())break;
            imagesCompleted++;
            setDrafts(prev=>prev.map(d=>d.tempId===key?{...d,imageUrl}:d));
            setVisualBatch(prev=>prev?{...prev,completed:imagesCompleted}:prev);
          }catch(e){
            stopReason=apiErrorMessage(e,"A sketch could not be generated.")+" No automatic retry was made. The visual batch is already spent, and attempted sketches may count toward shared capacity.";
            break;
          }finally{setVisualizingKeys(new Set());}
        }
        if(batchStop.current&&!stopReason)stopReason="Stopped after the current request.";
        if(sameScope())setVisualBatch(prev=>prev?{...prev,completed:imagesCompleted,active:false,message:`${imagesCompleted} of ${target} sketches ready.${stopReason?" "+stopReason:""} Your written concepts remain available.`}:prev);
        if(imagesCompleted>0)toast.success(`${imagesCompleted} sketch${imagesCompleted===1?"":"es"} ready.`);
      }else{
        toast.success(
          `Generated ${newDrafts.length} concept${newDrafts.length === 1 ? "" : "s"}.`,
          { description: res.confidenceNote || undefined }
        );
      }
    } catch (e) {
      setGenerationError(apiErrorMessage(e));
      toast.error("Could not generate concepts.", {
        description: apiErrorMessage(e),
      });
    } finally {
      generationLock.current=false;
      setGenerating(false);
      setVisualBatch(prev=>prev?.active?{...prev,active:false,message:"Visual generation ended. Review your ideas and remaining allowance before trying again."}:prev);
      void usage.refetch();
    }
  };

  // A disabled action must explain its actual blocker. The server remains authoritative.
  const sketchBlock = usage.isLoading ? "Checking sketch availability…" :
    !usage.data ? "Sketch availability could not be checked. Try refreshing." :
    usage.data.consentRequired ? "Set up AI permission in your garment brief." :
    !usage.data.imageReady ? "AI sketches are not connected. Ask your platform administrator." :
    !usage.data.imageRemaining ? "No sketch capacity remaining in this allowance period." :
    !consent && !imageStanding ? "Review AI garment permission in your brief." :
    generating || savingKey || visualizingKeys.size ? "Another request is in progress." : null;
  const reviewSketchPermission = () => {
    const target=document.getElementById("style-ai-permission");
    target?.scrollIntoView({block:"center"});
    target?.focus({preventScroll:true});
  };

  // ---------- visualize ----------
  const handleVisualize = async (concept: ConceptFields) => {
    const key = conceptKey(concept);
    if (!key || generationLock.current || sketchBlock !== null) return;
    setVisualizingKeys((prev) => new Set(prev).add(key));
    try {
      const signal=styleTimeout(70_000),revision=imageStanding;
      if(revision?!await confirmStandingConsent(privacy.current,revision,["aiDesign"],signal):!(await privacy.current(signal))?.adultEligible){toast.error("Your design privacy choice changed. Reopen the page and review your privacy settings.");return;}
      const imageUrl=await requestSketchImage(concept,request,revision,consent,signal);
      if(!sameScope())return;

      if (concept.id) {
        await apiPatch<StyleConcept>(`/api/style-concepts/${concept.id}`, {
          imageUrl,
        });
        await refetch();
      } else if (concept.tempId) {
        setDrafts((prev) =>
          prev.map((d) =>
            d.tempId === concept.tempId ? { ...d, imageUrl } : d
          )
        );
      }
      toast.success("Concept visualized.");
    } catch (e) {
      toast.error("Could not visualize concept.", {
        description: apiErrorMessage(e),
      });
    } finally {
      void usage.refetch();
      setVisualizingKeys((prev) => {
        const next = new Set(prev);
        next.delete(key);
        return next;
      });
    }
  };

  // ---------- save (approve / reject) ----------
  const buildSavePayload = (
    draft: ConceptDraft,
    status: "Approved" | "Rejected",
    rejectionReason?: string
  ) => ({
    customerId,
    garmentType: (draft.originalRequest ?? request).garmentType,
    occasion: (draft.originalRequest ?? request).occasion || undefined,
    desiredLook: (draft.originalRequest ?? request).desiredLook || undefined,
    season: (draft.originalRequest ?? request).season || undefined,
    budget: (draft.originalRequest ?? request).budget ? Number((draft.originalRequest ?? request).budget) : undefined,
    colourPreference: (draft.originalRequest ?? request).colourPreference || undefined,
    fabricAvailable: (draft.originalRequest ?? request).fabricAvailable || undefined,
    designerDirection: (draft.originalRequest ?? request).designerDirection || undefined,
    conceptName: draft.conceptName,
    silhouette: draft.silhouette,
    neckline: draft.neckline,
    sleeveStyle: draft.sleeveStyle,
    length: draft.length,
    fabric: draft.fabric,
    colour: draft.colour,
    detailing: draft.detailing,
    embellishment: draft.embellishment,
    whyThisMayWork: draft.whyThisMayWork,
    fitConsiderations: draft.fitConsiderations,
    matchPercent: draft.matchPercent,
    designDirection: savedDesignDirection(draft.originalRequest ?? request,draft.designDirection),
    imageUrl: draft.imageUrl,
    status,
    rejectionReason,
    dataConfidence: draft.originalConfidence ?? dataConfidence ?? undefined,
  });

  const handleApprove = async (draft: ConceptDraft) => {
    if (savingKey || generating || visualizingKeys.has(draft.tempId)) return;
    setSavingKey(draft.tempId);
    try {
      await apiPost<StyleConcept>(
        "/api/style-concepts",
        buildSavePayload(draft, "Approved")
      );
      setDrafts((prev) => prev.filter((d) => d.tempId !== draft.tempId));
      await refetch();
      toast.success("Concept approved and saved.", {
        description: draft.conceptName,
      });
    } catch (e) {
      toast.error("Could not save concept.", {
        description: e instanceof Error ? e.message : undefined,
      });
    } finally {
      setSavingKey(null);
    }
  };

  const handleReject = async (draft: ConceptDraft, reason: string) => {
    if (savingKey || generating || visualizingKeys.has(draft.tempId)) return;
    setSavingKey(draft.tempId);
    try {
      await apiPost<StyleConcept>(
        "/api/style-concepts",
        buildSavePayload(draft, "Rejected", reason)
      );
      setDrafts((prev) => prev.filter((d) => d.tempId !== draft.tempId));
      await refetch();
      toast.success("Concept dismissed.", {
        description: reason,
      });
    } catch (e) {
      toast.error("Could not save dismissal.", {
        description: e instanceof Error ? e.message : undefined,
      });
    } finally {
      setSavingKey(null);
    }
  };

  // Transfer a selected garment concept locally, not the customer's identifying
  // details, measurements, request history or any provider request.
  const handlePlan=(concept:ConceptFields,includeSketch:boolean)=>{
    if(!user?.shopId||!canPlan||!sameScope())return;
    const gc=conceptGarmentContext(concept,request);
    const text=(value:unknown,max:number)=>typeof value==="string"?value.slice(0,max):"";
    const garment=(/trouser|pants/i.test(gc.garmentType)?"Trousers":/skirt|slit/i.test(gc.garmentType)?"Skirt":/jacket|blazer|coat|suit/i.test(gc.garmentType)?"Jacket":/shirt|blouse|top/i.test(gc.garmentType)?"Top":/dress|gown/i.test(gc.garmentType)?"Dress":"Other") as DesignDocument["garment"];
    const planning={...blankPlanning(),audience:gc.garmentAudience,conceptName:text(concept.conceptName,100),occasion:text(concept.originalRequest?.occasion??concept.occasion,120),silhouette:text(concept.silhouette,120),fit:text(concept.fitConsiderations,150),detailing:text(concept.detailing,300),material:text(concept.fabric,150),colourNotes:text(concept.colour,150),trims:text(concept.embellishment,300),inspiration:text(concept.designDirection,1200)};
    if(!queueDesignConcept({ownerId:user.id,studioId:user.shopId},{title:text(concept.conceptName,100)||"Style-inspired design",garment,neckline:text(concept.neckline,50),sleeve:text(concept.sleeveStyle,50),length:text(concept.length,50),planning,image:includeSketch?acceptedConceptSketch(concept.imageUrl):null}))return;
    go("orders",{params:{designPlanner:"1"}});
  };
  // ---------- convert to order ----------
  const handleConvert = (concept: ConceptFields) => {
    const garment = [
      concept.conceptName,
      concept.silhouette,
      concept.fabric,
      concept.colour,
    ]
      .filter(Boolean)
      .join(" — ");
    go("new-order", { params: { customerId, garment } });
    toast.success("Opening new order with concept details…");
  };

  // ---------- render ----------

  if (isLoading) {
    return (
      <div className="p-3 sm:p-5 lg:p-7 max-w-[1300px] mx-auto w-full min-w-0">
        <PageHeader
          eyebrow="Design Studio"
          eyebrowIcon={Sparkles}
          title="Style assist"
          subtitle="Loading the customer profile…"
        />
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          <SkeletonCard className="h-[520px]" />
          <div className="lg:col-span-2 space-y-5">
            <SkeletonCard className="h-72" />
            <SkeletonCard className="h-80" />
          </div>
        </div>
      </div>
    );
  }

  if (isError || !customer) {
    return (
      <div className="p-3 sm:p-5 lg:p-7 max-w-[1300px] mx-auto w-full min-w-0">
        <PageHeader
          eyebrow="Design Studio"
          eyebrowIcon={Sparkles}
          title="Style assist"
        />
        <SectionCard title="Could not load customer">
          <EmptyState
            icon={Sparkles}
            title="We couldn't load this customer's profile"
            description="Please try again or pick another customer."
            action={
              <PremiumButton variant="outline" onClick={() => refetch()}>
                Retry
              </PremiumButton>
            }
          />
        </SectionCard>
      </div>
    );
  }

  return (
    <div className="p-3 sm:p-5 lg:p-4 max-w-[1600px] mx-auto w-full min-w-0">
      <div className="rounded-lg border border-[#ECDFD3] bg-[#FCF8F4] p-2.5 mb-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-[#30161E]">Design studio</h2>
          <span role="status" className="inline-flex items-center gap-1.5 rounded-full bg-white px-2.5 py-1 text-xs font-medium text-[#612139] border border-[#EAD8DD]">
            <span className="size-2 rounded-full bg-current" aria-hidden="true" />
            {usage.isLoading ? "Checking AI" : usage.data?.consentRequired ? "AI setup needed" : usage.data?.textReady || usage.data?.imageReady ? "AI available" : "Free style guide"}
          </span>
        </div>
        <ol aria-label="Style Assist workflow" data-keep-cols className="mt-2 grid grid-cols-3 gap-1 rounded-md bg-white border border-[#EADCD3] p-1 text-xs text-stone-700">
          {["Describe","Get ideas","Choose style"].map((step,i)=><li key={step} aria-current={(generating?1:reviewing?2:0)===i?"step":undefined} className={cn("min-w-0 rounded-md text-center", (generating?1:reviewing?2:0)===i && "bg-[#800020] text-white font-semibold")}>
            <button type="button" onClick={()=>jumpToStep(["style-describe","style-get-ideas","style-choose-style"][i])} className="flex min-h-11 w-full items-center justify-center gap-1 px-1 focus-visible:underline"><span className="font-semibold" aria-hidden="true">{String(i+1).padStart(2,"0")}</span>{step}</button>
          </li>)}
        </ol>
      </div>

      <div className="grid grid-cols-1 gap-3 lg:gap-3 items-start">
        <aside className="min-w-0">
          <div className="rounded-xl bg-white border border-[#EAD8DD] px-2.5 sm:p-4 lg:px-3 lg:py-2 lg:grid lg:grid-cols-[minmax(230px,0.45fr)_minmax(0,1fr)] lg:gap-3 lg:items-start">
            <div className="flex items-center gap-2">
              <span aria-hidden="true" className="flex size-8 shrink-0 items-center justify-center rounded-full bg-[#F4E8EA] text-[#800020] font-semibold">{initials(customer.name)}</span>
              <div className="min-w-0 flex-1">
                 <p className="text-xs font-medium text-stone-600">Selected customer</p>
                 <h3 className="text-sm font-semibold text-[#30161E] break-words">{customer.name}</h3>
              </div>
              <button type="button" aria-label={"Back to "+customer.name} onClick={()=>go("customer",{id:customerId})} className="min-h-11 shrink-0 flex items-center gap-1 text-xs font-medium text-[#800020]"><ArrowLeft className="size-3.5" aria-hidden="true"/> Profile</button>
            </div>
            <details className="group">
              <summary className="flex min-h-11 list-none cursor-pointer items-center justify-between gap-2 border-t border-[#EAD8DD] lg:border-t-0 lg:border-l lg:pl-3 text-xs font-medium text-[#800020] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#800020] [&::-webkit-details-marker]:hidden">Customer style reference <ChevronDown aria-hidden="true" className="size-4 shrink-0 transition-transform group-open:rotate-180 motion-reduce:transition-none"/></summary>
              <p className="text-xs leading-relaxed text-stone-700 mb-2">{latestSet?"Measurements on file":"No measurements on file"} · {orders.length} order{orders.length===1?"":"s"}. Studio reference only. Measurements and personal details stay separate from the AI brief.</p>
              <CustomerStyleProfile customer={customer} latestSet={latestSet} orders={orders} feedback={feedback} dataConfidence={dataConfidence} confidenceNote={confidenceNote} />
            </details>
          </div>
        </aside>

        <div className="min-w-0 space-y-4">
          <DesignRequestForm
            value={request}
            onChange={setRequest}
            onGenerate={handleGenerate}
            generating={generating}
            consent={consent}
            textStanding={Boolean(textStanding)}
            imageStanding={Boolean(imageStanding)}
            onConsent={value=>{setConsent(value);if(!value)batchStop.current=true;}}
            usage={usage.data}
            usageLoading={usage.isLoading}
            onPrivacySaved={()=>{setConsent(false);batchStop.current=true;void usage.refetch();}}
            generationError={generationError}
          />

          {usage.data?.conversationEnabled===true&&<StylistConversation customerId={customerId} briefGarmentAudience={request.garmentAudience} onUsageChanged={()=>{void usage.refetch();}} />}
          <section ref={ideasRef} id="style-choose-style" tabIndex={-1} aria-label="Concepts and review" className="space-y-4 scroll-mt-20 focus:outline-none">
            <div className="flex items-center gap-2"><span className="flex size-8 shrink-0 items-center justify-center bg-[#F5E9EB] rounded-full text-sm text-[#800020] font-semibold">03</span><div><h2 className="font-semibold text-[#30161E]">Choose a style</h2><p className="text-xs text-stone-700">Generate a sketch, save your preferred idea, or start an order.</p></div></div>
          {visualBatch&&<div role="status" aria-live="polite" className="rounded-lg border border-[#EAD8DD] bg-[#FCF8F4] p-3">
            <p className="text-sm font-semibold text-[#30161E]">{visualBatch.message}</p>
            {visualBatch.active&&<><progress className="w-full mt-2 accent-[#800020]" aria-label="Generated sketches" max={visualBatch.target} value={visualBatch.completed}/><button type="button" disabled={visualBatch.stopping} onClick={()=>{batchStop.current=true;setVisualBatch(prev=>prev?{...prev,stopping:true,message:"Stopping after the current request…"}:prev);}} className="min-h-11 text-sm font-semibold text-[#800020] underline">{visualBatch.stopping?"Stopping…":"Stop after current request"}</button></>}
          </div>}
          {visualBatch&&drafts.some(d=>d.imageUrl)&&<div className="rounded-lg border border-[#EAD8DD] bg-white p-2.5">
            <h3 className="mb-2 text-sm font-semibold text-[#30161E]">Your visual designs</h3>
            <div className="grid grid-cols-3 gap-1.5" data-keep-cols>
              {drafts.filter(d=>d.imageUrl).map(d=><button key={d.tempId} type="button" onClick={()=>{setExpandedConcept(d.tempId);requestAnimationFrame(()=>jumpToStep(d.tempId));}} aria-label={"Review "+d.conceptName} className="min-w-0 rounded-md border border-[#EAD8DD] overflow-hidden text-left bg-[#FCF8F4] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#800020]"><img src={d.imageUrl!} alt={"Preview of "+d.conceptName} className="aspect-[2/3] w-full object-contain lg:aspect-auto lg:h-36"/><span className="block p-1.5 text-xs font-medium break-words text-[#30161E]">{d.conceptName}</span></button>)}
            </div>
            <p className="mt-1.5 text-xs text-stone-700">Tap an image to review, save or start an order. Designs are inspiration, not sewing-ready patterns.</p>
          </div>}
          {/* Skeleton loaders while generating */}
          {generating && drafts.length === 0 && (
            <div role="status" aria-live="polite" className="rounded-xl border border-[#EAD8DD] p-4 bg-white">
              <p className="flex items-center gap-2 text-sm font-semibold text-[#800020]"><Loader2 aria-hidden="true" className="size-4 animate-spin motion-reduce:animate-none"/> Preparing your concepts…</p>
              <p className="mt-1 text-sm text-stone-700">Your brief stays here while the response is prepared.</p>
              <div aria-hidden="true" className="mt-3"><ConceptSkeleton /></div>
            </div>
          )}

          {/* Empty state */}
          {drafts.length === 0 &&
            savedConcepts.length === 0 &&
            !generating && (
              <SectionCard>
                <EmptyState
                  icon={Sparkles}
                  title="No concepts yet"
                  description="Describe a garment and choose AI concepts or the free style guide."
                />
              </SectionCard>
            )}

          {/* Drafts */}
          {drafts.length > 0 && (
            <div className="space-y-4">
              <div className="flex items-center gap-2 px-1">
                
                <span className="text-sm text-[#612139] font-semibold" role="status">
                  {source==="guide"?"Style guide (not AI-generated)":"AI concepts"} · {drafts.length}
                </span>
                <Separator className="flex-1" />
              </div>
              <div className={cn("grid grid-cols-1 lg:gap-3 gap-4 items-start",drafts.length===1||drafts.length===2&&drafts.some(d=>d.tempId===expandedConcept)?"lg:grid-cols-1":drafts.length===2||drafts.some(d=>d.tempId===expandedConcept)?"lg:grid-cols-2":"lg:grid-cols-2 xl:grid-cols-3")}>
              {drafts.map((draft, idx) => (
                <div
                  key={draft.tempId}
                  id={draft.tempId}
                  tabIndex={-1}
                  className={cn("min-w-0 animate-fade-in-up scroll-mt-20 focus:outline-none",expandedConcept===draft.tempId&&"lg:col-span-full")}
                  style={{ animationDelay: `${idx * 80}ms` }}
                >
                  <ConceptCard
                    concept={draft}
                    wide={drafts.length===1||expandedConcept===draft.tempId}
                    onExpand={drafts.length>1?()=>setExpandedConcept(v=>v===draft.tempId?null:draft.tempId):undefined}
                    expanded={expandedConcept===draft.tempId}
                    isDraft
                    onApprove={() => handleApprove(draft)}
                    onReject={(reason) => handleReject(draft, reason)}
                    onVisualize={() => handleVisualize(draft)}
                    onConvert={() => handleConvert(draft)}
                    onPlan={canPlan?include=>handlePlan(draft,include):undefined}
                    visualizing={visualizingKeys.has(draft.tempId)}
                    canVisualize={sketchBlock === null}
                    visualizeReason={sketchBlock}
                    sketchUnit={usage.data?.plan==="trial"&&usage.data?.visualBatchRemaining!==undefined?"Uses 1 visual batch":"Generate one AI sketch"}
                    onReviewPermission={(!consent&&!imageStanding||usage.data?.consentRequired) && usage.data?.imageReady && Boolean(usage.data?.imageRemaining) ? reviewSketchPermission : undefined}
                    saving={!!savingKey || generating}
                  />
                </div>
              ))}</div>
            </div>
          )}

          {/* Saved concepts */}
          {savedConcepts.length > 0 && (
            <div className="space-y-4 pt-2">
              <div className="flex items-center gap-2 px-1">
                <Star className="w-3.5 h-3.5 text-[#800020]" />
                <span className="text-sm text-[#612139] font-semibold">
                  Saved Concepts · {savedConcepts.length}
                </span>
                <Separator className="flex-1" />
              </div>
              <div className={cn("grid grid-cols-1 lg:gap-3 gap-4 items-start",savedConcepts.length===1||savedConcepts.length===2&&savedConcepts.some(c=>c.id===expandedConcept)?"lg:grid-cols-1":savedConcepts.length===2||savedConcepts.some(c=>c.id===expandedConcept)?"lg:grid-cols-2":"lg:grid-cols-2 xl:grid-cols-3")}>
              {savedConcepts.map((concept, idx) => (
                <div
                  key={concept.id}
                  className={cn("min-w-0 animate-fade-in-up",expandedConcept===concept.id&&"lg:col-span-full")}
                  style={{ animationDelay: `${idx * 80}ms` }}
                >
                  <ConceptCard
                    concept={concept}
                    wide={savedConcepts.length===1||expandedConcept===concept.id}
                    onExpand={savedConcepts.length>1?()=>setExpandedConcept(v=>v===concept.id?null:concept.id):undefined}
                    expanded={expandedConcept===concept.id}
                    isDraft={false}
                    onVisualize={() => handleVisualize(concept)}
                    onConvert={() => handleConvert(concept)}
                    onPlan={canPlan?include=>handlePlan(concept,include):undefined}
                    visualizing={visualizingKeys.has(concept.id)}
                    canVisualize={sketchBlock === null}
                    visualizeReason={sketchBlock}
                    sketchUnit={usage.data?.plan==="trial"&&usage.data?.visualBatchRemaining!==undefined?"Uses 1 visual batch":"Generate one AI sketch"}
                    onReviewPermission={(!consent&&!imageStanding||usage.data?.consentRequired) && usage.data?.imageReady && Boolean(usage.data?.imageRemaining) ? reviewSketchPermission : undefined}
                    saving={generating}
                  />
                </div>
              ))}</div>
            </div>
          )}
          </section>
        </div>
      </div>
    </div>
  );
}

// ============================================================
// Customer Style Profile (premium left rail)
// ============================================================

function CustomerStyleProfile({
  customer,
  latestSet,
  orders,
  feedback,
  dataConfidence,
  confidenceNote,
}: {
  customer: Customer;
  latestSet?: MeasurementSet;
  orders: Order[];
  feedback: CustomerFeedback[];
  dataConfidence: DataConfidence | null;
  confidenceNote: string;
}) {
  const styleChips = listToChips(customer.preferredStyles);
  const colorChips = listToChips(customer.favouriteColours);
  const avoidChips = listToChips(customer.coloursToAvoid);
  const fabricChips = listToChips(customer.favouriteFabrics);
  const recentOrders = orders.slice(0, 3);
  const recentFeedback = feedback.slice(0, 2);

  const confidenceConfig: Record<
    DataConfidence,
    { color: string; dot: string; ring: string }
  > = {
    Limited: {
      color: "text-amber-700 bg-amber-50 border-amber-200",
      dot: "bg-amber-500",
      ring: "ring-amber-200",
    },
    Good: {
      color: "text-sky-700 bg-sky-50 border-sky-200",
      dot: "bg-sky-500",
      ring: "ring-sky-200",
    },
    Complete: {
      color: "text-emerald-700 bg-emerald-50 border-emerald-200",
      dot: "bg-emerald-500",
      ring: "ring-emerald-200",
    },
  };

  return (
    <SectionCard bodyClassName="p-0">
      <div className="space-y-3">
        {/* Preferred styles */}
        {styleChips.length > 0 && (
          <div>
            <SectionLabel>Preferred Styles</SectionLabel>
            <div className="flex flex-wrap gap-1.5">
              {styleChips.map((s) => (
                <span
                  key={s}
                  className="rounded-md bg-[#800020]/8 text-[#800020] px-2 py-1 text-xs font-medium"
                >
                  {s}
                </span>
              ))}
            </div>
          </div>
        )}

        {/* Definition grid */}
        <div className="grid grid-cols-2 gap-3">
          <DefCell
            label="Favourite Colours"
            value={
              colorChips.length > 0 ? colorChips.join(", ") : "—"
            }
          />
          <DefCell
            label="Colours to Avoid"
            value={
              avoidChips.length > 0 ? avoidChips.join(", ") : "—"
            }
            accent="avoid"
          />
          <DefCell
            label="Favourite Fabrics"
            value={
              fabricChips.length > 0 ? fabricChips.join(", ") : "—"
            }
          />
          <DefCell
            label="Preferred Fit"
            value={customer.preferredFit || "—"}
          />
        </div>

        {/* Design preferences + style notes */}
        {(customer.designPreferences || customer.styleNotes) && (
          <div className="space-y-2.5">
            {customer.designPreferences && (
              <TintedNote
                label="Design preferences"
                value={customer.designPreferences}
              />
            )}
            {customer.styleNotes && (
              <TintedNote
                label="Style notes"
                value={customer.styleNotes}
                subtle
              />
            )}
          </div>
        )}

        <Separator />

        {/* Latest measurements */}
        <div>
          <SectionLabel>Latest Measurements</SectionLabel>
          {latestSet ? (
            <div className="grid grid-cols-2 gap-2">
              <MeasureCell
                label="Bust"
                value={latestSet.bust}
                unit={latestSet.unit}
              />
              <MeasureCell
                label="Waist"
                value={latestSet.waist}
                unit={latestSet.unit}
              />
              <MeasureCell
                label="Hip"
                value={latestSet.hip}
                unit={latestSet.unit}
              />
              <MeasureCell
                label="Height"
                value={customer.height ?? null}
                unit="cm"
              />
              <p className="col-span-2 text-[11px] text-stone-400 mt-1">
                Taken {shortDate(latestSet.dateTaken)}
              </p>
            </div>
          ) : (
            <p className="text-sm text-stone-400">No measurements on file.</p>
          )}
        </div>

        <Separator />

        {/* Previous orders */}
        <div>
          <SectionLabel>
            Previous Orders · {orders.length}
          </SectionLabel>
          {recentOrders.length > 0 ? (
            <ul className="space-y-2">
              {recentOrders.map((o) => (
                <li
                  key={o.id}
                  className="flex items-center justify-between gap-2 text-sm"
                >
                  <span className="text-[#2F151B] truncate text-[13px]">
                    {o.garmentDesign}
                  </span>
                  <StatusBadge status={o.status} className="shrink-0" />
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-stone-400">No previous orders.</p>
          )}
        </div>

        {/* Recent feedback */}
        {recentFeedback.length > 0 && (
          <>
            <Separator />
            <div>
              <SectionLabel>Recent Feedback</SectionLabel>
              <ul className="space-y-2.5">
                {recentFeedback.map((f) => (
                  <li key={f.id} className="text-sm">
                    <div className="flex items-center gap-2 mb-0.5">
                      <span className="inline-flex items-center gap-0.5">
                        {Array.from({ length: 5 }).map((_, i) => (
                          <Star
                            key={i}
                            className={cn(
                              "w-3 h-3",
                              i < f.rating
                                ? "text-[#800020] fill-[#800020]"
                                : "text-stone-300"
                            )}
                          />
                        ))}
                      </span>
                      <span className="text-[11px] text-stone-400">
                        {f.type}
                      </span>
                    </div>
                    {f.feedback && (
                      <p className="text-stone-600 text-xs leading-relaxed italic">
                        &ldquo;{f.feedback}&rdquo;
                      </p>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          </>
        )}

        {/* Data confidence (after first generation) */}
        {dataConfidence && (
          <>
            <Separator />
            <div>
              <SectionLabel>Data Confidence</SectionLabel>
              <div
                className={cn(
                  "inline-flex items-center gap-2 px-3 py-1.5 rounded-full text-xs font-semibold border",
                  confidenceConfig[dataConfidence].color
                )}
              >
                <span
                  className={cn(
                    "w-1.5 h-1.5 rounded-full ring-2",
                    confidenceConfig[dataConfidence].dot,
                    confidenceConfig[dataConfidence].ring
                  )}
                />
                {dataConfidence}
              </div>
              {confidenceNote && (
                <p className="text-xs text-stone-500 mt-2 leading-relaxed">
                  {confidenceNote}
                </p>
              )}
            </div>
          </>
        )}
      </div>
    </SectionCard>
  );
}

function SectionLabel({ children }: { children: React.ReactNode }) {
  return (
    <p className="text-xs text-stone-700 font-semibold mb-1.5">
      {children}
    </p>
  );
}

function DefCell({
  label,
  value,
  accent,
}: {
  label: string;
  value: string;
  accent?: "avoid";
}) {
  return (
    <div className="rounded-md bg-[#FCF8F9] border border-[#EEDFE3] p-2.5">
      <p
        className={cn(
          "text-xs font-semibold mb-1",
          accent === "avoid" ? "text-orange-800" : "text-stone-700"
        )}
      >
        {label}
      </p>
      <p className="text-[13px] text-[#2F151B] leading-snug break-words">
        {value}
      </p>
    </div>
  );
}

function MeasureCell({
  label,
  value,
  unit,
}: {
  label: string;
  value?: number | null;
  unit: string;
}) {
  return (
    <div className="flex items-baseline justify-between gap-2 px-2 py-1.5 rounded-md bg-white border border-[#EEDFE3] clean-surface">
      <span className="text-[11px] text-stone-400 font-semibold">
        {label}
      </span>
      <span className="text-sm font-semibold text-[#2F151B] tabular-nums">
        {value != null ? `${value} ${unit}` : "—"}
      </span>
    </div>
  );
}

function TintedNote({
  label,
  value,
  subtle,
}: {
  label: string;
  value: string;
  subtle?: boolean;
}) {
  return (
    <div
      className={cn(
        "rounded-md border-l-2 pl-3 py-1.5",
        subtle
          ? "bg-stone-50 border-stone-300"
          : "bg-[#800020]/4 border-[#800020]/30"
      )}
    >
      <p className="text-[11px] text-stone-500 font-semibold mb-0.5">
        {label}
      </p>
      <p className="text-xs text-[#2F151B] leading-relaxed">{value}</p>
    </div>
  );
}

// ============================================================
// Design Request Form (premium)
// ============================================================

function DesignRequestForm({
  value,
  onChange,
  onGenerate,
  generating,consent,textStanding,imageStanding,onConsent,usage,usageLoading,generationError,onPrivacySaved,
}: {
  value: DesignRequest;
  onChange: (v: DesignRequest) => void;
  onGenerate: (mode:"guide"|"ai",withVisuals?:boolean) => void;
  generating: boolean;
  consent: boolean;
  textStanding:boolean;
  imageStanding:boolean;
  onConsent: (value:boolean)=>void;
  usage?: StyleUsage;
  usageLoading:boolean;
  generationError:string;
  onPrivacySaved:()=>void;
}) {
  const set = <K extends keyof DesignRequest>(
    k: K,
    v: DesignRequest[K]
  ) => onChange({ ...value, [k]: v });

  const [showPrivacy,setShowPrivacy]=useState(false);
  const extraCount=[value.occasion,value.desiredLook,value.season,value.budget,value.fabricAvailable,value.colourPreference,value.designerDirection].filter(v=>v.trim()).length;
  const batchLimit=Math.min(3,Math.max(0,Math.floor(usage?.visualBatchImagesPerRequest??0)));
  const batchBlock=!usage?.imageReady||!usage.visualBatchRemaining||!batchLimit||(!consent&&!imageStanding);
  const commonBlock=usageLoading?"Checking AI availability…":!usage?"AI availability could not be checked.":usage.consentRequired?"Set up AI permission first.":!usage.textReady?"AI ideas are not connected.":!consent&&!textStanding?"Confirm garment permission below.":null;
  const aiBlock=commonBlock||(!usage?.textRemaining?"No standalone AI concept requests remaining.":null);
  return (
    <div className="min-w-0 rounded-xl border border-[#EAD8DD] bg-white px-3 sm:px-4 py-2 lg:border-0 lg:bg-transparent lg:p-0">
      <div className="min-w-0 py-2 lg:grid lg:grid-cols-2 lg:gap-3 lg:items-start lg:p-0">
      <div className="min-w-0 lg:rounded-lg lg:border lg:border-[#EAD8DD] lg:bg-white lg:p-3"><div id="style-describe" tabIndex={-1} className="flex items-center gap-2 mb-3 scroll-mt-20 focus:outline-none"><span className="flex size-8 shrink-0 items-center justify-center bg-[#F5E9EB] rounded-full text-sm text-[#800020] font-semibold">01</span><div><h2 className="font-semibold text-[#30161E]">Describe the garment</h2><p className="text-xs text-stone-700">Only garment type is required.</p></div></div>
      <fieldset className="mb-3 min-w-0">
        <legend className="text-sm font-semibold text-[#30161E] mb-1.5">Garment collection <span className="font-normal text-xs text-stone-600">(optional)</span></legend>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5" data-keep-cols>
          {GARMENT_AUDIENCES.map(option=><button key={option.value} type="button" aria-pressed={value.garmentAudience===option.value} onClick={()=>set("garmentAudience",option.value)}
            className={cn("min-h-11 min-w-0 break-words rounded-lg border px-2 py-1.5 text-xs font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#800020]",value.garmentAudience===option.value?"bg-[#800020] border-[#800020] text-white":"bg-white border-[#E4D3D7] text-[#612139] hover:bg-[#FCF8F9]")}>{option.label}</button>)}
        </div>
        <p className="text-xs text-stone-700 mt-1.5">Choose a garment collection or leave it as Any.</p>
      </fieldset>
      <div className="space-y-2">
        <Field
          id="sa-garment"
          label="Garment Type"
          required
        >
          <Input
            id="sa-garment"
            aria-required="true"
            className="rounded-lg min-h-11"
            placeholder={GARMENT_AUDIENCES.find(x=>x.value===value.garmentAudience)?.example ?? GARMENT_AUDIENCES[0].example}
            value={value.garmentType}
            onChange={(e) => set("garmentType", e.target.value)}
          />
        </Field>
        <div className="flex flex-wrap items-center gap-1.5" aria-label="Garment suggestions">
          {GARMENT_PRESETS[value.garmentAudience].map(garment=><button key={garment} type="button" aria-label={"Use "+garment} aria-pressed={value.garmentType===garment} onClick={()=>set("garmentType",garment)} className={cn("min-h-11 rounded-full border px-3 text-xs font-medium",value.garmentType===garment?"bg-[#F5E9EB] border-[#800020] text-[#800020]":"bg-[#FCF8F4] border-[#ECDFD3] text-[#612139]")}>{garment}</button>)}
        </div>
      </div>
      <details className="group mt-2 border-t border-[#EAD8DD]">
        <summary className="flex min-h-11 cursor-pointer items-center justify-between gap-2 list-none text-sm text-[#800020] font-semibold [&::-webkit-details-marker]:hidden">Add details (optional){extraCount>0&&<span className="text-xs font-normal">· {extraCount} added</span>}<ChevronDown aria-hidden="true" className="ml-auto size-4 shrink-0 group-open:rotate-180"/></summary>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-3 gap-y-3 pb-2">
        <Field id="sa-occasion" label="Occasion">
          <Input
            id="sa-occasion"
            className="rounded-lg min-h-11"
            placeholder="Wedding Guest, Corporate Event…"
            value={value.occasion}
            onChange={(e) => set("occasion", e.target.value)}
          />
        </Field>

        <Field id="sa-look" label="Desired Look">
          <Input
            id="sa-look"
            className="rounded-lg min-h-11"
            placeholder="Elegant, dramatic…"
            value={value.desiredLook}
            onChange={(e) => set("desiredLook", e.target.value)}
          />
        </Field>

        <Field id="sa-season" label="Season">
          <Select
            value={value.season}
            onValueChange={(v) => set("season", v)}
          >
            <SelectTrigger id="sa-season" className="w-full rounded-lg min-h-11">
              <SelectValue placeholder="Select season" />
            </SelectTrigger>
            <SelectContent>
              {SEASONS.map((s) => (
                <SelectItem key={s} value={s}>
                  {s}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>

        <Field id="sa-budget" label="Budget (GHS)">
          <Input
            id="sa-budget"
            type="number"
            min={0}
            step="0.01"
            className="rounded-lg min-h-11 tabular-nums"
            placeholder="e.g. 2500"
            value={value.budget}
            onChange={(e) => set("budget", e.target.value)}
          />
        </Field>

        <Field id="sa-fabric" label="Fabric Available">
          <Input
            id="sa-fabric"
            className="rounded-lg min-h-11"
            placeholder="Italian lace, silk…"
            value={value.fabricAvailable}
            onChange={(e) => set("fabricAvailable", e.target.value)}
          />
        </Field>

        <div className="sm:col-span-2">
          <Field id="sa-colour" label="Colour Preference">
            <Input
              id="sa-colour"
              className="rounded-lg min-h-11"
              placeholder="Customer's preferred colour or your suggestion"
              value={value.colourPreference}
              onChange={(e) => set("colourPreference", e.target.value)}
            />
          </Field>
        </div>

        <div className="sm:col-span-2">
          <Field id="sa-direction" label="Designer Direction">
            <Textarea
              id="sa-direction"
              rows={3}
              className="rounded-lg resize-y min-h-20"
              placeholder="e.g. elegant but not too fitted, with African print incorporated"
              value={value.designerDirection}
              onChange={(e) => set("designerDirection", e.target.value)}
            />
          </Field>
        </div>
        </div>
      </details></div>

      <div id="style-get-ideas" tabIndex={-1} className="space-y-2 mt-3 pt-3 border-t border-[#EEDFE3] lg:mt-0 lg:rounded-lg lg:border lg:border-[#EAD8DD] lg:bg-white lg:p-3 scroll-mt-20 focus:outline-none">
        <div className="flex items-center gap-2"><span className="flex size-8 shrink-0 items-center justify-center bg-[#F5E9EB] rounded-full text-sm text-[#800020] font-semibold">02</span><div><h2 className="font-semibold text-[#30161E]">Get style ideas</h2><p className="text-xs text-stone-700">Choose AI or a free built-in guide.</p></div></div>
        <div className="rounded-lg bg-[#FCF8F4] border border-[#ECDFD3] p-2.5">
          <h3 className="text-xs font-semibold text-[#30161E]">AI allowance</h3>
          {usage ? <div className="grid grid-cols-2 gap-2 mt-1" data-keep-cols role="status" aria-live="polite">
            <div className="min-w-0"><p className="flex items-center gap-1 text-sm font-semibold text-[#800020]"><FileText aria-hidden="true" className="size-4 shrink-0"/> {usage.textRemaining} written requests</p><p className="text-xs break-words text-stone-700">Remaining · {usage.period}</p></div>
            <div className="min-w-0"><p className="flex items-center gap-1 text-sm font-semibold text-[#800020]"><ImageIcon aria-hidden="true" className="size-4 shrink-0"/> {usage.plan==="trial"&&usage.visualBatchRemaining!==undefined?`${usage.visualBatchRemaining} visual batches`:`${usage.imageRemaining} sketches`}</p><p className="text-xs break-words text-stone-700">Remaining · {usage.imagePeriod}</p></div>
          </div> : <p role="status" className="mt-1 text-sm text-stone-700">{usageLoading?"Checking AI availability…":"AI allowance unavailable."}</p>}
          {usage?.sharedDailyCapacityLimited&&<p className="text-xs text-stone-600 mt-1">Shared free capacity is limited today. A daily capacity rejection does not use a trial request.</p>}
          <details className="group"><summary className="flex min-h-11 cursor-pointer items-center justify-between gap-2 list-none text-xs text-[#800020] font-medium [&::-webkit-details-marker]:hidden">How the allowance works <ChevronDown aria-hidden="true" className="size-4 shrink-0 group-open:rotate-180"/></summary><p className="text-xs text-stone-700 leading-relaxed">Shared daily limits apply. During the trial, a visual batch includes one AI idea request and up to three sketches. Standalone AI ideas have their own trial allowance. A separately requested single sketch uses one visual batch. Unused batches do not roll over; attempts count, including uncertain provider failures.</p></details>
          {!usage?.imageReady && !usageLoading && <p className="mt-1 text-xs font-medium text-[#800020]">AI sketches are not connected. Ask the platform administrator.</p>}
        </div>
        <div className="rounded-lg border border-[#EAD8DD] p-2.5" id="style-ai-permission" tabIndex={-1}>
          <div className="flex items-center justify-between gap-2"><h3 className="flex items-center gap-1.5 text-sm font-semibold text-[#30161E]"><ShieldCheck aria-hidden="true" className="size-4 text-[#800020]"/> AI permission</h3><button type="button" aria-expanded={showPrivacy} onClick={()=>setShowPrivacy(v=>!v)} className={cn("min-h-11 px-2 rounded-lg text-xs font-semibold",usage?.consentRequired&&!showPrivacy?"bg-[#800020] text-white":"text-[#800020] underline")}>{showPrivacy?"Close":usage?.consentRequired?"Set up AI access":"Manage"}</button></div>
          <p className="text-xs text-stone-700 leading-relaxed">Garment descriptions only. Never include names, contact details, sensitive notes or measurements.</p>
          {usage?.consentRequired&&<p role="status" className="mt-1 text-xs text-[#800020] font-medium">Review your own age eligibility and privacy choices once. The free guide works without AI permission.</p>}
          {(textStanding||imageStanding)&&<p className="mt-1 text-xs text-[#30161E]">Your saved Cloudflare permission covers {textStanding&&imageStanding?"concepts and sketches":textStanding?"concepts":"sketches"}. By choosing AI, you confirm you have reviewed the garment-only description and have the customer’s permission.</p>}
          {!usage?.consentRequired&&(!textStanding||!imageStanding)&&<label className="mt-2 flex items-start min-h-11 gap-2 text-sm leading-snug text-[#30161E] cursor-pointer rounded-md bg-[#FCF8F9] p-2">
            <input type="checkbox" checked={consent} onChange={e=>onConsent(e.target.checked)} className="mt-0.5 size-5 shrink-0 accent-[#800020]" />
            I have permission to send the non-identifying garment description to the AI provider for the selected ideas and sketches.
          </label>}
          {showPrivacy&&<div className="mt-2"><AccountPrivacySettings initialOpen onSaved={onPrivacySaved}/></div>}
          <details className="group"><summary className="flex min-h-11 cursor-pointer items-center justify-between gap-2 list-none text-xs font-medium text-[#800020] [&::-webkit-details-marker]:hidden">AI providers and data use <ChevronDown aria-hidden="true" className="size-4 shrink-0 group-open:rotate-180"/></summary><p className="text-xs text-stone-700 leading-relaxed pb-1">Concepts: {usage?.textProvider??"the selected provider"}. Sketches: {usage?.imageProvider??"the selected provider"}. Confirm that the customer has agreed to this use. You can change your own permissions here or in your profile.</p></details>
        </div>
        {usage?.plan==="trial"&&usage.visualBatchRemaining!==undefined&&batchLimit===0&&<p role="status" className="text-xs text-[#800020]">{usage.visualBatchRemaining?"Visual batches are temporarily unavailable within shared AI limits.":"No visual batches remaining in this trial month."}</p>}
        {batchLimit>0&&usage?.imageReady&&<div className="space-y-1.5">
          <PremiumButton className="w-full" onClick={()=>onGenerate("ai",true)} loading={generating} disabled={generating||!!commonBlock||batchBlock||!value.garmentType.trim()} size="lg"><Sparkles aria-hidden="true" className="size-4 shrink-0"/> Generate {batchLimit} visual design{batchLimit===1?"":"s"}</PremiumButton>
          <p className="text-xs text-stone-700">One click uses 1 visual batch, including ideas and up to {batchLimit} sketch{batchLimit===1?"":"es"}. Sketches are created in turn; no automatic retries.</p>
          {(!imageStanding&&!consent)&&!commonBlock&&<p className="text-xs text-[#800020]">Confirm sketch permission above before generating visual designs.</p>}
        </div>}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <PremiumButton onClick={()=>onGenerate("ai")} loading={generating} disabled={generating || !!aiBlock || !value.garmentType.trim()} variant="outline" size="lg"><FileText aria-hidden="true" className="size-4 shrink-0"/> Generate AI concepts</PremiumButton>
          <PremiumButton onClick={()=>onGenerate("guide")} disabled={generating || !value.garmentType.trim()} variant="outline">Free style guide (not AI)</PremiumButton>
        </div>
        <details data-ateliers-quiet-details><summary>Written ideas and free guide</summary><p className="text-xs text-stone-700">AI concepts uses your separate written-ideas allowance only.</p><p className="text-xs text-stone-700">The free style guide uses no AI allowance.</p></details>
        {generationError && <div role="alert" className="rounded-lg border border-[#E8B6B6] bg-[#FFF6F5] p-3 text-sm text-[#8A2020]"><p className="font-semibold">Could not generate concepts</p><p className="mt-1">{generationError} Your brief is still here. You can retry or use the free style guide.</p></div>}
        {!value.garmentType.trim() ? <p className="text-xs text-stone-700">Enter or choose a garment type to begin.</p> : aiBlock && <p className="text-xs text-stone-700">{aiBlock} You can use the free guide instead.</p>}
      </div></div>
    </div>
  );
}

function Field({
  id,
  label,
  required,
  children,
}: {
  id?: string;
  label: string;
  required?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-1.5">
      <Label
        htmlFor={id}
        className="text-sm text-[#30161E] font-medium"
      >
        {label}
        {required && <span className="text-[#800020] ml-0.5">*</span>}
      </Label>
      {children}
    </div>
  );
}

// ============================================================
// Concept Card — premium lookbook style
// ============================================================

function ConceptCard({
  concept,
  wide=false,
  onExpand,
  expanded=false,
  isDraft,
  onApprove,
  onReject,
  onVisualize,
  onConvert,
  onPlan,
  visualizing,
  canVisualize,
  visualizeReason,
  sketchUnit,
  onReviewPermission,
  saving,
}: {
  concept: ConceptFields;
  wide?:boolean;
  onExpand?:()=>void;
  expanded?:boolean;
  isDraft: boolean;
  onApprove?: () => void;
  onReject?: (reason: string) => void;
  onVisualize: () => void;
  onConvert: () => void;
  onPlan?: (includeSketch:boolean)=>void;
  visualizing: boolean;
  canVisualize:boolean;
  visualizeReason:string|null;
  sketchUnit:string;
  onReviewPermission?:()=>void;
  saving: boolean;
}) {
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState("");
  const [imageLoaded, setImageLoaded] = useState(false);
  const [includeSketch,setIncludeSketch]=useState(false);

  const status = concept.status;
  const showStatusBadge = !isDraft && !!status && status !== "Suggested";

  const specs = [
    {
      label: "Silhouette",
      value: concept.silhouette,
      icon: Shirt,
    },
    { label: "Neckline", value: concept.neckline, icon: null },
    { label: "Sleeve", value: concept.sleeveStyle, icon: null },
    { label: "Length", value: concept.length, icon: null },
    {
      label: "Fabric",
      value: concept.fabric,
      icon: Scissors,
    },
    {
      label: "Colour",
      value: concept.colour,
      icon: Palette,
    },
    { label: "Detailing", value: concept.detailing, icon: null },
    { label: "Embellishment", value: concept.embellishment, icon: null },
  ].filter((s) => s.value);

  const showVisualizeActionForSaved =
    !isDraft && !concept.imageUrl && status === "Approved";

  return (
    <div className="rounded-xl border border-[#EEDFE3] bg-white overflow-hidden">
      {/* Header row */}
      <div className="flex flex-wrap items-start justify-between gap-2 px-3 sm:px-4 py-3 border-b border-[#EEDFE3]">
        <div className="flex-1 min-w-0">
          <h4
            className="font-sans text-lg font-semibold text-[#2F151B] leading-snug break-words sm:text-xl lg:text-base"
          >
            {concept.conceptName}
          </h4>
          {showStatusBadge && (
            <div className="mt-2">
              <StatusBadge status={status!} />
            </div>
          )}
        </div>
        {onExpand&&<button type="button" onClick={onExpand} aria-label={(expanded?"Compact view: ":"Expand review: ")+concept.conceptName} aria-expanded={expanded} className="hidden lg:inline-flex min-h-11 shrink-0 items-center gap-1 text-xs font-semibold text-[#800020]">{expanded?"Compact view":"Expand review"}<ChevronDown className={cn("size-4",expanded&&"rotate-180")}/></button>}
        {concept.matchPercent != null && (
          <div className="relative shrink-0">
            {/* Burgundy gradient pill */}
            <div className="inline-flex items-center gap-1 text-xs font-semibold text-white px-2.5 py-1.5 rounded-full bg-[#800020]">
              
              {concept.matchPercent}% estimated match
            </div>
          </div>
        )}
      </div>

      <div className={cn("p-3 sm:p-4 lg:p-3 space-y-3",wide&&"lg:grid lg:grid-cols-[minmax(170px,0.7fr)_minmax(0,1.7fr)] lg:gap-3 lg:space-y-0 lg:items-start")}>
        <div className="min-w-0 space-y-2">
        {/* Image area — premium lookbook frame */}
        <div className="relative">
          <div className={cn("relative bg-[#FCF8F4] rounded-lg overflow-hidden border border-[#ECDFD3]",concept.imageUrl||visualizing?"aspect-[2/3] max-w-[340px] mx-auto lg:aspect-auto lg:h-44 lg:max-w-none":"min-h-[118px] lg:min-h-[100px]",wide&&concept.imageUrl&&"lg:h-[265px]")}>
            {concept.imageUrl ? (
              <>
                {!imageLoaded && (
                  <div className="absolute inset-0 flex items-center justify-center">
                    <Loader2 className="w-6 h-6 text-[#800020] animate-spin" />
                  </div>
                )}
                <img
                  src={concept.imageUrl}
                  alt={`Concept visualization for ${concept.conceptName}`}
                  className={cn(
                    "w-full h-full object-contain transition-opacity duration-500 motion-reduce:transition-none",
                    imageLoaded ? "opacity-100" : "opacity-0"
                  )}
                  style={{
                    boxShadow: "inset 0 0 60px rgba(15,23,42,0.08)",
                  }}
                  onLoad={() => setImageLoaded(true)}
                />
              </>
            ) : visualizing ? (
              // Shimmer + spinner overlay
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-3">
                <div className="absolute inset-0 shimmer opacity-50" />
                <div className="relative w-14 h-14 rounded-full bg-white/80 border border-[#800020]/20 backdrop-blur-sm flex items-center justify-center elevate-sm">
                  <Loader2 className="w-6 h-6 text-[#800020] animate-spin" />
                </div>
                <p className="relative text-[11px] text-[#800020] font-semibold">
                  Painting your concept…
                </p>
                <p className="relative text-[11px] text-stone-400 max-w-[200px] text-center">
                  Rendering a bespoke visualization
                </p>
              </div>
            ) : (
              // Empty visualize CTA
              <button
                type="button"
                onClick={onVisualize}
                disabled={!canVisualize}
                className="disabled:opacity-70 absolute inset-0 w-full h-full flex flex-col items-center justify-center gap-1.5 px-2 group hover:bg-[#f5f0eb]/60 transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#800020]"
                aria-label="Visualize concept"
              >
                <div className="size-8 rounded-full bg-white border border-[#800020]/30 flex items-center justify-center group-hover:bg-[#800020] group-hover:border-[#800020] transition">
                  <Wand2 className="w-5 h-5 text-[#800020] group-hover:text-white transition" />
                </div>
                <div className="text-center">
                  <p className="text-xs text-[#800020] font-semibold">
                    Generate sketch
                  </p>
                  <p className="text-xs text-stone-700 max-w-[220px] mt-1 leading-snug">
                    {canVisualize?sketchUnit:visualizeReason}
                  </p>
                </div>
              </button>
            )}
          </div>

          {!concept.imageUrl&&!visualizing&&!canVisualize&&onReviewPermission&&<button type="button" onClick={onReviewPermission} className="mt-1 min-h-11 text-sm font-medium text-[#800020] underline underline-offset-4">Review sketch permission</button>}
          {/* Decorative corner label */}
          {concept.imageUrl && (
            <div className="absolute top-2 left-2 px-2 py-1 rounded-full bg-white border border-[#EEDFE3] text-xs text-[#800020] font-semibold">
              AI Visual
            </div>
          )}
        </div>

        {concept.imageUrl && <p className="text-xs text-stone-700 text-center">AI visual · Design inspiration only, not a sewing-ready pattern.</p>}</div>
        <div className="min-w-0 space-y-3 lg:space-y-2">
        {/* Specs grid */}
        {specs.length > 0 && (
          <dl className={cn("grid grid-cols-2 sm:grid-cols-3 gap-x-3 gap-y-2.5 lg:grid-cols-2 lg:gap-y-2",wide&&"xl:grid-cols-3")}>
            {specs.map((s) => (
              <div key={s.label} className={cn("min-w-0",!wide&&!["Silhouette","Neckline","Fabric","Colour"].includes(s.label)&&"lg:hidden")}>
                <dt className="flex items-center gap-1 text-xs text-stone-700 font-semibold">
                  {s.icon && <s.icon className="w-2.5 h-2.5 text-[#800020]/60" />}
                  {s.label}
                </dt>
                <dd className="text-[13px] text-[#2F151B] mt-0.5 break-words leading-snug">
                  {s.value}
                </dd>
              </div>
            ))}
          </dl>
        )}
        {!wide&&onExpand&&<button type="button" onClick={onExpand} className="hidden lg:inline-flex min-h-11 items-center text-xs font-semibold text-[#800020] underline">View all specifications and fit notes</button>}

        {/* Why this may work */}
        {concept.whyThisMayWork && (
          <div className={cn("bg-[#800020]/4 border-l-2 border-[#800020]/30 pl-3 py-2 rounded-r-md",!wide&&"lg:hidden")}>
            <p className="text-[11px] text-[#800020] font-semibold mb-1">
              Why this may work
            </p>
            <p className="text-[13px] text-[#2F151B] leading-relaxed">
              {concept.whyThisMayWork}
            </p>
          </div>
        )}

        {/* Fit considerations + Design direction */}
        {(concept.fitConsiderations || concept.designDirection) && (
          <div className={cn("grid grid-cols-1 sm:grid-cols-2 gap-3 lg:grid-cols-1 lg:gap-2",wide?"lg:grid-cols-2":"lg:hidden")}>
            {concept.fitConsiderations && (
              <div>
                <p className="flex items-center gap-1 text-[11px] text-stone-400 font-semibold mb-1">
                  <Scissors className="w-3 h-3 text-[#800020]/60" />
                  Fit Considerations
                </p>
                <p className="text-xs text-stone-600 leading-relaxed">
                  {concept.fitConsiderations}
                </p>
              </div>
            )}
            {concept.designDirection && (
              <div>
                <p className="flex items-center gap-1 text-[11px] text-stone-400 font-semibold mb-1">
                  
                  Design Direction
                </p>
                <p className="text-xs text-stone-600 leading-relaxed">
                  {concept.designDirection}
                </p>
              </div>
            )}
          </div>
        )}

        {/* Actions */}
        {rejecting ? (
          <div className="pt-3 border-t border-[#EEDFE3]/70 space-y-2.5">
            <p className="text-[11px] text-stone-500 font-semibold">
              Reason for dismissal
            </p>
            <div className="flex flex-wrap gap-1.5">
              {REJECT_REASONS.map((r) => (
                <button
                  key={r}
                  type="button"
                  aria-pressed={reason===r}
                  onClick={() => setReason(r)}
                  className={cn(
                    "text-sm min-h-11 px-2.5 py-1 rounded-full border transition",
                    reason === r
                      ? "bg-[#800020] text-white border-[#800020]"
                      : "border-[#EEDFE3] text-stone-500 hover:border-stone-300 bg-white"
                  )}
                >
                  {r}
                </button>
              ))}
            </div>
            <Textarea
              rows={2}
              className="rounded-md resize-none text-sm"
              aria-label="Reason for dismissal"
              placeholder="Add details or write your own reason…"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
            <div className="flex gap-2">
              <PremiumButton
                variant="outline"
                size="sm"
                onClick={() => {
                  setRejecting(false);
                  setReason("");
                }}
              >
                Cancel
              </PremiumButton>
              <PremiumButton
                variant="danger"
                size="sm"
                disabled={!reason.trim()}
                onClick={() => {
                  onReject?.(reason.trim());
                  setRejecting(false);
                  setReason("");
                }}
              >
                <X className="w-3.5 h-3.5" /> Confirm Dismiss
              </PremiumButton>
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-[#EEDFE3]/70">
            {onPlan&&<div className={cn("w-full rounded-md border border-[#eadde0] bg-[#fcf7f8] p-3 lg:p-2",wide&&"lg:flex lg:flex-wrap lg:items-center lg:gap-2")}>
              <p className="text-xs font-semibold text-[#624650]">Develop this design in the drawing studio</p>
              {acceptedConceptSketch(concept.imageUrl)&&<label className="my-2 flex min-h-11 items-center gap-2 text-xs text-stone-700"><input type="checkbox" className="size-5 accent-[#800020]" checked={includeSketch} onChange={e=>setIncludeSketch(e.target.checked)}/> Include existing sketch as an optional reference</label>}
              <PremiumButton className={cn("w-full mt-1",wide&&"lg:w-auto lg:mt-0")} variant="outline" size="sm" disabled={saving||visualizing} onClick={()=>onPlan(includeSketch)}><PenTool size={16}/> Use in Design Planner</PremiumButton>
              <p className="mt-1 text-xs text-stone-600">Copies garment details only; no additional AI generation.</p>
            </div>}
            {isDraft && (
              <>
                <PremiumButton
                  variant="primary"
                  size="sm"
                  onClick={onApprove}
                  loading={saving}
                  className="bg-[#4A6B53] hover:bg-[#128037]"
                >
                  <Check className="w-3.5 h-3.5" /> Approve
                </PremiumButton>
                <PremiumButton
                  variant="outline"
                  size="sm"
                  onClick={() => setRejecting(true)}
                  disabled={saving}
                  className="text-stone-500"
                >
                  <X className="w-3.5 h-3.5" /> Reject
                </PremiumButton>
              </>
            )}

            <PremiumButton
              variant="primary"
              size="sm"
              onClick={onConvert}
              disabled={saving||visualizing}
              className="w-full sm:w-auto sm:ml-auto"
            >
              <ShoppingBag className="w-3.5 h-3.5" /> Convert to Order
            </PremiumButton>

            {showVisualizeActionForSaved && (
              <PremiumButton
                variant="outline"
                size="sm"
                onClick={onVisualize}
                disabled={!canVisualize}
                loading={visualizing}
              >
                <Wand2 className="w-3.5 h-3.5" /> Visualize
              </PremiumButton>
            )}
          </div>
        )}</div>
      </div>
    </div>
  );
}

// ============================================================
// Concept Skeleton (premium shimmer)
// ============================================================

function ConceptSkeleton() {
  return (
    <div className="surface-premium rounded-xl border border-[#EEDFE3] elevate-sm overflow-hidden">
      {/* Header shimmer */}
      <div className="flex items-start justify-between gap-3 px-5 pt-5 pb-4 border-b border-[#EEDFE3]/70">
        <div className="space-y-2 flex-1">
          <div className="h-5 w-2/3 shimmer rounded-md" />
          <div className="h-3 w-20 shimmer rounded" />
        </div>
        <div className="h-7 w-20 shimmer rounded-full" />
      </div>
      <div className="p-5 space-y-4">
        {/* Image shimmer */}
        <div className="aspect-[4/5] max-w-[280px] mx-auto w-full shimmer rounded-lg" />
        {/* Specs shimmer */}
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="space-y-1.5">
              <div className="h-2 w-12 shimmer rounded" />
              <div className="h-3 w-16 shimmer rounded" />
            </div>
          ))}
        </div>
        {/* Why box shimmer */}
        <div className="h-16 shimmer rounded-md" />
        {/* Actions shimmer */}
        <div className="flex gap-2 pt-4 border-t border-[#EEDFE3]/70">
          <div className="h-8 w-20 shimmer rounded-md" />
          <div className="h-8 w-20 shimmer rounded-md" />
          <div className="h-8 w-32 shimmer rounded-md ml-auto" />
        </div>
      </div>
    </div>
  );
}
