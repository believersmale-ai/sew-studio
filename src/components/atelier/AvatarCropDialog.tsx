"use client";

import { useRef, useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { PremiumButton } from "@/components/atelier/PremiumButton";
import { uploadImage } from "@/lib/imageUpload";
import { toast } from "sonner";

const clamp = (value: number) => Math.max(0, Math.min(100, value));

export function AvatarCropDialog({ source, onClose, onSaved }: {
  source: string; onClose: () => void; onSaved: (url: string) => void;
}) {
  const image = useRef<HTMLImageElement>(null);
  const drag = useRef<{ x: number; y: number; horizontal: number; vertical: number } | null>(null);
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);
  const [zoom, setZoom] = useState(1);
  const [horizontal, setHorizontal] = useState(50);
  const [vertical, setVertical] = useState(50);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const edge = size ? Math.min(size.width, size.height) / zoom : 1;
  const width = size ? size.width / edge * 100 : 100;
  const height = size ? size.height / edge * 100 : 100;

  async function save() {
    if (busy || !image.current || !size || error) return;
    setBusy(true);
    try {
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = 512;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("Photo editing is not supported on this device.");
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, 512, 512);
      ctx.drawImage(image.current, (size.width-edge)*horizontal/100, (size.height-edge)*vertical/100, edge, edge, 0, 0, 512, 512);
      const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, "image/jpeg", 0.92));
      if (!blob) throw new Error("Could not prepare the picture.");
      const url = await uploadImage(new File([blob], "profile-photo.jpg", { type: "image/jpeg" }), "avatar");
      onSaved(url);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not save picture. Try choosing the original file again.");
    } finally { setBusy(false); }
  }

  return <Dialog open onOpenChange={open => { if (!open && !busy) onClose(); }}>
    <DialogContent className="sm:max-w-md" showCloseButton={!busy}>
      <DialogHeader>
        <DialogTitle>Adjust profile picture</DialogTitle>
        <DialogDescription>Drag to position your photo, or use the controls below.</DialogDescription>
      </DialogHeader>
      <div className="mx-auto aspect-square w-full max-w-[240px] overflow-hidden rounded-full border-2 border-[#800020] bg-stone-100 relative touch-none select-none"
        onPointerDown={e => { if (!size || busy) return; e.currentTarget.setPointerCapture(e.pointerId); drag.current = { x:e.clientX, y:e.clientY, horizontal, vertical }; }}
        onPointerMove={e => {
          if (!drag.current || busy) return;
          const frame=e.currentTarget.clientWidth;
          const overflowX=frame*(width/100-1), overflowY=frame*(height/100-1);
          if (overflowX>0) setHorizontal(clamp(drag.current.horizontal-(e.clientX-drag.current.x)/overflowX*100));
          if (overflowY>0) setVertical(clamp(drag.current.vertical-(e.clientY-drag.current.y)/overflowY*100));
        }}
        onPointerUp={()=>{drag.current=null;}} onPointerCancel={()=>{drag.current=null;}} onLostPointerCapture={()=>{drag.current=null;}}>
        <img ref={image} src={source} crossOrigin="anonymous" alt="Profile photo crop preview" draggable={false}
          onLoad={e=>{setSize({width:e.currentTarget.naturalWidth,height:e.currentTarget.naturalHeight});setError("");}}
          onError={()=>setError("Could not open this photo for editing. Choose the original image file again.")}
          className="absolute max-w-none! max-h-none! pointer-events-none"
          style={{width:width+"%",height:height+"%",left:-(width-100)*horizontal/100+"%",top:-(height-100)*vertical/100+"%",objectFit:"fill"}}/>
      </div>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      <div className="space-y-3">
        <label className="block text-sm font-medium">Zoom <input className="block w-full accent-[#800020]" type="range" min="1" max="3" step="0.05" value={zoom} disabled={busy||!size} onChange={e=>setZoom(Number(e.target.value))}/></label>
        <label className="block text-sm font-medium">Horizontal position <input className="block w-full accent-[#800020]" type="range" min="0" max="100" value={horizontal} disabled={busy||!size||width<=100} onChange={e=>setHorizontal(Number(e.target.value))}/></label>
        <label className="block text-sm font-medium">Vertical position <input className="block w-full accent-[#800020]" type="range" min="0" max="100" value={vertical} disabled={busy||!size||height<=100} onChange={e=>setVertical(Number(e.target.value))}/></label>
        <button type="button" disabled={busy} className="min-h-11 text-sm font-medium text-[#800020] underline" onClick={()=>{setZoom(1);setHorizontal(50);setVertical(50);}}>Reset position</button>
      </div>
      <DialogFooter>
        <PremiumButton type="button" variant="outline" disabled={busy} onClick={onClose}>Cancel</PremiumButton>
        <PremiumButton type="button" loading={busy} disabled={busy||!size||!!error} onClick={()=>void save()}>Use photo</PremiumButton>
      </DialogFooter>
    </DialogContent>
  </Dialog>;
}
