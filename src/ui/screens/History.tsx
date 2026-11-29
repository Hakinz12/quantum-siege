import { useCallback, useEffect, useMemo, useState } from "react";
import { fetchWalletHistory, type LeaderboardEntry } from "../../chain/leaderboard";
import { REGISTRY_ADDRESS, REST_URL, restTxUrl } from "../../chain/config";
import { hasHybridExtension } from "../../chain/hybrid";
import { readBackTx } from "../../chain/readback";
import { useWallet } from "../../chain/useWallet";
import { decodeRecord } from "../../siege/record";
import { recordsStore } from "../../records/store";
import {
  filterAndSortHistory,
  isDailyHistoryEntry,
  mergeHistory,
  type HistoryFilter,
  type HistorySort,
  type HistoryEntry,
} from "../../records/history";
import { clock } from "../components/Hud";
import { ProofModal } from "../components/ProofModal";
import { WalletConnect } from "../components/WalletConnect";
import { useOnline } from "../hooks/useOnline";

interface Props {
  onBack: () => void;
}

type ChainHistory = { address: string; entries: LeaderboardEntry[] };

function short(address: string): string {
  return `${address.slice(0, 8)}…${address.slice(-5)}`;
}

function shortHash(hash: string): string {
  return `${hash.slice(0, 8)}…${hash.slice(-6)}`;
}

function dateTime(at: number | undefined): string {
  return at !== undefined && Number.isFinite(at) ? new Date(at).toLocaleString() : "Time unavailable";
}

function proofEntry(entry: HistoryEntry, address: string): LeaderboardEntry {
  return {
    seed: entry.seed,
    score: entry.score,
    kills: entry.kills ?? 0,
    seconds: entry.seconds ?? 0,
    survivedQDay: entry.survivedQDay ?? false,
    level: entry.level ?? 0,
    address: entry.address ?? address,
    txHash: entry.txHash,
    height: Number(entry.height ?? 0),
  };
}

export function History({ onBack }: Props) {
  const wallet = useWallet();
  const online = useOnline();
  const [chainHistory, setChainHistory] = useState<ChainHistory>();
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [actionError, setActionError] = useState("");
  const [checkingHash, setCheckingHash] = useState("");
  const [copiedHash, setCopiedHash] = useState("");
  const [filter, setFilter] = useState<HistoryFilter>("all");
  const [sort, setSort] = useState<HistorySort>("newest");
  const [visibleCount, setVisibleCount] = useState(100);
  const [proofFor, setProofFor] = useState<LeaderboardEntry>();
  const [, setRecordsVersion] = useState(0);

  const load = useCallback(async () => {
    const address = wallet.address;
    if (!address) return;
    setLoading(true);
    setLoadError("");
    setChainHistory(undefined);
    if (!REGISTRY_ADDRESS) {
      setLoadError("The score registry is not configured in this build.");
      setLoading(false);
      return;
    }
    try {
      const entries = await fetchWalletHistory({ restUrl: REST_URL, registry: REGISTRY_ADDRESS, address });
      const local = recordsStore.load(address).sealed;
      let updated = false;
      for (const entry of entries) {
        const saved = local.find((candidate) => candidate.txHash === entry.txHash);
        if (saved && saved.status !== "sealed") {
          recordsStore.updateSealedStatus(address, entry.txHash, "sealed", String(entry.height));
          updated = true;
        }
      }
      if (updated) setRecordsVersion((version) => version + 1);
      setChainHistory({ address, entries });
    } catch (reason) {
      setLoadError(reason instanceof Error ? reason.message : "Could not load upload history from QoreChain.");
    } finally {
      setLoading(false);
    }
  }, [wallet.address]);

  useEffect(() => {
    if (wallet.address && online) void load();
    else {
      setChainHistory(undefined);
      setLoading(false);
      setLoadError("");
    }
  }, [load, online, wallet.address]);

  const localEntries = wallet.address ? recordsStore.load(wallet.address).sealed : [];
  const chainEntries = chainHistory && chainHistory.address === wallet.address ? chainHistory.entries : [];
  const allEntries = useMemo(() => mergeHistory(localEntries, chainEntries), [chainEntries, localEntries]);
  const entries = useMemo(() => filterAndSortHistory(allEntries, filter, sort), [allEntries, filter, sort]);
  const lastUpload = allEntries.reduce<number | undefined>(
    (latest, entry) => (entry.at !== undefined && (latest === undefined || entry.at > latest) ? entry.at : latest),
    undefined,
  );
  const bestSealed = allEntries.reduce(
    (best, entry) => (entry.status === "sealed" ? Math.max(best, entry.score) : best),
    0,
  );

  const copy = async (txHash: string): Promise<void> => {
    setActionError("");
    try {
      await navigator.clipboard.writeText(txHash);
      setCopiedHash(txHash);
    } catch {
      setActionError("Could not copy the transaction hash. You can open the raw transaction instead.");
    }
  };

  const recheck = async (entry: HistoryEntry): Promise<void> => {
    const address = wallet.address;
    if (!address || !online || !REGISTRY_ADDRESS) return;
    setCheckingHash(entry.txHash);
    setActionError("");
    try {
      const read = await readBackTx(REST_URL, entry.txHash, { attempts: 2, delayMs: 500 });
      const decoded = read.memo ? decodeRecord(read.memo) : undefined;
      if (
        !read.found ||
        read.code !== 0 ||
        !decoded ||
        decoded.score !== entry.score ||
        decoded.seed !== entry.seed ||
        read.signer?.trim().toLowerCase() !== address ||
        read.recipient !== REGISTRY_ADDRESS
      ) {
        setActionError("The transaction is not confirmed as this wallet's score record yet.");
        return;
      }
      const verified = await fetchWalletHistory({
        restUrl: REST_URL,
        registry: REGISTRY_ADDRESS,
        address,
      });
      const status =
        verified.some((candidate) => candidate.txHash === entry.txHash) &&
        hasHybridExtension(read.extensionTypes) &&
        read.hybridVerified
          ? "sealed"
          : "recorded";
      recordsStore.updateSealedStatus(address, entry.txHash, status, read.height);
      setRecordsVersion((version) => version + 1);
      if (status === "sealed") void load();
    } catch (reason) {
      setActionError(reason instanceof Error ? reason.message : "Could not re-check this transaction.");
    } finally {
      setCheckingHash("");
    }
  };

  const setHistoryFilter = (value: HistoryFilter): void => {
    setFilter(value);
    setVisibleCount(100);
  };

  return (
    <main className="history-screen">
      <header className="history-head">
        <div>
          <span className="eyebrow">QORECHAIN · DIANA TESTNET</span>
          <h1>My uploads</h1>
          {wallet.address ? <p>Wallet {short(wallet.address)}</p> : null}
        </div>
        {wallet.address ? <WalletConnect /> : null}
      </header>

      {!wallet.address ? (
        <section className="history-state">
          <p>Connect a wallet to see its score uploads. Guest uploads stay on this device.</p>
          <WalletConnect />
        </section>
      ) : (
        <>
          <section className="history-summary" aria-label="Upload summary">
            <div>
              <span>UPLOADS</span>
              <b>{allEntries.length}</b>
            </div>
            <div>
              <span>BEST SEALED SCORE</span>
              <b>{bestSealed.toLocaleString("en-US")}</b>
            </div>
            <div>
              <span>LAST UPLOAD</span>
              <b>{dateTime(lastUpload)}</b>
            </div>
          </section>

          {!online ? (
            <p className="history-banner" role="status">
              Offline — showing uploads saved on this device.
            </p>
          ) : null}
          {online && loading ? (
            <p className="history-banner" role="status">
              Loading wallet history from QoreChain…
            </p>
          ) : null}
          {online && loadError ? (
            <div className="history-error" role="alert">
              <p>{loadError}</p>
              <button type="button" className="btn btn-quiet" onClick={() => void load()} disabled={loading}>
                RETRY
              </button>
            </div>
          ) : null}

          <div className="history-toolbar">
            <div className="leaderboard-tabs" aria-label="Filter uploads">
              {(["all", "sealed", "daily"] as const).map((value) => (
                <button
                  key={value}
                  type="button"
                  className={filter === value ? "active" : ""}
                  aria-pressed={filter === value}
                  onClick={() => setHistoryFilter(value)}
                >
                  {value === "all" ? "ALL" : value === "sealed" ? "SEALED" : "DAILY"}
                </button>
              ))}
            </div>
            <label>
              Sort
              <select value={sort} onChange={(event) => setSort(event.target.value as HistorySort)}>
                <option value="newest">Newest</option>
                <option value="score">Score</option>
              </select>
            </label>
            <button
              type="button"
              className="wallet-connect-btn"
              onClick={() => void load()}
              disabled={!online || loading}
            >
              {loading ? "READING…" : "REFRESH"}
            </button>
          </div>

          {actionError ? (
            <p className="history-error" role="alert">
              {actionError}
            </p>
          ) : null}

          {entries.length === 0 ? (
            loading ? (
              <div className="history-state">Loading your uploads…</div>
            ) : loadError ? null : (
              <div className="history-state">No uploads yet. Finish a run and press Upload score.</div>
            )
          ) : (
            <>
              <div className="history-table-wrap">
                <table className="history-table">
                  <thead>
                    <tr>
                      <th>UPLOADED</th>
                      <th>SCORE</th>
                      <th>SURVIVAL</th>
                      <th>LEVEL</th>
                      <th>MODE</th>
                      <th>STATUS</th>
                      <th>TRANSACTION</th>
                      <th>ACTIONS</th>
                    </tr>
                  </thead>
                  <tbody>
                    {entries.slice(0, visibleCount).map((entry) => (
                      <tr key={entry.txHash}>
                        <td data-label="Uploaded">{dateTime(entry.at)}</td>
                        <td data-label="Score" className="score-cell">
                          {entry.score.toLocaleString("en-US")}
                        </td>
                        <td data-label="Survival">{entry.seconds === undefined ? "—" : clock(entry.seconds)}</td>
                        <td data-label="Level">{entry.level ?? "—"}</td>
                        <td data-label="Mode">
                          {isDailyHistoryEntry(entry) ? "Daily" : "Random"}
                          {entry.survivedQDay ? <small className="history-survivor">Q-DAY SURVIVOR</small> : null}
                        </td>
                        <td data-label="Status">
                          <span className={`history-status history-status-${entry.status}`}>
                            {entry.status === "sealed"
                              ? "Sealed"
                              : entry.status === "recorded"
                                ? "Recorded"
                                : "Submitted"}
                          </span>
                        </td>
                        <td data-label="Transaction">
                          <code>{shortHash(entry.txHash)}</code>{" "}
                          <button
                            type="button"
                            className="btn btn-quiet btn-small"
                            aria-label={`Copy transaction hash ${shortHash(entry.txHash)}`}
                            onClick={() => void copy(entry.txHash)}
                          >
                            {copiedHash === entry.txHash ? "Copied" : "Copy"}
                          </button>
                        </td>
                        <td data-label="Actions" className="history-actions">
                          <button
                            type="button"
                            className="btn btn-quiet btn-small"
                            onClick={() => setProofFor(proofEntry(entry, wallet.address!))}
                          >
                            VERIFY
                          </button>
                          {entry.status === "submitted" ? (
                            <button
                              type="button"
                              className="btn btn-quiet btn-small"
                              onClick={() => void recheck(entry)}
                              disabled={!online || checkingHash === entry.txHash}
                            >
                              {checkingHash === entry.txHash ? "CHECKING…" : "RE-CHECK"}
                            </button>
                          ) : null}
                          <a
                            className="history-raw-link"
                            href={restTxUrl(entry.txHash)}
                            target="_blank"
                            rel="noreferrer"
                          >
                            Open raw tx
                          </a>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {entries.length > visibleCount ? (
                <button
                  type="button"
                  className="btn btn-quiet history-more"
                  onClick={() => setVisibleCount((count) => count + 100)}
                >
                  LOAD MORE
                </button>
              ) : null}
            </>
          )}
        </>
      )}

      <button type="button" className="btn btn-quiet leaderboard-back" onClick={onBack}>
        ← BACK TO HANGAR
      </button>
      {proofFor ? <ProofModal entry={proofFor} onClose={() => setProofFor(undefined)} /> : null}
    </main>
  );
}
