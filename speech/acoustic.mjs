// Local acoustic measurements, not pronunciation grades or CEFR scores.
// Input: mono Float32 PCM, normalized to [-1, 1].
export function analyzeSpeech(samples, sampleRate) {
  if (!(samples instanceof Float32Array) || !Number.isFinite(sampleRate) || sampleRate < 8000 || sampleRate > 96000 || samples.length > sampleRate * 120) throw new Error("Invalid audio");
  const frame = Math.round(sampleRate * .04), hop = Math.round(sampleRate * .02);
  const frames = [], pitches = [];
  for (let i=0; i+frame<=samples.length; i+=hop) {
    let sum=0, mean=0;
    for(let j=0;j<frame;j++) { const x=samples[i+j]; if(!Number.isFinite(x)) throw new Error("Invalid sample"); mean+=x; sum+=x*x; }
    mean/=frame;
    const rms=Math.sqrt(Math.max(0,sum/frame-mean*mean));
    frames.push({i,rms});
  }
  const sorted=frames.map(f=>f.rms).sort((a,b)=>a-b);
  const noise=sorted[Math.floor(sorted.length*.1)]||0;
  const peak=sorted[Math.floor(sorted.length*.95)]||0;
  const threshold=Math.max(.008,Math.min(noise*3,peak*.25));
  let active=0, pause=0, pauses=0, longest=0, seen=false;
  for(const f of frames) {
    if(f.rms<threshold){if(seen)pause+=hop/sampleRate;continue;}
    active+=hop/sampleRate;
    if(pause>=.25){pauses++;longest=Math.max(longest,pause);}
    pause=0;seen=true;
    // Downsample for bounded autocorrelation cost.
    const stride=Math.max(1,Math.floor(sampleRate/8000)), rate=sampleRate/stride;
    const n=Math.floor(frame/stride), minLag=Math.floor(rate/400), maxLag=Math.min(Math.ceil(rate/70),Math.floor(n/2));
    let best=0, lagBest=0, prev=0, prevPrev=0;
    for(let lag=minLag;lag<=maxLag;lag++){
      let xy=0,xx=0,yy=0;
      for(let j=0;j<n-lag;j++){const x=samples[f.i+j*stride],y=samples[f.i+(j+lag)*stride];xy+=x*y;xx+=x*x;yy+=y*y;}
      const c=xy/Math.sqrt(xx*yy+1e-12);
      if(lag>minLag+1&&prev>prevPrev&&prev>=c&&prev>.75){best=prev;lagBest=lag-1;break;}
      prevPrev=prev;prev=c;
    }
    if(best>.75&&lagBest)pitches.push(rate/lagBest);
  }
  pitches.sort((a,b)=>a-b);
  const q=p=>pitches[Math.floor((pitches.length-1)*p)]??null;
  const low=q(.1), high=q(.9);
  return {durationSeconds:samples.length/sampleRate, activeSeconds:active, internalPauseCount:pauses,longestInternalPauseSeconds:longest, medianPitchHz:q(.5), pitchRangeSemitones:low&&high?12*Math.log2(high/low):null, voicedFrames:pitches.length, sufficientSignal:active>=.5&&pitches.length>=10, assessmentBasis:"Unvalidated acoustic estimates; not phoneme accuracy or accent quality."};
}
