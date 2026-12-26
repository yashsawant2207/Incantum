import * as THREE from 'three';

export interface EldritchTextureSet {
  mandalaOuter: THREE.CanvasTexture;
  mandalaMiddle: THREE.CanvasTexture;
  mandalaCoreFlare: THREE.CanvasTexture;
  sparkStreak: THREE.CanvasTexture;
  shockwaveRing: THREE.CanvasTexture;
  dispose: () => void;
}

/**
 * Draws a crisp procedural arcane rune glyph centered at (0, 0) within radius ~r.
 * Thin geometric hairlines give the authentic MCU Tao Mandala aesthetic.
 */
function drawArcaneRune(
  ctx: CanvasRenderingContext2D,
  index: number,
  r: number
): void {
  const variant = index % 8;
  ctx.beginPath();
  switch (variant) {
    case 0: // Vertical staff with forked top & crossbar
      ctx.moveTo(0, -r);
      ctx.lineTo(0, r);
      ctx.moveTo(-r * 0.55, -r * 0.25);
      ctx.lineTo(r * 0.55, -r * 0.25);
      ctx.moveTo(-r * 0.45, r * 0.5);
      ctx.lineTo(0, r);
      ctx.lineTo(r * 0.45, r * 0.5);
      break;
    case 1: // Sacred diamond with center dot & stem
      ctx.moveTo(0, -r * 0.85);
      ctx.lineTo(r * 0.55, 0);
      ctx.lineTo(0, r * 0.85);
      ctx.lineTo(-r * 0.55, 0);
      ctx.closePath();
      ctx.moveTo(-r * 0.8, 0);
      ctx.lineTo(-r * 0.55, 0);
      ctx.moveTo(r * 0.55, 0);
      ctx.lineTo(r * 0.8, 0);
      break;
    case 2: // Angular lightning sigil
      ctx.moveTo(-r * 0.4, -r * 0.85);
      ctx.lineTo(r * 0.35, -r * 0.1);
      ctx.lineTo(-r * 0.3, r * 0.1);
      ctx.lineTo(r * 0.4, r * 0.85);
      break;
    case 3: // Crescent arc + bisector
      ctx.arc(0, 0, r * 0.65, -Math.PI * 0.35, Math.PI * 0.85);
      ctx.moveTo(-r * 0.5, -r * 0.55);
      ctx.lineTo(r * 0.55, r * 0.5);
      break;
    case 4: // Hourglass rune
      ctx.moveTo(-r * 0.5, -r * 0.8);
      ctx.lineTo(r * 0.5, -r * 0.8);
      ctx.lineTo(-r * 0.5, r * 0.8);
      ctx.lineTo(r * 0.5, r * 0.8);
      ctx.closePath();
      break;
    case 5: // Double chevron
      ctx.moveTo(-r * 0.55, -r * 0.25);
      ctx.lineTo(0, -r * 0.85);
      ctx.lineTo(r * 0.55, -r * 0.25);
      ctx.moveTo(-r * 0.55, r * 0.45);
      ctx.lineTo(0, -r * 0.15);
      ctx.lineTo(r * 0.55, r * 0.45);
      break;
    case 6: // Slashed circle / solar glyph
      ctx.arc(0, 0, r * 0.52, 0, Math.PI * 2);
      ctx.moveTo(0, -r * 0.9);
      ctx.lineTo(0, r * 0.9);
      break;
    default: // Trident / fork rune
      ctx.moveTo(0, -r * 0.85);
      ctx.lineTo(0, r * 0.85);
      ctx.moveTo(-r * 0.5, -r * 0.85);
      ctx.lineTo(-r * 0.5, -r * 0.2);
      ctx.lineTo(r * 0.5, -r * 0.2);
      ctx.lineTo(r * 0.5, -r * 0.85);
      break;
  }
  ctx.stroke();
}

function finalizeTexture(
  canvas: HTMLCanvasElement,
  repeat = false
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  tex.wrapS = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Layer 1 (Outer Ring, 512x512): Double concentric razor hairlines,
 * 64 precision ticks, and 24 procedural arcane rune glyphs.
 */
function buildOuterRingTexture(): THREE.CanvasTexture {
  const size = 512;
  const cx = size * 0.5;
  const cy = size * 0.5;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.clearRect(0, 0, size, size);
  ctx.translate(cx, cy);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Soft outer ember bloom embedded subtly into texture
  const outerGlow = ctx.createRadialGradient(0, 0, 178, 0, 0, 246);
  outerGlow.addColorStop(0, 'rgba(255, 110, 0, 0)');
  outerGlow.addColorStop(0.55, 'rgba(255, 150, 25, 0.20)');
  outerGlow.addColorStop(0.85, 'rgba(255, 90, 0, 0.08)');
  outerGlow.addColorStop(1, 'rgba(255, 60, 0, 0)');
  ctx.fillStyle = outerGlow;
  ctx.beginPath();
  ctx.arc(0, 0, 246, 0, Math.PI * 2);
  ctx.fill();

  // Concentric razor-thin double outer ring
  ctx.strokeStyle = 'rgba(255, 224, 150, 0.92)';
  ctx.lineWidth = 2.0;
  ctx.beginPath();
  ctx.arc(0, 0, 228, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(255, 175, 50, 0.85)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.arc(0, 0, 219, 0, Math.PI * 2);
  ctx.stroke();

  // Inner boundary of the rune script band
  ctx.strokeStyle = 'rgba(255, 195, 95, 0.88)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(0, 0, 184, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(255, 240, 200, 0.72)';
  ctx.lineWidth = 1.0;
  ctx.beginPath();
  ctx.arc(0, 0, 176, 0, Math.PI * 2);
  ctx.stroke();

  // 72 precision outer clockwork ticks
  ctx.strokeStyle = 'rgba(255, 232, 175, 0.78)';
  ctx.lineWidth = 1.25;
  ctx.beginPath();
  for (let i = 0; i < 72; i++) {
    const a = (i / 72) * Math.PI * 2;
    const isMajor = i % 6 === 0;
    const r0 = isMajor ? 226 : 228;
    const r1 = isMajor ? 242 : 235;
    ctx.moveTo(Math.cos(a) * r0, Math.sin(a) * r0);
    ctx.lineTo(Math.cos(a) * r1, Math.sin(a) * r1);
  }
  ctx.stroke();

  // 24 evenly spaced procedural arcane rune glyphs inside the ring band
  ctx.strokeStyle = 'rgba(255, 246, 214, 0.96)';
  ctx.lineWidth = 1.75;
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    ctx.save();
    ctx.rotate(a);
    ctx.translate(0, -201.5);
    drawArcaneRune(ctx, i, 9.5);
    ctx.restore();
  }

  // 8 subtle cardinal/intercardinal diamond pips
  ctx.fillStyle = '#FFF9E2';
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    ctx.save();
    ctx.rotate(a);
    ctx.translate(0, -238);
    ctx.rotate(Math.PI / 4);
    ctx.fillRect(-3.2, -3.2, 6.4, 6.4);
    ctx.restore();
  }

  // Delicate dashed inner halo
  ctx.save();
  ctx.setLineDash([7, 11]);
  ctx.strokeStyle = 'rgba(255, 165, 30, 0.65)';
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  ctx.arc(0, 0, 164, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  return finalizeTexture(canvas);
}

/**
 * Layer 2 (Middle Geometry, 512x512): Two counter-rotated inscribed squares
 * (8-pointed sacred star) + fine hexagram with glowing vertex dots.
 */
function buildMiddleGeometryTexture(): THREE.CanvasTexture {
  const size = 512;
  const cx = size * 0.5;
  const cy = size * 0.5;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.clearRect(0, 0, size, size);
  ctx.translate(cx, cy);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  const starR = 166;

  // Faint radial geometric haze
  const haze = ctx.createRadialGradient(0, 0, 20, 0, 0, starR * 1.15);
  haze.addColorStop(0, 'rgba(255, 180, 50, 0.16)');
  haze.addColorStop(0.65, 'rgba(255, 115, 0, 0.10)');
  haze.addColorStop(1, 'rgba(255, 60, 0, 0)');
  ctx.fillStyle = haze;
  ctx.beginPath();
  ctx.arc(0, 0, starR * 1.15, 0, Math.PI * 2);
  ctx.fill();

  // Bounding fine circle around the 8-pointed sacred star
  ctx.strokeStyle = 'rgba(255, 215, 130, 0.88)';
  ctx.lineWidth = 1.7;
  ctx.beginPath();
  ctx.arc(0, 0, starR, 0, Math.PI * 2);
  ctx.stroke();

  // Two counter-rotated inscribed squares (8-pointed sacred star)
  const sqHalf = starR / Math.SQRT2;
  for (let s = 0; s < 2; s++) {
    ctx.save();
    ctx.rotate(s * (Math.PI / 4));
    ctx.strokeStyle = 'rgba(255, 244, 208, 0.92)';
    ctx.lineWidth = 1.85;
    ctx.strokeRect(-sqHalf, -sqHalf, sqHalf * 2, sqHalf * 2);

    // Thin inner parallel echo square
    const sqInner = sqHalf * 0.92;
    ctx.strokeStyle = 'rgba(255, 168, 40, 0.58)';
    ctx.lineWidth = 1.0;
    ctx.strokeRect(-sqInner, -sqInner, sqInner * 2, sqInner * 2);
    ctx.restore();
  }

  // Fine inscribed hexagram (two opposing equilateral triangles)
  const hexR = 132;
  ctx.strokeStyle = 'rgba(255, 232, 168, 0.86)';
  ctx.lineWidth = 1.5;
  for (let t = 0; t < 2; t++) {
    ctx.beginPath();
    for (let v = 0; v < 3; v++) {
      const a = -Math.PI / 2 + t * Math.PI + (v * Math.PI * 2) / 3;
      const vx = Math.cos(a) * hexR;
      const vy = Math.sin(a) * hexR;
      if (v === 0) ctx.moveTo(vx, vy);
      else ctx.lineTo(vx, vy);
    }
    ctx.closePath();
    ctx.stroke();
  }

  // Glowing vertex dots at the 8 star points & 6 hexagram vertices
  const drawGlowingDot = (x: number, y: number, r: number) => {
    const g = ctx.createRadialGradient(x, y, 0, x, y, r * 2.8);
    g.addColorStop(0, 'rgba(255, 255, 240, 1)');
    g.addColorStop(0.45, 'rgba(255, 180, 45, 0.75)');
    g.addColorStop(1, 'rgba(255, 80, 0, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r * 2.8, 0, Math.PI * 2);
    ctx.fill();
  };

  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    drawGlowingDot(Math.cos(a) * starR, Math.sin(a) * starR, 4.2);
  }
  for (let i = 0; i < 6; i++) {
    const a = -Math.PI / 2 + (i / 6) * Math.PI * 2;
    drawGlowingDot(Math.cos(a) * hexR, Math.sin(a) * hexR, 3.2);
  }

  // Inner delicate concentric compass circles
  ctx.strokeStyle = 'rgba(255, 240, 200, 0.85)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(0, 0, 74, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(255, 170, 35, 0.65)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.arc(0, 0, 56, 0, Math.PI * 2);
  ctx.stroke();

  // 12 radial spokes between inner rings
  ctx.strokeStyle = 'rgba(255, 232, 175, 0.55)';
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    ctx.moveTo(Math.cos(a) * 56, Math.sin(a) * 56);
    ctx.lineTo(Math.cos(a) * 74, Math.sin(a) * 74);
  }
  ctx.stroke();

  return finalizeTexture(canvas);
}

/**
 * Layer 3 (Inner Core Flare, 256x256): Intense white-gold radial flare
 * with subtle 4-ray star glint where the braided plasma tether anchors.
 */
function buildCoreFlareTexture(): THREE.CanvasTexture {
  const size = 256;
  const cx = size * 0.5;
  const cy = size * 0.5;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.clearRect(0, 0, size, size);

  const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, 124);
  grad.addColorStop(0, 'rgba(255, 255, 248, 1)');
  grad.addColorStop(0.12, 'rgba(255, 244, 198, 0.92)');
  grad.addColorStop(0.28, 'rgba(255, 179, 44, 0.52)');
  grad.addColorStop(0.58, 'rgba(255, 78, 0, 0.16)');
  grad.addColorStop(1, 'rgba(255, 45, 0, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  // Subtle horizontal & vertical anamorphic star rays
  ctx.save();
  ctx.translate(cx, cy);
  for (let r = 0; r < 2; r++) {
    ctx.save();
    ctx.rotate(r * (Math.PI / 2));
    const ray = ctx.createLinearGradient(-118, 0, 118, 0);
    ray.addColorStop(0, 'rgba(255, 153, 0, 0)');
    ray.addColorStop(0.42, 'rgba(255, 225, 145, 0.35)');
    ray.addColorStop(0.5, 'rgba(255, 255, 240, 0.85)');
    ray.addColorStop(0.58, 'rgba(255, 225, 145, 0.35)');
    ray.addColorStop(1, 'rgba(255, 153, 0, 0)');
    ctx.fillStyle = ray;
    ctx.fillRect(-118, -2.5, 236, 5);
    ctx.restore();
  }
  ctx.restore();

  return finalizeTexture(canvas);
}

/**
 * Tapered hot spark streak texture (head bright white-hot, trailing tapered amber).
 */
function buildSparkStreakTexture(): THREE.CanvasTexture {
  const w = 128;
  const h = 32;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  ctx.clearRect(0, 0, w, h);

  // Along X: 0 = tail, 1 = leading bright tip
  const horiz = ctx.createLinearGradient(0, 0, w, 0);
  horiz.addColorStop(0, 'rgba(255, 80, 0, 0)');
  horiz.addColorStop(0.42, 'rgba(255, 165, 35, 0.55)');
  horiz.addColorStop(0.82, 'rgba(255, 248, 214, 0.98)');
  horiz.addColorStop(1, 'rgba(255, 255, 255, 0)');

  ctx.fillStyle = horiz;
  ctx.beginPath();
  ctx.ellipse(w * 0.56, h * 0.5, w * 0.44, h * 0.34, 0, 0, Math.PI * 2);
  ctx.fill();

  // Sharp white-hot inner filament
  const core = ctx.createLinearGradient(w * 0.25, 0, w * 0.95, 0);
  core.addColorStop(0, 'rgba(255, 220, 120, 0)');
  core.addColorStop(0.75, 'rgba(255, 255, 240, 1)');
  core.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = core;
  ctx.beginPath();
  ctx.ellipse(w * 0.65, h * 0.5, w * 0.3, h * 0.14, 0, 0, Math.PI * 2);
  ctx.fill();

  return finalizeTexture(canvas);
}

/**
 * Expanding golden shockwave rune ring texture (256x256).
 */
function buildShockwaveTexture(): THREE.CanvasTexture {
  const size = 256;
  const cx = size * 0.5;
  const cy = size * 0.5;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.clearRect(0, 0, size, size);
  ctx.translate(cx, cy);

  const ringGlow = ctx.createRadialGradient(0, 0, 74, 0, 0, 122);
  ringGlow.addColorStop(0, 'rgba(255, 110, 0, 0)');
  ringGlow.addColorStop(0.55, 'rgba(255, 185, 50, 0.55)');
  ringGlow.addColorStop(0.7, 'rgba(255, 250, 220, 0.95)');
  ringGlow.addColorStop(0.84, 'rgba(255, 95, 0, 0.35)');
  ringGlow.addColorStop(1, 'rgba(255, 50, 0, 0)');
  ctx.fillStyle = ringGlow;
  ctx.beginPath();
  ctx.arc(0, 0, 122, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = 'rgba(255, 250, 220, 0.9)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(0, 0, 108, 0, Math.PI * 2);
  ctx.stroke();

  // 16 subtle radial ticks
  ctx.strokeStyle = 'rgba(255, 225, 140, 0.78)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    ctx.moveTo(Math.cos(a) * 96, Math.sin(a) * 96);
    ctx.lineTo(Math.cos(a) * 116, Math.sin(a) * 116);
  }
  ctx.stroke();

  return finalizeTexture(canvas);
}

export function createEldritchTextures(): EldritchTextureSet {
  const mandalaOuter = buildOuterRingTexture();
  const mandalaMiddle = buildMiddleGeometryTexture();
  const mandalaCoreFlare = buildCoreFlareTexture();
  const sparkStreak = buildSparkStreakTexture();
  const shockwaveRing = buildShockwaveTexture();

  return {
    mandalaOuter,
    mandalaMiddle,
    mandalaCoreFlare,
    sparkStreak,
    shockwaveRing,
    dispose: () => {
      mandalaOuter.dispose();
      mandalaMiddle.dispose();
      mandalaCoreFlare.dispose();
      sparkStreak.dispose();
      shockwaveRing.dispose();
    },
  };
}
