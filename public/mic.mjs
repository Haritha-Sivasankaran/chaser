// Runs on the browser's sound thread during a call: turns the microphone into 16,000 samples a second, 30 ms at a time.
class Mic extends AudioWorkletProcessor {
  step = sampleRate / 16000;
  sum = 0; seen = 0; due = this.step; out = new Int16Array(480); at = 0;
  process([[wave]]) {
    for (const x of wave || []) {
      this.sum += x;
      this.seen++;
      if (--this.due > 0) continue; // each sample sent is the average of the ones it stands for
      this.due += this.step;
      this.out[this.at++] = Math.max(-1, Math.min(1, this.sum / this.seen)) * 32767;
      this.sum = this.seen = 0;
      if (this.at < 480) continue;
      this.port.postMessage(this.out.buffer, [this.out.buffer]);
      this.out = new Int16Array(480);
      this.at = 0;
    }
    return true;
  }
}
registerProcessor('mic', Mic);
