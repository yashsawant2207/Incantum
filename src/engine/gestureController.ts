import {
  ENDPOINT_GRAB_RADIUS_PX,
  MAX_STRINGS,
  MIN_STRING_LENGTH_PX,
  PINCH_ENTER_THRESHOLD,
  PINCH_EXIT_THRESHOLD,
  PLUCK_COOLDOWN_MS,
  type BaseNoteOption,
  type GatherVisualState,
  type GestureFrameResult,
  type GestureMode,
  type HoveredEndpoint,
  type InstrumentSettings,
  type NormalizedLandmark,
  type PitchMode,
  type PluckEvent,
  type Point2D,
  type PreviewString,
  type TrackedHand,
  type TrailPoint,
  type VanishEvent,
  type VirtualString,
} from '../types/instrument';
import {
  mapLandmarkToCanvas,
  type RawDetectedHand,
} from '../vision/handTracker';
import {
  calculatePitchFromLength,
  createIdlePluckState,
  triggerStringPluckAnimation,
} from './stringPhysics';

interface HandSlotState {
  slotId: number;
  lastCentroid: Point2D;
  isPinching: boolean;
  isFist: boolean;
  prevIndexTip: Point2D | null;
  lastSeenMs: number;
  trail: TrailPoint[];
}

interface CreatingState {
  slotA: number;
  slotB: number;
  p1: Point2D;
  p2: Point2D;
  lockedA: boolean;
  lockedB: boolean;
}

interface ResizingState {
  slotId: number;
  stringId: string;
  endpoint: 'p1' | 'p2';
}

interface GatheringState {
  center: Point2D;
  startedAtMs: number;
  initialAvgSpan: number;
  progress: number;
  bothClosed: boolean;
}

interface SegmentIntersection {
  point: Point2D;
  t: number; // along segment 2 (the string)
}

const TRAIL_MAX_AGE_MS = 180;
const SLOT_STALE_TIMEOUT_MS = 450;
const MIN_PLUCK_SPEED_PX = 5;
const MAX_PLUCK_SPEED_PX = 75;
const RELEASE_PLUCK_GUARD_MS = 220;
const FIST_HOLD_CONFIRM_MS = 100;
const POST_VANISH_GUARD_MS = 450;

const FINGER_PAIRS: ReadonlyArray<[number, number]> = [
  [8, 6], // Index tip, PIP
  [12, 10], // Middle tip, PIP
  [16, 14], // Ring tip, PIP
  [20, 18], // Pinky tip, PIP
];

function dist(a: Point2D, b: Point2D): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

/**
 * Scale-invariant closed-fist detector using MediaPipe landmarks.
 * Checks all 4 non-thumb fingers curled inward (clearly distinguishing a fist
 * from a pinch or open playing hand) with hysteresis to avoid flicker.
 */
function detectIsFist(lms: NormalizedLandmark[], wasFist: boolean): boolean {
  const wrist = lms[0];
  const middleMcp = lms[9];
  const palmSize = Math.hypot(middleMcp.x - wrist.x, middleMcp.y - wrist.y);
  if (palmSize < 1e-4) return false;

  const wristFactor = wasFist ? 1.18 : 1.08;
  const mcpFactor = wasFist ? 1.02 : 0.9;
  let curled = 0;

  for (let i = 0; i < FINGER_PAIRS.length; i++) {
    const [tipIdx, pipIdx] = FINGER_PAIRS[i];
    const tip = lms[tipIdx];
    const pip = lms[pipIdx];
    const dTipWrist = Math.hypot(tip.x - wrist.x, tip.y - wrist.y);
    const dPipWrist = Math.hypot(pip.x - wrist.x, pip.y - wrist.y);
    const dTipPalm = Math.hypot(tip.x - middleMcp.x, tip.y - middleMcp.y);

    if (dTipWrist < dPipWrist * wristFactor && dTipPalm < palmSize * mcpFactor) {
      curled++;
    }
  }

  return wasFist ? curled >= 3 : curled === 4;
}

/**
 * 2D line-segment intersection test between finger motion (a1 -> a2)
 * and a locked string segment (b1 -> b2).
 */
function intersectSegments(
  a1: Point2D,
  a2: Point2D,
  b1: Point2D,
  b2: Point2D
): SegmentIntersection | null {
  const rx = a2.x - a1.x;
  const ry = a2.y - a1.y;
  const sx = b2.x - b1.x;
  const sy = b2.y - b1.y;

  const denom = rx * sy - ry * sx;
  if (Math.abs(denom) < 1e-6) return null;

  const qpx = b1.x - a1.x;
  const qpy = b1.y - a1.y;

  const u = (qpx * sy - qpy * sx) / denom;
  const t = (qpx * ry - qpy * rx) / denom;

  if (u >= 0 && u <= 1 && t >= 0 && t <= 1) {
    return {
      point: {
        x: b1.x + t * sx,
        y: b1.y + t * sy,
      },
      t,
    };
  }

  return null;
}

/**
 * Deterministic gesture state machine driving PlayIT:
 * - IDLE: monitors open-finger plucks & endpoint hovers
 * - CREATING: both hands pinching simultaneously spawns & stretches preview string;
 *             releasing locks endpoints permanently (up to 8 strings)
 * - RESIZING: single hand pinching within 40px of any endpoint tunes it in real time
 * - GATHERING: closing both fists together pulls all strings into the fists;
 *              releasing/opening the fists vanishes all strings with an Eldritch burst
 */
export class PlayITGestureController {
  private mode: GestureMode = 'IDLE';
  private strings: VirtualString[] = [];
  private slotStates: HandSlotState[] = [];
  private nextSlotId = 1;
  private nextStringId = 1;

  private creating: CreatingState | null = null;
  private resizing: ResizingState | null = null;
  private gathering: GatheringState | null = null;
  private fistHoldStartMs: number | null = null;
  private postVanishGuardUntil = 0;

  private baseNote: BaseNoteOption;
  private pitchMode: PitchMode;
  private sustain: number;

  // Suppress plucking briefly right after releasing a create/resize/vanish gesture
  private handPluckSuppressUntil = new Map<number, number>();

  constructor(settings: InstrumentSettings) {
    this.baseNote = settings.baseNote;
    this.pitchMode = settings.pitchMode;
    this.sustain = settings.sustain;
  }

  public getStrings(): VirtualString[] {
    return this.strings;
  }

  public updateSettings(settings: InstrumentSettings): void {
    const pitchChanged =
      settings.baseNote !== this.baseNote || settings.pitchMode !== this.pitchMode;

    this.baseNote = settings.baseNote;
    this.pitchMode = settings.pitchMode;
    this.sustain = settings.sustain;

    if (pitchChanged && this.mode !== 'GATHERING') {
      this.recomputeAllPitches();
    }
  }

  public undoLast(): VirtualString[] {
    if (this.resizing && this.strings.length > 0) {
      const last = this.strings[this.strings.length - 1];
      if (last.id === this.resizing.stringId) {
        this.resizing = null;
        this.mode = 'IDLE';
      }
    }
    this.strings.pop();
    if (this.strings.length === 0 && this.mode === 'GATHERING') {
      this.gathering = null;
      this.mode = 'IDLE';
    }
    return this.strings;
  }

  public clearAll(): VirtualString[] {
    this.strings = [];
    this.creating = null;
    this.resizing = null;
    this.gathering = null;
    this.fistHoldStartMs = null;
    this.mode = 'IDLE';
    return this.strings;
  }

  private recomputeAllPitches(): void {
    for (let i = 0; i < this.strings.length; i++) {
      const s = this.strings[i];
      const len = dist(s.p1, s.p2);
      const info = calculatePitchFromLength(len, this.baseNote, this.pitchMode);
      s.length = info.length;
      s.midi = info.midi;
      s.freq = info.freq;
      s.noteName = info.noteName;
      s.swara = info.swara;
      s.cents = info.cents;
      s.pitchClass = info.pitchClass;
      s.color = info.color;
    }
  }

  private findClosestEndpoint(
    point: Point2D,
    maxRadius = ENDPOINT_GRAB_RADIUS_PX
  ): HoveredEndpoint | null {
    let best: HoveredEndpoint | null = null;
    let bestDist = maxRadius;

    for (let i = 0; i < this.strings.length; i++) {
      const s = this.strings[i];
      const d1 = dist(point, s.p1);
      if (d1 <= bestDist) {
        bestDist = d1;
        best = { stringId: s.id, endpoint: 'p1', point: s.p1 };
      }
      const d2 = dist(point, s.p2);
      if (d2 <= bestDist) {
        bestDist = d2;
        best = { stringId: s.id, endpoint: 'p2', point: s.p2 };
      }
    }

    return best;
  }

  private matchHandsToSlots(
    rawHands: RawDetectedHand[],
    canvasWidth: number,
    canvasHeight: number,
    videoWidth: number,
    videoHeight: number,
    nowMs: number
  ): TrackedHand[] {
    this.slotStates = this.slotStates.filter(
      (s) => nowMs - s.lastSeenMs < SLOT_STALE_TIMEOUT_MS
    );

    const usedSlots = new Set<number>();
    const tracked: TrackedHand[] = [];

    for (let i = 0; i < rawHands.length; i++) {
      const raw = rawHands[i];
      const canvasLandmarks = raw.normalizedLandmarks.map((lm) =>
        mapLandmarkToCanvas(lm, canvasWidth, canvasHeight, videoWidth, videoHeight)
      );

      const thumbTip = canvasLandmarks[4];
      const indexTip = canvasLandmarks[8];
      const wrist = canvasLandmarks[0];
      const middleMcp = canvasLandmarks[9];
      const palmCenter = {
        x: (wrist.x + middleMcp.x) * 0.5,
        y: (wrist.y + middleMcp.y) * 0.5,
      };

      // Pair to closest unused slot by palm centroid distance
      let bestSlot: HandSlotState | null = null;
      let bestDist = 260;
      for (let s = 0; s < this.slotStates.length; s++) {
        const slot = this.slotStates[s];
        if (usedSlots.has(slot.slotId)) continue;
        const d = dist(palmCenter, slot.lastCentroid);
        if (d < bestDist) {
          bestDist = d;
          bestSlot = slot;
        }
      }

      if (!bestSlot) {
        bestSlot = {
          slotId: this.nextSlotId++,
          lastCentroid: palmCenter,
          isPinching: false,
          isFist: false,
          prevIndexTip: null,
          lastSeenMs: nowMs,
          trail: [],
        };
        this.slotStates.push(bestSlot);
      }

      usedSlots.add(bestSlot.slotId);

      // Fist detection (scale-invariant across webcam distance)
      const isFist = detectIsFist(raw.normalizedLandmarks, bestSlot.isFist);

      // Pinch distance in normalized coordinates (ignored when hand is a closed fist)
      const normThumb = raw.normalizedLandmarks[4];
      const normIndex = raw.normalizedLandmarks[8];
      const pinchDistance = Math.hypot(
        normThumb.x - normIndex.x,
        normThumb.y - normIndex.y
      );

      const wasPinching = bestSlot.isPinching;
      const isPinching = isFist
        ? false
        : wasPinching
          ? pinchDistance < PINCH_EXIT_THRESHOLD
          : pinchDistance < PINCH_ENTER_THRESHOLD;

      if (wasPinching && !isPinching) {
        this.handPluckSuppressUntil.set(
          bestSlot.slotId,
          nowMs + RELEASE_PLUCK_GUARD_MS
        );
      }

      const pinchMidpoint = {
        x: (thumbTip.x + indexTip.x) * 0.5,
        y: (thumbTip.y + indexTip.y) * 0.5,
      };

      const prevIndexTip = bestSlot.prevIndexTip;
      bestSlot.trail = bestSlot.trail.filter(
        (pt) => nowMs - pt.timeMs < TRAIL_MAX_AGE_MS
      );
      if (!isPinching && !isFist) {
        bestSlot.trail.push({ x: indexTip.x, y: indexTip.y, timeMs: nowMs });
      } else {
        bestSlot.trail = [];
      }

      bestSlot.isPinching = isPinching;
      bestSlot.isFist = isFist;
      bestSlot.lastCentroid = palmCenter;
      bestSlot.lastSeenMs = nowMs;
      bestSlot.prevIndexTip = { x: indexTip.x, y: indexTip.y };

      tracked.push({
        slotId: bestSlot.slotId,
        handedness: raw.handedness,
        landmarks: canvasLandmarks,
        thumbTip,
        indexTip,
        palmCenter,
        pinchMidpoint,
        pinchDistance,
        isPinching,
        isFist,
        prevIndexTip,
        trail: bestSlot.trail,
      });
    }

    return tracked;
  }

  private commitPreviewString(nowMs: number): void {
    if (!this.creating) return;
    const { p1, p2 } = this.creating;
    const len = dist(p1, p2);

    if (len >= MIN_STRING_LENGTH_PX && this.strings.length < MAX_STRINGS) {
      const info = calculatePitchFromLength(len, this.baseNote, this.pitchMode);
      const newString: VirtualString = {
        id: `str-${this.nextStringId++}`,
        p1: { x: p1.x, y: p1.y },
        p2: { x: p2.x, y: p2.y },
        length: info.length,
        midi: info.midi,
        freq: info.freq,
        noteName: info.noteName,
        swara: info.swara,
        cents: info.cents,
        pitchClass: info.pitchClass,
        color: info.color,
        lastPluckTimeMs: nowMs + 140,
        pluck: createIdlePluckState(),
      };
      this.strings.push(newString);
    }

    this.creating = null;
    this.mode = 'IDLE';
  }

  private averageDistanceTo(center: Point2D): number {
    if (this.strings.length === 0) return 0;
    let sum = 0;
    for (let i = 0; i < this.strings.length; i++) {
      sum += dist(this.strings[i].p1, center);
      sum += dist(this.strings[i].p2, center);
    }
    return sum / (this.strings.length * 2);
  }

  public update(
    rawHands: RawDetectedHand[],
    canvasWidth: number,
    canvasHeight: number,
    videoWidth: number,
    videoHeight: number,
    nowMs: number,
    dtSeconds = 1 / 60
  ): GestureFrameResult {
    const dt = Math.max(0.001, Math.min(0.05, dtSeconds));
    const hands = this.matchHandsToSlots(
      rawHands,
      canvasWidth,
      canvasHeight,
      videoWidth,
      videoHeight,
      nowMs
    );

    const handsBySlot = new Map<number, TrackedHand>();
    for (let i = 0; i < hands.length; i++) {
      handsBySlot.set(hands[i].slotId, hands[i]);
    }

    const fistHands = hands.filter((h) => h.isFist);
    const pinchingHands = hands.filter((h) => h.isPinching);
    const hoveredEndpoints: HoveredEndpoint[] = [];
    const pluckEvents: PluckEvent[] = [];
    let vanishEvent: VanishEvent | null = null;

    // ------------------------------------------------------------------
    // Priority 1: Double-Fist Gather & Release-to-Vanish Magic Gesture
    // ------------------------------------------------------------------
    const maxFistGatherDist = Math.max(
      280,
      Math.min(canvasWidth, canvasHeight) * 0.58
    );

    if (this.mode === 'GATHERING' && this.gathering) {
      const heldLongEnough = nowMs - this.gathering.startedAtMs >= 140;
      const anyHandOpen = hands.some((h) => !h.isFist);

      if (fistHands.length >= 2 && !anyHandOpen) {
        this.gathering.center = {
          x: (fistHands[0].palmCenter.x + fistHands[1].palmCenter.x) * 0.5,
          y: (fistHands[0].palmCenter.y + fistHands[1].palmCenter.y) * 0.5,
        };
        this.gathering.bothClosed = true;
      } else if (fistHands.length === 1 && !anyHandOpen) {
        // Handles MediaPipe momentarily merging two overlapping fists into one
        this.gathering.center = {
          x: fistHands[0].palmCenter.x,
          y: fistHands[0].palmCenter.y,
        };
        this.gathering.bothClosed = true;
      } else if (heldLongEnough && (anyHandOpen || fistHands.length === 0)) {
        // Fists released -> VANISH all strings!
        vanishEvent = {
          center: {
            x: this.gathering.center.x,
            y: this.gathering.center.y,
          },
          count: this.strings.length,
        };
        this.strings = [];
        this.gathering = null;
        this.fistHoldStartMs = null;
        this.mode = 'IDLE';
        this.postVanishGuardUntil = nowMs + POST_VANISH_GUARD_MS;
        for (let i = 0; i < hands.length; i++) {
          this.handPluckSuppressUntil.set(
            hands[i].slotId,
            nowMs + POST_VANISH_GUARD_MS
          );
        }
      }

      // Magnetically pull every string endpoint toward the clenched fists
      if (this.gathering) {
        const pull = 1 - Math.exp(-10 * dt);
        const cx = this.gathering.center.x;
        const cy = this.gathering.center.y;
        for (let i = 0; i < this.strings.length; i++) {
          const s = this.strings[i];
          s.p1.x += (cx - s.p1.x) * pull;
          s.p1.y += (cy - s.p1.y) * pull;
          s.p2.x += (cx - s.p2.x) * pull;
          s.p2.y += (cy - s.p2.y) * pull;
          // Freeze note metadata so labels don't flicker upward while shrinking
          s.pluck.active = false;
        }
        const currentSpan = this.averageDistanceTo(this.gathering.center);
        const initSpan = Math.max(this.gathering.initialAvgSpan, 1);
        this.gathering.progress = Math.max(
          0,
          Math.min(1, 1 - currentSpan / initSpan)
        );
      }
    } else if (
      this.strings.length > 0 &&
      nowMs >= this.postVanishGuardUntil &&
      fistHands.length >= 2 &&
      dist(fistHands[0].palmCenter, fistHands[1].palmCenter) <= maxFistGatherDist
    ) {
      if (this.fistHoldStartMs === null) {
        this.fistHoldStartMs = nowMs;
      } else if (nowMs - this.fistHoldStartMs >= FIST_HOLD_CONFIRM_MS) {
        const center = {
          x: (fistHands[0].palmCenter.x + fistHands[1].palmCenter.x) * 0.5,
          y: (fistHands[0].palmCenter.y + fistHands[1].palmCenter.y) * 0.5,
        };
        this.creating = null;
        this.resizing = null;
        this.gathering = {
          center,
          startedAtMs: nowMs,
          initialAvgSpan: Math.max(60, this.averageDistanceTo(center)),
          progress: 0,
          bothClosed: true,
        };
        this.mode = 'GATHERING';
      }
    } else {
      this.fistHoldStartMs = null;
    }

    // ------------------------------------------------------------------
    // Priority 2: Hover, Resize, Create, and Pluck (skipped during GATHERING)
    // ------------------------------------------------------------------
    if (this.mode !== 'GATHERING' && nowMs >= this.postVanishGuardUntil) {
      for (let i = 0; i < hands.length; i++) {
        const h = hands[i];
        if (h.isFist) continue;
        const probe = h.isPinching ? h.pinchMidpoint : h.indexTip;
        const nearby = this.findClosestEndpoint(probe);
        if (nearby) {
          hoveredEndpoints.push(nearby);
        }
      }

      if (this.mode === 'RESIZING' && this.resizing) {
        const grabHand = handsBySlot.get(this.resizing.slotId);
        const target = this.strings.find((s) => s.id === this.resizing!.stringId);

        if (!grabHand || !grabHand.isPinching || !target) {
          if (target) {
            target.lastPluckTimeMs = Math.max(target.lastPluckTimeMs, nowMs + 100);
          }
          this.resizing = null;
          this.mode = 'IDLE';
        } else {
          if (this.resizing.endpoint === 'p1') {
            target.p1 = { x: grabHand.pinchMidpoint.x, y: grabHand.pinchMidpoint.y };
          } else {
            target.p2 = { x: grabHand.pinchMidpoint.x, y: grabHand.pinchMidpoint.y };
          }
          const len = dist(target.p1, target.p2);
          const info = calculatePitchFromLength(len, this.baseNote, this.pitchMode);
          target.length = info.length;
          target.midi = info.midi;
          target.freq = info.freq;
          target.noteName = info.noteName;
          target.swara = info.swara;
          target.cents = info.cents;
          target.pitchClass = info.pitchClass;
          target.color = info.color;
        }
      } else if (this.mode === 'CREATING' && this.creating) {
        const handA = handsBySlot.get(this.creating.slotA);
        const handB = handsBySlot.get(this.creating.slotB);

        if (!this.creating.lockedA) {
          if (handA && handA.isPinching) {
            this.creating.p1 = { x: handA.pinchMidpoint.x, y: handA.pinchMidpoint.y };
          } else {
            this.creating.lockedA = true;
          }
        }

        if (!this.creating.lockedB) {
          if (handB && handB.isPinching) {
            this.creating.p2 = { x: handB.pinchMidpoint.x, y: handB.pinchMidpoint.y };
          } else {
            this.creating.lockedB = true;
          }
        }

        if (this.creating.lockedA && this.creating.lockedB) {
          this.commitPreviewString(nowMs);
        }
      } else if (this.mode === 'IDLE') {
        if (pinchingHands.length === 1) {
          const grabCandidate = this.findClosestEndpoint(
            pinchingHands[0].pinchMidpoint,
            ENDPOINT_GRAB_RADIUS_PX
          );
          if (grabCandidate) {
            this.resizing = {
              slotId: pinchingHands[0].slotId,
              stringId: grabCandidate.stringId,
              endpoint: grabCandidate.endpoint,
            };
            this.mode = 'RESIZING';
          }
        } else if (pinchingHands.length >= 2) {
          const h1 = pinchingHands[0];
          const h2 = pinchingHands[1];
          const g1 = this.findClosestEndpoint(h1.pinchMidpoint, ENDPOINT_GRAB_RADIUS_PX);
          const g2 = this.findClosestEndpoint(h2.pinchMidpoint, ENDPOINT_GRAB_RADIUS_PX);

          if (!g1 && !g2 && this.strings.length < MAX_STRINGS) {
            this.creating = {
              slotA: h1.slotId,
              slotB: h2.slotId,
              p1: { x: h1.pinchMidpoint.x, y: h1.pinchMidpoint.y },
              p2: { x: h2.pinchMidpoint.x, y: h2.pinchMidpoint.y },
              lockedA: false,
              lockedB: false,
            };
            this.mode = 'CREATING';
          } else if (g1 && !g2) {
            this.resizing = {
              slotId: h1.slotId,
              stringId: g1.stringId,
              endpoint: g1.endpoint,
            };
            this.mode = 'RESIZING';
          } else if (g2 && !g1) {
            this.resizing = {
              slotId: h2.slotId,
              stringId: g2.stringId,
              endpoint: g2.endpoint,
            };
            this.mode = 'RESIZING';
          }
        }
      }

      // Open index fingertip pluck detection
      for (let h = 0; h < hands.length; h++) {
        const hand = hands[h];
        if (hand.isPinching || hand.isFist) continue;
        if (!hand.prevIndexTip) continue;
        const suppressUntil = this.handPluckSuppressUntil.get(hand.slotId) ?? 0;
        if (nowMs < suppressUntil) continue;
        if (this.mode === 'CREATING') continue;

        const speed = dist(hand.prevIndexTip, hand.indexTip);
        if (speed < MIN_PLUCK_SPEED_PX) continue;

        for (let sIdx = 0; sIdx < this.strings.length; sIdx++) {
          const s = this.strings[sIdx];
          if (this.resizing && this.resizing.stringId === s.id) continue;
          if (nowMs - s.lastPluckTimeMs < PLUCK_COOLDOWN_MS) continue;

          const hit = intersectSegments(
            hand.prevIndexTip,
            hand.indexTip,
            s.p1,
            s.p2
          );
          if (!hit) continue;

          const velocity = Math.max(
            0.28,
            Math.min(
              1,
              0.28 +
                ((speed - MIN_PLUCK_SPEED_PX) /
                  (MAX_PLUCK_SPEED_PX - MIN_PLUCK_SPEED_PX)) *
                  0.72
            )
          );

          const sx = s.p2.x - s.p1.x;
          const sy = s.p2.y - s.p1.y;
          const sLen = Math.max(Math.hypot(sx, sy), 1);
          let nx = -sy / sLen;
          let ny = sx / sLen;
          const swipeDot =
            (hand.indexTip.x - hand.prevIndexTip.x) * nx +
            (hand.indexTip.y - hand.prevIndexTip.y) * ny;
          if (swipeDot < 0) {
            nx = -nx;
            ny = -ny;
          }

          s.lastPluckTimeMs = nowMs;
          triggerStringPluckAnimation(s, velocity, hit.t, nx, ny, this.sustain);

          pluckEvents.push({
            stringId: s.id,
            freq: s.freq,
            velocity,
            point: hit.point,
            t: hit.t,
            dirX: nx,
            dirY: ny,
            color: s.color.accent,
          });
        }
      }
    }

    let previewString: PreviewString | null = null;
    if (this.creating) {
      const len = dist(this.creating.p1, this.creating.p2);
      const info = calculatePitchFromLength(len, this.baseNote, this.pitchMode);
      previewString = {
        p1: this.creating.p1,
        p2: this.creating.p2,
        length: info.length,
        midi: info.midi,
        freq: info.freq,
        noteName: info.noteName,
        swara: info.swara,
        cents: info.cents,
        color: info.color,
        lockedA: this.creating.lockedA,
        lockedB: this.creating.lockedB,
        valid: len >= MIN_STRING_LENGTH_PX,
      };
    }

    const activeResize: HoveredEndpoint | null = this.resizing
      ? (() => {
          const str = this.strings.find((s) => s.id === this.resizing!.stringId);
          if (!str) return null;
          return {
            stringId: str.id,
            endpoint: this.resizing!.endpoint,
            point: this.resizing!.endpoint === 'p1' ? str.p1 : str.p2,
          };
        })()
      : null;

    const gatherState: GatherVisualState | null = this.gathering
      ? {
          center: { x: this.gathering.center.x, y: this.gathering.center.y },
          progress: this.gathering.progress,
          absorbedCount: this.strings.length,
          bothClosed: this.gathering.bothClosed,
        }
      : null;

    return {
      mode: this.mode,
      strings: this.strings,
      previewString,
      hoveredEndpoints,
      activeResize,
      pluckEvents,
      gatherState,
      vanishEvent,
      hands,
    };
  }
}
