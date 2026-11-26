import { useEffect, useRef } from "react";
import type { HudState } from "../hooks/useRunLoop";

interface Props {
  hud: HudState;
  onPick: (index: number) => void;
}

export function UpgradeModal({ hud, onPick }: Props) {
  const first = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    first.current?.focus();
  }, [hud.level]);
  const beforeQDay = hud.qday !== "after";
  return (
    <div className="overlay" role="dialog" aria-modal="true" aria-labelledby="up-title">
      <div className="panel panel-wide">
        <h2 id="up-title">Level {hud.level}: pick an upgrade</h2>
        <ul className="cards">
          {hud.offer.map((c, i) => (
            <li key={c.id}>
              <button
                type="button"
                ref={i === 0 ? first : undefined}
                className={`card ${c.id === "pqc" ? "card-pqc" : ""}`}
                onClick={() => onPick(i)}
              >
                <span className="card-key">{i + 1}</span>
                <span className="card-name">{c.name}</span>
                <span className="card-blurb">{c.blurb}</span>
                <span className="card-level">
                  Level {c.level} of {c.max}
                </span>
                {c.id === "pqc" && beforeQDay ? <span className="card-tag">Still works after Q-Day</span> : null}
                {c.id === "pqc" && !beforeQDay ? (
                  <span className="card-tag">Quantum enemies cannot slip past it</span>
                ) : null}
              </button>
            </li>
          ))}
        </ul>
        <p className="muted">Press 1, 2 or 3, or tap a card. The game is paused.</p>
      </div>
    </div>
  );
}
