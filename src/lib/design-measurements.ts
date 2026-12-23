import { z } from "zod";
import { MEASUREMENT_FIELDS, toCm, type MeasurementKey } from "./measurements";

// Body dimensions and finished garment dimensions are different. The values
// are recorded beside the illustration, never rendered into SVG geometry.
export const DESIGN_BODY_FIELDS = MEASUREMENT_FIELDS.filter(f=>!f.unitOverride && !["length","dressLength","skirtLength","topLength","trouserLength","frontNeckDepth","backNeckDepth"].includes(f.key));
export const DESIGN_FINISHED_FIELDS = [
 {key:"length",label:"Garment length"},{key:"sleeve",label:"Sleeve length"},
 {key:"bust",label:"Finished bust"},{key:"waist",label:"Finished waist"},
 {key:"hip",label:"Finished hip"},{key:"shoulder",label:"Finished shoulder"},
 {key:"inseam",label:"Inside leg length"},{key:"hem",label:"Hem circumference"},
 {key:"neckline",label:"Neckline depth"},{key:"skirt",label:"Skirt length"},
] as const;
const bodyKeys=new Set<string>(DESIGN_BODY_FIELDS.map(f=>f.key));
const finishedKeys=new Set<string>(DESIGN_FINISHED_FIELDS.map(f=>f.key));
function values(keys:Set<string>){
 return z.record(z.string(),z.number().finite().gt(0).max(1000)).superRefine((v,ctx)=>{
  if(Object.keys(v).length>keys.size || Object.keys(v).some(k=>!keys.has(k)))ctx.addIssue({code:"custom",message:"Unknown measurement field"});
 });
}
export const designMeasurementsSchema=z.object({
 unit:z.enum(["in","cm"]),bodyCm:values(bodyKeys),finishedCm:values(finishedKeys),
}).strict();
export type DesignMeasurements=z.infer<typeof designMeasurementsSchema>;
export const blankDesignMeasurements=():DesignMeasurements=>({unit:"in",bodyCm:{},finishedCm:{}});
/** Copy only numeric whitelisted dimensions. Never copy customer names,
 * notes, approval, contact details, images or customer identity. */
export function copyConfirmedDimensions(row:Record<string,unknown>):Record<string,number>{
 const result:Record<string,number>={};
 for(const f of DESIGN_BODY_FIELDS){
  const value=row[f.key as MeasurementKey];
  if(typeof value!=="number" && typeof value!=="string")continue;
  const number=Number(value);if(!Number.isFinite(number)||number<=0)continue;
  const cm=toCm(number,typeof row.unit==="string"?row.unit:"cm");
  if(cm!==null&&cm>0&&cm<=1000)result[f.key]=Math.round(cm*10)/10;
 }
 return result;
}
