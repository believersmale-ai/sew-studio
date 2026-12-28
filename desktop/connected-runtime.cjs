"use strict";
// Connected production-candidate IPC contract. Injected transport/store make
// the same contract testable with a loopback-only or in-process synthetic backend.
function registerConnectedHandlers({ipcMain,authorised,transport,secureSession}){
 if(typeof authorised!=="function"||!transport?.request||!secureSession?.read||!secureSession?.write||!secureSession?.clear)throw Error("Invalid connected service");
 const handle=(name,fn)=>ipcMain.handle("connected:"+name,(event,value)=>{
  if(!authorised(event))throw Error("Restricted studio bridge");
  if(value!==undefined&&JSON.stringify(value).length>16384)throw Error("Input too large");
  return fn(value);
 });
 handle("request",transport.request);handle("read",secureSession.read);handle("write",secureSession.write);handle("clear",secureSession.clear);
}
module.exports={registerConnectedHandlers};
