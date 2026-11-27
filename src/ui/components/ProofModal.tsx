import { useEffect, useRef, useState } from "react";
import { EXPLORER_URL, REGISTRY_ADDRESS, REST_URL, restTxUrl } from "../../chain/config";
import { proofChecks, type ProofCheck } from "../../chain/proof";
import { readBackTx, readPqcAccount, type PqcAccount } from "../../chain/readback";
import type { LeaderboardEntry } from "../../chain/leaderboard";

interface Props {
  entry: LeaderboardEntry;
  onClose: () => void;
}

type State =
  { state: "loading" } | { state: "missing" } | { state: "ready"; checks: ProofCheck[]; pqc: PqcAccount | undefined };

function short(address: string): string {
  return `${address.slice(0, 8)}…${address.slice(-5)}`;
}

/** Re-reads one leaderboard record from the chain and shows each check that makes it count. */
export function ProofModal({ entry, onClose }: Props) {
  const [view, setView] = useState<State>({ state: "loading" });
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const [read, pqc] = await Promise.all([
        readBackTx(REST_URL, entry.txHash, { attempts: 2, delayMs: 800 }),
        readPqcAccount(REST_URL, entry.address),
      ]);
      if (cancelled) return;
      const checks = proofChecks({ read, entry, pilot: entry.address, registry: REGISTRY_ADDRESS });
      setView(checks.length === 0 ? { state: "missing" } : { state: "ready", checks, pqc });
    })();
    return () => {
      cancelled = true;
    };
  }, [entry]);

  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const failed = view.state === "ready" ? view.checks.filter((c) => !c.ok).length : 0;

  return (
    <div className="proof-overlay" role="dialog" aria-modal="true" aria-labelledby="proof-title" onClick={onClose}>
      <div className="proof-card" onClick={(event) => event.stopPropagation()}>
        <h2 id="proof-title">Proof for {short(entry.address)}</h2>
        <p className="muted">
          Score {entry.score.toLocaleString("en-US")}. Read from QoreChain just now by your browser, not from the game.
        </p>

        {view.state === "loading" ? <p className="proof-state">Reading the transaction from the chain…</p> : null}
        {view.state === "missing" ? (
          <p className="proof-state">
            The chain did not return this transaction right now. Check your connection and try again, or open the raw
            transaction below.
          </p>
        ) : null}

        {view.state === "ready" ? (
          <>
            <ul className="proof-list">
              {view.checks.map((check) => (
                <li key={check.id} className={check.ok ? "proof-ok" : "proof-bad"}>
                  <span className="proof-mark" aria-hidden="true">
                    {check.ok ? "✓" : "✕"}
                  </span>
                  <div>
                    <b>
                      {check.label}
                      <span className="sr-only">{check.ok ? ": passed" : ": failed"}</span>
                    </b>
                    <small>{check.detail}</small>
                  </div>
                </li>
              ))}
            </ul>
            <p className="proof-summary" role="status">
              {failed === 0
                ? "All five checks pass, so this record counts as sealed."
                : `${failed} of 5 checks failed, so this record would not count as sealed.`}
            </p>
            {view.pqc ? (
              <p className="muted">
                Extra evidence: the pilot&apos;s post-quantum key is {view.pqc.found ? "on record" : "not on record"}
                {view.pqc.found ? (view.pqc.possessionProven ? ", and possession is proven." : ".") : "."}
              </p>
            ) : null}
          </>
        ) : null}

        <p className="muted proof-links">
          <a href={restTxUrl(entry.txHash)} target="_blank" rel="noreferrer">
            Raw transaction (REST) ↗
          </a>{" "}
          ·{" "}
          <a href={EXPLORER_URL} target="_blank" rel="noreferrer">
            Explorer ↗
          </a>{" "}
          (switch it to Testnet, then search the hash)
        </p>
        <p className="muted proof-hash">
          <code>{entry.txHash}</code>
        </p>
        <button ref={closeRef} type="button" className="btn btn-quiet" onClick={onClose}>
          CLOSE
        </button>
      </div>
    </div>
  );
}
