export interface Point2D {
  x: number;
  y: number;
}

export interface NormalizedLandmark {
  x: number;
  y: number;
  z: number;
}

export type BaseNoteOption = 'C3' | 'G3' | 'C4';

export type PitchMode = 'quantized' | 'fretless';

export type GestureMode = 'IDLE' | 'CREATING' | 'RESIZING' | 'GATHERING';

export type TrackingStatus = 'idle' | 'loading' | 'ready' | 'error';

export interface BaseNoteConfig {
  label: BaseNoteOption;
  midi: number;
  freq: number;
}

export const BASE_NOTES: Record<BaseNoteOption, BaseNoteConfig> = {
  C3: { label: 'C3', midi: 48, freq: 130.8128 },
  G3: { label: 'G3', midi: 55, freq: 195.9977 },
  C4: { label: 'C4', midi: 60, freq: 261.6256 },
};

export const NOTE_NAMES = [
  'C',
  'C#',
  'D',
  'D#',
  'E',
  'F',
  'F#',
  'G',
  'G#',
  'A',
  'A#',
  'B',
] as const;

/**
 * Hindustani / Indian Classical swaras relative to movable Root (Sa = 0).
 * Lowercase = Komal (flat), Capitalized = Shuddha (natural), Ma♯ = Teevra Ma.
 */
export const INDIAN_SWARA_NAMES = [
  'Sa',
  're',
  'Re',
  'ga',
  'Ga',
  'Ma',
  'Ma♯',
  'Pa',
  'dha',
  'Dha',
  'ni',
  'Ni',
] as const;

export const MAX_STRINGS = 8;
export const REFERENCE_LENGTH_PX = 320;
export const MIN_STRING_LENGTH_PX = 40;
export const ENDPOINT_GRAB_RADIUS_PX = 40;
export const PLUCK_COOLDOWN_MS = 120;
export const PINCH_ENTER_THRESHOLD = 0.055;
export const PINCH_EXIT_THRESHOLD = 0.075;
export const MIN_MIDI = 36; // C2
export const MAX_MIDI = 84; // C6
export const DEFAULT_SUSTAIN = 0.994;
export const MIN_SUSTAIN = 0.985;
export const MAX_SUSTAIN = 0.998;

export interface StringColor {
  core: string;
  glow: string;
  accent: string;
  pillBg: string;
  pillBorder: string;
}

export interface PluckAnimationState {
  active: boolean;
  elapsed: number; // seconds since pluck
  amplitude: number; // initial displacement in px
  t: number; // intersection position along string [0..1]
  dirX: number; // unit normal X
  dirY: number; // unit normal Y
  velocity: number; // normalized [0..1]
  gamma: number; // decay constant
  omega: number; // angular frequency (rad/s)
}

export interface VirtualString {
  id: string;
  p1: Point2D;
  p2: Point2D;
  length: number;
  midi: number;
  freq: number;
  noteName: string;
  swara: string;
  cents: number;
  pitchClass: number;
  color: StringColor;
  lastPluckTimeMs: number;
  pluck: PluckAnimationState;
}

export interface PreviewString {
  p1: Point2D;
  p2: Point2D;
  length: number;
  midi: number;
  freq: number;
  noteName: string;
  swara: string;
  cents: number;
  color: StringColor;
  lockedA: boolean;
  lockedB: boolean;
  valid: boolean;
}

export interface PluckRipple {
  x: number;
  y: number;
  color: string;
  elapsed: number;
  duration: number;
  velocity: number;
}

export interface PluckEvent {
  stringId: string;
  freq: number;
  velocity: number;
  point: Point2D;
  t: number;
  dirX: number;
  dirY: number;
  color: string;
}

export interface HoveredEndpoint {
  stringId: string;
  endpoint: 'p1' | 'p2';
  point: Point2D;
}

export interface TrailPoint extends Point2D {
  timeMs: number;
}

export interface TrackedHand {
  slotId: number;
  handedness: string;
  landmarks: Point2D[];
  thumbTip: Point2D;
  indexTip: Point2D;
  palmCenter: Point2D;
  pinchMidpoint: Point2D;
  pinchDistance: number;
  isPinching: boolean;
  isFist: boolean;
  prevIndexTip: Point2D | null;
  trail: TrailPoint[];
}

export interface GatherVisualState {
  center: Point2D;
  progress: number; // 0..1 collapse progress
  absorbedCount: number;
  bothClosed: boolean;
}

export interface VanishEvent {
  center: Point2D;
  count: number;
}

export interface GestureFrameResult {
  mode: GestureMode;
  strings: VirtualString[];
  previewString: PreviewString | null;
  hoveredEndpoints: HoveredEndpoint[];
  activeResize: HoveredEndpoint | null;
  pluckEvents: PluckEvent[];
  gatherState: GatherVisualState | null;
  vanishEvent: VanishEvent | null;
  hands: TrackedHand[];
}

export interface InstrumentSettings {
  pitchMode: PitchMode;
  baseNote: BaseNoteOption;
  sustain: number;
}
