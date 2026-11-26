import type { HudState } from "../hooks/useRunLoop";
import { WalletConnect } from "./WalletConnect";

function Heart({ full }: { full: boolean }) {
  return (
    <svg className={`heart ${full ? "is-full" : ""}`} viewBox="0 0 20 18" width="20" height="18" aria-hidden="true">
      <path d="M10 17.5 2.5 9.8C0 7.2.8 3 4.2 1.9 6.6 1.1 8.9 2.3 10 4.3 11.1 2.3 13.4 1.1 15.8 1.9 19.2 3 20 7.2 17.5 9.8Z" />
    </svg>
  );
}
function Pips({ shield, kind }: { shield: HudState["classical"]; kind: "classical" | "pqc" }) {
  if (!shield.enabled) return null;
  return (
    <span
      className={`pips pips-${kind}`}
      role="img"
      aria-label={`${kind === "pqc" ? "Lattice" : "Classical"} shield: ${shield.charges} of ${shield.max}`}
    >
      {Array.from({ length: shield.max }, (_, index) => (
        <i key={index} className={index < shield.charges ? "is-full" : ""} />
      ))}
    </span>
  );
}
export function clock(seconds: number): string {
  const value = Math.max(0, Math.ceil(seconds));
  return `${Math.floor(value / 60)}:${String(value % 60).padStart(2, "0")}`;
}
interface Props {
  hud: HudState;
  muted: boolean;
  onMute: () => void;
  onPause: () => void;
}
export function Hud({ hud, muted, onMute, onPause }: Props) {
  const warning = hud.qday === "warning";
  const after = hud.qday === "after";
  return (
    <header className="hud hud-space">
      <div className="hud-row hud-main-row">
        <div className="hud-ship-state">
          <span className="hearts" role="img" aria-label={`${hud.hp} of ${hud.maxHp} hearts`}>
            {Array.from({ length: hud.maxHp }, (_, index) => (
              <Heart key={index} full={index < hud.hp} />
            ))}
          </span>
          <div className="shield-stack">
            <span className="shield-label">CLASSIC</span>
            <Pips shield={hud.classical} kind="classical" />
            <span className="shield-label shield-teal">LATTICE</span>
            <Pips shield={hud.pqc} kind="pqc" />
          </div>
        </div>
        <div className={`qday qday-space ${warning ? "is-warning" : ""} ${after ? "is-after" : ""}`}>
          <span>{after ? "QUANTUM FIELD ACTIVE" : warning ? "QUANTUM BREACH IN" : "Q-DAY COUNTDOWN"}</span>
          <b>{after ? "Q-DAY" : clock(hud.toQDay)}</b>
        </div>
        <div className="hud-actions">
          <div className="stat stat-space">
            <b>{hud.score.toLocaleString("en-US")}</b>
            <span>SCORE</span>
          </div>
          <button type="button" className="hud-icon" onClick={onMute}>
            {muted ? "SOUND OFF" : "SOUND ON"}
          </button>
          <button type="button" className="hud-icon" onClick={onPause}>
            PAUSE
          </button>
          <WalletConnect />
        </div>
      </div>
      <div className="hud-row hud-bottom-row">
        <div className="level-box level-box-classic">
          <b>LV {hud.level}</b>
          <span>EXPERIENCE</span>
          <div className="xp-track">
            <div className="xp-fill" style={{ width: `${Math.min(100, (hud.xp / hud.need) * 100)}%` }} />
          </div>
        </div>
        <div className="hud-kills">
          <span>ENEMIES DESTROYED</span>
          <b>{hud.kills.toLocaleString("en-US")}</b>
        </div>
      </div>
    </header>
  );
}
