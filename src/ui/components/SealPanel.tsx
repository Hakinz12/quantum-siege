import { useEffect, useRef, useState } from "react";
import { EXPLORER_URL, REGISTRY_ADDRESS, REST_URL, restTxUrl } from "../../chain/config";
import { FAUCET_URL, syncSavedQorexAddressToSigner } from "../../chain/wallet";
import { preloadSdk, sealRecord, type SealResult, type SealStep } from "../../chain/passport";
import { encodeRecord } from "../../siege/record";
import type { RunSummary } from "../../siege/types";
import { recordsStore } from "../../records/store";
import { useOnline } from "../hooks/useOnline";

const FAILURE_TITLE: Record<string, string> = {
  "memo-too-long": "The record is too long",
  "no-wallet": "QoreX not found",
  "no-capability": "QoreX needs an update",
  "wrong-network": "QoreX is on a different network",
  rejected: "You rejected it in QoreX",
  "no-funds": "No test QOR for the fee",
  "no-pqc-key": "No post-quantum key on this account yet",
  "sdk-load": "Could not load the QoreChain library",
  "wallet-error": "QoreX returned an error",
  "chain-rejected": "The chain refused it",
  "not-hybrid": "Not signed with the post-quantum layer",
};

interface Props {
  run: RunSummary;
  onHistory: () => void;
}

export function SealPanel({ run, onHistory }: Props) {
  const [steps, setSteps] = useState<SealStep[]>([]);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<SealResult | undefined>();
  const [copied, setCopied] = useState(false);
  const [walletUpdatedToSigner, setWalletUpdatedToSigner] = useState(false);
  const online = useOnline();
  const memo = useRef(encodeRecord(run)).current;

  // The game-over screen is where an upload starts, so this is the moment to fetch the QoreChain library.
  useEffect(() => {
    preloadSdk();
  }, []);

  const seal = async (): Promise<void> => {
    setBusy(true);
    setResult(undefined);
    setSteps([]);
    setWalletUpdatedToSigner(false);
    const r = await sealRecord(memo, {
      restUrl: REST_URL,
      recipient: REGISTRY_ADDRESS,
      onStep: (s) =>
        setSteps((prev) => {
          const i = prev.findIndex((p) => p.id === s.id);
          return i === -1 ? [...prev, s] : prev.map((p, j) => (j === i ? s : p));
        }),
    });
    if (r.status !== "failed") {
      setWalletUpdatedToSigner(syncSavedQorexAddressToSigner(r.address));
      recordsStore.addSealed(r.address, {
        txHash: r.txHash,
        status: r.status,
        score: run.score,
        seed: run.seed,
        at: Date.now(),
        seconds: run.seconds,
        kills: run.kills,
        survivedQDay: run.survivedQDay,
        level: run.level,
        ...(r.status !== "submitted" && r.evidence.height ? { height: r.evidence.height } : {}),
      });
    }
    setResult(r);
    setBusy(false);
  };

  const copy = async (text: string): Promise<void> => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // clipboard blocked: the hash is on screen to copy by hand
    }
  };

  const done = result && result.status !== "failed";

  return (
    <section className="seal" aria-labelledby="seal-title">
      <h3 id="seal-title">Upload score to QoreChain leaderboard</h3>
      {!result && !busy ? (
        <p className="muted">
          Optional. Submit this score as a hybrid-signed Diana testnet transaction with QoreX. Confirmed records can
          appear on the leaderboard. You need test QOR for the fee; the game never requires a wallet.
        </p>
      ) : null}

      {steps.length > 0 ? (
        <ol className="steps" aria-live="polite">
          {steps.map((s) => (
            <li key={s.id} className={`step step-${s.status}`}>
              <span className="step-mark" aria-hidden="true" />
              <span>
                {s.label}
                {s.detail && !(result?.status === "failed" && s.detail === result.message) ? (
                  <small>{s.detail}</small>
                ) : null}
              </span>
            </li>
          ))}
        </ol>
      ) : null}

      {result?.status === "sealed" ? (
        <div className="verdict verdict-ok" role="status">
          <b>Score sealed on QoreChain</b>
          <p>
            The chain returned this exact record at height {result.evidence.height ?? "?"}, with the post-quantum
            signature extension and a verified hybrid-signature event. This shows the record is on chain and who sent
            it. It does not prove the run was played fairly.
          </p>
          <ul className="evidence">
            <li>Transaction succeeded (code {result.evidence.code})</li>
            <li>Memo on chain matches this run</li>
            <li>PQCHybridSignature extension present</li>
            <li>pqc_hybrid_verify event: verified</li>
            {result.evidence.partiesMatch ? <li>Sent from your account to the score registry</li> : null}
            {result.evidence.pqcKey ? (
              <li>
                Post-quantum key on record: {result.evidence.pqcKey.found ? "yes" : "no"}, possession{" "}
                {result.evidence.pqcKey.possessionProven ? "proven" : "not proven"}
              </li>
            ) : null}
          </ul>
        </div>
      ) : null}
      {result?.status === "recorded" ? (
        <div className="verdict verdict-warn" role="status">
          <b>Recorded on QoreChain</b>
          <p>{result.note}</p>
        </div>
      ) : null}
      {result?.status === "submitted" ? (
        <div className="verdict verdict-warn" role="status">
          <b>Sent, not confirmed</b>
          <p>{result.note}</p>
        </div>
      ) : null}
      {result?.status === "failed" ? (
        <div className="verdict verdict-bad" role="alert">
          <b>{FAILURE_TITLE[result.reason] ?? "Could not seal"}</b>
          <p>{result.message}</p>
          {result.reason === "no-funds" ? (
            <p>
              <a href={FAUCET_URL} target="_blank" rel="noreferrer">
                Open the faucet
              </a>
            </p>
          ) : null}
        </div>
      ) : null}
      {walletUpdatedToSigner ? (
        <p className="muted" role="status">
          QoreX signed with a different account; the saved wallet now matches the signer.
        </p>
      ) : null}

      {done ? (
        <>
          <button type="button" className="btn btn-quiet" onClick={onHistory}>
            MY UPLOADS
          </button>
          <p className="hash">
            <span>Transaction</span>
            <code>{result.txHash}</code>
            <button type="button" className="btn btn-quiet btn-small" onClick={() => void copy(result.txHash)}>
              {copied ? "Copied" : "Copy"}
            </button>
          </p>
          <p className="muted proof-links">
            Check it yourself:{" "}
            <a href={restTxUrl(result.txHash)} target="_blank" rel="noreferrer">
              raw transaction (REST)
            </a>{" "}
            or{" "}
            <a href={EXPLORER_URL} target="_blank" rel="noreferrer">
              the explorer
            </a>{" "}
            (switch it to Testnet, then search the hash).
          </p>
        </>
      ) : null}

      {!done ? (
        <>
          {!online ? (
            <p className="muted">You are offline. Playing works without a connection, but uploading needs one.</p>
          ) : null}
          <button type="button" className="btn btn-quiet" onClick={() => void seal()} disabled={busy || !online}>
            {busy ? "Waiting for QoreX…" : result ? "Try again" : "Upload score"}
          </button>
        </>
      ) : null}
    </section>
  );
}
