// Reading a committed transaction back from the chain over REST. The REST API is the only source
// of truth the game uses to call a run "sealed"; the wallet's own answer is not enough.
import { defaultSleep, type Sleep } from "./wallet";

export interface ReadBack {
  found: boolean;
  code?: number;
  height?: string;
  memo?: string;
  signatures?: number;
  /** Type URLs of the transaction body's extension options (critical and non-critical). */
  extensionTypes: string[];
  /** The chain emitted a pqc_hybrid_verify event with status "verified" for this transaction. */
  hybridVerified: boolean;
  /** Sender and recipient of the first message, when it is a bank send. */
  signer?: string;
  recipient?: string;
}

export interface PqcAccount {
  found: boolean;
  possessionProven: boolean;
}

export interface ReadBackOptions {
  fetchImpl?: typeof fetch;
  sleep?: Sleep;
  attempts?: number;
  delayMs?: number;
}

interface TxResponseJson {
  tx_response?: {
    code?: number;
    height?: string;
    events?: Array<{ type?: string; attributes?: Array<{ key?: string; value?: string }> }>;
  };
  tx?: {
    body?: {
      memo?: string;
      messages?: Array<Record<string, unknown>>;
      extension_options?: Array<{ "@type"?: string }>;
      non_critical_extension_options?: Array<{ "@type"?: string }>;
    };
    signatures?: string[];
  };
}

/** True when the events hold `pqc_hybrid_verify` with `status` = `verified`, as the QoreChain docs describe. */
export function hasVerifiedHybridEvent(
  events: Array<{ type?: string; attributes?: Array<{ key?: string; value?: string }> }> | undefined,
): boolean {
  return Boolean(
    events?.some(
      (event) =>
        event.type === "pqc_hybrid_verify" &&
        event.attributes?.some((attribute) => attribute.key === "status" && attribute.value === "verified"),
    ),
  );
}

/** First message of a transaction body as a bank send: who sent it and who received it. */
export function bankSendParties(messages: Array<Record<string, unknown>> | undefined): {
  signer?: string;
  recipient?: string;
} {
  const first = messages?.[0];
  if (!first) return {};
  const from = first.from_address ?? first.fromAddress;
  const to = first.to_address ?? first.toAddress;
  return {
    ...(typeof from === "string" ? { signer: from } : {}),
    ...(typeof to === "string" ? { recipient: to } : {}),
  };
}

/** Fetch the committed transaction, retrying while the node indexes it. */
export async function readBackTx(restUrl: string, txHash: string, opts: ReadBackOptions = {}): Promise<ReadBack> {
  const fetchImpl = opts.fetchImpl ?? fetch;
  const sleep = opts.sleep ?? defaultSleep;
  const attempts = opts.attempts ?? 6;
  const delayMs = opts.delayMs ?? 1500;
  const hash = txHash.replace(/^0x/i, "").toUpperCase();

  for (let i = 0; i < attempts; i++) {
    try {
      const res = await fetchImpl(`${restUrl}/cosmos/tx/v1beta1/txs/${hash}`);
      if (res.ok) {
        const json = (await res.json()) as TxResponseJson;
        const body = json.tx?.body;
        const extensionTypes = [...(body?.extension_options ?? []), ...(body?.non_critical_extension_options ?? [])]
          .map((x) => x["@type"])
          .filter((t): t is string => typeof t === "string");
        return {
          found: true,
          ...(json.tx_response?.code !== undefined ? { code: json.tx_response.code } : {}),
          ...(json.tx_response?.height !== undefined ? { height: json.tx_response.height } : {}),
          ...(body?.memo !== undefined ? { memo: body.memo } : {}),
          ...(json.tx?.signatures ? { signatures: json.tx.signatures.length } : {}),
          extensionTypes,
          hybridVerified: hasVerifiedHybridEvent(json.tx_response?.events),
          ...bankSendParties(body?.messages),
        };
      }
    } catch {
      // network or proxy hiccup: fall through to the retry
    }
    if (i < attempts - 1) await sleep(delayMs);
  }
  return { found: false, extensionTypes: [], hybridVerified: false };
}

/**
 * The account's post-quantum key record (`found`, `possession_proven`), from the endpoint the QoreChain
 * key-binding guide names. Informational: undefined when it cannot be read.
 */
export async function readPqcAccount(
  restUrl: string,
  address: string,
  fetchImpl: typeof fetch = fetch,
): Promise<PqcAccount | undefined> {
  try {
    const res = await fetchImpl(`${restUrl}/qorechain/pqc/v1/account/${address}`);
    if (!res.ok) return undefined;
    const json = (await res.json()) as Record<string, unknown>;
    const inner = (typeof json.account === "object" && json.account !== null ? json.account : {}) as Record<
      string,
      unknown
    >;
    const pick = (key: string): unknown => json[key] ?? inner[key];
    const found = pick("found");
    const proven = pick("possession_proven");
    if (typeof found !== "boolean" && typeof proven !== "boolean") return undefined;
    return { found: found === true, possessionProven: proven === true };
  } catch {
    return undefined;
  }
}

/** Spendable balance of one denom, or undefined when the read fails. */
export async function readBalance(
  restUrl: string,
  address: string,
  denom = "uqor",
  fetchImpl: typeof fetch = fetch,
): Promise<bigint | undefined> {
  try {
    const res = await fetchImpl(`${restUrl}/cosmos/bank/v1beta1/balances/${address}`);
    if (!res.ok) return undefined;
    const json = (await res.json()) as { balances?: Array<{ denom: string; amount: string }> };
    return BigInt(json.balances?.find((b) => b.denom === denom)?.amount ?? "0");
  } catch {
    return undefined;
  }
}
