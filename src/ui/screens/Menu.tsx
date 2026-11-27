import { useEffect, useRef } from "react";
import { dailySeed } from "../../siege/record";
import { useInstallPrompt } from "../hooks/useInstallPrompt";
import { useRunLoop } from "../hooks/useRunLoop";
import { recordsStore } from "../../records/store";
import { WalletConnect } from "../components/WalletConnect";
import type { Input } from "../../siege/types";

interface Props {
  onPlay: (seed: number, daily: boolean) => void;
  onLeaderboard: () => void;
}
const NO_INPUT: Input = { x: 0, y: 0 };

export function randomSeed(): number {
  const buffer = new Uint32Array(1);
  try {
    crypto.getRandomValues(buffer);
    return buffer[0]!;
  } catch {
    return Math.floor(Math.random() * 4294967296);
  }
}

export function Menu({ onPlay, onLeaderboard }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const inputRef = useRef<Input>({ ...NO_INPUT });
  const best = recordsStore.load().bestScore;
  const { canInstall, install } = useInstallPrompt();
  useRunLoop({ canvasRef, inputRef, seed: 7, mode: "demo" });

  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === "Enter" && document.activeElement === document.body) onPlay(randomSeed(), false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onPlay]);

  return (
    <main className="menu menu-space">
      <div className="menu-wallet-top">
        <WalletConnect />
      </div>
      <section className="menu-copy menu-copy-space">
        <div className="brand-mark">
          <span className="brand-orbit" />
          QORECHAIN ARCADE
        </div>
        <h1 className="title title-space">
          QUANTUM
          <br />
          <em>SIEGE</em>
        </h1>
        <p className="lede">
          Survive the swarm. At 1:30, Q-Day arrives and every classical shield breaks at once. Build a Lattice Shield
          before the breach.
        </p>
        <div className="menu-actions">
          <button type="button" className="btn btn-primary" onClick={() => onPlay(randomSeed(), false)}>
            LAUNCH RUN
          </button>
          <button type="button" className="btn btn-daily" onClick={() => onPlay(dailySeed(), true)}>
            TODAY&apos;S CHALLENGE
          </button>
        </div>
        <div className="menu-meta">
          <div>
            <span>PERSONAL BEST</span>
            <b>{best.toLocaleString("en-US")}</b>
          </div>
          <div>
            <span>Q-DAY EVENT</span>
            <b>01:30</b>
          </div>
        </div>
        <ul className="rules rules-space">
          <li>Move with WASD, arrow keys or drag. Your weapons automatically target the nearest enemy.</li>
          <li>Enemies drop gems. Collect enough to level up, then choose one of three upgrades.</li>
          <li>The Lattice Shield is the protection that survives Q-Day. Get it before 01:30.</li>
          <li>Today&apos;s challenge gives everyone the same seed for a fair score comparison.</li>
        </ul>
        <div className="menu-footer-actions">
          <button className="btn btn-quiet" onClick={onLeaderboard}>
            LEADERBOARD
          </button>
          {canInstall ? (
            <button className="btn btn-quiet" onClick={() => void install()}>
              INSTALL APP
            </button>
          ) : null}
          <span className="preview-hint">OPTIONAL QOREX WALLET · SCORES CAN BE SEALED ON QORECHAIN</span>
        </div>
      </section>
      <div className="preview preview-space" aria-label="2D top-down game demo" role="img">
        <div className="preview-frame preview-frame-space">
          <canvas ref={canvasRef} />
        </div>
        <p className="preview-hint">LIVE 2D SIMULATION · THE QUANTUM BREACH APPROACHES</p>
      </div>
    </main>
  );
}
