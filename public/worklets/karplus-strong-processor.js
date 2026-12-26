/**
 * Karplus-Strong polyphonic plucked-string synthesis AudioWorkletProcessor.
 * Zero external audio samples — generates realistic acoustic string tones via
 * a velocity-filtered noise burst exciting a damped circular delay line.
 */

const MAX_VOICES = 16;
const MIN_SUSTAIN = 0.985;
const MAX_SUSTAIN = 0.998;
const DEFAULT_SUSTAIN = 0.994;

class KarplusStrongProcessor extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [
      {
        name: 'sustain',
        defaultValue: DEFAULT_SUSTAIN,
        minValue: MIN_SUSTAIN,
        maxValue: MAX_SUSTAIN,
        automationRate: 'k-rate',
      },
    ];
  }

  constructor() {
    super();
    this.voices = [];
    this.sustain = DEFAULT_SUSTAIN;
    this.nextVoiceId = 1;

    this.port.onmessage = (event) => {
      const msg = event.data;
      if (!msg || typeof msg !== 'object') return;

      if (msg.type === 'pluck') {
        const freq = Number(msg.freq);
        const velocity = Number(msg.velocity);
        const sustain =
          typeof msg.sustain === 'number' ? msg.sustain : this.sustain;
        const pickPosition =
          typeof msg.pickPosition === 'number' ? msg.pickPosition : 0.35;
        this.triggerPluck(freq, velocity, sustain, pickPosition);
      } else if (msg.type === 'setSustain') {
        const clamped = clamp(Number(msg.value) || DEFAULT_SUSTAIN, MIN_SUSTAIN, MAX_SUSTAIN);
        this.sustain = clamped;
        for (let i = 0; i < this.voices.length; i++) {
          this.voices[i].sustain = clamped;
        }
      } else if (msg.type === 'stopAll') {
        for (let i = 0; i < this.voices.length; i++) {
          this.voices[i].fadeOut = true;
        }
      }
    };
  }

  triggerPluck(rawFreq, rawVelocity, rawSustain, rawPickPos) {
    const freq = clamp(Number.isFinite(rawFreq) ? rawFreq : 261.63, 55, 1400);
    const velocity = clamp(Number.isFinite(rawVelocity) ? rawVelocity : 0.7, 0.15, 1.0);
    const sustain = clamp(
      Number.isFinite(rawSustain) ? rawSustain : this.sustain,
      MIN_SUSTAIN,
      MAX_SUSTAIN
    );
    const pickPosition = clamp(
      Number.isFinite(rawPickPos) ? rawPickPos : 0.35,
      0.08,
      0.92
    );

    // Circular delay buffer length matching sampleRate / freq
    const bufferLength = Math.max(2, Math.round(sampleRate / freq));
    const buffer = new Float32Array(bufferLength);

    // Brightness scales with pluck velocity via a one-pole lowpass coefficient.
    // Higher velocity -> higher coeff -> brighter, snappier attack.
    const lpCoeff = 0.22 + 0.68 * velocity;
    let lpState = 0;
    let sum = 0;

    // Fill delay buffer with velocity-scaled filtered white noise
    const noiseBurst = new Float32Array(bufferLength);
    for (let i = 0; i < bufferLength; i++) {
      const white = (Math.random() * 2 - 1) * velocity;
      lpState = lpState + lpCoeff * (white - lpState);
      noiseBurst[i] = lpState;
      sum += lpState;
    }

    // Remove DC offset so low strings stay clean and centered
    const mean = sum / bufferLength;
    // Gentle pick-position comb shaping adds organic plucked-string character
    const pickOffset = Math.max(1, Math.floor(bufferLength * Math.min(pickPosition, 1 - pickPosition)));
    for (let i = 0; i < bufferLength; i++) {
      const centered = noiseBurst[i] - mean;
      const delayed = noiseBurst[(i - pickOffset + bufferLength) % bufferLength] - mean;
      buffer[i] = centered - 0.32 * delayed;
    }

    // Mild frequency-dependent gain compensation so low and high strings feel balanced
    const normGain = 0.48 + 0.22 * clamp((261.63 / freq) ** 0.15, 0.75, 1.25);

    const voice = {
      id: this.nextVoiceId++,
      buffer,
      bufferLength,
      index: 0,
      prevSample: 0,
      sustain,
      gain: normGain,
      energy: velocity,
      age: 0,
      fadeOut: false,
      fadeGain: 1.0,
    };

    if (this.voices.length >= MAX_VOICES) {
      // Steal the quietest/oldest voice
      let stealIdx = 0;
      let lowestEnergy = Infinity;
      for (let i = 0; i < this.voices.length; i++) {
        if (this.voices[i].energy < lowestEnergy) {
          lowestEnergy = this.voices[i].energy;
          stealIdx = i;
        }
      }
      this.voices.splice(stealIdx, 1);
    }

    this.voices.push(voice);
  }

  process(_inputs, outputs, parameters) {
    const output = outputs[0];
    if (!output || output.length === 0) return true;

    const channel0 = output[0];
    const blockSize = channel0.length;
    const paramSustain = parameters.sustain;
    const activeSustain =
      paramSustain && paramSustain.length > 0 ? paramSustain[0] : this.sustain;

    // Keep internal sustain synced with AudioParam automation
    if (Math.abs(activeSustain - this.sustain) > 1e-5) {
      this.sustain = activeSustain;
      for (let v = 0; v < this.voices.length; v++) {
        this.voices[v].sustain = activeSustain;
      }
    }

    for (let i = 0; i < blockSize; i++) {
      let mix = 0;

      for (let v = this.voices.length - 1; v >= 0; v--) {
        const voice = this.voices[v];
        const idx = voice.index;
        const current = voice.buffer[idx];

        // Two-point averaging lowpass filter * damping/sustain factor
        const filtered = 0.5 * (current + voice.prevSample) * voice.sustain;
        voice.buffer[idx] = filtered;
        voice.prevSample = current;

        voice.index = idx + 1;
        if (voice.index >= voice.bufferLength) {
          voice.index = 0;
        }

        // Tiny anti-click attack ramp on initial samples
        const attack = voice.age < 16 ? voice.age / 16 : 1.0;
        voice.age++;

        if (voice.fadeOut) {
          voice.fadeGain *= 0.992;
        }

        const sample = current * voice.gain * attack * voice.fadeGain;
        mix += sample;

        // Track envelope energy for clean voice retirement
        const absSample = current < 0 ? -current : current;
        voice.energy = voice.energy * 0.9992 + absSample * 0.0008;

        if (
          (voice.fadeOut && voice.fadeGain < 0.0005) ||
          (voice.age > voice.bufferLength * 3 && voice.energy < 0.000018)
        ) {
          this.voices.splice(v, 1);
        }
      }

      // Gentle soft-saturation safety before the DynamicsCompressorNode limiter
      const outSample = Math.tanh(mix * 0.85);
      for (let ch = 0; ch < output.length; ch++) {
        output[ch][i] = outSample;
      }
    }

    return true;
  }
}

function clamp(value, min, max) {
  return value < min ? min : value > max ? max : value;
}

registerProcessor('karplus-strong-processor', KarplusStrongProcessor);
