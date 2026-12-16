/* Runs inside AudioWorkletGlobalScope. 24kHz, mono, signed 16-bit PCM. */
class MeetingCaptureProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.phase=0;
    this.pcm=new Int16Array(2400); // 100 ms at 24 kHz
    this.offset=0;
    this.accumulator=0;
    this.accumulatorCount=0;
    this.rateRatio=24000/sampleRate;
  }
  process(inputs,outputs) {
    const signal=inputs[0]?.[0];
    if(!signal) return true;
    for(let i=0;i<signal.length;i++) {
      const sample=Math.max(-1,Math.min(1,signal[i]));
      this.accumulator+=sample*sample;
      this.accumulatorCount++;
      this.phase+=this.rateRatio;
      if(this.phase>=1){
        this.phase-=1;
        this.pcm[this.offset++]=Math.max(-32768,Math.min(32767,Math.round(sample*32767)));
        if(this.offset===this.pcm.length){
          const out=this.pcm;
          const rms=Math.sqrt(this.accumulator/Math.max(1,this.accumulatorCount));
          this.port.postMessage({type:'pcm',samples:out.buffer,rms},[out.buffer]);
          this.pcm=new Int16Array(2400);this.offset=0;
          this.accumulator=0;this.accumulatorCount=0;
        }
      }
    }
    return true;
  }
}
registerProcessor('meeting-capture',MeetingCaptureProcessor);
