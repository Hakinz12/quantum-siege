// Background music, made on the spot with the Web Audio API like the sound effects: no audio files, so there is
// nothing to load and nothing to license. It is cosmetic. It only reads how far the run has got and never changes
// anything. The tempo and the number of layers grow as Q-Day gets closer, and after Q-Day the harmony turns darker.
import { audioContext, isMuted } from "./synth";

interface Chord {
  /** Low note, played by the bass. */
  bass: number;
  /** Three notes in the middle register, used by the pad and the arpeggio. */
  tones: readonly [number, number, number];
}

/** Four bars that repeat. Am, F, C, G: open and a little restless. */
const BEFORE: readonly Chord[] = [
  { bass: 110, tones: [220, 261.63, 329.63] },
  { bass: 87.31, tones: [174.61, 220, 261.63] },
  { bass: 130.81, tones: [261.63, 329.63, 392] },
  { bass: 98, tones: [196, 246.94, 293.66] },
];

/** After Q-Day: Am, Dm, F, E. The last chord has a major third, which pulls back to the start and keeps the tension. */
const AFTER: readonly Chord[] = [
  { bass: 110, tones: [220, 261.63, 329.63] },
  { bass: 146.83, tones: [220, 293.66, 349.23] },
  { bass: 87.31, tones: [174.61, 220, 261.63] },
  { bass: 82.41, tones: [207.65, 246.94, 329.63] },
];

export interface MusicPlan {
  bpm: number;
  chords: readonly Chord[];
  /** Fast notes on top of the chords. */
  arp: boolean;
  /** Arpeggio notes per beat: 2 before Q-Day, 4 after it. */
  arpRate: 2 | 4;
  kick: boolean;
  hat: boolean;
}

/** What the music should be doing for a given point in the run. `tension` runs from 0 (start) to 1 (Q-Day). */
export function musicPlan(tension: number, dark: boolean): MusicPlan {
  const t = Math.min(1, Math.max(0, Number.isFinite(tension) ? tension : 0));
  if (dark) return { bpm: 138, chords: AFTER, arp: true, arpRate: 4, kick: true, hat: true };
  return {
    bpm: Math.round(92 + 30 * t),
    chords: BEFORE,
    arp: t >= 0.2,
    arpRate: 2,
    kick: t >= 0.45,
    hat: t >= 0.65,
  };
}

const LEVEL = 0.8;
const LOOKAHEAD = 0.25;
const TICK_MS = 80;
const STEPS_PER_BAR = 16;

let master: GainNode | undefined;
let noiseBuf: AudioBuffer | undefined;
let timer: ReturnType<typeof setInterval> | undefined;
let plan: MusicPlan = musicPlan(0, false);
let wantOn = false;
let lastTarget = -1;
let nextTime = 0;
let step = 0;
let wasScheduling = false;

function voice(
  ctx: AudioContext,
  dest: AudioNode,
  freq: number,
  t0: number,
  dur: number,
  type: OscillatorType,
  vol: number,
  attack = 0.01,
  cutoff?: number,
): void {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  gain.gain.setValueAtTime(0.0001, t0);
  gain.gain.linearRampToValueAtTime(vol, t0 + attack);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  if (cutoff !== undefined) {
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = cutoff;
    osc.connect(filter).connect(gain);
  } else {
    osc.connect(gain);
  }
  gain.connect(dest);
  osc.start(t0);
  osc.stop(t0 + dur + 0.05);
}

function kick(ctx: AudioContext, dest: AudioNode, t0: number): void {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = "sine";
  osc.frequency.setValueAtTime(130, t0);
  osc.frequency.exponentialRampToValueAtTime(42, t0 + 0.14);
  gain.gain.setValueAtTime(0.0001, t0);
  gain.gain.linearRampToValueAtTime(0.11, t0 + 0.005);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.2);
  osc.connect(gain).connect(dest);
  osc.start(t0);
  osc.stop(t0 + 0.25);
}

function hat(ctx: AudioContext, dest: AudioNode, t0: number): void {
  if (!noiseBuf) {
    noiseBuf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.05), ctx.sampleRate);
    const data = noiseBuf.getChannelData(0);
    // A fixed pseudo-random sequence: the hat sounds the same every bar.
    let seed = 12345;
    for (let i = 0; i < data.length; i++) {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      data[i] = ((seed / 0xffffffff) * 2 - 1) * (1 - i / data.length);
    }
  }
  const src = ctx.createBufferSource();
  src.buffer = noiseBuf;
  const filter = ctx.createBiquadFilter();
  filter.type = "highpass";
  filter.frequency.value = 7000;
  const gain = ctx.createGain();
  gain.gain.value = 0.02;
  src.connect(filter).connect(gain).connect(dest);
  src.start(t0);
}

function scheduleStep(ctx: AudioContext, dest: AudioNode, t0: number, n: number): void {
  const bar = Math.floor(n / STEPS_PER_BAR);
  const s = n % STEPS_PER_BAR;
  const chord = plan.chords[bar % plan.chords.length]!;
  const stepLen = 60 / plan.bpm / 4;
  const barLen = stepLen * STEPS_PER_BAR;

  if (s === 0) {
    for (const f of chord.tones) {
      voice(ctx, dest, f, t0, barLen * 0.98, "sine", 0.018, 0.35);
      voice(ctx, dest, f * 1.004, t0, barLen * 0.98, "sine", 0.014, 0.35);
    }
  }

  const bassSteps = plan.kick ? [0, 6, 8, 14] : [0, 8];
  if (bassSteps.includes(s)) {
    voice(ctx, dest, chord.bass, t0, stepLen * (s % 8 === 0 ? 5 : 2.5), "sawtooth", 0.06, 0.01, 420);
  }

  if (plan.arp) {
    const every = plan.arpRate === 4 ? 1 : 2;
    if (s % every === 0) {
      const k = (s / every) % 8;
      const pattern = [0, 1, 2, 1, 0, 2, 1, 2];
      const tone = chord.tones[pattern[k]! % 3]!;
      const octave = plan.arpRate === 4 && k % 4 === 3 ? 4 : 2;
      voice(ctx, dest, tone * octave, t0, stepLen * 1.6, "triangle", plan.arpRate === 4 ? 0.026 : 0.022, 0.006);
    }
  }

  if (plan.kick && s % 4 === 0) kick(ctx, dest, t0);
  if (plan.hat && s % 4 === 2) hat(ctx, dest, t0);
}

function pump(): void {
  const ctx = audioContext();
  if (!ctx || !master) return;
  const scheduling = wantOn && !isMuted() && ctx.state === "running";
  if (!scheduling) {
    wasScheduling = false;
    return;
  }
  if (!wasScheduling) {
    // Starting, or resuming after a pause: begin on the next beat boundary of a fresh moment.
    nextTime = ctx.currentTime + 0.06;
    wasScheduling = true;
  }
  while (nextTime < ctx.currentTime + LOOKAHEAD) {
    scheduleStep(ctx, master, nextTime, step);
    nextTime += 60 / plan.bpm / 4;
    step++;
  }
}

/**
 * Called every frame while a run is on screen. `on` is false when the game is paused or over; the music then
 * fades out. It does nothing until the browser has allowed audio (the first tap or key press unlocks it).
 */
export function syncMusic(state: { on: boolean; tension: number; dark: boolean }): void {
  const ctx = audioContext();
  if (!ctx) return;
  plan = musicPlan(state.tension, state.dark);
  wantOn = state.on;
  if (!master) {
    master = ctx.createGain();
    master.gain.value = 0;
    master.connect(ctx.destination);
  }
  const target = state.on && !isMuted() ? LEVEL : 0;
  if (target !== lastTarget) {
    master.gain.cancelScheduledValues(ctx.currentTime);
    master.gain.setTargetAtTime(target, ctx.currentTime, target === 0 ? 0.08 : 0.25);
    lastTarget = target;
  }
  if (timer === undefined) timer = setInterval(pump, TICK_MS);
  pump();
}

/** Stops the music and its timer (when the run screen goes away). */
export function stopMusic(): void {
  wantOn = false;
  wasScheduling = false;
  if (timer !== undefined) {
    clearInterval(timer);
    timer = undefined;
  }
  const ctx = audioContext();
  if (ctx && master) {
    master.gain.cancelScheduledValues(ctx.currentTime);
    master.gain.setTargetAtTime(0, ctx.currentTime, 0.05);
  }
  lastTarget = -1;
  step = 0;
}
