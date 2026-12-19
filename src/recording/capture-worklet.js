class MaestroCaptureProcessor extends AudioWorkletProcessor {
  buffer = new Float32Array(1024);
  size = 0;

  process(inputs) {
    const channel = inputs[0]?.[0];
    if (!channel) return true;

    for (const sample of channel) {
      this.buffer[this.size++] = sample;
      if (this.size === this.buffer.length) {
        this.port.postMessage(this.buffer, [this.buffer.buffer]);
        this.buffer = new Float32Array(1024);
        this.size = 0;
      }
    }
    return true;
  }
}

registerProcessor("maestro-capture", MaestroCaptureProcessor);
