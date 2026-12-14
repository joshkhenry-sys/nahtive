import { pipeline, env } from "https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.7.2";
env.allowLocalModels=false;
env.useBrowserCache=true;
env.backends.onnx.wasm.numThreads=1;
env.backends.onnx.wasm.proxy=false;
let model;
self.onmessage=async ({data})=>{
 try {
  model ||= pipeline("automatic-speech-recognition","onnx-community/wav2vec2-lv-60-espeak-cv-ft-ONNX",{dtype:"q4",device:"wasm",progress_callback:p=>self.postMessage({kind:"progress",status:p.status,progress:p.progress,file:p.file})});
  const recognizer=await model;
  self.postMessage({kind:'progress',status:'inference'});
  const result=await recognizer(data.audio);
  self.postMessage({kind:"result",text:result.text});
 } catch(e){model=null;self.postMessage({kind:"error",message:String(e.message||e)});}
};