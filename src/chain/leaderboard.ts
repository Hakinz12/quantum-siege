// The leaderboard is built only from transactions the chain itself returns. Nothing here is made up: if the
// chain cannot be reached, or nobody has sealed a score yet, the screen says exactly that.
//
// How records are found: every sealed score is a 1 uqor bank transfer to the score registry address, with
// the run record in the memo. So the question to ask the chain is "which transfers went to the registry?".
// Each answer is then checked before it counts:
//   - the transaction succeeded (code 0)
//   - its memo is a valid Quantum Siege record whose checksum matches
//   - it carries the PQCHybridSignature extension
//   - the chain emitted pqc_hybrid_verify with status "verified"
//   - it is a single bank send from some account to the registry
// A record is a signed claim made by the player. The chain proves who sent it and that the hybrid signature
// verified; it cannot prove the run was played fairly, and the screen says so.
import { decodeRecord } from "../siege/record";
import type { RunSummary } from "../siege/types";
import { hasHybridExtension } from "./hybrid";
import { bankSendParties, hasVerifiedHybridEvent } from "./readback";
import { isQorAddress } from "./config";

export interface LeaderboardEntry extends RunSummary {
  address: string;
  txHash: string;
  height: number;
  timestamp?: string;
}
export type LeaderboardKind = "daily" | "overall";

interface SearchTx {
  body?: {
    memo?: string;
    messages?: Array<Record<string, unknown>>;
    extension_options?: Array<{ "@type"?: string }>;
    non_critical_extension_options?: Array<{ "@type"?: string }>;
  };
}

interface SearchResponse {
  txs?: SearchTx[];
  tx_responses?: Array<{
    code?: number;
    height?: string;
    txhash?: string;
    timestamp?: string;
    events?: Array<{ type?: string; attributes?: Array<{ key?: string; value?: string }> }>;
  }>;
  total?: string;
}

export interface LeaderboardResult {
  entries: LeaderboardEntry[];
  /** Transfers to the registry that the chain returned. */
  scanned: number;
  /** True when the page limit was reached, so older records may be missing. */
  truncated: boolean;
}

export interface LeaderboardOptions {
  restUrl: string;
  /** The score registry address every record is sent to. */
  registry: string;
  kind: LeaderboardKind;
  /** Today's shared seed, used by the daily view. */
  dailySeed: number;
  fetchImpl?: typeof fetch;
}

export interface WalletHistoryOptions {
  restUrl: string;
  registry: string;
  address: string;
  fetchImpl?: typeof fetch;
}

const PAGE_SIZE = 100;
const MAX_PAGES = 5;

/**
 * One page of transfers to the registry. Newer Cosmos SDK versions take a `query` parameter and older ones
 * take `events`; the second is tried when the first is refused, so either node generation works.
 */
async function searchPage(
  options: Required<Pick<LeaderboardOptions, "restUrl" | "registry">> & {
    fetchImpl: typeof fetch;
    conditions?: string[];
  },
  page: number,
): Promise<SearchResponse> {
  const conditions = options.conditions ?? [`transfer.recipient='${options.registry}'`];
  const common = { order_by: "ORDER_BY_DESC" };
  const query = new URLSearchParams({
    query: conditions.join(" AND "),
    page: String(page),
    limit: String(PAGE_SIZE),
    ...common,
  });
  const events = new URLSearchParams();
  for (const condition of conditions) events.append("events", condition);
  events.append("pagination.limit", String(PAGE_SIZE));
  events.append("pagination.offset", String((page - 1) * PAGE_SIZE));
  events.append("order_by", "ORDER_BY_DESC");
  const attempts = [query, events];
  // Called as a plain function: the browser's own fetch throws "Illegal invocation" when it is called as a method.
  const { fetchImpl } = options;
  let lastStatus = 0;
  for (const params of attempts) {
    const response = await fetchImpl(`${options.restUrl}/cosmos/tx/v1beta1/txs?${params.toString()}`);
    if (response.ok) return (await response.json()) as SearchResponse;
    lastStatus = response.status;
    // Server errors will not change with another parameter name; stop at once.
    if (response.status >= 500) break;
  }
  throw new Error(`QoreChain transaction search returned HTTP ${lastStatus}.`);
}

export function entriesFromPage(json: SearchResponse, registry: string): LeaderboardEntry[] {
  const txs = json.txs ?? [];
  const responses = json.tx_responses ?? [];
  const found: LeaderboardEntry[] = [];
  for (let i = 0; i < Math.min(txs.length, responses.length); i++) {
    const tx = txs[i]!;
    const result = responses[i]!;
    if (result.code !== 0) continue;
    const record = typeof tx.body?.memo === "string" ? decodeRecord(tx.body.memo) : undefined;
    if (!record) continue;
    const extensionTypes = [...(tx.body?.extension_options ?? []), ...(tx.body?.non_critical_extension_options ?? [])]
      .map((extension) => extension["@type"])
      .filter((type): type is string => typeof type === "string");
    if (!hasHybridExtension(extensionTypes)) continue;
    if (!hasVerifiedHybridEvent(result.events)) continue;
    if ((tx.body?.messages?.length ?? 0) !== 1) continue;
    const { signer, recipient } = bankSendParties(tx.body?.messages);
    if (!signer || recipient !== registry || !result.txhash) continue;
    found.push({
      ...record,
      address: signer,
      txHash: result.txhash,
      height: Number(result.height ?? 0),
      ...(result.timestamp !== undefined ? { timestamp: result.timestamp } : {}),
    });
  }
  return found;
}

export async function fetchQorechainLeaderboard(options: LeaderboardOptions): Promise<LeaderboardResult> {
  const fetchImpl = options.fetchImpl ?? fetch;
  const found: LeaderboardEntry[] = [];
  let scanned = 0;
  let truncated = false;

  for (let page = 1; page <= MAX_PAGES; page++) {
    const json = await searchPage({ restUrl: options.restUrl, registry: options.registry, fetchImpl }, page);
    scanned += (json.txs ?? []).length;

    found.push(
      ...entriesFromPage(json, options.registry).filter(
        (entry) => options.kind !== "daily" || entry.seed === options.dailySeed,
      ),
    );

    const txs = json.txs ?? [];
    const total = Number(json.total);
    if (txs.length < PAGE_SIZE || (Number.isFinite(total) && page * PAGE_SIZE >= total)) break;
    if (page === MAX_PAGES) truncated = true;
  }

  // Keep each player's best record in the chosen view.
  const best = new Map<string, LeaderboardEntry>();
  for (const entry of found) {
    const previous = best.get(entry.address);
    if (
      !previous ||
      entry.score > previous.score ||
      (entry.score === previous.score && entry.seconds > previous.seconds)
    ) {
      best.set(entry.address, entry);
    }
  }
  const entries = [...best.values()]
    .sort((a, b) => b.score - a.score || b.seconds - a.seconds || b.height - a.height)
    .slice(0, 50);
  return { entries, scanned, truncated };
}

/** Returns verified score records sent by one wallet, newest first (up to the latest 500 transfers). */
export async function fetchWalletHistory(options: WalletHistoryOptions): Promise<LeaderboardEntry[]> {
  if (!isQorAddress(options.address)) throw new Error("A valid QoreChain wallet address is required.");
  const fetchImpl = options.fetchImpl ?? fetch;
  const history: LeaderboardEntry[] = [];

  for (let page = 1; page <= MAX_PAGES; page++) {
    const json = await searchPage(
      {
        restUrl: options.restUrl,
        registry: options.registry,
        fetchImpl,
        conditions: [`transfer.sender='${options.address}'`, `transfer.recipient='${options.registry}'`],
      },
      page,
    );
    const entries = entriesFromPage(json, options.registry);
    history.push(...entries.filter((entry) => entry.address === options.address));

    const txs = json.txs ?? [];
    const total = Number(json.total);
    if (txs.length < PAGE_SIZE || (Number.isFinite(total) && page * PAGE_SIZE >= total)) break;
  }

  return history;
}
