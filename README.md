# Incantum — Arcane String Instrument

Incantum is a real-time, webcam-based virtual musical string instrument built with **Vite, React, TypeScript, Tailwind CSS, MediaPipe HandLandmarker, and Web Audio (`AudioWorklet`)**.

Create persistent glowing strings in mid-air with both hands, tune them by dragging their endpoints, and pluck them with your index finger to hear realistic polyphonic Karplus-Strong plucked-string synthesis — with zero external audio samples.

## Gestures

- **Create & Lock String:** Pinch with **both hands simultaneously** to stretch a preview string, then release both pinches to lock it in place (up to 8 persistent strings).
- **Resize / Tune String:** Pinch with **one hand** within `40px` of any locked string endpoint to smoothly adjust its length, note, and frequency in real time.
- **Pluck String:** Swipe an open **index fingertip** across any locked string. Pluck speed controls gain and brightness with a `120ms` per-string cooldown.

## Tech Stack

- **UI & Build:** Vite + React 19 + TypeScript + Tailwind CSS v4
- **Hand Tracking:** `@mediapipe/tasks-vision` (`HandLandmarker`, `numHands: 2`, GPU delegate with CPU fallback)
- **Rendering:** Full-viewport DPR-scaled HTML5 `<canvas>` synced at 60 FPS over a horizontally mirrored `<video>` feed (`scaleX(-1)`) with exact `object-cover` landmark alignment
- **Audio Synthesis:** Custom polyphonic Karplus-Strong `AudioWorkletProcessor` (`/worklets/karplus-strong-processor.js`) routed through a master `DynamicsCompressorNode` limiter

## Development

```bash
npm install
npm run dev
npm run build
```

## Keyboard Shortcuts

- `Z` — Undo last string
- `C` — Clear all strings
