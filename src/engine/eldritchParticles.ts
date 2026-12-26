import type { Point2D, VirtualString } from '../types/instrument';

const MAX_PARTICLES = 300;
const MAX_SHOCKWAVES = 24;

const enum ParticleKind {
  Spark = 0,
  Ember = 1,
}

interface PooledParticle {
  active: boolean;
  kind: ParticleKind;
  x: number;
  y: number;
  prevX: number;
  prevY: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  drag: number;
  gravity: number;
  color: string;
}

interface PooledShockwave {
  active: boolean;
  x: number;
  y: number;
  elapsed: number;
  duration: number;
  maxRadius: number;
  rotation: number;
  rotSpeed: number;
  color: string;
  velocity: number;
}

/**
 * Lightweight, zero-GC object-pooled Eldritch particle & shockwave system.
 * Strictly capped at 300 active particles to guarantee locked 60 FPS.
 */
export class EldritchParticleSystem {
  private readonly particles: PooledParticle[];
  private readonly shockwaves: PooledShockwave[];
  private nextParticleCursor = 0;
  private nextShockwaveCursor = 0;
  private activeCount = 0;

  // Ambient emission accumulators (seconds)
  private ambientStringAccum = 0;
  private ambientResizeAccum = 0;

  constructor() {
    this.particles = new Array<PooledParticle>(MAX_PARTICLES);
    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.particles[i] = {
        active: false,
        kind: ParticleKind.Spark,
        x: 0,
        y: 0,
        prevX: 0,
        prevY: 0,
        vx: 0,
        vy: 0,
        life: 0,
        maxLife: 0.4,
        size: 1.5,
        drag: 0.94,
        gravity: 280,
        color: '#FF9900',
      };
    }

    this.shockwaves = new Array<PooledShockwave>(MAX_SHOCKWAVES);
    for (let i = 0; i < MAX_SHOCKWAVES; i++) {
      this.shockwaves[i] = {
        active: false,
        x: 0,
        y: 0,
        elapsed: 0,
        duration: 0.3,
        maxRadius: 56,
        rotation: 0,
        rotSpeed: 4,
        color: '#FF9900',
        velocity: 0.7,
      };
    }
  }

  public get activeParticleCount(): number {
    return this.activeCount;
  }

  public clear(): void {
    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.particles[i].active = false;
    }
    for (let i = 0; i < MAX_SHOCKWAVES; i++) {
      this.shockwaves[i].active = false;
    }
    this.activeCount = 0;
    this.ambientStringAccum = 0;
    this.ambientResizeAccum = 0;
  }

  private acquireParticle(): PooledParticle {
    // Scan from cursor for an inactive slot; otherwise recycle oldest slot at cursor
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const idx = (this.nextParticleCursor + i) % MAX_PARTICLES;
      const p = this.particles[idx];
      if (!p.active) {
        this.nextParticleCursor = (idx + 1) % MAX_PARTICLES;
        this.activeCount++;
        return p;
      }
    }
    const recycled = this.particles[this.nextParticleCursor];
    this.nextParticleCursor = (this.nextParticleCursor + 1) % MAX_PARTICLES;
    return recycled;
  }

  private acquireShockwave(): PooledShockwave {
    for (let i = 0; i < MAX_SHOCKWAVES; i++) {
      const idx = (this.nextShockwaveCursor + i) % MAX_SHOCKWAVES;
      const sw = this.shockwaves[idx];
      if (!sw.active) {
        this.nextShockwaveCursor = (idx + 1) % MAX_SHOCKWAVES;
        return sw;
      }
    }
    const recycled = this.shockwaves[this.nextShockwaveCursor];
    this.nextShockwaveCursor = (this.nextShockwaveCursor + 1) % MAX_SHOCKWAVES;
    return recycled;
  }

  /**
   * Spawns 18-30 velocity-driven sparks spraying along the finger's crossing
   * vector, plus a fast-expanding (~300ms) golden rune shockwave ring.
   */
  public spawnPluckBurst(
    origin: Point2D,
    dirX: number,
    dirY: number,
    velocity: number,
    midColor: string
  ): void {
    const clampedVel = Math.max(0.25, Math.min(1, velocity));
    const count = Math.round(18 + clampedVel * 12); // 18..30 sparks
    const baseAngle = Math.atan2(dirY, dirX);

    for (let i = 0; i < count; i++) {
      const p = this.acquireParticle();
      // 75% spray forward along finger swipe; 25% wild rebound sparks
      const isBackSplash = i % 4 === 3;
      const spread = isBackSplash
        ? (Math.random() - 0.5) * 2.2
        : (Math.random() - 0.5) * 1.15;
      const angle = baseAngle + spread + (isBackSplash ? Math.PI : 0);

      const speed =
        (isBackSplash ? 70 : 140) +
        Math.random() * (260 + clampedVel * 320);

      const r = Math.random();
      const color =
        r < 0.35 ? '#FFF7D6' : r < 0.78 ? midColor : '#FF3D00';

      p.active = true;
      p.kind = ParticleKind.Spark;
      p.x = origin.x + (Math.random() - 0.5) * 4;
      p.y = origin.y + (Math.random() - 0.5) * 4;
      p.prevX = p.x;
      p.prevY = p.y;
      p.vx = Math.cos(angle) * speed;
      p.vy = Math.sin(angle) * speed;
      p.life = 0;
      p.maxLife = 0.24 + Math.random() * 0.36;
      p.size = 1.2 + Math.random() * 1.5;
      p.drag = 0.91 + Math.random() * 0.04;
      p.gravity = 240 + Math.random() * 160;
      p.color = color;
    }

    // Fast-expanding golden rune shockwave (~300ms)
    const sw = this.acquireShockwave();
    sw.active = true;
    sw.x = origin.x;
    sw.y = origin.y;
    sw.elapsed = 0;
    sw.duration = 0.3 + clampedVel * 0.08;
    sw.maxRadius = 46 + clampedVel * 34;
    sw.rotation = Math.random() * Math.PI * 2;
    sw.rotSpeed = (Math.random() < 0.5 ? -1 : 1) * (3.5 + clampedVel * 2.5);
    sw.color = midColor;
    sw.velocity = clampedVel;
  }

  /**
   * Emits inward-spiraling embers pulled toward the fists while gathering strings.
   */
  public emitVortexEmbers(
    center: Point2D,
    strings: VirtualString[],
    dtSeconds: number
  ): void {
    this.ambientResizeAccum += dtSeconds;
    const interval = 0.018;
    let emitted = 0;

    while (this.ambientResizeAccum >= interval && emitted < 3) {
      this.ambientResizeAccum -= interval;
      emitted++;

      const p = this.acquireParticle();
      let sx: number;
      let sy: number;
      if (strings.length > 0) {
        const s = strings[(Math.random() * strings.length) | 0];
        const t = Math.random();
        sx = s.p1.x + (s.p2.x - s.p1.x) * t;
        sy = s.p1.y + (s.p2.y - s.p1.y) * t;
      } else {
        const a = Math.random() * Math.PI * 2;
        const r = 60 + Math.random() * 80;
        sx = center.x + Math.cos(a) * r;
        sy = center.y + Math.sin(a) * r;
      }

      const dx = center.x - sx;
      const dy = center.y - sy;
      const dist = Math.max(Math.hypot(dx, dy), 1);
      const nx = dx / dist;
      const ny = dy / dist;
      // Add subtle tangential swirl as sparks spiral into the fist singularity
      const swirl = 130;
      const pullSpeed = 240 + Math.min(340, dist * 1.4);

      p.active = true;
      p.kind = ParticleKind.Spark;
      p.x = sx;
      p.y = sy;
      p.prevX = sx;
      p.prevY = sy;
      p.vx = nx * pullSpeed - ny * swirl;
      p.vy = ny * pullSpeed + nx * swirl;
      p.life = 0;
      p.maxLife = 0.22 + Math.random() * 0.22;
      p.size = 1.1 + Math.random() * 1.3;
      p.drag = 0.94;
      p.gravity = 0;
      p.color = Math.random() < 0.45 ? '#FFF7D6' : '#FF9900';
    }
  }

  /**
   * Dramatic radial vanish explosion when both fists release gathered strings.
   */
  public spawnVanishBurst(center: Point2D, stringCount: number): void {
    const intensity = Math.max(0.55, Math.min(1, 0.45 + stringCount * 0.08));
    const count = Math.min(90, Math.round(48 + stringCount * 6));

    for (let i = 0; i < count; i++) {
      const p = this.acquireParticle();
      const angle = (i / count) * Math.PI * 2 + (Math.random() - 0.5) * 0.22;
      const speed = 130 + Math.random() * (420 * intensity);
      const r = Math.random();

      p.active = true;
      p.kind = ParticleKind.Spark;
      p.x = center.x + Math.cos(angle) * 6;
      p.y = center.y + Math.sin(angle) * 6;
      p.prevX = center.x;
      p.prevY = center.y;
      p.vx = Math.cos(angle) * speed;
      p.vy = Math.sin(angle) * speed;
      p.life = 0;
      p.maxLife = 0.34 + Math.random() * 0.46;
      p.size = 1.3 + Math.random() * 1.8;
      p.drag = 0.92 + Math.random() * 0.03;
      p.gravity = 120 + Math.random() * 140;
      p.color = r < 0.38 ? '#FFF7D6' : r < 0.78 ? '#FF9900' : '#FF3D00';
    }

    // Double counter-rotating golden rune shockwave rings
    for (let w = 0; w < 2; w++) {
      const sw = this.acquireShockwave();
      sw.active = true;
      sw.x = center.x;
      sw.y = center.y;
      sw.elapsed = 0;
      sw.duration = w === 0 ? 0.38 : 0.54;
      sw.maxRadius = w === 0 ? 110 + stringCount * 12 : 165 + stringCount * 16;
      sw.rotation = w * (Math.PI / 4);
      sw.rotSpeed = w === 0 ? 5.2 : -3.4;
      sw.color = w === 0 ? '#FFF7D6' : '#FF9900';
      sw.velocity = 1.0;
    }
  }

  /**
   * Emits subtle fiery embers when resizing or creating an Eldritch anchor point.
   */
  public emitEndpointEmbers(
    point: Point2D,
    color: string,
    dtSeconds: number
  ): void {
    this.ambientResizeAccum += dtSeconds;
    const interval = 0.032; // ~31 embers/sec while actively pinching an endpoint
    let emitted = 0;
    while (this.ambientResizeAccum >= interval && emitted < 2) {
      this.ambientResizeAccum -= interval;
      emitted++;

      const p = this.acquireParticle();
      const angle = Math.random() * Math.PI * 2;
      const speed = 35 + Math.random() * 95;

      p.active = true;
      p.kind = ParticleKind.Ember;
      p.x = point.x + Math.cos(angle) * (8 + Math.random() * 10);
      p.y = point.y + Math.sin(angle) * (8 + Math.random() * 10);
      p.prevX = p.x;
      p.prevY = p.y;
      p.vx = Math.cos(angle) * speed;
      p.vy = Math.sin(angle) * speed - 25;
      p.life = 0;
      p.maxLife = 0.32 + Math.random() * 0.38;
      p.size = 1.0 + Math.random() * 1.1;
      p.drag = 0.94;
      p.gravity = -35; // embers drift slightly upward like heat
      p.color = Math.random() < 0.4 ? '#FFF7D6' : color;
    }
  }

  /**
   * Slowly sheds tiny drifting embers along active strings so they feel alive.
   */
  public emitAmbientStringEmbers(
    strings: VirtualString[],
    dtSeconds: number
  ): void {
    if (strings.length === 0) return;
    this.ambientStringAccum += dtSeconds * Math.min(strings.length, 6);
    const interval = 0.09; // gentle continuous shimmer

    if (this.ambientStringAccum >= interval) {
      this.ambientStringAccum -= interval;
      // Pick one string, preferring vibrating strings for visual energy
      const s = strings[(Math.random() * strings.length) | 0];
      const t = 0.12 + Math.random() * 0.76;
      const x = s.p1.x + (s.p2.x - s.p1.x) * t;
      const y = s.p1.y + (s.p2.y - s.p1.y) * t;

      const p = this.acquireParticle();
      const energyBoost = s.pluck.active ? 1.8 : 1.0;
      const angle = Math.random() * Math.PI * 2;
      const speed = (12 + Math.random() * 34) * energyBoost;

      p.active = true;
      p.kind = ParticleKind.Ember;
      p.x = x;
      p.y = y;
      p.prevX = x;
      p.prevY = y;
      p.vx = Math.cos(angle) * speed;
      p.vy = Math.sin(angle) * speed - 18;
      p.life = 0;
      p.maxLife = 0.4 + Math.random() * 0.45;
      p.size = 0.9 + Math.random() * 0.9;
      p.drag = 0.96;
      p.gravity = -22;
      p.color = Math.random() < 0.3 ? '#FFF7D6' : s.color.accent;
    }
  }

  public update(dtSeconds: number): void {
    const dt = Math.min(dtSeconds, 0.05);
    // Frame-rate independent drag exponent (calibrated at 60 FPS)
    const dragStep = dt * 60;
    let alive = 0;

    for (let i = 0; i < MAX_PARTICLES; i++) {
      const p = this.particles[i];
      if (!p.active) continue;

      p.life += dt;
      if (p.life >= p.maxLife) {
        p.active = false;
        continue;
      }

      p.prevX = p.x;
      p.prevY = p.y;

      const dragFactor = Math.pow(p.drag, dragStep);
      p.vx *= dragFactor;
      p.vy = p.vy * dragFactor + p.gravity * dt;

      p.x += p.vx * dt;
      p.y += p.vy * dt;
      alive++;
    }
    this.activeCount = alive;

    for (let i = 0; i < MAX_SHOCKWAVES; i++) {
      const sw = this.shockwaves[i];
      if (!sw.active) continue;
      sw.elapsed += dt;
      sw.rotation += sw.rotSpeed * dt;
      if (sw.elapsed >= sw.duration) {
        sw.active = false;
      }
    }
  }

  /**
   * Renders all active shockwaves and velocity-streak sparks with additive glow.
   * Zero per-particle shadowBlur to stay locked at 60 FPS.
   */
  public render(ctx: CanvasRenderingContext2D): void {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'round';

    // 1. Expanding golden rune shockwaves (~300ms)
    for (let i = 0; i < MAX_SHOCKWAVES; i++) {
      const sw = this.shockwaves[i];
      if (!sw.active) continue;

      const progress = sw.elapsed / sw.duration;
      const eased = 1 - Math.pow(1 - progress, 3);
      const radius = 8 + sw.maxRadius * eased;
      const alpha = (1 - progress) * (0.55 + sw.velocity * 0.35);

      ctx.save();
      ctx.translate(sw.x, sw.y);
      ctx.rotate(sw.rotation);
      ctx.globalAlpha = alpha;

      // Outer expanding amber ring
      ctx.beginPath();
      ctx.arc(0, 0, radius, 0, Math.PI * 2);
      ctx.strokeStyle = sw.color;
      ctx.lineWidth = Math.max(0.8, 2.6 * (1 - progress * 0.7));
      ctx.stroke();

      // Inner white-hot hairline ring
      ctx.beginPath();
      ctx.arc(0, 0, radius * 0.78, 0, Math.PI * 2);
      ctx.strokeStyle = '#FFF7D6';
      ctx.lineWidth = 1;
      ctx.globalAlpha = alpha * 0.6;
      ctx.stroke();

      // Rotating rune square inside the shockwave
      const sq = radius * 0.56;
      ctx.beginPath();
      ctx.moveTo(sq, 0);
      ctx.lineTo(0, sq);
      ctx.lineTo(-sq, 0);
      ctx.lineTo(0, -sq);
      ctx.closePath();
      ctx.strokeStyle = sw.color;
      ctx.lineWidth = 1.1;
      ctx.globalAlpha = alpha * 0.5;
      ctx.stroke();

      // 8 tiny radial rune ticks
      ctx.beginPath();
      const innerTick = radius * 0.92;
      const outerTick = radius * 1.09;
      for (let t = 0; t < 8; t++) {
        const a = (t * Math.PI) / 4;
        const ca = Math.cos(a);
        const sa = Math.sin(a);
        ctx.moveTo(ca * innerTick, sa * innerTick);
        ctx.lineTo(ca * outerTick, sa * outerTick);
      }
      ctx.lineWidth = 1.15;
      ctx.globalAlpha = alpha * 0.65;
      ctx.stroke();

      ctx.restore();
    }

    // 2. Pooled velocity-streak sparks & drifting embers
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const p = this.particles[i];
      if (!p.active) continue;

      const t = p.life / p.maxLife;
      const alpha = (1 - t) * (1 - t);
      if (alpha <= 0.015) continue;

      ctx.globalAlpha = alpha;
      ctx.strokeStyle = p.color;
      ctx.lineWidth = p.size * (1 - t * 0.45);

      if (p.kind === ParticleKind.Spark) {
        // Stretch streak subtly along velocity for crisp fiery whip-sparks
        const tailX = p.x - (p.x - p.prevX) * 2.1;
        const tailY = p.y - (p.y - p.prevY) * 2.1;
        ctx.beginPath();
        ctx.moveTo(tailX, tailY);
        ctx.lineTo(p.x, p.y);
        ctx.stroke();
      } else {
        // Drifting ember dot/short streak
        ctx.beginPath();
        ctx.moveTo(p.prevX, p.prevY);
        ctx.lineTo(p.x + 0.5, p.y + 0.5);
        ctx.stroke();
      }
    }

    ctx.restore();
  }
}
