import "server-only";
import sharp from "sharp";
import { designWriteSchema, type DesignWrite } from "./design-planner";

const prefix = "data:image/jpeg;base64,";
export async function safeDesignImage(value: string | null): Promise<string | null> {
 if(value===null)return null;
 const bytes=Buffer.from(value.slice(prefix.length),"base64");
 if(!value.startsWith(prefix)||bytes.length<4||bytes.length>180000||bytes[0]!==0xff||bytes[1]!==0xd8)throw Error("Invalid picture");
 const processor=sharp(bytes,{limitInputPixels:640000,failOn:"error"});
 const info=await processor.metadata();
 if(info.format!=="jpeg"||!info.width||!info.height||info.width>800||info.height>800||info.pages&&info.pages>1)throw Error("Invalid picture");
 const output=await processor.rotate().resize({width:650,height:650,fit:"inside",withoutEnlargement:true}).jpeg({quality:77}).toBuffer();
 if(output.length>170000)throw Error("Picture is too large");
 return prefix+output.toString("base64");
}

// Bound the bytes read from the network, not just the final parsed object.
export async function parseDesignRequest(request:Request, existing?: (id:string, revision:string)=>Promise<{fabric:string|null;reference:string|null}|null>):Promise<DesignWrite|null>{
 if(!/^application\/json(?:\s*;|$)/i.test(request.headers.get("content-type")??""))return null;
 if(Number(request.headers.get("content-length")??0)>950000)return null;
 const reader=request.body?.getReader();if(!reader)return null;
 const chunks:Uint8Array[]=[];let length=0;
 try{
  for(;;){const {done,value}=await reader.read();if(done)break;length+=value.length;if(length>950000){await reader.cancel();return null;}chunks.push(value);}
  const parsed=designWriteSchema.safeParse(JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(Buffer.concat(chunks))));
  if(!parsed.success)return null;
  const doc=parsed.data.document;
  // Do not regenerate a stored texture on every design edit. Only validate and
  // normalise a changed upload; retain the already validated swatch bytes.
  const previous=parsed.data.revision&&existing?await existing(parsed.data.id,parsed.data.revision):null;
  const [fabric,reference]=await Promise.all([
    previous&&doc.fabric===previous.fabric?doc.fabric:safeDesignImage(doc.fabric),
    previous&&doc.reference===previous.reference?doc.reference:safeDesignImage(doc.reference),
  ]);
  return {...parsed.data,document:{...doc,fabric,reference}};
 }catch{return null;}
}
