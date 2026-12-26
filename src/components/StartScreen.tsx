import { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  Camera,
  Loader2,
  Volume2,
  X,
} from 'lucide-react';

interface StartScreenProps {
  starting: boolean;
  startError: string | null;
  onStart: () => void;
}

interface Ember {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  alpha: number;
  phase: number;
  color: string;
}

/**
 * Delicate 4-point star diamond glyph flanking the eyebrow label.
 */
function StarGlyph() {
  return (
    <svg
      width="12"
      height="12"
      viewBox="0 0 16 16"
      fill="none"
      aria-hidden="true"
      className="shrink-0 opacity-80"
    >
      <path
        d="M8 1.5L9.5 6.5L14.5 8L9.5 9.5L8 14.5L6.5 9.5L1.5 8L6.5 6.5L8 1.5Z"
        stroke="#DFC18A"
        strokeWidth="1.0"
        fill="rgba(255, 224, 155, 0.25)"
      />
    </svg>
  );
}

/**
 * Ornate arcane pill side flourish matching the reference CTA button caps.
 */
function ButtonFlourish({ side }: { side: 'left' | 'right' }) {
  return (
    <svg
      width="14"
      height="26"
      viewBox="0 0 14 26"
      fill="none"
      aria-hidden="true"
      className={`pointer-events-none absolute top-1/2 -translate-y-1/2 ${
        side === 'left' ? '-left-[6px]' : '-right-[6px] -scale-x-100'
      }`}
    >
      <path
        d="M12 2C7.5 3 4.5 7 3.8 10.5L1 13L3.8 15.5C4.5 19 7.5 23 12 24"
        stroke="#F1C978"
        strokeWidth="1.1"
        strokeLinecap="round"
        strokeOpacity="0.9"
      />
      <circle cx="3.2" cy="13" r="1.4" fill="#FFF2D6" />
    </svg>
  );
}

/**
 * Subtle floating ambient amber sparks layered softly over the backdrop image.
 */
function AmbientEmbers() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let width = window.innerWidth;
    let height = window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.max(1, Math.floor(width * dpr));
      canvas.height = Math.max(1, Math.floor(height * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener('resize', resize);

    const embers: Ember[] = Array.from({ length: 42 }, () => ({
      x: Math.random() * width,
      y: Math.random() * height,
      vx: (Math.random() - 0.5) * 14,
      vy: -(8 + Math.random() * 20),
      size: 0.9 + Math.random() * 1.7,
      alpha: 0.18 + Math.random() * 0.52,
      phase: Math.random() * Math.PI * 2,
      color: Math.random() < 0.4 ? '#FFE4A3' : '#FF8A2B',
    }));

    let last = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const t = now * 0.001;

      ctx.clearRect(0, 0, width, height);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.lineCap = 'round';

      for (let i = 0; i < embers.length; i++) {
        const e = embers[i];
        e.x += (e.vx + Math.sin(t * 0.8 + e.phase) * 7) * dt;
        e.y += e.vy * dt;

        if (e.y < -16) {
          e.y = height + 16;
          e.x = Math.random() * width;
        }
        if (e.x < -16) e.x = width + 16;
        if (e.x > width + 16) e.x = -16;

        const twinkle = 0.55 + 0.45 * Math.sin(t * 3.8 + e.phase);
        ctx.globalAlpha = e.alpha * twinkle;
        ctx.strokeStyle = e.color;
        ctx.lineWidth = e.size;
        ctx.beginPath();
        ctx.moveTo(e.x, e.y);
        ctx.lineTo(e.x - e.vx * 0.07, e.y - e.vy * 0.09);
        ctx.stroke();
      }

      ctx.restore();
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 h-full w-full"
    />
  );
}

/**
 * Full-bleed atmospheric Incantum landing page matching the open-center
 * sacred-mandala reference composition.
 */
export function StartScreen({
  starting,
  startError,
  onStart,
}: StartScreenProps) {
  const [guideOpen, setGuideOpen] = useState(false);

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center overflow-hidden bg-[#0A0305]">
      {/* Exact reference sacred-mandala backdrop image */}
      <img
        src="/images/landing-backdrop.jpg"
        alt=""
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 h-full w-full object-cover object-center select-none"
      />

      {/* Ultra-subtle breathing central warmth over the mandala */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(circle at 50% 50%, rgba(16, 4, 6, 0.34) 0%, rgba(12, 3, 5, 0.14) 36%, rgba(8, 2, 4, 0.42) 100%)',
        }}
      />

      {/* Sparse live drifting ember specks */}
      <AmbientEmbers />

      {/* Open-Center Floating Typography & CTA (Zero Heavy Box) */}
      <div className="relative z-10 flex w-full max-w-2xl flex-col items-center px-6 text-center">
        {/* Eyebrow with 4-point star diamonds */}
        <div className="mb-2.5 flex items-center gap-3 text-[10.5px] font-medium uppercase tracking-[0.26em] text-[#E6D0AC]/85 sm:text-xs">
          <StarGlyph />
          <span>Arcane String Instrument</span>
          <StarGlyph />
        </div>

        {/* Monumental Metallic Gold Cinzel Title */}
        <h1
          className="font-arcane select-none text-[clamp(3.25rem,8.4vw,6.2rem)] font-bold leading-none tracking-[0.12em] text-transparent bg-clip-text"
          style={{
            backgroundImage:
              'linear-gradient(180deg, #FFF7E0 0%, #F4CE81 48%, #C4873B 100%)',
            filter:
              'drop-shadow(0 0 28px rgba(255, 165, 55, 0.38)) drop-shadow(0 4px 18px rgba(0, 0, 0, 0.85))',
          }}
        >
          INCANTUM
        </h1>

        {/* Refined Tagline */}
        <p
          className="mt-3 text-base font-medium tracking-[0.015em] text-[#F1E2CA]/95 sm:text-[1.18rem]"
          style={{
            textShadow: '0 2px 14px rgba(0, 0, 0, 0.9)',
          }}
        >
          Where ancient arcana meets modern synthesis.
        </p>

        {/* Quiet 2-line Subtitle */}
        <p
          className="mt-2.5 max-w-md text-xs leading-relaxed text-[#D8C1A2]/80 sm:text-[13.5px]"
          style={{
            textShadow: '0 2px 12px rgba(0, 0, 0, 0.95)',
          }}
        >
          A real-time webcam instrument for conjuring, tuning,
          <br className="hidden sm:inline" /> and plucking fiery Eldritch strings in mid-air.
        </p>

        {startError && (
          <div className="mt-5 rounded-full border border-rose-500/40 bg-[#2a080d]/85 px-4 py-2 text-xs text-rose-200 backdrop-blur-md">
            {startError}
          </div>
        )}

        {/* Ornate Double-Border Pill CTA */}
        <div className="relative mt-8 inline-flex">
          <ButtonFlourish side="left" />
          <ButtonFlourish side="right" />
          <button
            type="button"
            onClick={onStart}
            disabled={starting}
            className="group relative inline-flex cursor-pointer items-center justify-center gap-2.5 rounded-full border border-[#E7BA68]/85 bg-gradient-to-b from-[#3A1E0C]/85 via-[#2A1408]/90 to-[#1C0C05]/95 px-10 py-3 text-xs font-semibold uppercase tracking-[0.16em] text-[#FFF1CF] shadow-[0_0_24px_rgba(255,140,30,0.28),inset_0_0_16px_rgba(255,175,65,0.22)] ring-1 ring-[#FFF3CE]/30 ring-inset backdrop-blur-sm transition duration-200 hover:border-[#FFE099] hover:from-[#532B10]/90 hover:to-[#2B1307]/95 hover:shadow-[0_0_34px_rgba(255,155,40,0.52),inset_0_0_22px_rgba(255,190,85,0.34)] active:scale-[0.99] disabled:cursor-wait disabled:opacity-75 sm:px-11 sm:py-3.5 sm:text-[13px]"
          >
            {starting ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin text-[#F4CE81]" />
                <span>Opening Sanctum...</span>
              </>
            ) : (
              <span>Start Incantum</span>
            )}
          </button>
        </div>

        {/* Quiet Secondary Link */}
        <button
          type="button"
          onClick={() => setGuideOpen(true)}
          className="mt-4 inline-flex cursor-pointer items-center gap-1.5 text-xs font-medium tracking-wide text-[#DCC4A0]/78 transition hover:text-[#FFF2D6]"
          style={{ textShadow: '0 2px 10px rgba(0, 0, 0, 0.9)' }}
        >
          <span>Explore Gestures</span>
          <ArrowRight className="h-3.5 w-3.5 transition-transform duration-150 group-hover:translate-x-0.5" />
        </button>
      </div>

      {/* Whisper-quiet bottom metadata */}
      <div className="pointer-events-none absolute bottom-5 left-0 right-0 flex items-center justify-center gap-5 text-[11px] tracking-wide text-[#C9B08F]/50">
        <span className="inline-flex items-center gap-1.5">
          <Camera className="h-3 w-3 text-[#C89B54]/60" />
          Webcam processed locally
        </span>
        <span className="inline-flex items-center gap-1.5">
          <Volume2 className="h-3 w-3 text-[#C89B54]/60" />
          Web Audio synthesis
        </span>
      </div>

      {/* Optional Gesture Guide Modal (keeps landing page pristine until clicked) */}
      {guideOpen && (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center bg-black/65 p-5 backdrop-blur-md"
          onClick={() => setGuideOpen(false)}
        >
          <div
            className="relative w-full max-w-md rounded-2xl border border-[#C89B54]/45 bg-[#160A0D]/95 p-6 text-left shadow-[0_24px_80px_rgba(0,0,0,0.85),inset_0_0_28px_rgba(160,24,24,0.2)]"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setGuideOpen(false)}
              aria-label="Close gesture guide"
              className="absolute right-4 top-4 cursor-pointer rounded-full p-1 text-[#C9B08F]/70 transition hover:bg-white/10 hover:text-[#FFF2D6]"
            >
              <X className="h-4 w-4" />
            </button>

            <h2 className="font-arcane text-lg font-semibold tracking-[0.08em] text-[#FFF2D6]">
              Arcane Gestures
            </h2>
            <p className="mt-1 text-xs text-[#C9B08F]/75">
              Perform these motions in front of your webcam once inside.
            </p>

            <div className="mt-4 space-y-2.5">
              <div className="rounded-xl border border-[#C89B54]/20 bg-[#220B0F]/70 p-3">
                <div className="flex items-center gap-2">
                  <span className="h-1.5 w-5 rounded-full bg-[#FFB830] shadow-[0_0_8px_#FFB830]" />
                  <span className="text-[11px] font-bold uppercase tracking-[0.12em] text-[#FFF2D6]">
                    Conjure String
                  </span>
                </div>
                <p className="mt-1 text-xs text-[#D8C3B0]/85">
                  Pinch with both hands simultaneously to stretch a tether, then release to lock it (up to 8 strings).
                </p>
              </div>

              <div className="rounded-xl border border-[#C89B54]/20 bg-[#220B0F]/70 p-3">
                <div className="flex items-center gap-2">
                  <span className="h-1.5 w-5 rounded-full bg-[#FF7A00] shadow-[0_0_8px_#FF7A00]" />
                  <span className="text-[11px] font-bold uppercase tracking-[0.12em] text-[#FFF2D6]">
                    Tune Pitch
                  </span>
                </div>
                <p className="mt-1 text-xs text-[#D8C3B0]/85">
                  Pinch a single hand near any mandala endpoint to resize the string and tune its note in real time.
                </p>
              </div>

              <div className="rounded-xl border border-[#C89B54]/20 bg-[#220B0F]/70 p-3">
                <div className="flex items-center gap-2">
                  <span className="h-1.5 w-5 rounded-full bg-[#E6392E] shadow-[0_0_8px_#E6392E]" />
                  <span className="text-[11px] font-bold uppercase tracking-[0.12em] text-[#FFF2D6]">
                    Pluck
                  </span>
                </div>
                <p className="mt-1 text-xs text-[#D8C3B0]/85">
                  Swipe an open index fingertip across any locked string. Speed controls volume and brightness.
                </p>
              </div>

              <div className="rounded-xl border border-[#C89B54]/20 bg-[#220B0F]/70 p-3">
                <div className="flex items-center gap-2">
                  <span className="h-1.5 w-5 rounded-full bg-[#FFF2D6] shadow-[0_0_8px_#FFB830]" />
                  <span className="text-[11px] font-bold uppercase tracking-[0.12em] text-[#FFF2D6]">
                    Gather &amp; Vanish
                  </span>
                </div>
                <p className="mt-1 text-xs text-[#D8C3B0]/85">
                  Close both fists together to pull every string into your hands; open them to vanish all strings.
                </p>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
