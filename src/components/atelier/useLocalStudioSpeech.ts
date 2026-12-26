"use client";
import {useEffect,useRef,useState} from "react";
type Recognition={processLocally:boolean;lang:string;continuous:boolean;interimResults:boolean;maxAlternatives:number;onresult:((e:{results:ArrayLike<ArrayLike<{transcript:string}>>})=>void)|null;onerror:(()=>void)|null;onend:(()=>void)|null;start:()=>void;stop:()=>void;abort:()=>void};
type Constructor={new():Recognition;available?:(opts:{langs:string[];processLocally:true})=>Promise<string>};
const ctor=()=>(window as unknown as {SpeechRecognition?:Constructor}).SpeechRecognition;
export function useLocalStudioSpeech(onTranscript:(text:string)=>void,onError:(message:string)=>void){
  const [language,setLanguage]=useState<string|null>(null),[recording,setRecording]=useState(false),[localVoice,setLocalVoice]=useState(false),[speaking,setSpeaking]=useState(false);
  const ref=useRef<Recognition|null>(null),timer=useRef<ReturnType<typeof setTimeout>|null>(null),run=useRef(0),pending=useRef(false),mounted=useRef(false),spoken=useRef(false),utteranceRef=useRef<SpeechSynthesisUtterance|null>(null);
  function cancel(){run.current++;pending.current=false;if(timer.current)clearTimeout(timer.current);timer.current=null;if(ref.current){ref.current.onresult=null;ref.current.onerror=null;ref.current.onend=null;ref.current.abort();ref.current=null;}if(mounted.current)setRecording(false);}
  function stopAudio(){if(utteranceRef.current){utteranceRef.current.onend=null;utteranceRef.current.onerror=null;utteranceRef.current=null;}if(spoken.current){window.speechSynthesis?.cancel();spoken.current=false;}if(mounted.current)setSpeaking(false);}
  useEffect(()=>{mounted.current=true;const R=ctor();let active=true;if(R?.available)void(async()=>{for(const lang of ["en-GH","en-GB","en-US"]){try{if(await R.available!({langs:[lang],processLocally:true})==="available"){if(active)setLanguage(lang);break;}}catch{}}})();
    const refresh=()=>setLocalVoice(Boolean(window.speechSynthesis?.getVoices().some(v=>v.localService&&v.lang.toLowerCase().startsWith("en"))));refresh();window.speechSynthesis?.addEventListener("voiceschanged",refresh);
    const hide=()=>{if(document.hidden){cancel();stopAudio();}};document.addEventListener("visibilitychange",hide);
    return()=>{active=false;mounted.current=false;cancel();stopAudio();window.speechSynthesis?.removeEventListener("voiceschanged",refresh);document.removeEventListener("visibilitychange",hide);};
  },[]);
  async function start(consent:boolean){if(!consent||!language||ref.current||pending.current)return;const R=ctor();if(!R?.available)return;const id=++run.current;pending.current=true;stopAudio();
    try{if(await R.available({langs:[language],processLocally:true})!=="available")throw Error();if(!mounted.current||run.current!==id||document.hidden)return;
      const rec=new R();if(!("processLocally" in rec))throw Error();rec.processLocally=true;if(rec.processLocally!==true)throw Error();rec.lang=language;rec.continuous=false;rec.interimResults=false;rec.maxAlternatives=1;rec.onresult=e=>onTranscript(Array.from(e.results).map(x=>x[0]?.transcript??"").join(" "));
      rec.onerror=()=>{onError("Local microphone input failed. You can type instead.");cancel();};rec.onend=()=>{if(timer.current)clearTimeout(timer.current);timer.current=null;ref.current=null;setRecording(false);};ref.current=rec;rec.start();setRecording(true);timer.current=setTimeout(()=>cancel(),15000);
    }catch{if(mounted.current&&run.current===id){cancel();onError("Local microphone input is unavailable. You can type instead.");}}finally{if(run.current===id)pending.current=false;}
  }
  function speak(text:string){const voices=window.speechSynthesis?.getVoices()??[],voice=voices.find(v=>v.localService&&v.lang.toLowerCase()==="en-gh")??voices.find(v=>v.localService&&v.lang.toLowerCase().startsWith("en"));if(!voice||!window.SpeechSynthesisUtterance)return;stopAudio();const u=new SpeechSynthesisUtterance(text);u.voice=voice;u.lang=voice.lang;utteranceRef.current=u;spoken.current=true;setSpeaking(true);const done=()=>{if(utteranceRef.current!==u)return;utteranceRef.current=null;spoken.current=false;if(mounted.current)setSpeaking(false);};u.onend=done;u.onerror=done;try{window.speechSynthesis.speak(u);}catch{done();}}
  return {language,recording,localVoice,speaking,start,stop:()=>ref.current?.stop(),cancel,speak,stopAudio};
}
