import { useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Hand,
  HelpCircle,
  Loader2,
  Music2,
  Trash2,
  Undo2,
} from 'lucide-react';
import {
  MAX_STRINGS,
  MAX_SUSTAIN,
  MIN_SUSTAIN,
  type BaseNoteOption,
  type InstrumentSettings,
  type TrackingStatus,
} from '../types/instrument';
import type { CanvasTelemetry } from './PlayITCanvas';

interface ControlHUDProps {
  settings: InstrumentSettings;
  status: TrackingStatus;
  statusMessage?: string;
  telemetry: CanvasTelemetry;
  onChangeSettings: (next: Partial<InstrumentSettings>) => void;
  onUndo: () => void;
  onClearAll: () => void;
}

const BASE_NOTE_OPTIONS: BaseNoteOption[] = ['C3', 'G3', 'C4'];

export function ControlHUD({
  settings,
  status,
  statusMessage,
  telemetry,
  onChangeSettings,
  onUndo,
  onClearAll,
}: ControlHUDProps) {
  const [legendOpen, setLegendOpen] = useState(true);

  const sustainPercent = Math.round(
    ((settings.sustain - MIN_SUSTAIN) / (MAX_SUSTAIN - MIN_SUSTAIN)) * 100
  );

  const renderStatusPill = () => {
    if (status === 'loading') {
      return (
        <span className="inline-flex items-center gap-1.5 text-amber-300">
          <Loader2 className="h-3.5 w-3.5 animate-spin text-amber-400" />
          <span>{statusMessage || 'Loading tracker...'}</span>
        </span>
      );
    }

    if (status === 'error') {
      return (
        <span className="inline-flex items-center gap-1.5 text-rose-400">
          <span className="h-2 w-2 rounded-full bg-rose-500" />
          <span>{statusMessage || 'Tracking error'}</span>
        </span>
      );
    }

    const active = telemetry.handCount > 0;
    return (
      <span className="inline-flex items-center gap-1.5">
        <span
          className={`h-2 w-2 rounded-full transition-all ${
            active
              ? 'bg-[#FFF7D6] shadow-[0_0_10px_rgba(255,153,0,0.95)]'
              : 'bg-amber-900/80 ring-1 ring-amber-500/30'
          }`}
        />
        <Hand
          className={`h-3.5 w-3.5 ${
            active ? 'text-amber-300' : 'text-amber-200/45'
          }`}
        />
        <span className={active ? 'text-[#FFF7D6]' : 'text-amber-100/55'}>
          {telemetry.handCount === 0
            ? 'No hands'
            : telemetry.handCount === 1
              ? '1 hand'
              : '2 hands'}
        </span>
        {telemetry.delegate && (
          <span className="rounded border border-amber-500/25 bg-amber-500/10 px-1.5 py-0.5 text-[10px] font-semibold tracking-wider text-amber-300">
            {telemetry.delegate}
          </span>
        )}
      </span>
    );
  };

  return (
    <div className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between p-4 sm:p-5">
      {/* Top Edge Floating HUD */}
      <div className="flex items-start justify-between gap-3">
        {/* Brand + Live Status */}
        <div className="pointer-events-auto flex flex-wrap items-center gap-2.5 rounded-2xl border border-amber-500/30 bg-[#120904]/75 px-3.5 py-2 shadow-[0_12px_40px_rgba(0,0,0,0.6),0_0_24px_rgba(255,110,0,0.08)] backdrop-blur-xl">
          <div className="flex items-center gap-2 border-r border-amber-500/25 pr-2.5">
            <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-gradient-to-br from-[#FFF7D6] via-[#FF9900] to-[#FF3D00] text-[#1a0900] shadow-[0_0_16px_rgba(255,153,0,0.65)]">
              <Music2 className="h-3.5 w-3.5 stroke-[2.5]" />
            </span>
            <span className="font-display text-sm font-semibold tracking-wide text-[#FFF7D6]">
              Incantum
            </span>
          </div>

          <div className="text-xs font-medium">{renderStatusPill()}</div>

          <div className="h-3.5 w-px bg-amber-500/25" />

          <div className="font-mono-num text-xs text-amber-100/75">
            <span className="font-semibold text-[#FFF7D6]">{telemetry.stringCount}</span>
            <span className="text-amber-300/45">/{MAX_STRINGS} strings</span>
          </div>

          {telemetry.gestureMode !== 'IDLE' && (
            <>
              <div className="h-3.5 w-px bg-amber-500/25" />
              <span className="rounded-full border border-amber-400/40 bg-amber-500/20 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-widest text-[#FFF7D6] shadow-[0_0_12px_rgba(255,153,0,0.35)]">
                {telemetry.gestureMode === 'CREATING'
                  ? 'Conjuring'
                  : telemetry.gestureMode === 'GATHERING'
                    ? 'Absorbing'
                    : 'Tuning'}
              </span>
            </>
          )}

          {telemetry.lastPluckedNote && telemetry.gestureMode === 'IDLE' && (
            <>
              <div className="hidden h-3.5 w-px bg-amber-500/25 sm:block" />
              <span className="hidden font-mono-num text-[11px] font-medium uppercase tracking-wide text-amber-300 sm:inline">
                ♪ {telemetry.lastPluckedNote}
              </span>
            </>
          )}
        </div>

        {/* Collapsible 3-Line Gesture Legend */}
        <div className="pointer-events-auto flex flex-col items-end gap-2">
          <button
            type="button"
            onClick={() => setLegendOpen((v) => !v)}
            className="flex items-center gap-1.5 rounded-xl border border-amber-500/30 bg-[#120904]/75 px-3 py-2 text-xs font-medium text-[#FFF7D6] shadow-xl backdrop-blur-xl transition hover:border-amber-400/50 hover:bg-[#1f0f05]/85"
          >
            <HelpCircle className="h-3.5 w-3.5 text-amber-400" />
            <span>Gestures</span>
            {legendOpen ? (
              <ChevronUp className="h-3.5 w-3.5 text-amber-300/70" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5 text-amber-300/70" />
            )}
          </button>

          {legendOpen && (
            <div className="w-64 rounded-2xl border border-amber-500/30 bg-[#120904]/80 p-3 text-[11.5px] leading-relaxed text-amber-100/80 shadow-[0_16px_48px_rgba(0,0,0,0.65)] backdrop-blur-xl">
              <div className="flex items-start gap-2">
                <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#FFF7D6] shadow-[0_0_8px_#FF9900]" />
                <p>
                  <span className="font-semibold text-[#FFF7D6]">Pinch both hands</span> &amp; release to conjure a string.
                </p>
              </div>
              <div className="mt-1.5 flex items-start gap-2">
                <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#FF9900] shadow-[0_0_8px_#FF9900]" />
                <p>
                  <span className="font-semibold text-[#FFF7D6]">Pinch a mandala</span> (within 40px) to resize &amp; tune.
                </p>
              </div>
              <div className="mt-1.5 flex items-start gap-2">
                <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#FF3D00] shadow-[0_0_8px_#FF3D00]" />
                <p>
                  <span className="font-semibold text-[#FFF7D6]">Swipe open index</span> across a tether to pluck.
                </p>
              </div>
              <div className="mt-1.5 flex items-start gap-2">
                <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-amber-300 shadow-[0_0_8px_#FFD266]" />
                <p>
                  <span className="font-semibold text-[#FFF7D6]">Close both fists</span> to pull strings in; open to vanish.
                </p>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Bottom Edge Floating Control Dock */}
      <div className="flex justify-center">
        <div className="pointer-events-auto flex flex-wrap items-center justify-center gap-3 rounded-2xl border border-amber-500/30 bg-[#120904]/78 px-4 py-2.5 shadow-[0_16px_48px_rgba(0,0,0,0.7),0_0_28px_rgba(255,110,0,0.1)] backdrop-blur-xl">
          {/* Mode Toggle: Semitone Snap vs Fretless */}
          <div className="flex items-center rounded-xl border border-amber-500/25 bg-black/35 p-0.5">
            <button
              type="button"
              onClick={() => onChangeSettings({ pitchMode: 'quantized' })}
              className={`rounded-[10px] px-2.5 py-1.5 text-xs font-semibold transition ${
                settings.pitchMode === 'quantized'
                  ? 'bg-gradient-to-r from-[#FF9900] to-[#FFB833] text-[#1a0900] shadow-[0_0_14px_rgba(255,153,0,0.5)]'
                  : 'text-amber-100/65 hover:text-[#FFF7D6]'
              }`}
            >
              Semitone Snap
            </button>
            <button
              type="button"
              onClick={() => onChangeSettings({ pitchMode: 'fretless' })}
              className={`rounded-[10px] px-2.5 py-1.5 text-xs font-semibold transition ${
                settings.pitchMode === 'fretless'
                  ? 'bg-gradient-to-r from-[#FF9900] to-[#FFB833] text-[#1a0900] shadow-[0_0_14px_rgba(255,153,0,0.5)]'
                  : 'text-amber-100/65 hover:text-[#FFF7D6]'
              }`}
            >
              Fretless
            </button>
          </div>

          <div className="hidden h-6 w-px bg-amber-500/25 sm:block" />

          {/* Root / Base Note Selector */}
          <div className="flex items-center gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-amber-300/65">
              Root
            </span>
            <div className="flex items-center rounded-xl border border-amber-500/25 bg-black/35 p-0.5">
              {BASE_NOTE_OPTIONS.map((note) => (
                <button
                  key={note}
                  type="button"
                  onClick={() => onChangeSettings({ baseNote: note })}
                  className={`font-mono-num rounded-[10px] px-2.5 py-1 text-xs font-semibold transition ${
                    settings.baseNote === note
                      ? 'bg-amber-500/25 text-[#FFF7D6] ring-1 ring-amber-400/60 shadow-[0_0_12px_rgba(255,153,0,0.3)]'
                      : 'text-amber-100/55 hover:text-[#FFF7D6]'
                  }`}
                >
                  {note}
                </button>
              ))}
            </div>
          </div>

          <div className="hidden h-6 w-px bg-amber-500/25 sm:block" />

          {/* Sustain Slider */}
          <div className="flex items-center gap-2.5">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-amber-300/65">
              Sustain
            </span>
            <input
              type="range"
              min={MIN_SUSTAIN}
              max={MAX_SUSTAIN}
              step={0.0005}
              value={settings.sustain}
              onChange={(e) =>
                onChangeSettings({ sustain: parseFloat(e.target.value) })
              }
              aria-label="Sustain"
              className="playit-slider w-24 sm:w-28"
            />
            <span className="font-mono-num w-8 text-right text-[11px] text-[#FFF7D6]">
              {sustainPercent}%
            </span>
          </div>

          <div className="hidden h-6 w-px bg-amber-500/25 sm:block" />

          {/* Undo & Clear Actions */}
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={onUndo}
              disabled={telemetry.stringCount === 0}
              title="Undo Last String (Z)"
              className="inline-flex items-center gap-1.5 rounded-xl border border-amber-500/25 bg-amber-500/[0.08] px-3 py-1.5 text-xs font-medium text-[#FFF7D6] transition hover:border-amber-400/50 hover:bg-amber-500/20 disabled:cursor-not-allowed disabled:opacity-35"
            >
              <Undo2 className="h-3.5 w-3.5 text-amber-300" />
              <span className="hidden md:inline">Undo Last String</span>
              <span className="md:hidden">Undo</span>
            </button>

            <button
              type="button"
              onClick={onClearAll}
              disabled={telemetry.stringCount === 0}
              title="Clear All Strings (C)"
              className="inline-flex items-center gap-1.5 rounded-xl border border-orange-600/35 bg-orange-950/50 px-3 py-1.5 text-xs font-medium text-orange-200 transition hover:border-orange-400/60 hover:bg-orange-900/60 disabled:cursor-not-allowed disabled:opacity-35"
            >
              <Trash2 className="h-3.5 w-3.5 text-orange-400" />
              <span>Clear All</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
