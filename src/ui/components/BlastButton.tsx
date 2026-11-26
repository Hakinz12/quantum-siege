import type { HudState } from "../hooks/useRunLoop";

interface Props {
  blast: HudState["blast"];
  onFire: () => void;
}

/** The Power Blast meter, which is also its on-screen button (Space does the same on a keyboard). */
export function BlastButton({ blast, onFire }: Props) {
  const percent = Math.min(100, Math.floor((blast.charge / blast.cost) * 100));
  return (
    <button
      type="button"
      className={`blast-btn ${blast.ready ? "is-ready" : ""}`}
      aria-disabled={!blast.ready}
      aria-label={blast.ready ? "Power Blast ready. Activate to fire." : `Power Blast charging, ${percent} percent`}
      onClick={() => {
        if (blast.ready) onFire();
      }}
    >
      <span className="blast-label">POWER BLAST</span>
      <span className="blast-track" aria-hidden="true">
        <i style={{ width: `${percent}%` }} />
      </span>
      <span className="blast-key" aria-hidden="true">
        {blast.ready ? (
          <>
            READY<span className="kbd"> · SPACE</span>
          </>
        ) : (
          `${percent}%`
        )}
      </span>
    </button>
  );
}
