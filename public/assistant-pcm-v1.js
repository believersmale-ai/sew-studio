// Microphone samples stay in memory; no audio output, storage or external calls.
class SewsinessPcmCapture extends AudioWorkletProcessor {
  constructor(options) {
    super();
    this.remaining = Math.min(sampleRate * 12, Math.max(0, options.processorOptions.maxSamples || 0));
    this.chunk = new Float32Array(1024); this.used = 0;
  }
  process(inputs) {
    const channel=inputs[0]?.[0];
    if(!channel||this.remaining<=0)return false;
    const n=Math.min(channel.length,this.remaining);
    for(let i=0;i<n;i++){
      this.chunk[this.used++]=channel[i];
      if(this.used===this.chunk.length){const send=this.chunk;this.port.postMessage(send,[send.buffer]);this.chunk=new Float32Array(1024);this.used=0;}
    }
    this.remaining-=n;
    if(this.remaining===0){
      if(this.used){const send=this.chunk.slice(0,this.used);this.port.postMessage(send,[send.buffer]);}
      this.chunk.fill(0);this.port.postMessage("done");return false;
    }
    return true;
  }
}
registerProcessor("sewsiness-pcm-capture",SewsinessPcmCapture);
