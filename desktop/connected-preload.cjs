"use strict";
const {contextBridge,ipcRenderer}=require("electron");
// Never expose ipcRenderer, Node APIs or an arbitrary URL.
contextBridge.exposeInMainWorld("SewsinessDesktop",Object.freeze({
 connectedMode:true,
 request:input=>ipcRenderer.invoke("connected:request",input),
 secureSession:Object.freeze({
  read:()=>ipcRenderer.invoke("connected:read"),
  write:input=>ipcRenderer.invoke("connected:write",input),
  clear:()=>ipcRenderer.invoke("connected:clear"),
  biometricAvailability:async()=>({available:false})
 })
}));
