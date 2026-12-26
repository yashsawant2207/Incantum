import { DEFAULT_SUSTAIN, MAX_SUSTAIN, MIN_SUSTAIN } from '../types/instrument';

/**
 * Web Audio engine wrapping the polyphonic Karplus-Strong AudioWorklet
 * and a master DynamicsCompressorNode limiter to avoid clipping.
 */
export class PlayITAudioEngine {
  private context: AudioContext | null = null;
  private workletNode: AudioWorkletNode | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private masterGain: GainNode | null = null;
  private sustain: number = DEFAULT_SUSTAIN;
  private initialized = false;
  private initializingPromise: Promise<void> | null = null;

  public get isReady(): boolean {
    return this.initialized && this.workletNode !== null;
  }

  /**
   * Initializes AudioContext and loads the Karplus-Strong AudioWorklet.
   * Must be called from a user gesture (e.g., clicking "Start PlayIT").
   */
  public async init(): Promise<void> {
    if (this.initialized && this.context) {
      if (this.context.state === 'suspended') {
        await this.context.resume();
      }
      return;
    }

    if (this.initializingPromise) {
      return this.initializingPromise;
    }

    this.initializingPromise = (async () => {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;

      if (!AudioCtx) {
        throw new Error('Web Audio API is not supported in this browser.');
      }

      const context = new AudioCtx({ latencyHint: 'interactive' });
      if (context.state === 'suspended') {
        await context.resume();
      }

      await context.audioWorklet.addModule('/worklets/karplus-strong-processor.js');

      const workletNode = new AudioWorkletNode(
        context,
        'karplus-strong-processor',
        {
          numberOfInputs: 0,
          numberOfOutputs: 1,
          outputChannelCount: [2],
          parameterData: {
            sustain: this.sustain,
          },
        }
      );

      // Master limiter / compressor to prevent clipping under polyphony
      const compressor = context.createDynamicsCompressor();
      compressor.threshold.setValueAtTime(-10, context.currentTime);
      compressor.knee.setValueAtTime(12, context.currentTime);
      compressor.ratio.setValueAtTime(10, context.currentTime);
      compressor.attack.setValueAtTime(0.003, context.currentTime);
      compressor.release.setValueAtTime(0.16, context.currentTime);

      const masterGain = context.createGain();
      masterGain.gain.setValueAtTime(0.88, context.currentTime);

      workletNode.connect(compressor);
      compressor.connect(masterGain);
      masterGain.connect(context.destination);

      this.context = context;
      this.workletNode = workletNode;
      this.compressor = compressor;
      this.masterGain = masterGain;
      this.initialized = true;
    })();

    try {
      await this.initializingPromise;
    } finally {
      this.initializingPromise = null;
    }
  }

  public pluck(freq: number, velocity: number, pickPosition = 0.35): void {
    if (!this.workletNode || !this.context) return;

    if (this.context.state === 'suspended') {
      void this.context.resume();
    }

    const clampedVelocity = Math.max(0.18, Math.min(1, velocity));
    this.workletNode.port.postMessage({
      type: 'pluck',
      freq,
      velocity: clampedVelocity,
      sustain: this.sustain,
      pickPosition,
    });
  }

  public setSustain(value: number): void {
    const clamped = Math.max(MIN_SUSTAIN, Math.min(MAX_SUSTAIN, value));
    this.sustain = clamped;

    if (this.workletNode && this.context) {
      const param = this.workletNode.parameters.get('sustain');
      if (param) {
        param.setTargetAtTime(clamped, this.context.currentTime, 0.02);
      }
      this.workletNode.port.postMessage({
        type: 'setSustain',
        value: clamped,
      });
    }
  }

  public stopAll(): void {
    if (this.workletNode) {
      this.workletNode.port.postMessage({ type: 'stopAll' });
    }
  }

  public dispose(): void {
    try {
      this.workletNode?.disconnect();
      this.compressor?.disconnect();
      this.masterGain?.disconnect();
      if (this.context && this.context.state !== 'closed') {
        void this.context.close();
      }
    } catch {
      // Ignore cleanup errors during unmount
    }
    this.workletNode = null;
    this.compressor = null;
    this.masterGain = null;
    this.context = null;
    this.initialized = false;
  }
}
