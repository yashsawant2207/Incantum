import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
} from 'react';
import type { PlayITAudioEngine } from '../audio/audioEngine';
import { EldritchWebGLRenderer } from '../engine/eldritchWebGL';
import { PlayITGestureController } from '../engine/gestureController';
import { stepStringPhysics } from '../engine/stringPhysics';
import {
  MAX_STRINGS,
  type GestureMode,
  type InstrumentSettings,
  type PluckRipple,
  type TrackingStatus,
  type VirtualString,
} from '../types/instrument';
import { PlayITHandTracker } from '../vision/handTracker';

export interface PlayITCanvasHandle {
  undoLast: () => void;
  clearAll: () => void;
}

export interface CanvasTelemetry {
  handCount: number;
  stringCount: number;
  gestureMode: GestureMode;
  delegate: 'GPU' | 'CPU' | null;
  lastPluckedNote: string | null;
}

interface PlayITCanvasProps {
  started: boolean;
  stream: MediaStream | null;
  audioEngine: PlayITAudioEngine;
  settings: InstrumentSettings;
  onStatusChange: (status: TrackingStatus, message?: string) => void;
  onTelemetry: (telemetry: CanvasTelemetry) => void;
}

function positionLeftLabel(
  el: HTMLDivElement,
  p1x: number,
  p1y: number,
  p2x: number,
  p2y: number
): void {
  const leftX = p1x <= p2x ? p1x : p2x;
  const leftY = p1x <= p2x ? p1y : p2y;
  const rightX = p1x <= p2x ? p2x : p1x;
  const rightY = p1x <= p2x ? p2y : p1y;

  const dx = rightX - leftX;
  const dy = rightY - leftY;
  const len = Math.max(Math.hypot(dx, dy), 1);

  // Sit cleanly just past the left mandala rim (never dead-center over face)
  const along = Math.min(len * 0.42, Math.max(78, len * 0.22));
  const ux = dx / len;
  const uy = dy / len;
  const px = leftX + ux * along;
  const py = leftY + uy * along - 26;

  el.style.transform = `translate3d(${px.toFixed(1)}px, ${py.toFixed(1)}px, 0) translate(-50%, -50%)`;
}

export const PlayITCanvas = forwardRef<PlayITCanvasHandle, PlayITCanvasProps>(
  function PlayITCanvas(
    { started, stream, audioEngine, settings, onStatusChange, onTelemetry },
    ref
  ) {
    const videoRef = useRef<HTMLVideoElement | null>(null);
    const webglCanvasRef = useRef<HTMLCanvasElement | null>(null);
    const lightSpillRef = useRef<HTMLDivElement | null>(null);
    const labelRefs = useRef<(HTMLDivElement | null)[]>([]);
    const previewLabelRef = useRef<HTMLDivElement | null>(null);
    const vanishHintRef = useRef<HTMLDivElement | null>(null);

    const settingsRef = useRef<InstrumentSettings>(settings);
    const controllerRef = useRef<PlayITGestureController | null>(null);
    const trackerRef = useRef<PlayITHandTracker | null>(null);
    const rendererRef = useRef<EldritchWebGLRenderer | null>(null);
    const ripplesRef = useRef<PluckRipple[]>([]);

    const lastTelemetryRef = useRef<CanvasTelemetry>({
      handCount: 0,
      stringCount: 0,
      gestureMode: 'IDLE',
      delegate: null,
      lastPluckedNote: null,
    });

    useEffect(() => {
      settingsRef.current = settings;
      controllerRef.current?.updateSettings(settings);
      audioEngine.setSustain(settings.sustain);
    }, [settings, audioEngine]);

    useImperativeHandle(ref, () => ({
      undoLast: () => {
        const controller = controllerRef.current;
        if (!controller) return;
        const strings = controller.undoLast();
        const prev = lastTelemetryRef.current;
        const next: CanvasTelemetry = {
          ...prev,
          stringCount: strings.length,
          gestureMode: 'IDLE',
        };
        lastTelemetryRef.current = next;
        onTelemetry(next);
      },
      clearAll: () => {
        const controller = controllerRef.current;
        if (!controller) return;
        controller.clearAll();
        ripplesRef.current = [];
        rendererRef.current?.clearEffects();
        audioEngine.stopAll();
        const prev = lastTelemetryRef.current;
        const next: CanvasTelemetry = {
          ...prev,
          stringCount: 0,
          gestureMode: 'IDLE',
          lastPluckedNote: null,
        };
        lastTelemetryRef.current = next;
        onTelemetry(next);
      },
    }));

    useEffect(() => {
      const video = videoRef.current;
      if (!video) return;

      if (stream) {
        video.srcObject = stream;
        void video.play().catch(() => {
          // Handled via user gesture start
        });
      } else {
        video.srcObject = null;
      }
    }, [stream]);

    useEffect(() => {
      if (!started) return;

      const canvas = webglCanvasRef.current;
      if (!canvas) return;

      let cancelled = false;
      let rafId = 0;

      const controller = new PlayITGestureController(settingsRef.current);
      const tracker = new PlayITHandTracker();
      const glRenderer = new EldritchWebGLRenderer(
        canvas,
        window.innerWidth,
        window.innerHeight
      );

      controllerRef.current = controller;
      trackerRef.current = tracker;
      rendererRef.current = glRenderer;
      ripplesRef.current = [];

      let viewW = window.innerWidth;
      let viewH = window.innerHeight;

      const handleResize = () => {
        const rect = canvas.parentElement?.getBoundingClientRect();
        viewW = Math.max(1, rect ? rect.width : window.innerWidth);
        viewH = Math.max(1, rect ? rect.height : window.innerHeight);
        glRenderer.resize(viewW, viewH);
      };

      handleResize();
      window.addEventListener('resize', handleResize);

      onStatusChange('loading', 'Loading hand tracking model...');
      void tracker
        .init()
        .then(() => {
          if (cancelled) return;
          onStatusChange('ready');
        })
        .catch((err: unknown) => {
          if (cancelled) return;
          const msg =
            err instanceof Error
              ? err.message
              : 'Failed to initialize hand tracking.';
          onStatusChange('error', msg);
        });

      let lastFrameMs = performance.now();
      let lastSpillUpdateMs = 0;

      const formatLabel = (s: VirtualString) => {
        const cents =
          settingsRef.current.pitchMode === 'fretless' && s.cents !== 0
            ? ` ${s.cents > 0 ? '+' : ''}${s.cents}¢`
            : '';
        return `${s.noteName} · ${s.swara}${cents} · ${Math.round(s.freq)} Hz`;
      };

      const loop = (nowMs: number) => {
        if (cancelled) return;

        const dtSeconds = Math.max(
          0.001,
          Math.min(0.05, (nowMs - lastFrameMs) / 1000)
        );
        lastFrameMs = nowMs;

        const video = videoRef.current;
        if (video) {
          const rawHands = tracker.isReady ? tracker.detect(video, nowMs) : [];

          const result = controller.update(
            rawHands,
            viewW,
            viewH,
            video.videoWidth,
            video.videoHeight,
            nowMs,
            dtSeconds
          );

          // Double-fist release vanish burst
          let newestPluckedNote = lastTelemetryRef.current.lastPluckedNote;
          if (result.vanishEvent) {
            glRenderer.spawnVanishBurst(
              result.vanishEvent.center,
              result.vanishEvent.count
            );
            audioEngine.stopAll();
            newestPluckedNote = null;
          }

          // Karplus-Strong plucks + directional GPU spark explosions
          for (let i = 0; i < result.pluckEvents.length; i++) {
            const ev = result.pluckEvents[i];
            audioEngine.pluck(ev.freq, ev.velocity, ev.t);
            glRenderer.spawnPluckBurst(ev);
            const pluckedStr = result.strings.find((s) => s.id === ev.stringId);
            if (pluckedStr) {
              newestPluckedNote = `${pluckedStr.noteName} · ${pluckedStr.swara} · ${Math.round(pluckedStr.freq)} Hz`;
            }
          }

          stepStringPhysics(result.strings, ripplesRef.current, dtSeconds);

          // Render HDR Three.js Eldritch Magic frame (UnrealBloomPass + OutputPass)
          glRenderer.renderFrame(
            result.strings,
            result.previewString,
            result.hoveredEndpoints,
            result.activeResize,
            result.gatherState,
            result.hands,
            nowMs,
            dtSeconds
          );

          // Update warm screen-space light spill behind the strings (throttled ~20Hz)
          const spillEl = lightSpillRef.current;
          if (spillEl && nowMs - lastSpillUpdateMs > 48) {
            lastSpillUpdateMs = nowMs;
            if (result.gatherState) {
              const cx = ((result.gatherState.center.x / viewW) * 100).toFixed(1);
              const cy = ((result.gatherState.center.y / viewH) * 100).toFixed(1);
              spillEl.style.background = `radial-gradient(circle at ${cx}% ${cy}%, rgba(255, 160, 28, 0.95), rgba(255, 65, 0, 0.42) 32%, transparent 66%)`;
              spillEl.style.opacity = '0.26';
            } else if (result.strings.length > 0) {
              const grads: string[] = [];
              const maxShow = Math.min(3, result.strings.length);
              for (let i = 0; i < maxShow; i++) {
                const s = result.strings[i];
                const mx = (((s.p1.x + s.p2.x) * 0.5) / viewW) * 100;
                const my = (((s.p1.y + s.p2.y) * 0.5) / viewH) * 100;
                grads.push(
                  `radial-gradient(ellipse 46% 24% at ${mx.toFixed(1)}% ${my.toFixed(1)}%, rgba(255, 153, 0, 0.72), rgba(255, 61, 0, 0.18) 55%, transparent 80%)`
                );
              }
              spillEl.style.background = grads.join(', ');
              spillEl.style.opacity = '0.13';
            } else {
              spillEl.style.background = 'none';
              spillEl.style.opacity = '0';
            }
          }

          // Update crisp glassmorphic HTML note labels positioned near the LEFT mandala
          for (let i = 0; i < MAX_STRINGS; i++) {
            const el = labelRefs.current[i];
            if (!el) continue;
            if (i >= result.strings.length || result.gatherState) {
              el.style.opacity = '0';
              continue;
            }
            const s = result.strings[i];
            const isTuning =
              result.activeResize?.stringId === s.id;
            el.style.opacity = '1';
            el.textContent = isTuning
              ? `${formatLabel(s)} · TUNING`
              : formatLabel(s);
            positionLeftLabel(el, s.p1.x, s.p1.y, s.p2.x, s.p2.y);
          }

          const previewEl = previewLabelRef.current;
          if (previewEl) {
            if (result.previewString) {
              const p = result.previewString;
              previewEl.style.opacity = '1';
              previewEl.textContent = p.valid
                ? `${p.noteName} · ${p.swara} · ${Math.round(p.freq)} Hz`
                : 'Too short';
              positionLeftLabel(previewEl, p.p1.x, p.p1.y, p.p2.x, p.p2.y);
            } else {
              previewEl.style.opacity = '0';
            }
          }

          const vanishEl = vanishHintRef.current;
          if (vanishEl) {
            if (result.gatherState) {
              vanishEl.style.opacity = '1';
              const g = result.gatherState;
              vanishEl.style.transform = `translate3d(${g.center.x.toFixed(1)}px, ${(g.center.y + 108).toFixed(1)}px, 0) translate(-50%, -50%)`;
            } else {
              vanishEl.style.opacity = '0';
            }
          }

          // Push diffed React telemetry only when values actually change
          const prev = lastTelemetryRef.current;
          if (
            prev.handCount !== result.hands.length ||
            prev.stringCount !== result.strings.length ||
            prev.gestureMode !== result.mode ||
            prev.delegate !== tracker.delegate ||
            prev.lastPluckedNote !== newestPluckedNote
          ) {
            const next: CanvasTelemetry = {
              handCount: result.hands.length,
              stringCount: result.strings.length,
              gestureMode: result.mode,
              delegate: tracker.delegate,
              lastPluckedNote: newestPluckedNote,
            };
            lastTelemetryRef.current = next;
            onTelemetry(next);
          }
        }

        rafId = window.requestAnimationFrame(loop);
      };

      rafId = window.requestAnimationFrame(loop);

      return () => {
        cancelled = true;
        window.cancelAnimationFrame(rafId);
        window.removeEventListener('resize', handleResize);
        tracker.dispose();
        glRenderer.dispose();
        trackerRef.current = null;
        controllerRef.current = null;
        rendererRef.current = null;
      };
    }, [started, audioEngine, onStatusChange, onTelemetry]);

    return (
      <div className="relative h-full w-full overflow-hidden bg-[#090604]">
        {/* Horizontally mirrored webcam feed */}
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted
          className="pointer-events-none absolute inset-0 h-full w-full object-cover"
          style={{ transform: 'scaleX(-1)' }}
        />

        {/* Subtle warm obsidian vignette so Eldritch energy reads richly over bright rooms */}
        {started && (
          <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_46%,rgba(12,6,2,0.06),rgba(8,4,2,0.44)_78%)]" />
        )}

        {/* Warm golden-amber screen-space light spill casting onto face & room */}
        <div
          ref={lightSpillRef}
          className="pointer-events-none absolute inset-0 transition-opacity duration-300"
          style={{ mixBlendMode: 'screen', opacity: 0 }}
        />

        {/* Warm dark arcane backdrop before webcam starts */}
        {!started && (
          <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_42%,rgba(255,153,0,0.16),rgba(255,61,0,0.06)_38%,rgba(9,6,4,0.96)_72%)]" />
        )}

        {/* Three.js HDR WebGL overlay (screen-blended so UnrealBloomPass blooms over live video with zero black box) */}
        <canvas
          ref={webglCanvasRef}
          className="pointer-events-none absolute inset-0 h-full w-full"
          style={{ mixBlendMode: 'screen' }}
        />

        {/* Subtle dark-glass floating note labels anchored near each string's LEFT mandala */}
        <div className="pointer-events-none absolute inset-0 overflow-hidden">
          {Array.from({ length: MAX_STRINGS }).map((_, idx) => (
            <div
              key={idx}
              ref={(el) => {
                labelRefs.current[idx] = el;
              }}
              style={{ opacity: 0, willChange: 'transform, opacity' }}
              className="font-mono-num absolute left-0 top-0 rounded-full border border-amber-400/20 bg-black/40 px-2.5 py-0.5 text-[10px] font-medium tracking-wide text-amber-100/90 whitespace-nowrap shadow-md backdrop-blur-sm transition-opacity duration-150"
            />
          ))}

          <div
            ref={previewLabelRef}
            style={{ opacity: 0, willChange: 'transform, opacity' }}
            className="font-mono-num absolute left-0 top-0 rounded-full border border-amber-400/35 bg-black/50 px-2.5 py-0.5 text-[10px] font-semibold tracking-wide text-[#FFF7D6] whitespace-nowrap backdrop-blur-sm transition-opacity duration-100"
          />

          <div
            ref={vanishHintRef}
            style={{ opacity: 0, willChange: 'transform, opacity' }}
            className="font-display absolute left-0 top-0 rounded-full border border-amber-400/35 bg-black/50 px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.18em] text-[#FFF7D6] shadow-[0_0_20px_rgba(255,153,0,0.4)] backdrop-blur-sm transition-opacity duration-150"
          >
            Open fists to vanish
          </div>
        </div>
      </div>
    );
  }
);
