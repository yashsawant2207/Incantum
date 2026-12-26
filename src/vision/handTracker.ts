import {
  FilesetResolver,
  HandLandmarker,
  type HandLandmarkerResult,
} from '@mediapipe/tasks-vision';
import type { NormalizedLandmark, Point2D } from '../types/instrument';

const MEDIAPIPE_WASM_URL =
  'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.35/wasm';

const HAND_LANDMARKER_MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';

export interface RawDetectedHand {
  handedness: string;
  normalizedLandmarks: NormalizedLandmark[];
}

/**
 * Mirrors MediaPipe normalized landmark coordinates (x = 1 - landmark.x)
 * and accounts for object-cover aspect ratio framing so visuals, hitboxes,
 * and pluck intersections align 1:1 with the mirrored webcam <video>.
 */
export function mapLandmarkToCanvas(
  landmark: NormalizedLandmark,
  canvasWidth: number,
  canvasHeight: number,
  videoWidth: number,
  videoHeight: number
): Point2D {
  const mirroredX = 1 - landmark.x;

  if (videoWidth <= 0 || videoHeight <= 0 || canvasWidth <= 0 || canvasHeight <= 0) {
    return {
      x: mirroredX * canvasWidth,
      y: landmark.y * canvasHeight,
    };
  }

  // Exact object-cover projection math
  const videoAspect = videoWidth / videoHeight;
  const canvasAspect = canvasWidth / canvasHeight;

  let renderWidth: number;
  let renderHeight: number;
  let offsetX = 0;
  let offsetY = 0;

  if (canvasAspect > videoAspect) {
    // Canvas is wider than video: video scales to match width, crops top/bottom
    renderWidth = canvasWidth;
    renderHeight = canvasWidth / videoAspect;
    offsetY = (canvasHeight - renderHeight) * 0.5;
  } else {
    // Canvas is taller than video: video scales to match height, crops left/right
    renderHeight = canvasHeight;
    renderWidth = canvasHeight * videoAspect;
    offsetX = (canvasWidth - renderWidth) * 0.5;
  }

  return {
    x: mirroredX * renderWidth + offsetX,
    y: landmark.y * renderHeight + offsetY,
  };
}

/**
 * Local in-browser MediaPipe HandLandmarker wrapper (numHands: 2, GPU delegate
 * with graceful fallback to CPU delegate if WebGL initialization fails).
 */
export class PlayITHandTracker {
  private landmarker: HandLandmarker | null = null;
  private lastVideoTime = -1;
  private lastResult: RawDetectedHand[] = [];
  private delegateUsed: 'GPU' | 'CPU' | null = null;

  public get isReady(): boolean {
    return this.landmarker !== null;
  }

  public get delegate(): 'GPU' | 'CPU' | null {
    return this.delegateUsed;
  }

  public async init(): Promise<void> {
    if (this.landmarker) return;

    const vision = await FilesetResolver.forVisionTasks(MEDIAPIPE_WASM_URL);

    try {
      this.landmarker = await HandLandmarker.createFromOptions(vision, {
        baseOptions: {
          modelAssetPath: HAND_LANDMARKER_MODEL_URL,
          delegate: 'GPU',
        },
        runningMode: 'VIDEO',
        numHands: 2,
        minHandDetectionConfidence: 0.55,
        minHandPresenceConfidence: 0.55,
        minTrackingConfidence: 0.5,
      });
      this.delegateUsed = 'GPU';
    } catch {
      // Fallback cleanly to CPU delegate if GPU acceleration is unavailable
      this.landmarker = await HandLandmarker.createFromOptions(vision, {
        baseOptions: {
          modelAssetPath: HAND_LANDMARKER_MODEL_URL,
          delegate: 'CPU',
        },
        runningMode: 'VIDEO',
        numHands: 2,
        minHandDetectionConfidence: 0.55,
        minHandPresenceConfidence: 0.55,
        minTrackingConfidence: 0.5,
      });
      this.delegateUsed = 'CPU';
    }
  }

  /**
   * Detects up to 2 hands on a video frame. Caches result per video frame
   * timestamp so the 60 FPS canvas loop stays smooth even if the webcam runs at 30 FPS.
   */
  public detect(video: HTMLVideoElement, nowMs: number): RawDetectedHand[] {
    if (!this.landmarker || video.readyState < 2) {
      return this.lastResult;
    }

    if (video.currentTime === this.lastVideoTime) {
      return this.lastResult;
    }

    this.lastVideoTime = video.currentTime;

    let result: HandLandmarkerResult;
    try {
      result = this.landmarker.detectForVideo(video, nowMs);
    } catch {
      return this.lastResult;
    }

    const hands: RawDetectedHand[] = [];
    for (let i = 0; i < result.landmarks.length; i++) {
      const lms = result.landmarks[i];
      if (!lms || lms.length < 21) continue;
      const handedness =
        result.handednesses?.[i]?.[0]?.categoryName ?? `Hand-${i}`;
      hands.push({
        handedness,
        normalizedLandmarks: lms.map((lm) => ({ x: lm.x, y: lm.y, z: lm.z })),
      });
    }

    this.lastResult = hands;
    return hands;
  }

  public dispose(): void {
    try {
      this.landmarker?.close();
    } catch {
      // Ignore cleanup errors
    }
    this.landmarker = null;
    this.lastResult = [];
    this.lastVideoTime = -1;
    this.delegateUsed = null;
  }
}
