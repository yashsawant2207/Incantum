import {
  BASE_NOTES,
  INDIAN_SWARA_NAMES,
  MAX_MIDI,
  MIN_MIDI,
  MIN_STRING_LENGTH_PX,
  NOTE_NAMES,
  REFERENCE_LENGTH_PX,
  type BaseNoteOption,
  type GatherVisualState,
  type HoveredEndpoint,
  type PitchMode,
  type PluckAnimationState,
  type PluckRipple,
  type PreviewString,
  type StringColor,
  type TrackedHand,
  type VirtualString,
} from '../types/instrument';

/**
 * Core Eldritch Magic palette constants (Doctor Strange energy aesthetic).
 */
export const ELDRITCH_CORE = '#FFF7D6';
export const ELDRITCH_MID = '#FF9900';
export const ELDRITCH_BLOOM = '#FF3D00';
export const ELDRITCH_SHADOW = '#FF5500';

/**
 * Linear interpolation between two RGB tuples, returning a CSS hex string.
 */
function lerpColorHex(
  a: [number, number, number],
  b: [number, number, number],
  t: number
): string {
  const c = t < 0 ? 0 : t > 1 ? 1 : t;
  const r = Math.round(a[0] + (b[0] - a[0]) * c);
  const g = Math.round(a[1] + (b[1] - a[1]) * c);
  const bl = Math.round(a[2] + (b[2] - a[2]) * c);
  return `rgb(${r}, ${g}, ${bl})`;
}

/**
 * Warm arcane spectrum mapped smoothly by MIDI pitch [C2..C6]:
 * - Low notes (C2): deep crimson-amber
 * - Mid notes (C4): molten gold (#FF9900)
 * - High notes (C6): bright solar white-gold
 */
export function getArcaneColorForMidi(midi: number): StringColor {
  const t = Math.max(0, Math.min(1, (midi - MIN_MIDI) / (MAX_MIDI - MIN_MIDI)));

  // Mid-glow: Crimson-Amber (255,82,20) -> Molten Gold (255,153,0) -> Solar Gold (255,214,102)
  const midRgb: [number, number, number] =
    t < 0.5
      ? [
          255,
          Math.round(82 + (153 - 82) * (t * 2)),
          Math.round(20 + (0 - 20) * (t * 2)),
        ]
      : [
          255,
          Math.round(153 + (214 - 153) * ((t - 0.5) * 2)),
          Math.round(0 + (102 - 0) * ((t - 0.5) * 2)),
        ];

  // Outer bloom: Deep Ember Crimson (196,26,0) -> Fiery Ember (255,61,0) -> Warm Amber (255,112,20)
  const bloomColor =
    t < 0.5
      ? lerpColorHex([196, 26, 0], [255, 61, 0], t * 2)
      : lerpColorHex([255, 61, 0], [255, 112, 20], (t - 0.5) * 2);

  // White-hot incandescent core stays crisp pale-gold across range
  const coreColor =
    t < 0.5
      ? lerpColorHex([255, 228, 184], [255, 247, 214], t * 2)
      : lerpColorHex([255, 247, 214], [255, 253, 240], (t - 0.5) * 2);

  const midCss = `rgb(${midRgb[0]}, ${midRgb[1]}, ${midRgb[2]})`;

  return {
    core: coreColor,
    glow: bloomColor,
    accent: midCss,
    pillBg: 'rgba(18, 10, 4, 0.72)',
    pillBorder: `rgba(${midRgb[0]}, ${midRgb[1]}, ${midRgb[2]}, 0.45)`,
  };
}

export function getColorForPitchClass(pitchClass: number): StringColor {
  // Warm arcane fallback keyed around C4
  return getArcaneColorForMidi(60 + ((pitchClass % 12) + 12) % 12);
}

export interface PitchInfo {
  length: number;
  midi: number;
  freq: number;
  noteName: string;
  swara: string;
  cents: number;
  pitchClass: number;
  color: StringColor;
}

/**
 * Formats Hindustani swara relative to the active tonic (Sa = baseMidi).
 * - Lower octave (Mandra saptak): prefix '.' per octave (e.g., .Pa)
 * - Middle octave (Madhya saptak): plain swara (e.g., Ga)
 * - Upper octave (Taar saptak): suffix "'" per octave (e.g., Sa')
 */
export function getIndianSwara(midi: number, baseMidi: number): string {
  const nearestMidi = Math.round(midi);
  const diff = nearestMidi - baseMidi;
  const swaraIdx = ((diff % 12) + 12) % 12;
  const octaveOffset = Math.floor(diff / 12);
  const name = INDIAN_SWARA_NAMES[swaraIdx];

  if (octaveOffset < 0) {
    return `${'.'.repeat(Math.min(2, Math.abs(octaveOffset)))}${name}`;
  }
  if (octaveOffset > 0) {
    return `${name}${"'".repeat(Math.min(2, octaveOffset))}`;
  }
  return name;
}

/**
 * Computes musical pitch from pixel length relative to L0 = 320px.
 * - Quantized: semitones = Math.round(12 * Math.log2(L0 / Math.max(L, 40)))
 * - Fretless: continuous pitch without rounding
 * Clamped strictly to [C2, C6].
 */
export function calculatePitchFromLength(
  lengthPx: number,
  baseNote: BaseNoteOption,
  pitchMode: PitchMode
): PitchInfo {
  const base = BASE_NOTES[baseNote];
  const safeLength = Math.max(lengthPx, MIN_STRING_LENGTH_PX);
  const rawSemitones = 12 * Math.log2(REFERENCE_LENGTH_PX / safeLength);
  const semitones =
    pitchMode === 'quantized' ? Math.round(rawSemitones) : rawSemitones;

  const unclampedMidi = base.midi + semitones;
  const midi = Math.max(MIN_MIDI, Math.min(MAX_MIDI, unclampedMidi));
  const clampedSemitones = midi - base.midi;
  const freq = base.freq * Math.pow(2, clampedSemitones / 12);

  const nearestMidi = Math.round(midi);
  const cents = Math.round((midi - nearestMidi) * 100);
  const pitchClass = ((nearestMidi % 12) + 12) % 12;
  const octave = Math.floor(nearestMidi / 12) - 1;
  const noteName = `${NOTE_NAMES[pitchClass]}${octave}`;
  const swara = getIndianSwara(midi, base.midi);

  return {
    length: lengthPx,
    midi,
    freq,
    noteName,
    swara,
    cents,
    pitchClass,
    color: getArcaneColorForMidi(midi),
  };
}

export function createIdlePluckState(): PluckAnimationState {
  return {
    active: false,
    elapsed: 0,
    amplitude: 0,
    t: 0.5,
    dirX: 0,
    dirY: 1,
    velocity: 0,
    gamma: 4.5,
    omega: 60,
  };
}

/**
 * Initializes damped sine wave oscillation when a string is plucked:
 * displacement(t) = A * exp(-gamma * t) * sin(omega * t)
 */
export function triggerStringPluckAnimation(
  string: VirtualString,
  velocity: number,
  t: number,
  dirX: number,
  dirY: number,
  sustain: number
): void {
  const clampedVel = Math.max(0.2, Math.min(1, velocity));
  const lengthFactor = Math.max(0.65, Math.min(1.4, string.length / 260));
  const amplitude = (18 + 36 * clampedVel) * lengthFactor;

  const sustainNorm = (sustain - 0.985) / (0.998 - 0.985);
  const gamma = 6.6 - 4.0 * Math.max(0, Math.min(1, sustainNorm));

  const pitchNorm = (string.midi - MIN_MIDI) / (MAX_MIDI - MIN_MIDI);
  const omega = 60 + 58 * Math.max(0, Math.min(1, pitchNorm));

  string.pluck = {
    active: true,
    elapsed: 0,
    amplitude,
    t: Math.max(0.15, Math.min(0.85, t)),
    dirX,
    dirY,
    velocity: clampedVel,
    gamma,
    omega,
  };
}

/**
 * Steps damped harmonic oscillation for all strings.
 */
export function stepStringPhysics(
  strings: VirtualString[],
  ripples: PluckRipple[],
  dtSeconds: number
): void {
  const dt = Math.min(dtSeconds, 0.05);

  for (let i = 0; i < strings.length; i++) {
    const p = strings[i].pluck;
    if (!p.active) continue;

    p.elapsed += dt;
    const envelope = Math.exp(-p.gamma * p.elapsed);
    if (p.amplitude * envelope < 0.2) {
      p.active = false;
      p.amplitude = 0;
    }
  }

  for (let i = ripples.length - 1; i >= 0; i--) {
    ripples[i].elapsed += dt;
    if (ripples[i].elapsed >= ripples[i].duration) {
      ripples.splice(i, 1);
    }
  }
}

/**
 * Smooth per-endpoint animation state for rotating Eldritch Mandalas.
 */
interface MandalaAnimState {
  scale: number;
  phase: number;
  glow: number;
}

const mandalaStates = new Map<string, MandalaAnimState>();

export function clearMandalaStates(): void {
  mandalaStates.clear();
}

function stepMandalaState(
  key: string,
  targetScale: number,
  targetSpeed: number,
  targetGlow: number,
  dtSeconds: number
): MandalaAnimState {
  let state = mandalaStates.get(key);
  if (!state) {
    state = {
      scale: targetScale,
      phase: Math.random() * Math.PI * 2,
      glow: targetGlow,
    };
    mandalaStates.set(key, state);
  }
  const lerp = 1 - Math.exp(-12 * Math.min(dtSeconds, 0.05));
  state.scale += (targetScale - state.scale) * lerp;
  state.glow += (targetGlow - state.glow) * lerp;
  state.phase += targetSpeed * Math.min(dtSeconds, 0.05);
  return state;
}

/**
 * Fast deterministic pseudo-numeric hash from string ID for flicker phase offsets.
 */
function seedFromId(id: string): number {
  let h = 0;
  for (let i = 0; i < id.length; i++) {
    h = (h * 31 + id.charCodeAt(i)) & 0xffff;
  }
  return h * 0.137;
}

/**
 * Standard MediaPipe hand skeleton connections for faint arcane guide lines.
 */
const HAND_CONNECTIONS: ReadonlyArray<[number, number]> = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [17, 18], [18, 19], [19, 20],
  [0, 17],
];

const SQRT3_OVER_2 = Math.sqrt(3) * 0.5;

/**
 * Draws a procedural Eldritch Rune Mandala centered at (x, y).
 * Optimized for 60 FPS: additive blending + radial gradient halo, zero per-line shadowBlur.
 */
function drawEldritchMandala(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  color: StringColor,
  scale: number,
  phase: number,
  glowIntensity: number,
  baseRadius = 18
): void {
  const outerR = baseRadius * scale;
  const midR = outerR * 0.72;
  const innerR = outerR * 0.42;

  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.translate(x, y);

  // Soft additive radial halo (cheap GPU fill, creates convincing fiery bloom)
  const haloR = outerR * 1.65;
  const grad = ctx.createRadialGradient(0, 0, innerR * 0.2, 0, 0, haloR);
  grad.addColorStop(0, `rgba(255, 247, 214, ${(0.28 + glowIntensity * 0.34).toFixed(3)})`);
  grad.addColorStop(0.32, `rgba(255, 153, 0, ${(0.22 + glowIntensity * 0.24).toFixed(3)})`);
  grad.addColorStop(0.68, `rgba(255, 61, 0, ${(0.08 + glowIntensity * 0.14).toFixed(3)})`);
  grad.addColorStop(1, 'rgba(255, 61, 0, 0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(0, 0, haloR, 0, Math.PI * 2);
  ctx.fill();

  // --- Layer 1: Outer ring + 12 radial rune tick marks (rotates clockwise) ---
  ctx.save();
  ctx.rotate(phase * 0.65);

  ctx.beginPath();
  ctx.arc(0, 0, outerR, 0, Math.PI * 2);
  ctx.strokeStyle = color.accent;
  ctx.lineWidth = 1.25;
  ctx.globalAlpha = 0.72 + glowIntensity * 0.28;
  ctx.stroke();

  // Subtle dashed outer arcane ring
  ctx.beginPath();
  ctx.arc(0, 0, outerR * 1.16, 0, Math.PI * 2);
  ctx.setLineDash([4, 5]);
  ctx.strokeStyle = color.glow;
  ctx.lineWidth = 1;
  ctx.globalAlpha = 0.42 + glowIntensity * 0.3;
  ctx.stroke();
  ctx.setLineDash([]);

  // 12 radial rune tick marks batched in one path
  ctx.beginPath();
  for (let i = 0; i < 12; i++) {
    const a = (i * Math.PI) / 6;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    const r0 = i % 3 === 0 ? outerR * 0.8 : outerR * 0.88;
    const r1 = i % 3 === 0 ? outerR * 1.14 : outerR * 1.04;
    ctx.moveTo(ca * r0, sa * r0);
    ctx.lineTo(ca * r1, sa * r1);
  }
  ctx.strokeStyle = ELDRITCH_CORE;
  ctx.lineWidth = 1.1;
  ctx.globalAlpha = 0.58 + glowIntensity * 0.35;
  ctx.stroke();

  ctx.restore();

  // --- Layer 2: Inscribed counter-rotating hexagram & square (opposite direction) ---
  ctx.save();
  ctx.rotate(-phase * 1.05);

  ctx.beginPath();
  ctx.arc(0, 0, midR, 0, Math.PI * 2);
  ctx.strokeStyle = ELDRITCH_CORE;
  ctx.lineWidth = 1.0;
  ctx.globalAlpha = 0.55 + glowIntensity * 0.35;
  ctx.stroke();

  // Hexagram (two opposing equilateral triangles)
  ctx.beginPath();
  // Triangle A
  ctx.moveTo(0, -midR);
  ctx.lineTo(midR * SQRT3_OVER_2, midR * 0.5);
  ctx.lineTo(-midR * SQRT3_OVER_2, midR * 0.5);
  ctx.closePath();
  // Triangle B
  ctx.moveTo(0, midR);
  ctx.lineTo(midR * SQRT3_OVER_2, -midR * 0.5);
  ctx.lineTo(-midR * SQRT3_OVER_2, -midR * 0.5);
  ctx.closePath();
  ctx.strokeStyle = color.accent;
  ctx.lineWidth = 1.1;
  ctx.globalAlpha = 0.65 + glowIntensity * 0.3;
  ctx.stroke();

  // Rotated inscribed square
  const sq = midR * 0.7;
  ctx.beginPath();
  ctx.rect(-sq * 0.7, -sq * 0.7, sq * 1.4, sq * 1.4);
  ctx.strokeStyle = ELDRITCH_CORE;
  ctx.lineWidth = 0.9;
  ctx.globalAlpha = 0.48 + glowIntensity * 0.36;
  ctx.stroke();

  ctx.restore();

  // --- Layer 3: Inner bright core ring & incandescent anchor star ---
  ctx.beginPath();
  ctx.arc(0, 0, innerR, 0, Math.PI * 2);
  ctx.strokeStyle = ELDRITCH_CORE;
  ctx.lineWidth = 1.3;
  ctx.globalAlpha = 0.85 + glowIntensity * 0.15;
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(0, 0, 2.8 + glowIntensity * 1.8, 0, Math.PI * 2);
  ctx.fillStyle = ELDRITCH_CORE;
  ctx.globalAlpha = 1;
  ctx.fill();

  ctx.restore();
}

/**
 * Draws glowing pale-gold uppercase arcane note label with a subtle dark radial
 * backdrop so text stays crisp over bright webcam backgrounds.
 */
function drawArcaneNoteLabel(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  noteName: string,
  freq: number,
  cents: number,
  pitchMode: PitchMode,
  color: StringColor,
  energy: number,
  badge?: string
): void {
  const centsText =
    pitchMode === 'fretless' && cents !== 0
      ? ` ${cents > 0 ? '+' : ''}${cents}¢`
      : '';
  const freqText = `${Math.round(freq)} HZ`;
  const mainText = `${noteName.toUpperCase()}${centsText} · ${freqText}`;

  ctx.save();
  ctx.globalCompositeOperation = 'source-over';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  // Soft dark radial backdrop (no boxy borders cluttering the magic!)
  ctx.font = '600 11.5px "Space Grotesk", ui-sans-serif, system-ui, sans-serif';
  const textW = ctx.measureText(mainText).width;
  const rx = Math.max(46, textW * 0.68);
  const ry = badge ? 22 : 16;

  ctx.save();
  ctx.translate(x, y);
  ctx.scale(1, ry / rx);
  const bgGrad = ctx.createRadialGradient(0, 0, rx * 0.15, 0, 0, rx);
  bgGrad.addColorStop(0, 'rgba(12, 6, 2, 0.82)');
  bgGrad.addColorStop(0.68, 'rgba(12, 6, 2, 0.48)');
  bgGrad.addColorStop(1, 'rgba(12, 6, 2, 0)');
  ctx.fillStyle = bgGrad;
  ctx.beginPath();
  ctx.arc(0, 0, rx, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Crisp glowing pale-gold typography
  ctx.shadowColor = energy > 0.08 ? ELDRITCH_MID : 'rgba(255, 110, 0, 0.65)';
  ctx.shadowBlur = energy > 0.08 ? 14 : 7;
  ctx.fillStyle = energy > 0.12 ? '#FFFFFF' : ELDRITCH_CORE;
  ctx.fillText(mainText, x, badge ? y - 4 : y);

  if (badge) {
    ctx.shadowBlur = 6;
    ctx.font = '600 8.5px "Inter", ui-sans-serif, sans-serif';
    ctx.fillStyle = color.accent;
    ctx.fillText(badge.toUpperCase(), x, y + 9);
  }

  ctx.restore();
}

/**
 * Renders a locked Eldritch energy string using a 3-pass additive Bézier glow,
 * subtle procedural micro-flicker, rotating endpoint mandalas, and floating note label.
 */
export function renderLockedString(
  ctx: CanvasRenderingContext2D,
  s: VirtualString,
  pitchMode: PitchMode,
  hoveredEndpoints: HoveredEndpoint[],
  activeResize: HoveredEndpoint | null,
  nowMs: number,
  dtSeconds: number
): void {
  const { p1, p2, color, pluck } = s;
  const seed = seedFromId(s.id);
  const timeSec = nowMs * 0.001;

  // Damped sine wave displacement perpendicular to the string
  let displacement = 0;
  let energy = 0;
  if (pluck.active) {
    const env = Math.exp(-pluck.gamma * pluck.elapsed);
    displacement = pluck.amplitude * env * Math.sin(pluck.omega * pluck.elapsed);
    energy = Math.min(1, env * pluck.velocity * 1.45);
  }

  // String tangent & perpendicular unit normal
  const dx = p2.x - p1.x;
  const dy = p2.y - p1.y;
  const len = Math.max(Math.hypot(dx, dy), 1);
  const perpX = -dy / len;
  const perpY = dx / len;

  // Procedural micro-flicker: gentle humming wave at rest, stronger spike on pluck
  const flickerAmp = 1.6 + energy * 4.5;
  const flickerWave =
    Math.sin(timeSec * 37 + seed) * 0.5 +
    Math.sin(timeSec * 73 + seed * 1.7) * 0.35 +
    Math.cos(timeSec * 119 + seed * 2.3) * 0.15;
  const flickerOffset = flickerWave * flickerAmp;

  const intensityFlicker =
    0.92 + 0.08 * Math.sin(timeSec * 49 + seed * 1.3);

  const anchorT = pluck.active ? pluck.t : 0.5;
  const anchorX = p1.x + dx * anchorT;
  const anchorY = p1.y + dy * anchorT;
  const cpX = anchorX + pluck.dirX * displacement + perpX * flickerOffset;
  const cpY = anchorY + pluck.dirY * displacement + perpY * flickerOffset;

  // --- 3-Pass Eldritch Energy Tether (Additive Blending) ---
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.lineCap = 'round';

  // Pass 1: Outer Bloom (wide stroke 10-14px, deep ember, shadowBlur 24)
  ctx.beginPath();
  ctx.moveTo(p1.x, p1.y);
  ctx.quadraticCurveTo(cpX, cpY, p2.x, p2.y);
  ctx.strokeStyle = color.glow; // deep crimson-amber / #FF3D00
  ctx.lineWidth = (10.5 + energy * 3.5) * intensityFlicker; // 10–14px range
  ctx.globalAlpha = Math.min(0.65, (0.25 + energy * 0.28) * intensityFlicker);
  ctx.shadowBlur = 24;
  ctx.shadowColor = ELDRITCH_SHADOW;
  ctx.stroke();

  // Disable shadowBlur for subsequent passes to guarantee locked 60 FPS
  ctx.shadowBlur = 0;

  // Subtle counter-flicker whip arc when strongly plucked
  if (energy > 0.12) {
    ctx.beginPath();
    ctx.moveTo(p1.x, p1.y);
    ctx.quadraticCurveTo(
      anchorX - pluck.dirX * displacement * 0.55 - perpX * flickerOffset * 1.4,
      anchorY - pluck.dirY * displacement * 0.55 - perpY * flickerOffset * 1.4,
      p2.x,
      p2.y
    );
    ctx.strokeStyle = color.accent;
    ctx.lineWidth = 2.0;
    ctx.globalAlpha = energy * 0.42;
    ctx.stroke();
  }

  // Pass 2: Amber Body (medium stroke 4-6px, molten gold, alpha 0.85)
  ctx.beginPath();
  ctx.moveTo(p1.x, p1.y);
  ctx.quadraticCurveTo(cpX, cpY, p2.x, p2.y);
  ctx.strokeStyle = color.accent; // #FF9900 pitch-shifted along warm spectrum
  ctx.lineWidth = 4.2 + energy * 1.8; // 4–6px range
  ctx.globalAlpha = Math.min(1, 0.85 + energy * 0.15);
  ctx.stroke();

  // Pass 3: Incandescent Core (thin crisp stroke 1.5-2px, #FFF7D6, alpha 1.0)
  ctx.beginPath();
  ctx.moveTo(p1.x, p1.y);
  ctx.quadraticCurveTo(cpX, cpY, p2.x, p2.y);
  ctx.strokeStyle = color.core; // #FFF7D6
  ctx.lineWidth = 1.5 + energy * 0.55; // 1.5–2px range
  ctx.globalAlpha = 1.0;
  ctx.stroke();

  ctx.restore();

  // --- Rotating Arcane Mandalas at Endpoints ---
  const hoverP1 = hoveredEndpoints.some(
    (h) => h.stringId === s.id && h.endpoint === 'p1'
  );
  const hoverP2 = hoveredEndpoints.some(
    (h) => h.stringId === s.id && h.endpoint === 'p2'
  );
  const activeP1 =
    activeResize?.stringId === s.id && activeResize?.endpoint === 'p1';
  const activeP2 =
    activeResize?.stringId === s.id && activeResize?.endpoint === 'p2';

  const m1 = stepMandalaState(
    `${s.id}-p1`,
    activeP1 ? 1.5 : hoverP1 ? 1.18 : 1.0,
    activeP1 ? 3.2 : hoverP1 ? 1.5 : 0.7 + energy * 1.4,
    activeP1 ? 1.0 : hoverP1 ? 0.55 : 0.15 + energy * 0.55,
    dtSeconds
  );
  const m2 = stepMandalaState(
    `${s.id}-p2`,
    activeP2 ? 1.5 : hoverP2 ? 1.18 : 1.0,
    activeP2 ? 3.2 : hoverP2 ? 1.5 : 0.7 + energy * 1.4,
    activeP2 ? 1.0 : hoverP2 ? 0.55 : 0.15 + energy * 0.55,
    dtSeconds
  );

  drawEldritchMandala(ctx, p1.x, p1.y, color, m1.scale, m1.phase, m1.glow, 18);
  drawEldritchMandala(ctx, p2.x, p2.y, color, m2.scale, m2.phase, m2.glow, 18);

  // --- Floating Arcane Note Label ---
  const labelFlip = perpY > 0 ? -1 : 1;
  const midX = (p1.x + p2.x) * 0.5 + perpX * labelFlip * 22;
  const midY = (p1.y + p2.y) * 0.5 + perpY * labelFlip * 22;

  drawArcaneNoteLabel(
    ctx,
    midX,
    midY,
    s.noteName,
    s.freq,
    s.cents,
    pitchMode,
    color,
    energy,
    activeP1 || activeP2 ? 'Tuning' : undefined
  );
}

/**
 * Renders the two-hand creation preview as a thinner flickering energy tether
 * with a dashed golden arc connecting the two active mandalas.
 */
export function renderPreviewString(
  ctx: CanvasRenderingContext2D,
  preview: PreviewString,
  pitchMode: PitchMode,
  nowMs: number,
  dtSeconds: number
): void {
  const { p1, p2, color, valid, lockedA, lockedB } = preview;
  const timeSec = nowMs * 0.001;
  const dx = p2.x - p1.x;
  const dy = p2.y - p1.y;
  const len = Math.max(Math.hypot(dx, dy), 1);
  const perpX = -dy / len;
  const perpY = dx / len;

  const flicker =
    (Math.sin(timeSec * 44) * 0.6 + Math.cos(timeSec * 89) * 0.4) * 4.5;
  const cpX = (p1.x + p2.x) * 0.5 + perpX * flicker;
  const cpY = (p1.y + p2.y) * 0.5 + perpY * flicker;

  const tetherColor: StringColor = valid
    ? color
    : {
        ...color,
        core: '#FFE4E6',
        accent: '#FF5252',
        glow: '#D50000',
      };

  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.lineCap = 'round';

  // Faint ember outer tether
  ctx.beginPath();
  ctx.moveTo(p1.x, p1.y);
  ctx.quadraticCurveTo(cpX, cpY, p2.x, p2.y);
  ctx.strokeStyle = tetherColor.glow;
  ctx.lineWidth = 8;
  ctx.globalAlpha = 0.25;
  ctx.shadowBlur = 18;
  ctx.shadowColor = ELDRITCH_SHADOW;
  ctx.stroke();
  ctx.shadowBlur = 0;

  // Dashed energy arc core
  ctx.beginPath();
  ctx.moveTo(p1.x, p1.y);
  ctx.quadraticCurveTo(cpX, cpY, p2.x, p2.y);
  ctx.setLineDash([12, 8]);
  ctx.lineDashOffset = -timeSec * 90;
  ctx.strokeStyle = tetherColor.accent;
  ctx.lineWidth = 2.6;
  ctx.globalAlpha = 0.9;
  ctx.stroke();

  // Thin white-hot flickering filament
  ctx.setLineDash([6, 14]);
  ctx.lineDashOffset = timeSec * 120;
  ctx.strokeStyle = tetherColor.core;
  ctx.lineWidth = 1.4;
  ctx.globalAlpha = 0.95;
  ctx.stroke();
  ctx.setLineDash([]);

  ctx.restore();

  // Scaled-up spinning mandalas while actively creating
  const mA = stepMandalaState(
    'preview-a',
    lockedA ? 1.05 : 1.5,
    lockedA ? 0.9 : 3.4,
    lockedA ? 0.4 : 1.0,
    dtSeconds
  );
  const mB = stepMandalaState(
    'preview-b',
    lockedB ? 1.05 : 1.5,
    lockedB ? 0.9 : 3.4,
    lockedB ? 0.4 : 1.0,
    dtSeconds
  );

  drawEldritchMandala(ctx, p1.x, p1.y, tetherColor, mA.scale, mA.phase, mA.glow, 18);
  drawEldritchMandala(ctx, p2.x, p2.y, tetherColor, mB.scale, mB.phase, mB.glow, 18);

  const labelFlip = perpY > 0 ? -1 : 1;
  const midX = (p1.x + p2.x) * 0.5 + perpX * labelFlip * 26;
  const midY = (p1.y + p2.y) * 0.5 + perpY * labelFlip * 26;

  drawArcaneNoteLabel(
    ctx,
    midX,
    midY,
    preview.noteName,
    preview.freq,
    preview.cents,
    pitchMode,
    tetherColor,
    valid ? 0.6 : 0.1,
    valid ? 'Release to Lock' : 'Too Short'
  );
}

/**
 * Legacy ripple renderer kept for type compatibility (shockwaves now run
 * inside the pooled EldritchParticleSystem).
 */
export function renderRipples(
  ctx: CanvasRenderingContext2D,
  ripples: PluckRipple[]
): void {
  if (ripples.length === 0) return;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < ripples.length; i++) {
    const r = ripples[i];
    const progress = Math.min(1, r.elapsed / r.duration);
    const radius = 10 + 48 * (1 - Math.pow(1 - progress, 3));
    ctx.beginPath();
    ctx.arc(r.x, r.y, radius, 0, Math.PI * 2);
    ctx.strokeStyle = r.color;
    ctx.lineWidth = 2 * (1 - progress * 0.7);
    ctx.globalAlpha = (1 - progress) * 0.5;
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * Renders the blazing Eldritch vortex mandala inside the user's clenched fists
 * while all strings collapse inward, plus glowing tether arcs pulling them in.
 */
export function renderGatherVortex(
  ctx: CanvasRenderingContext2D,
  gather: GatherVisualState,
  strings: VirtualString[],
  nowMs: number
): void {
  const { center, progress, absorbedCount } = gather;
  const timeSec = nowMs * 0.001;
  const scale = 1.2 + progress * 0.95 + Math.min(0.45, absorbedCount * 0.05);

  const vortexColor: StringColor = {
    core: ELDRITCH_CORE,
    accent: ELDRITCH_MID,
    glow: ELDRITCH_BLOOM,
    pillBg: 'rgba(18, 10, 4, 0.78)',
    pillBorder: 'rgba(255, 153, 0, 0.6)',
  };

  // Swirling inward energy tendrils connecting each collapsing string to the fist center
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.lineCap = 'round';
  for (let i = 0; i < strings.length; i++) {
    const s = strings[i];
    const midX = (s.p1.x + s.p2.x) * 0.5;
    const midY = (s.p1.y + s.p2.y) * 0.5;
    const dx = center.x - midX;
    const dy = center.y - midY;
    const dist = Math.hypot(dx, dy);
    if (dist < 10) continue;

    const nx = -dy / dist;
    const ny = dx / dist;
    const swirl = Math.sin(timeSec * 12 + i * 1.4) * Math.min(34, dist * 0.35);

    ctx.beginPath();
    ctx.moveTo(midX, midY);
    ctx.quadraticCurveTo(
      (midX + center.x) * 0.5 + nx * swirl,
      (midY + center.y) * 0.5 + ny * swirl,
      center.x,
      center.y
    );
    ctx.strokeStyle = ELDRITCH_MID;
    ctx.lineWidth = 1.8;
    ctx.globalAlpha = 0.45 + progress * 0.35;
    ctx.stroke();
  }
  ctx.restore();

  // Intense dual counter-rotating vortex mandala at the clenched fists
  drawEldritchMandala(
    ctx,
    center.x,
    center.y,
    vortexColor,
    scale,
    timeSec * 5.2,
    1.0,
    24
  );
  drawEldritchMandala(
    ctx,
    center.x,
    center.y,
    vortexColor,
    scale * 0.68,
    -timeSec * 7.8,
    1.0,
    18
  );

  // Subtle prompt right below the glowing fist vortex
  ctx.save();
  ctx.globalCompositeOperation = 'source-over';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '600 10.5px "Space Grotesk", ui-sans-serif, system-ui, sans-serif';
  ctx.shadowColor = ELDRITCH_MID;
  ctx.shadowBlur = 12;
  ctx.fillStyle = ELDRITCH_CORE;
  ctx.fillText(
    'OPEN FISTS TO VANISH',
    center.x,
    center.y + 42 * Math.min(1.5, scale * 0.72)
  );
  ctx.restore();
}

/**
 * Renders faint arcane hand guide lines, glowing fiery pluck trails,
 * pinch focus sigils, closed-fist indicators, and a crisp miniature rotating
 * spark sigil on the open index fingertip so the user sees their exact pluck point.
 */
export function renderHandsOverlay(
  ctx: CanvasRenderingContext2D,
  hands: TrackedHand[],
  nowMs: number
): void {
  const timeSec = nowMs * 0.001;

  for (let h = 0; h < hands.length; h++) {
    const hand = hands[h];

    // 1. Subtle warm golden hand skeleton guide lines
    ctx.save();
    ctx.strokeStyle =
      hand.isFist || hand.isPinching
        ? 'rgba(255, 165, 30, 0.34)'
        : 'rgba(255, 190, 100, 0.12)';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    for (let i = 0; i < HAND_CONNECTIONS.length; i++) {
      const [a, b] = HAND_CONNECTIONS[i];
      const pa = hand.landmarks[a];
      const pb = hand.landmarks[b];
      if (!pa || !pb) continue;
      ctx.moveTo(pa.x, pa.y);
      ctx.lineTo(pb.x, pb.y);
    }
    ctx.stroke();
    ctx.restore();

    // 2. Fiery additive pluck trail behind open index fingertip
    if (!hand.isPinching && !hand.isFist && hand.trail.length > 1) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.lineCap = 'round';
      for (let i = 1; i < hand.trail.length; i++) {
        const prev = hand.trail[i - 1];
        const curr = hand.trail[i];
        const age = nowMs - curr.timeMs;
        const life = Math.max(0, 1 - age / 180);
        if (life <= 0.02) continue;

        const ratio = i / hand.trail.length;
        ctx.beginPath();
        ctx.moveTo(prev.x, prev.y);
        ctx.lineTo(curr.x, curr.y);
        ctx.strokeStyle = ratio > 0.65 ? ELDRITCH_CORE : ELDRITCH_MID;
        ctx.globalAlpha = life * 0.55;
        ctx.lineWidth = 1.2 + ratio * 3.0;
        ctx.stroke();
      }
      ctx.restore();
    }

    // 3. Cursor feedback (closed fist / pinch / open fingertip sigil)
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';

    if (hand.isFist) {
      const { x, y } = hand.palmCenter;
      const halo = ctx.createRadialGradient(x, y, 2, x, y, 30);
      halo.addColorStop(0, 'rgba(255, 247, 214, 0.55)');
      halo.addColorStop(0.45, 'rgba(255, 153, 0, 0.28)');
      halo.addColorStop(1, 'rgba(255, 61, 0, 0)');
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(x, y, 30, 0, Math.PI * 2);
      ctx.fill();

      ctx.beginPath();
      ctx.arc(x, y, 18, 0, Math.PI * 2);
      ctx.strokeStyle = ELDRITCH_MID;
      ctx.lineWidth = 1.5;
      ctx.globalAlpha = 0.8;
      ctx.stroke();
    } else if (hand.isPinching) {
      const { x, y } = hand.pinchMidpoint;
      drawEldritchMandala(
        ctx,
        x,
        y,
        {
          core: ELDRITCH_CORE,
          accent: ELDRITCH_MID,
          glow: ELDRITCH_BLOOM,
          pillBg: 'rgba(18,10,4,0.72)',
          pillBorder: 'rgba(255,153,0,0.5)',
        },
        1.0,
        timeSec * 3.0 + hand.slotId,
        0.75,
        15
      );
    } else {
      // Subtle warm thumb marker
      ctx.beginPath();
      ctx.arc(hand.thumbTip.x, hand.thumbTip.y, 3.2, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255, 190, 90, 0.4)';
      ctx.fill();

      // Miniature rotating glowing spark/sigil around open index fingertip
      const { x, y } = hand.indexTip;
      ctx.translate(x, y);

      // Tiny additive ember glow
      const halo = ctx.createRadialGradient(0, 0, 1, 0, 0, 16);
      halo.addColorStop(0, 'rgba(255, 247, 214, 0.7)');
      halo.addColorStop(0.4, 'rgba(255, 153, 0, 0.35)');
      halo.addColorStop(1, 'rgba(255, 61, 0, 0)');
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(0, 0, 16, 0, Math.PI * 2);
      ctx.fill();

      // Thin rotating outer ring
      ctx.rotate(timeSec * 2.4 + hand.slotId);
      ctx.beginPath();
      ctx.arc(0, 0, 9.5, 0, Math.PI * 2);
      ctx.strokeStyle = ELDRITCH_MID;
      ctx.lineWidth = 1.1;
      ctx.globalAlpha = 0.85;
      ctx.stroke();

      // 4-point arcane cross sigil
      ctx.beginPath();
      ctx.moveTo(0, -13);
      ctx.lineTo(0, -5);
      ctx.moveTo(0, 5);
      ctx.lineTo(0, 13);
      ctx.moveTo(-13, 0);
      ctx.lineTo(-5, 0);
      ctx.moveTo(5, 0);
      ctx.lineTo(13, 0);
      ctx.strokeStyle = ELDRITCH_CORE;
      ctx.lineWidth = 1.1;
      ctx.globalAlpha = 0.9;
      ctx.stroke();

      // Tiny white-hot center point
      ctx.beginPath();
      ctx.arc(0, 0, 2.3, 0, Math.PI * 2);
      ctx.fillStyle = ELDRITCH_CORE;
      ctx.globalAlpha = 1;
      ctx.fill();
    }

    ctx.restore();
  }
}
