import { useCallback, useEffect, useRef, useState } from 'react';
import { PlayITAudioEngine } from './audio/audioEngine';
import { ControlHUD } from './components/ControlHUD';
import {
  PlayITCanvas,
  type CanvasTelemetry,
  type PlayITCanvasHandle,
} from './components/PlayITCanvas';
import { StartScreen } from './components/StartScreen';
import {
  DEFAULT_SUSTAIN,
  type InstrumentSettings,
  type TrackingStatus,
} from './types/instrument';

export function App() {
  const audioEngineRef = useRef<PlayITAudioEngine | null>(null);
  if (!audioEngineRef.current) {
    audioEngineRef.current = new PlayITAudioEngine();
  }

  const canvasRef = useRef<PlayITCanvasHandle | null>(null);

  const [started, setStarted] = useState(false);
  const [starting, setStarting] = useState(false);
  const [startError, setStartError] = useState<string | null>(null);
  const [stream, setStream] = useState<MediaStream | null>(null);

  const [status, setStatus] = useState<TrackingStatus>('idle');
  const [statusMessage, setStatusMessage] = useState<string | undefined>();

  const [settings, setSettings] = useState<InstrumentSettings>({
    pitchMode: 'quantized',
    baseNote: 'C4',
    sustain: DEFAULT_SUSTAIN,
  });

  const [telemetry, setTelemetry] = useState<CanvasTelemetry>({
    handCount: 0,
    stringCount: 0,
    gestureMode: 'IDLE',
    delegate: null,
    lastPluckedNote: null,
  });

  const handleChangeSettings = useCallback(
    (next: Partial<InstrumentSettings>) => {
      setSettings((prev) => ({ ...prev, ...next }));
    },
    []
  );

  const handleStatusChange = useCallback(
    (nextStatus: TrackingStatus, message?: string) => {
      setStatus(nextStatus);
      setStatusMessage(message);
    },
    []
  );

  const handleTelemetry = useCallback((next: CanvasTelemetry) => {
    setTelemetry(next);
  }, []);

  const handleUndo = useCallback(() => {
    canvasRef.current?.undoLast();
  }, []);

  const handleClearAll = useCallback(() => {
    canvasRef.current?.clearAll();
  }, []);

  const handleStart = useCallback(async () => {
    if (starting || started) return;
    setStarting(true);
    setStartError(null);

    try {
      await audioEngineRef.current!.init();

      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        throw new Error('Camera access (getUserMedia) is not supported in this browser.');
      }

      const mediaStream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: 'user',
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
        audio: false,
      });

      setStream(mediaStream);
      setStarted(true);
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Could not start camera or audio engine.';
      setStartError(msg);
    } finally {
      setStarting(false);
    }
  }, [starting, started]);

  useEffect(() => {
    return () => {
      audioEngineRef.current?.dispose();
    };
  }, []);

  useEffect(() => {
    return () => {
      stream?.getTracks().forEach((track) => track.stop());
    };
  }, [stream]);

  useEffect(() => {
    if (!started) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement) return;
      if (e.key === 'z' || e.key === 'Z') {
        handleUndo();
      } else if (e.key === 'c' || e.key === 'C') {
        handleClearAll();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [started, handleUndo, handleClearAll]);

  return (
    <main className="relative h-screen w-screen overflow-hidden bg-[#090604] text-[#FFF7D6]">
      <PlayITCanvas
        ref={canvasRef}
        started={started}
        stream={stream}
        audioEngine={audioEngineRef.current}
        settings={settings}
        onStatusChange={handleStatusChange}
        onTelemetry={handleTelemetry}
      />

      {started ? (
        <ControlHUD
          settings={settings}
          status={status}
          statusMessage={statusMessage}
          telemetry={telemetry}
          onChangeSettings={handleChangeSettings}
          onUndo={handleUndo}
          onClearAll={handleClearAll}
        />
      ) : (
        <StartScreen
          starting={starting}
          startError={startError}
          onStart={() => void handleStart()}
        />
      )}
    </main>
  );
}

export default App;
