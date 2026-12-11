// Test-only PCM capture. Muted output keeps automated runs silent.
class Capture extends AudioWorkletProcessor {
  process(inputs) {
    const samples = inputs[0]?.[0] ?? new Float32Array(128);
    this.port.postMessage({ time: currentTime, samples: samples.slice() });
    return true;
  }
}
registerProcessor('validation-capture', Capture);
