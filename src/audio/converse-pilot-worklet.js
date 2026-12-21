// Continuous microphone PCM16 framing. Area-weighted resampling preserves
// frame boundaries and prevents fractional-rate drift across render quanta.
class NahtivePilotCapture extends AudioWorkletProcessor {
 constructor(){super();this.width=sampleRate/24000;this.left=this.width;this.sum=0;this.frame=new ArrayBuffer(960);this.view=new DataView(this.frame);this.i=0;this.active=false;this.port.onmessage=e=>{if(e.data==='start'){this.active=true;this.left=this.width;this.sum=0;this.i=0;}else if(e.data==='stop')this.active=false;};}
 process(inputs,outputs){
  for(const channel of outputs[0]||[])channel.fill(0);
  const input=inputs[0]?.[0];if(!this.active||!input)return true;
  for(let i=0;i<input.length;i++){
   let amount=1;const value=Math.max(-1,Math.min(1,input[i]));
   while(amount>1e-9){
    const used=Math.min(this.left,amount);this.sum+=used*value;this.left-=used;amount-=used;
    if(this.left<=1e-9){
     const v=Math.max(-1,Math.min(1,this.sum/this.width));this.view.setInt16(this.i*2,Math.round(v<0?v*32768:v*32767),true);
     this.left=this.width;this.sum=0;
     if(++this.i===480){this.port.postMessage(this.frame,[this.frame]);this.frame=new ArrayBuffer(960);this.view=new DataView(this.frame);this.i=0;}
    }
   }
  }
  return true;
 }
}
registerProcessor('nahtive-pilot-capture',NahtivePilotCapture);
