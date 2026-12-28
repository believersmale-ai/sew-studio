import { z } from "zod";
import { designMeasurementsSchema, blankDesignMeasurements } from "./design-measurements";

export const DESIGN_WIDTH = 320;
export const DESIGN_HEIGHT = 420;
export const TEMPLATE_KEYS = ["wrap","trousers","blouse","gown","blazer","kaftan","skirt"] as const;
export type TemplateKey = typeof TEMPLATE_KEYS[number];
export const GARMENTS = ["Dress","Trousers","Top","Jacket","Skirt","Other"] as const;
export const DESIGN_STATUSES = ["draft","review","approved"] as const;
export const STATUS_LABEL = { draft: "Draft", review: "For review", approved: "Studio approved" } as const;
export const DESIGN_COLOURS = ["#800020","#c9a88a","#263942","#dbbdc4","#f1e8dd","#e1c565"];
export const uuid = z.string().uuid();
const colour = z.string().regex(/^#[a-f0-9]{6}$/i);
const point = z.tuple([z.number().finite().min(-640).max(960),z.number().finite().min(-840).max(1260)]);
export const elementSchema = z.object({
 id: uuid, kind: z.enum(["pen","curve","line","rectangle","ellipse","outline"]), points: z.array(point).max(1000),
 template: z.enum(TEMPLATE_KEYS).nullable(), stroke:colour, width:z.number().finite().min(.5).max(16),
 fill:z.enum(["none","solid","fabric"]), colour, closed:z.boolean(),
 offset:point,
}).strict().superRefine((v,ctx)=>{
 if(v.kind==="outline" && (!v.template||v.points.length!==0||!v.closed))ctx.addIssue({code:"custom",message:"Invalid outline"});
 if(v.kind!=="outline" && (v.template!==null||v.points.length<(v.kind==="curve"?3:2)))ctx.addIssue({code:"custom",message:"Invalid drawing"});
 if(["rectangle","ellipse","line"].includes(v.kind)&&v.points.length!==2)ctx.addIssue({code:"custom",message:"Invalid shape"});
 if(v.kind==="curve"&&v.points.length!==3)ctx.addIssue({code:"custom",message:"Invalid curve"});
 if(v.kind==="line"&&v.closed)ctx.addIssue({code:"custom",message:"Open line"});
 if(!v.closed&&v.fill!=="none")ctx.addIssue({code:"custom",message:"Open paths cannot be filled"});
});
export type DesignElement = z.infer<typeof elementSchema>;
const image = z.string().max(240000).regex(/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/).nullable();
const face = z.array(elementSchema).max(100);
// Optional studio planning metadata: old drawings remain valid without it.
export const designPlanningSchema = z.object({
 customerId:uuid.nullable(), audience:z.enum(["unspecified","menswear","womenswear","unisex"]),
 occasion:z.string().max(120), budget:z.string().max(80), inspiration:z.string().max(1200),
 conceptName:z.string().max(100), silhouette:z.string().max(120), fit:z.string().max(150),
 frontDirection:z.string().max(300), backDirection:z.string().max(300), detailing:z.string().max(300),
 material:z.string().max(150), trims:z.string().max(300), colourNotes:z.string().max(150),
}).strict();
export type DesignPlanning = z.infer<typeof designPlanningSchema>;
export const blankPlanning = ():DesignPlanning => ({customerId:null,audience:"unspecified",occasion:"",budget:"",inspiration:"",conceptName:"",silhouette:"",fit:"",frontDirection:"",backDirection:"",detailing:"",material:"",trims:"",colourNotes:""});
export const designDocumentSchema = z.object({
 title:z.string().trim().min(1).max(100), garment:z.enum(GARMENTS), status:z.enum(DESIGN_STATUSES),
 neckline:z.string().max(50), sleeve:z.string().max(50), length:z.string().max(50), fabricNeeded:z.string().max(50), notes:z.string().max(2000),
 colour, tint:colour, tintStrength:z.number().finite().min(0).max(.7),
 front:face, back:face, fabric:image, reference:image, measurements:designMeasurementsSchema.optional(), planning:designPlanningSchema.optional()
}).strict().superRefine((v,ctx)=>{
 const items=[...v.front,...v.back];if(items.reduce((n,s)=>n+s.points.length,0)>12000)ctx.addIssue({code:"custom",message:"The sketch has too many points."});
 if(new Set(items.map(x=>x.id)).size!==items.length)ctx.addIssue({code:"custom",message:"Duplicate drawing element."});
});
export type DesignDocument = z.infer<typeof designDocumentSchema>;
export const blankDocument = ():DesignDocument => ({
 title:"Untitled design", garment:"Dress", status:"draft", neckline:"", sleeve:"",length:"",fabricNeeded:"",notes:"",
 colour:"#800020",tint:"#800020",tintStrength:0,front:[],back:[],fabric:null,reference:null,measurements:blankDesignMeasurements()
});
export const elementFactory=(kind:DesignElement["kind"],points:DesignElement["points"],colourValue:string,width:number):DesignElement=>({
 id:crypto.randomUUID(),kind,points,template:null,stroke:colourValue,width,fill:"none",colour:colourValue,closed:kind==="ellipse"||kind==="rectangle",offset:[0,0],
});
export const outlineFactory=(template:TemplateKey,colourValue:string,hasFabric:boolean):DesignElement=>({
 id:crypto.randomUUID(),kind:"outline",points:[],template,stroke:"#59404a",width:1.8,fill:hasFabric?"fabric":"solid",colour:colourValue,closed:true,offset:[0,0]
});
export const designWriteSchema=z.object({studioId:uuid,id:uuid,revision:uuid.nullable(),linkedOrderId:uuid.nullable(),document:designDocumentSchema}).strict();
export type DesignWrite=z.infer<typeof designWriteSchema>;
export type SavedDesign={id:string;revision:string;linkedOrderId:string|null;updatedAt:string;document:DesignDocument};
export type DesignSummary=Omit<SavedDesign,"document">&{document:Omit<DesignDocument,"fabric"|"reference">;hasFabric:boolean};
export const TEMPLATE_LABEL:Record<TemplateKey,string>={wrap:"Wrap dress",trousers:"Tailored trousers",blouse:"Blouse",gown:"Gown",blazer:"Blazer",kaftan:"Kaftan",skirt:"Skirt"};
// Original, fixed technical-flat path geometry. No uploaded SVG or arbitrary
// path strings are parsed or executed. Owners can fill, drag or remove each
// outline and freely add their own seams and shapes on either side.
const templates:Record<TemplateKey,{body:string;front:string;back:string}>={
 wrap:{body:"M57 22 36 32 20 61 38 73 48 54 53 95 38 142 26 216 Q80 232 134 216 L122 142 107 95 112 54 122 73 140 61 124 32 103 22 Q80 39 57 22Z",front:"M57 22 80 66 103 22 M80 66 102 96 54 96 M53 102H107 M54 102 31 215 M107 102 123 216 M81 103 126 222 M106 99 Q118 109 112 126",back:"M57 22Q80 32 103 22 M80 28V97 M53 95H107 M53 102H107 M80 102V224 M54 102 41 217 M106 102 119 217"},
 trousers:{body:"M44 25Q80 30 116 25L119 58 123 222 91 224 81 96 69 224 37 222 41 57Z",front:"M44 34Q80 39 116 34 M80 33V98 M48 42 62 64 M112 42 99 64 M54 77 53 220 M106 77 108 220",back:"M44 34Q80 39 116 34 M80 33V98 M51 49H66V62H51Z M94 49H109V62H94Z"},
 blouse:{body:"M58 25 35 33 12 83 38 95 47 70 49 125 Q80 139 111 125L113 70 122 95 148 83 125 33 102 25 90 47 70 47Z",front:"M58 25Q80 66 102 25 M80 50V128 M49 112Q80 119 111 112 M16 76 41 87 M119 87 144 76",back:"M58 25Q80 33 102 25 M80 33V131 M49 112Q80 119 111 112"},
 gown:{body:"M60 22 51 42 42 66 58 103 39 144 11 223Q80 240 149 223L121 144 102 103 118 66 109 42 100 22Q80 48 60 22Z",front:"M60 22 80 57 100 22 M51 42 80 85 109 42 M58 103Q80 110 102 103 M58 103 31 225 M71 109 62 231 M89 109 98 231 M102 103 129 225",back:"M60 22Q80 31 100 22 M80 31V230 M58 103Q80 110 102 103 M58 103 31 225 M102 103 129 225"},
 blazer:{body:"M59 22 35 29 24 43 12 133 38 138 50 70 48 146 112 146 110 70 122 138 148 133 136 43 125 29 101 22 92 44 68 44Z",front:"M59 22 52 52 67 53 59 77 80 110 75 53 68 44 M101 22 108 52 93 53 101 77 80 110 85 53 92 44 M80 110V145 M54 106H70V112H54Z M90 106H106V112H90Z",back:"M59 22Q80 32 101 22 M80 32V146 M50 70 48 146 M110 70 112 146"},
 kaftan:{body:"M59 23 30 32 9 79 36 94 50 67 42 218Q80 228 118 218L110 67 124 94 151 79 130 32 101 23Q80 42 59 23Z",front:"M59 23 80 57 101 23 M80 57V139 M68 60V142 M92 60V142",back:"M59 23Q80 34 101 23 M80 34V223"},
 skirt:{body:"M45 23Q80 33 115 23L123 219Q80 229 37 219Z",front:"M45 32Q80 42 115 32 M59 36 53 221 M80 40V226 M101 36 107 221",back:"M45 32Q80 42 115 32 M80 40V226 M41 211Q80 220 119 211"}
};
export function outlineGeometry(template:TemplateKey,side:"front"|"back"){return {body:templates[template].body,details:templates[template][side]};}
