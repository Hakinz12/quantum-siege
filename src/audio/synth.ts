// All sounds are made on the spot with the Web Audio API: no files to load. Browsers only allow
// audio after a tap or key press, so `unlock` is called from the first input.
import type { SimEvent } from "../siege/types";

let ctx: AudioContext | undefined;
let muted = false;
let lastKill = 0;
let lastShoot = 0;

const KEY = "qds.muted";

export function loadMuted(): boolean {
  try {
    muted = localStorage.getItem(KEY) === "1";
  } catch {
    muted = false;
  }
  return muted;
}

export function setMuted(value: boolean): void {
  muted = value;
  try {
    localStorage.setItem(KEY, value ? "1" : "0");
  } catch {
    // storage unavailable: the choice lasts for this visit only
  }
}

export function isMuted(): boolean {
  return muted;
}

/** The shared audio context, once `unlock` has created it. The music uses the same one. */
export function audioContext(): AudioContext | undefined {
  return ctx;
}

export function unlock(): void {
  try {
    if (!ctx) {
      const Ctor =
        window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return;
      ctx = new Ctor();
    }
    if (ctx.state === "suspended") void ctx.resume();
  } catch {
    ctx = undefined;
  }
}

function tone(freq: number, dur: number, type: OscillatorType, vol: number, slideTo?: number, delay = 0): void {
  if (!ctx || muted) return;
  const t0 = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (slideTo !== undefined) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t0 + dur);
  gain.gain.setValueAtTime(0.0001, t0);
  gain.gain.exponentialRampToValueAtTime(vol, t0 + 0.008);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(gain).connect(ctx.destination);
  osc.start(t0);
  osc.stop(t0 + dur + 0.02);
}

function noise(dur: number, vol: number, cutoff: number, delay = 0): void {
  if (!ctx || muted) return;
  const t0 = ctx.currentTime + delay;
  const buf = ctx.createBuffer(1, Math.max(1, Math.floor(ctx.sampleRate * dur)), ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length);
  const src = ctx.createBufferSource();
  src.buffer = buf;
  const filter = ctx.createBiquadFilter();
  filter.type = "lowpass";
  filter.frequency.value = cutoff;
  const gain = ctx.createGain();
  gain.gain.value = vol;
  src.connect(filter).connect(gain).connect(ctx.destination);
  src.start(t0);
}

export function playEvents(events: readonly SimEvent[]): void {
  if (!ctx || muted) return;
  const now = performance.now();
  for (const e of events) {
    switch (e.type) {
      case "shoot":
        if (now - lastShoot > 70) {
          tone(620, 0.06, "square", 0.025, 380);
          lastShoot = now;
        }
        break;
      case "kill":
        if (now - lastKill > 35) {
          tone(e.kind === "brute" ? 120 : e.kind === "shor" ? 300 : 220, 0.12, "triangle", 0.07, 60);
          lastKill = now;
        }
        break;
      case "pickup":
        tone(880 + Math.random() * 120, 0.05, "sine", 0.03);
        break;
      case "hit":
        if (e.layer === "hp") {
          tone(110, 0.3, "sawtooth", 0.13, 45);
          noise(0.2, 0.1, 900);
        } else {
          tone(e.layer === "pqc" ? 520 : 400, 0.18, "square", 0.07, 180);
        }
        break;
      case "shield-back":
        tone(e.layer === "pqc" ? 660 : 500, 0.12, "sine", 0.06, 880);
        break;
      case "levelup":
        [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.16, "triangle", 0.07, undefined, i * 0.06));
        break;
      case "upgrade":
        tone(700, 0.1, "square", 0.05, 1200);
        break;
      case "warning":
        [0, 0.25, 0.5].forEach((d) => tone(330, 0.15, "square", 0.06, undefined, d));
        break;
      case "qday":
        noise(1.1, 0.35, 1400);
        tone(70, 1.1, "sawtooth", 0.2, 28);
        tone(900, 0.6, "square", 0.05, 120);
        break;
      case "blast":
        noise(0.55, 0.28, 2200);
        tone(150, 0.5, "sawtooth", 0.16, 38);
        tone(520, 0.3, "square", 0.05, 160);
        break;
      case "blast-ready":
        tone(740, 0.12, "sine", 0.06);
        tone(988, 0.18, "sine", 0.06, undefined, 0.1);
        break;
      case "death":
        tone(300, 0.9, "sawtooth", 0.14, 40);
        noise(0.6, 0.12, 700);
        break;
      default:
        break;
    }
  }
}
