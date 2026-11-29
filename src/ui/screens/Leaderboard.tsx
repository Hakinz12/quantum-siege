import { useCallback, useEffect, useState } from "react";
import { fetchQorechainLeaderboard, type LeaderboardEntry, type LeaderboardKind } from "../../chain/leaderboard";
import { REGISTRY_ADDRESS, REST_URL } from "../../chain/config";
import { dailySeed } from "../../siege/record";
import { useWallet } from "../../chain/useWallet";
import { clock } from "../components/Hud";
import { ProofModal } from "../components/ProofModal";
import { WalletConnect } from "../components/WalletConnect";
import { useOnline } from "../hooks/useOnline";

interface Props {
  onBack: () => void;
}

function short(address: string): string {
  return `${address.slice(0, 8)}…${address.slice(-5)}`;
}

type View =
  | { state: "idle" }
  | { state: "loading" }
  | { state: "error"; message: string }
  | { state: "ready"; entries: LeaderboardEntry[]; scanned: number; truncated: boolean };

export function Leaderboard({ onBack }: Props) {
  const wallet = useWallet();
  const [kind, setKind] = useState<LeaderboardKind>("overall");
  const [view, setView] = useState<View>({ state: "idle" });
  const online = useOnline();
  const [proofFor, setProofFor] = useState<LeaderboardEntry | undefined>();

  const load = useCallback(async () => {
    if (!REGISTRY_ADDRESS) return;
    setView({ state: "loading" });
    try {
      const result = await fetchQorechainLeaderboard({
        restUrl: REST_URL,
        registry: REGISTRY_ADDRESS,
        kind,
        dailySeed: dailySeed(),
      });
      setView({ state: "ready", ...result });
    } catch (reason) {
      setView({
        state: "error",
        message: reason instanceof Error ? reason.message : "Could not load the QoreChain leaderboard.",
      });
    }
  }, [kind]);

  useEffect(() => {
    void load();
  }, [load]);

  const loading = view.state === "loading";

  return (
    <main className="leaderboard-screen">
      <header className="leaderboard-head">
        <div>
          <span className="eyebrow">QORECHAIN · DIANA TESTNET</span>
          <h1>Leaderboard</h1>
          <p>
            Built only from score records the chain returned: successful transfers to the score registry, with the
            post-quantum signature extension and a verified hybrid-signature event.
          </p>
          <p>{wallet.address ? `Connected wallet: ${short(wallet.address)}` : "Guest mode"}</p>
        </div>
        <WalletConnect />
      </header>

      <div className="leaderboard-toolbar">
        <div className="leaderboard-tabs">
          <button className={kind === "overall" ? "active" : ""} onClick={() => setKind("overall")}>
            OVERALL
          </button>
          <button className={kind === "daily" ? "active" : ""} onClick={() => setKind("daily")}>
            DAILY RUN
          </button>
        </div>
        <button className="wallet-connect-btn" onClick={() => void load()} disabled={loading || !REGISTRY_ADDRESS}>
          {loading ? "READING…" : "REFRESH"}
        </button>
      </div>

      {!online ? (
        <div className="leaderboard-state">
          <b>You are offline</b>
          <p>
            The leaderboard is read from the chain, so it needs a connection. The game itself still works offline. Press
            refresh when you are back online.
          </p>
        </div>
      ) : !REGISTRY_ADDRESS ? (
        <div className="leaderboard-state">
          <b>The shared leaderboard is not set up on this build</b>
          <p>
            It needs a score registry address (<code>VITE_QDS_REGISTRY_ADDRESS</code>). Until then, scores you upload go
            to your own address and nothing could find them again. Your own runs are still saved on this device.
          </p>
        </div>
      ) : view.state === "error" ? (
        <div className="leaderboard-state error-state">
          <b>Leaderboard unavailable</b>
          <p>{view.message}</p>
          <button className="btn" onClick={() => void load()}>
            TRY AGAIN
          </button>
        </div>
      ) : view.state === "ready" && view.entries.length === 0 ? (
        <div className="leaderboard-state">
          <b>No sealed scores yet</b>
          <p>
            {kind === "daily"
              ? "Nobody has sealed a score for today's shared seed. Play today's challenge and upload yours."
              : "No sealed Quantum Siege scores were found. Finish a run and upload it to be the first."}
          </p>
        </div>
      ) : view.state === "ready" ? (
        <div className="leaderboard-table-wrap">
          <table className="leaderboard-table">
            <thead>
              <tr>
                <th>RANK</th>
                <th>PILOT</th>
                <th>SCORE</th>
                <th>SURVIVED</th>
                <th>LEVEL</th>
                <th>PROOF</th>
              </tr>
            </thead>
            <tbody>
              {view.entries.map((entry, index) => (
                <tr key={entry.txHash}>
                  <td>
                    <span className={`rank rank-${index + 1}`}>{index + 1}</span>
                  </td>
                  <td>
                    <b>{short(entry.address)}</b>
                    {entry.survivedQDay ? <small>Q-DAY SURVIVOR</small> : null}
                  </td>
                  <td className="score-cell">{entry.score.toLocaleString("en-US")}</td>
                  <td>{clock(entry.seconds)}</td>
                  <td>{entry.level}</td>
                  <td>
                    <button type="button" className="btn btn-quiet btn-small" onClick={() => setProofFor(entry)}>
                      VERIFY
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="leaderboard-state">Reading score transactions from QoreChain…</div>
      )}

      <footer className="leaderboard-foot">
        {view.state === "ready" ? <span>Checked {view.scanned} transfers to the registry.</span> : null}
        {view.state === "ready" && view.truncated ? (
          <span>Only the latest 500 transfers are read, so older records may not appear.</span>
        ) : null}
        <span>A score is a signed record from the player. The chain shows who sent it, not that the run was fair.</span>
      </footer>
      {proofFor ? <ProofModal entry={proofFor} onClose={() => setProofFor(undefined)} /> : null}
      <button className="btn btn-quiet leaderboard-back" onClick={onBack}>
        ← BACK TO HANGAR
      </button>
    </main>
  );
}
