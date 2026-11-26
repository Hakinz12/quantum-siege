import { useCallback, useEffect, useRef, useState } from "react";
import { isMuted, loadMuted, setMuted, unlock } from "../../audio/synth";
import type { Input, RunSummary } from "../../siege/types";
import { BlastButton } from "../components/BlastButton";
import { Hud } from "../components/Hud";
import { UpgradeModal } from "../components/UpgradeModal";
import { useRunLoop, type Lesson } from "../hooks/useRunLoop";

interface Props {
  seed: number;
  daily: boolean;
  onOver: (summary: RunSummary, lesson: Lesson) => void;
  onQuit: () => void;
}
const STICK_RADIUS = 56;
const DEADZONE = 8;

export function Play({ seed, daily, onOver, onQuit }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const inputRef = useRef<Input>({ x: 0, y: 0 });
  const keys = useRef(new Set<string>());
  const stick = useRef<Input>({ x: 0, y: 0 });
  const [knob, setKnob] = useState<{ ox: number; oy: number; dx: number; dy: number } | null>(null);
  const [muted, setMutedState] = useState(() => loadMuted());
  const [moved, setMoved] = useState(false);
  const stage = useRef<HTMLDivElement>(null);
  const { hud, pick, setPaused, blast } = useRunLoop({ canvasRef, inputRef, seed, mode: "play", onOver });
  const hudRef = useRef(hud);
  hudRef.current = hud;

  const recompute = useCallback((): void => {
    const current = keys.current;
    const x = (current.has("right") ? 1 : 0) - (current.has("left") ? 1 : 0);
    const y = (current.has("down") ? 1 : 0) - (current.has("up") ? 1 : 0);
    inputRef.current = x || y ? { x, y } : stick.current;
    if (x || y || stick.current.x || stick.current.y) setMoved(true);
  }, []);

  useEffect(() => {
    const map: Record<string, string> = {
      arrowleft: "left",
      a: "left",
      arrowright: "right",
      d: "right",
      arrowup: "up",
      w: "up",
      arrowdown: "down",
      s: "down",
    };
    const down = (event: KeyboardEvent): void => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      const key = event.key.toLowerCase();
      const state = hudRef.current;
      if (key === "escape" || key === "p") {
        if (state.phase === "playing") setPaused(!state.paused);
        event.preventDefault();
        return;
      }
      if (state.phase === "choosing" && (key === "1" || key === "2" || key === "3")) {
        pick(Number(key) - 1);
        return;
      }
      if (key === " " && state.phase === "playing" && !state.paused) {
        // Space fires the Power Blast. Stop it from also "clicking" whichever button has focus.
        if (!event.repeat) {
          unlock();
          blast();
        }
        event.preventDefault();
        return;
      }
      const direction = map[key];
      if (direction && state.phase === "playing") {
        unlock();
        keys.current.add(direction);
        recompute();
        event.preventDefault();
      }
    };
    const up = (event: KeyboardEvent): void => {
      if (event.key === " " && hudRef.current.phase === "playing" && !hudRef.current.paused) event.preventDefault();
      const direction = map[event.key.toLowerCase()];
      if (direction) {
        keys.current.delete(direction);
        recompute();
      }
    };
    const blur = (): void => {
      keys.current.clear();
      recompute();
    };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", blur);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", blur);
    };
  }, [pick, recompute, setPaused, blast]);

  const origin = useRef<{ x: number; y: number; id: number } | null>(null);
  const onPointerDown = (event: React.PointerEvent<HTMLDivElement>): void => {
    if ((event.target as HTMLElement).closest("button, .overlay")) return;
    unlock();
    const rect = stage.current!.getBoundingClientRect();
    origin.current = { x: event.clientX, y: event.clientY, id: event.pointerId };
    event.currentTarget.setPointerCapture(event.pointerId);
    setKnob({ ox: event.clientX - rect.left, oy: event.clientY - rect.top, dx: 0, dy: 0 });
  };
  const onPointerMove = (event: React.PointerEvent<HTMLDivElement>): void => {
    const start = origin.current;
    if (!start || start.id !== event.pointerId) return;
    let dx = event.clientX - start.x;
    let dy = event.clientY - start.y;
    const length = Math.hypot(dx, dy);
    if (length > STICK_RADIUS) {
      dx = (dx / length) * STICK_RADIUS;
      dy = (dy / length) * STICK_RADIUS;
    }
    stick.current = length < DEADZONE ? { x: 0, y: 0 } : { x: dx / STICK_RADIUS, y: dy / STICK_RADIUS };
    recompute();
    setKnob((value) => (value ? { ...value, dx, dy } : value));
  };
  const endPointer = (event: React.PointerEvent<HTMLDivElement>): void => {
    if (origin.current?.id !== event.pointerId) return;
    origin.current = null;
    stick.current = { x: 0, y: 0 };
    recompute();
    setKnob(null);
  };
  const toggleMute = (): void => {
    setMuted(!isMuted());
    setMutedState(isMuted());
  };
  const announce =
    hud.qday === "warning"
      ? `Q-Day in ${Math.ceil(hud.toQDay)} seconds`
      : hud.qday === "after" && hud.t < 96
        ? "Q-Day. The classical shield is gone."
        : "";

  return (
    <div className="play play-space">
      <Hud hud={hud} muted={muted} onMute={toggleMute} onPause={() => setPaused(true)} />
      <div
        className="stage stage-space"
        ref={stage}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endPointer}
        onPointerCancel={endPointer}
      >
        <canvas ref={canvasRef} aria-label="Two-dimensional top-down space survival arena" />
        {knob ? (
          <div className="stick stick-space" style={{ left: knob.ox, top: knob.oy }} aria-hidden="true">
            <i style={{ transform: `translate(${knob.dx}px,${knob.dy}px)` }} />
          </div>
        ) : null}
        {!moved && hud.phase === "playing" && hud.t < 12 ? (
          <p className="hint space-hint">
            {daily ? "DAILY CHALLENGE · SAME SEED FOR EVERY PILOT. " : ""}MOVE WITH WASD / ARROWS OR DRAG. WEAPONS
            AUTO-FIRE. KILLS CHARGE THE POWER BLAST (SPACE).
          </p>
        ) : null}
        {hud.phase === "playing" ? <BlastButton blast={hud.blast} onFire={blast} /> : null}
        {hud.qday === "after" && hud.t >= 90 && hud.t < 94.5 ? <p className="banner space-banner">Q-DAY</p> : null}
        {hud.qday === "warning" && hud.toQDay <= 10 && !hud.pqc.enabled ? (
          <p className="warn-tip space-warning">NO LATTICE SHIELD YET · LEVEL UP BEFORE Q-DAY</p>
        ) : null}
        {hud.phase === "choosing" ? <UpgradeModal hud={hud} onPick={pick} /> : null}
        {hud.paused && hud.phase === "playing" ? (
          <div className="overlay pause-overlay" role="dialog" aria-modal="true" aria-label="Paused">
            <div className="pause-panel">
              <span className="eyebrow">FLIGHT PAUSED</span>
              <h2>Systems standing by</h2>
              <div className="panel-actions">
                <button type="button" className="btn btn-primary" autoFocus onClick={() => setPaused(false)}>
                  RESUME
                </button>
                <button type="button" className="btn btn-quiet" onClick={onQuit}>
                  QUIT TO HANGAR
                </button>
              </div>
            </div>
          </div>
        ) : null}
      </div>
      <p className="sr-only" aria-live="assertive">
        {announce}
      </p>
      <p className="sr-only" aria-live="polite">
        {hud.phase === "playing" && hud.blast.ready ? "Power Blast ready" : ""}
      </p>
    </div>
  );
}
