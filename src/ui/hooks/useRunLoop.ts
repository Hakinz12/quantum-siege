// Runs one game on a canvas: fixed-step simulation, drawing, sound, and a small snapshot for the HUD.
// React only sees the snapshot (about ten times a second); the world itself lives outside React.
import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import { stopMusic, syncMusic } from "../../audio/music";
import { playEvents, unlock } from "../../audio/synth";
import { Effects } from "../../render/effects";
import { drawArena } from "../../render/drawArena";
import { botChoice, botInput } from "../../siege/bot";
import { ARENA, BLAST, DT, QDAY_AT, xpNeeded } from "../../siege/config";
import { choose, createRun, offerCards, step, summarize, totalScore, type Run } from "../../siege/sim";
import type { Input, Phase, QDayState, RunSummary, Shield, SimEvent } from "../../siege/types";

export type Lesson = "early" | "no-shield" | "survived";

export interface HudState {
  phase: Phase;
  qday: QDayState;
  t: number;
  toQDay: number;
  hp: number;
  maxHp: number;
  classical: Shield;
  pqc: Shield;
  level: number;
  xp: number;
  need: number;
  score: number;
  kills: number;
  blast: { charge: number; cost: number; ready: boolean };
  offer: ReturnType<typeof offerCards>;
  paused: boolean;
}

export function makeHud(run: Run, paused: boolean): HudState {
  return {
    phase: run.phase,
    qday: run.qday,
    t: run.t,
    toQDay: QDAY_AT - run.t,
    hp: run.player.hp,
    maxHp: run.player.maxHp,
    classical: { ...run.classical },
    pqc: { ...run.pqc },
    level: run.level,
    xp: run.xp,
    need: xpNeeded(run.level),
    score: totalScore(run),
    kills: run.kills,
    blast: { charge: run.blast.charge, cost: BLAST.cost, ready: run.blast.charge >= BLAST.cost },
    offer: offerCards(run),
    paused,
  };
}

export function lessonOf(run: Run): Lesson {
  if (run.qday !== "after") return "early";
  return run.levels.pqc > 0 ? "survived" : "no-shield";
}

function advanceWithBot(run: Run, seconds: number): Run {
  for (let i = 0; i < seconds * 60 && run.phase !== "over"; i++) {
    if (run.phase === "choosing") choose(run, botChoice(run));
    else step(run, botInput(run));
  }
  return run;
}

/** The title screen plays itself: start the bot a little before Q-Day so the moment arrives quickly. */
function startDemo(seed: number): Run {
  return advanceWithBot(createRun(seed), 74);
}

/** Development only: `?warp=70` starts a run with a bot having played the first 70 seconds, for testing late-game screens. */
function devWarp(): number {
  if (!import.meta.env.DEV) return 0;
  const n = Number(new URLSearchParams(window.location.search).get("warp"));
  return Number.isFinite(n) && n > 0 ? n : 0;
}

interface Options {
  canvasRef: RefObject<HTMLCanvasElement>;
  seed: number;
  mode: "play" | "demo";
  inputRef: RefObject<Input>;
  onOver?: (summary: RunSummary, lesson: Lesson) => void;
}

const IMPORTANT = new Set<SimEvent["type"]>([
  "levelup",
  "upgrade",
  "hit",
  "qday",
  "warning",
  "death",
  "shield-back",
  "blast",
  "blast-ready",
]);

export function useRunLoop({ canvasRef, seed, mode, inputRef, onOver }: Options) {
  const [hud, setHud] = useState<HudState>(() => makeHud(createRun(seed), false));
  const control = useRef({ pick: (_i: number) => {}, setPaused: (_p: boolean) => {}, blast: () => {} });
  const onOverRef = useRef(onOver);
  onOverRef.current = onOver;

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;

    const fx = new Effects();
    let demoSeed = seed;
    let run = mode === "demo" ? startDemo(demoSeed) : advanceWithBot(createRun(seed), devWarp());
    let paused = false;
    // A Power Blast request waits here until the next simulation step, which is the only one that sees it.
    let blastQueued = false;
    let raf = 0;
    let last = performance.now();
    let acc = 0;
    let frame = 0;
    let overAt = 0;
    let reported = false;
    let size = 0;
    let dpr = 1;

    const publish = (): void => {
      setHud(makeHud(run, paused));
      document.documentElement.dataset.layer = run.qday === "after" ? "1" : "0";
    };
    const handle = (events: SimEvent[]): void => {
      if (events.length === 0) return;
      fx.handle(events, run.player);
      if (mode === "play") playEvents(events);
      if (events.some((e) => IMPORTANT.has(e.type))) publish();
    };

    const fit = (): void => {
      const parent = canvas.parentElement;
      if (!parent) return;
      // Fit the square inside the parent's content box (clientWidth includes padding).
      const cs = getComputedStyle(parent);
      const w = parent.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
      const h = parent.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
      size = Math.max(120, Math.floor(Math.min(w, h)));
      dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.style.width = `${size}px`;
      canvas.style.height = `${size}px`;
      canvas.width = Math.round(size * dpr);
      canvas.height = Math.round(size * dpr);
    };
    fit();
    const ro = new ResizeObserver(fit);
    if (canvas.parentElement) ro.observe(canvas.parentElement);

    control.current = {
      pick: (i) => {
        unlock();
        handle(choose(run, i));
        publish();
      },
      setPaused: (p) => {
        if (run.phase === "over") return;
        paused = p;
        last = performance.now();
        publish();
      },
      blast: () => {
        if (mode === "play" && run.phase === "playing" && !paused) blastQueued = true;
      },
    };

    const onVisibility = (): void => {
      if (document.hidden && mode === "play" && run.phase === "playing" && !paused) {
        paused = true;
        publish();
      }
    };
    document.addEventListener("visibilitychange", onVisibility);

    const tick = (now: number): void => {
      raf = requestAnimationFrame(tick);
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;

      if (mode === "demo" && run.phase === "choosing") handle(choose(run, botChoice(run)));

      if (!paused && run.phase === "playing") {
        acc += dt;
        let n = 0;
        while (acc >= DT && n < 6 && run.phase === "playing") {
          let input: Input;
          if (mode === "demo") {
            input = botInput(run);
          } else {
            const move = inputRef.current ?? { x: 0, y: 0 };
            input = blastQueued ? { x: move.x, y: move.y, blast: true } : move;
            blastQueued = false;
          }
          handle(step(run, input));
          acc -= DT;
          n++;
        }
        if (acc > DT * 6) acc = 0;
      }
      if (!paused) fx.update(dt);
      if (mode === "play") {
        syncMusic({ on: !paused && run.phase !== "over", tension: run.t / QDAY_AT, dark: run.qday === "after" });
      }

      const s = (size * dpr) / ARENA;
      ctx.setTransform(s, 0, 0, s, 0, 0);
      drawArena(ctx, run, fx, now / 1000);

      if (++frame % 6 === 0) publish();

      if (run.phase === "over") {
        if (!overAt) {
          overAt = now;
          publish();
        } else if (now - overAt > (mode === "demo" ? 1600 : 1100)) {
          if (mode === "demo") {
            demoSeed++;
            run = startDemo(demoSeed);
            overAt = 0;
            acc = 0;
          } else if (!reported) {
            reported = true;
            onOverRef.current?.(summarize(run), lessonOf(run));
          }
        }
      }
    };
    raf = requestAnimationFrame(tick);
    publish();

    return () => {
      cancelAnimationFrame(raf);
      stopMusic();
      ro.disconnect();
      document.removeEventListener("visibilitychange", onVisibility);
      document.documentElement.dataset.layer = "0";
    };
  }, [canvasRef, inputRef, seed, mode]);

  const pick = useCallback((i: number) => control.current.pick(i), []);
  const setPaused = useCallback((p: boolean) => control.current.setPaused(p), []);
  const blast = useCallback(() => control.current.blast(), []);
  return { hud, pick, setPaused, blast };
}
