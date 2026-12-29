"use strict";
const {contextBridge,ipcRenderer}=require("electron");
// One narrow IPC channel for each schema. Never expose ipcRenderer itself.
contextBridge.exposeInMainWorld("SewsinessDesktop",Object.freeze({
 reviewMode:true,
 prepareIdleLock:()=>ipcRenderer.invoke("review:prepare-idle-lock"),
 reconnectDemo:()=>ipcRenderer.invoke("review:reconnect-demo"),
 request:input=>ipcRenderer.invoke("review:request",input),
 secureSession:Object.freeze({
  read:()=>ipcRenderer.invoke("review:session-read"),
  write:input=>ipcRenderer.invoke("review:session-write",input),
  clear:()=>ipcRenderer.invoke("review:session-clear"),
  biometricAvailability:async()=>({available:false})
 }),
 offline:Object.freeze({
  list:()=>ipcRenderer.invoke("review:draft-list"),
  add:input=>ipcRenderer.invoke("review:draft-add",input),
  sync:input=>ipcRenderer.invoke("review:draft-sync",input),
  resolve:input=>ipcRenderer.invoke("review:draft-resolve",input),
  stageConflict:id=>ipcRenderer.invoke("review:draft-conflict",id),
  online:()=>ipcRenderer.invoke("review:is-online"),
  setOnline:value=>ipcRenderer.invoke("review:set-online",value)
 })
}));
