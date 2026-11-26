import { useMemo } from "react";
import type { RunSummary } from "../../siege/types";
import { recordsStore } from "../../records/store";
import { SealPanel } from "../components/SealPanel";
import { clock } from "../components/Hud";
import { WalletConnect } from "../components/WalletConnect";
import type { Lesson } from "../hooks/useRunLoop";

interface Props {
  run: RunSummary;
  lesson: Lesson;
  daily: boolean;
  onAgain: () => void;
  onMenu: () => void;
}
const LESSON: Record<Lesson, { title: string; body: string }> = {
  early: {
    title: "You were lost before Q-Day",
    body: "The quantum breach begins at 1:30. Collect gems, level up and choose the Lattice Shield before the classical field collapses.",
  },
  "no-shield": {
    title: "The quantum field overwhelmed your ship",
    body: "Classical shields cannot stop quantum attacks. Choose the Lattice Shield when you level up to survive the breach.",
  },
  survived: {
    title: "Your Lattice Shield held",
    body: "You made it through Q-Day. Keep moving, collect gems and choose upgrades to see how much longer you can survive.",
  },
};
export function GameOver({ run, lesson, daily, onAgain, onMenu }: Props) {
  const recorded = useMemo(() => recordsStore.recordRun(run), [run]);
  const text = LESSON[lesson];
  return (
    <main className="over over-space">
      <div className="over-wallet-top">
        <WalletConnect />
      </div>
      <section className="over-main over-panel-space">
        <span className="eyebrow">PILOT REPORT · RUN TERMINATED</span>
        <h1>
          SHIP
          <br />
          <em>DESTROYED</em>
        </h1>
        <h2 className="lesson-title">{text.title}</h2>
        <p className="lesson">{text.body}</p>
        <dl className="ledger ledger-space">
          <div className="ledger-row ledger-total">
            <dt>FINAL SCORE</dt>
            <dd>{run.score.toLocaleString("en-US")}</dd>
          </div>
          <div className="ledger-row">
            <dt>Survival time</dt>
            <dd>{clock(run.seconds)}</dd>
          </div>
          <div className="ledger-row">
            <dt>Enemies destroyed</dt>
            <dd>{run.kills}</dd>
          </div>
          <div className="ledger-row">
            <dt>Level reached</dt>
            <dd>{run.level}</dd>
          </div>
          <div className="ledger-row">
            <dt>Q-Day</dt>
            <dd>{run.survivedQDay ? "SURVIVED" : "NOT REACHED"}</dd>
          </div>
        </dl>
        <p className="best">
          {recorded.isBest && recorded.previousBest > 0
            ? `NEW PERSONAL BEST · PREVIOUS ${recorded.previousBest.toLocaleString("en-US")}`
            : recorded.isBest
              ? "FIRST RUN ON THIS DEVICE"
              : `PERSONAL BEST · ${recorded.records.bestScore.toLocaleString("en-US")}`}
          {daily ? " · DAILY CHALLENGE" : ""}
        </p>
        <div className="panel-actions">
          <button type="button" className="btn btn-primary" autoFocus onClick={onAgain}>
            RE-LAUNCH
          </button>
          <button type="button" className="btn btn-quiet" onClick={onMenu}>
            HANGAR
          </button>
        </div>
      </section>
      <SealPanel run={run} />
    </main>
  );
}
