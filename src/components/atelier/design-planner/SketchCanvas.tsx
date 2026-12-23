"use client";
import { useId, useRef, useState, type PointerEvent as ReactPointer } from "react";
import { DESIGN_WIDTH as W, DESIGN_HEIGHT as H, elementFactory, outlineGeometry, type DesignElement, type DesignDocument } from "@/lib/design-planner";

export type Side="front"|"back";
export type Tool="select"|"pen"|"curve"|"line"|"rectangle"|"ellipse"|"fill"|"erase";
type Point=[number,number];
type Gesture={pointer:number;start:Point;item:DesignElement;mode:"draw"|"move";};
const bounds=(n:number,min:number,max:number)=>Math.min(max,Math.max(min,n));
function pathFor(s:DesignElement) {
  const p=s.points;
  if(!p.length)return "";
  const start=`M ${p[0][0]} ${p[0][1]}`;
  if(s.kind==="curve"&&p.length===3)return `${start} Q ${p[1][0]} ${p[1][1]} ${p[2][0]} ${p[2][1]}${s.closed?" Z":""}`;
  return start+p.slice(1).map(([x,y])=>` L ${x} ${y}`).join("")+(s.closed?" Z":"");
}
function RenderElement({s,side,pattern,selected}:{s:DesignElement;side:Side;pattern:string;selected:boolean}){
 const fill=s.closed?(s.fill==="fabric"?`url(#${pattern})`:s.fill==="solid"?s.colour:"none"):"none";
 const props={stroke:s.stroke,strokeWidth:s.width,strokeLinecap:"round" as const,strokeLinejoin:"round" as const,fill,vectorEffect:"non-scaling-stroke" as const};
 const rec=s.points.length>=2?[Math.min(s.points[0][0],s.points[1][0]),Math.min(s.points[0][1],s.points[1][1]),Math.abs(s.points[1][0]-s.points[0][0]),Math.abs(s.points[1][1]-s.points[0][1])]:[0,0,0,0];
 const outline=s.kind==="outline"&&s.template?outlineGeometry(s.template,side):null;
 return <g data-sketch-element={s.id} transform={`translate(${s.offset[0]} ${s.offset[1]})`} style={selected?{filter:"drop-shadow(0 0 1px #C79A45) drop-shadow(0 0 1px #C79A45)"}:undefined}>
  {outline?<g transform="translate(20 0) scale(1.75)"><path d={outline.body} {...props}/><path d={outline.details} stroke={s.stroke} strokeWidth="1.1" fill="none" strokeLinecap="round" strokeLinejoin="round"/></g>:
   s.kind==="rectangle"?<rect x={rec[0]} y={rec[1]} width={rec[2]} height={rec[3]} {...props}/>:
   s.kind==="ellipse"?<ellipse cx={rec[0]+rec[2]/2} cy={rec[1]+rec[3]/2} rx={rec[2]/2} ry={rec[3]/2} {...props}/>:
   <path d={pathFor(s)} {...props}/>}
 </g>;
}

export function SketchCanvas({side,shapes,document,fabricSrc,interactive=false,tool="select",ink="#800020",width=2,fillType="solid",selected,onSelect,onCommit}:{
 side:Side;shapes:DesignElement[];document:Pick<DesignDocument,"tint"|"tintStrength"|"colour">;fabricSrc?:string|null;
 interactive?:boolean;tool?:Tool;ink?:string;width?:number;fillType?:"solid"|"fabric";selected?:string|null;onSelect?:(id:string|null)=>void;onCommit?:(items:DesignElement[])=>void;
}){
 const uid=useId().replace(/[^a-zA-Z0-9]/g,""),pattern="fabric"+uid,grid="grid"+uid;
 const svgRef=useRef<SVGSVGElement>(null),gesture=useRef<Gesture|null>(null);
 const [live,setLive]=useState<DesignElement|null>(null);
 const local=(e:ReactPointer):Point=>{
  const svg=svgRef.current;if(!svg)return [0,0];
  const matrix=svg.getScreenCTM();
  if(!matrix)return [0,0];
  const p=svg.createSVGPoint();p.x=e.clientX;p.y=e.clientY;
  const pos=p.matrixTransform(matrix.inverse());
  return [Math.round(bounds(pos.x,0,W)*10)/10,Math.round(bounds(pos.y,0,H)*10)/10];
 };
 function start(e:ReactPointer<SVGSVGElement>){
  if(!interactive||!onCommit||e.button!==0||gesture.current)return;
  const id=(e.target as Element).closest("[data-sketch-element]")?.getAttribute("data-sketch-element"),item=shapes.find(x=>x.id===id);
  const p=local(e);
  if(tool==="erase"){if(item){onCommit(shapes.filter(s=>s.id!==item.id));onSelect?.(null);}return;}
  if(tool==="fill"){if(item?.closed){onCommit(shapes.map(s=>s.id===item.id?{...s,fill:fillType==="fabric"&&fabricSrc?"fabric":"solid",colour:ink}:s));onSelect?.(item.id);}return;}
  if(tool==="select"){
   onSelect?.(item?.id??null);if(!item)return;
   gesture.current={pointer:e.pointerId,start:p,item,mode:"move"};
  }else{
   if(shapes.length>=100)return;
   const shape=elementFactory(tool,[p,p],ink,width);
   if(tool==="curve")shape.points=[p,p,p];
   if(shape.closed){shape.fill=fillType==="fabric"&&fabricSrc?"fabric":"solid";shape.colour=ink;}
   gesture.current={pointer:e.pointerId,start:p,item:shape,mode:"draw"};onSelect?.(shape.id);
  }
  e.currentTarget.setPointerCapture(e.pointerId);setLive(gesture.current.item);
 }
 function move(e:ReactPointer<SVGSVGElement>){
  const g=gesture.current;if(!g||e.pointerId!==g.pointer)return;
  const p=local(e);let item=g.item;
  if(g.mode==="move"){
   const prev=shapes.find(s=>s.id===g.item.id);if(!prev)return;
   item={...prev,offset:[bounds(prev.offset[0]+p[0]-g.start[0],-W*2,W*2),bounds(prev.offset[1]+p[1]-g.start[1],-H*2,H*2)]};
  }else if(item.kind==="pen"){
   const last=item.points.at(-1)!;
   if(Math.hypot(p[0]-last[0],p[1]-last[1])>=1.5&&item.points.length<1000)item={...item,points:[...item.points,p]};
  }else if(item.kind==="curve"){
   item={...item,points:[g.start,[g.start[0]+(p[0]-g.start[0])*.62,g.start[1]-(p[1]-g.start[1])*.18],p]};
  }else item={...item,points:[g.start,p]};
  g.item=item;setLive(item);
 }
 function finish(e:ReactPointer<SVGSVGElement>,cancel=false){
  const g=gesture.current;if(!g||g.pointer!==e.pointerId)return;
  gesture.current=null;setLive(null);
  if(e.currentTarget.hasPointerCapture(e.pointerId))e.currentTarget.releasePointerCapture(e.pointerId);
  if(cancel||!onCommit)return;
  let s=g.item;
  if(g.mode==="move"){onCommit(shapes.map(x=>x.id===s.id?s:x));return;}
  if(s.kind==="pen"&&s.points.length>=4&&Math.hypot(s.points.at(-1)![0]-s.points[0][0],s.points.at(-1)![1]-s.points[0][1])<=12){
   s={...s,closed:true,fill:fillType==="fabric"&&fabricSrc?"fabric":"solid",colour:ink};
  }
  if(s.points.length===2&&Math.hypot(s.points[0][0]-s.points[1][0],s.points[0][1]-s.points[1][1])<1)return;
  onCommit([...shapes,s]);
 }
 const visible=live?(shapes.some(x=>x.id===live.id)?shapes.map(x=>x.id===live.id?live:x):[...shapes,live]):shapes;
 return <svg ref={svgRef} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={interactive?`${side} drawing canvas`:`${side} garment sketch`} className="block w-full h-full" style={interactive?{touchAction:"none",cursor:tool==="select"?"move":"crosshair"}:undefined}
  onPointerDown={start} onPointerMove={move} onPointerUp={e=>finish(e)} onPointerCancel={e=>finish(e,true)}>
  <defs>
   <pattern id={grid} width="20" height="20" patternUnits="userSpaceOnUse"><path d="M20 0 H0 V20" stroke="#e9e2df" strokeWidth=".65" fill="none"/></pattern>
   <pattern id={pattern} width="90" height="90" patternUnits="userSpaceOnUse">
    {fabricSrc?<><image href={fabricSrc} x="0" y="0" width="90" height="90" preserveAspectRatio="xMidYMid slice"/>{document.tintStrength>0&&<rect width="90" height="90" fill={document.tint} opacity={document.tintStrength}/>}</>:<rect width="90" height="90" fill={document.colour}/>}
   </pattern>
  </defs>
  <rect width={W} height={H} fill="#f8f5f3"/><rect width={W} height={H} fill={`url(#${grid})`}/>
  {visible.map(s=><RenderElement key={s.id} s={s} side={side} pattern={pattern} selected={selected===s.id}/>)}
  {visible.length===0&&!interactive&&<text x={W/2} y={H/2} fill="#837178" textAnchor="middle" fontSize="15">Blank sketch</text>}
 </svg>;
}
