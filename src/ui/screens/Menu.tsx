import { useEffect, useRef, useState } from "react";
import { dailySeed } from "../../siege/record";
import { fetchWalletHistory } from "../../chain/leaderboard";
import { REGISTRY_ADDRESS, REST_URL } from "../../chain/config";
import { useWallet } from "../../chain/useWallet";
import { useInstallPrompt } from "../hooks/useInstallPrompt";
import { useOnline } from "../hooks/useOnline";
import { useRunLoop } from "../hooks/useRunLoop";
import { recordsStore } from "../../records/store";
import { WalletConnect } from "../components/WalletConnect";
import type { Input } from "../../siege/types";

interface Props {
  onPlay: (seed: number, daily: boolean) => void;
  onLeaderboard: () => void;
  onHistory: () => void;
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

function shortAddress(address: string): string {
  return `${address.slice(0, 8)}…${address.slice(-5)}`;
}

export function Menu({ onPlay, onLeaderboard, onHistory }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const inputRef = useRef<Input>({ ...NO_INPUT });
  const wallet = useWallet();
  const online = useOnline();
  const localRecords = recordsStore.load(wallet.address);
  const [chainBest, setChainBest] = useState<{ address: string; score: number }>();
  const { canInstall, install } = useInstallPrompt();
  useRunLoop({ canvasRef, inputRef, seed: 7, mode: "demo" });

  useEffect(() => {
    let active = true;
    setChainBest(undefined);
    const address = wallet.address;
    if (!address || !online || !REGISTRY_ADDRESS) return;
    void fetchWalletHistory({
      restUrl: REST_URL,
      registry: REGISTRY_ADDRESS,
      address,
    })
      .then((history) => {
        if (active) setChainBest({ address, score: history.reduce((best, entry) => Math.max(best, entry.score), 0) });
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [wallet.address, online]);
  const walletBest = chainBest?.address === wallet.address ? chainBest : undefined;
  const displayedBest = Math.max(localRecords.bestScore, walletBest && "score" in walletBest ? walletBest.score : 0);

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
            <span>PERSONAL BEST · {wallet.address ? shortAddress(wallet.address) : "GUEST"}</span>
            <b>{displayedBest.toLocaleString("en-US")}</b>
            <small>
              LOCAL {localRecords.bestScore.toLocaleString("en-US")}
              {wallet.address && walletBest ? ` · ON-CHAIN ${walletBest.score.toLocaleString("en-US")}` : ""}
            </small>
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
          <button className="btn btn-quiet" onClick={onHistory}>
            MY UPLOADS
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
