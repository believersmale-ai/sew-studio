"use client";
import {useEffect} from "react";
export function MobileViewport(){
 useEffect(()=>{
 const viewport=window.visualViewport;
 if(!viewport)return;
 const root=document.documentElement;
 const update=()=>{
 const mobile=window.matchMedia("(pointer: coarse)").matches;
 const unzoomed=Math.abs(viewport.scale-1)<0.05;
 const inset=mobile&&unzoomed?Math.max(0,window.innerHeight-viewport.height-viewport.offsetTop):0;
 root.style.setProperty("--mobile-visible-height",mobile&&unzoomed?viewport.height+"px":"100dvh");
 root.style.setProperty("--mobile-keyboard-inset",inset+"px");
 };
 update();
 viewport.addEventListener("resize",update);viewport.addEventListener("scroll",update);window.addEventListener("resize",update);
 return ()=>{viewport.removeEventListener("resize",update);viewport.removeEventListener("scroll",update);window.removeEventListener("resize",update);root.style.removeProperty("--mobile-visible-height");root.style.removeProperty("--mobile-keyboard-inset");};
 },[]);
 return null;
}
