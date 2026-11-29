import { afterEach, describe, expect, it, vi } from "vitest";
import {
  entriesFromPage,
  fetchQorechainLeaderboard,
  fetchWalletHistory,
  type LeaderboardOptions,
} from "../src/chain/leaderboard";
import { isQorAddress } from "../src/chain/config";
import { encodeRecord } from "../src/siege/record";
import type { RunSummary } from "../src/siege/types";

const REGISTRY = "qor1registryaddressforscorerecordsonly0000000";
const run: RunSummary = {
  seed: 20600,
  score: 12500,
  kills: 120,
  seconds: 170,
  survivedQDay: true,
  level: 12,
  threatLevel: 5,
  coins: 40,
  gameVersion: "2.1.0-space-2d",
};
const hybrid = "/qorechain.pqc.v1.PQCHybridSignature";
const WALLET = "qor1v3cu4x2zfmp6djtnpqgcewpanwuyur288hapuk";

interface TxOptions {
  code?: number;
  verified?: boolean;
  extension?: string;
  to?: string;
  messages?: number;
  timestamp?: string;
}

function tx(memo: string, address: string, options: TxOptions = {}) {
  const message = {
    "@type": "/cosmos.bank.v1beta1.MsgSend",
    from_address: address,
    to_address: options.to ?? REGISTRY,
  };
  return {
    body: {
      memo,
      messages: Array.from({ length: options.messages ?? 1 }, () => message),
      extension_options: [],
      non_critical_extension_options: [{ "@type": options.extension ?? hybrid }],
    },
    response: {
      code: options.code ?? 0,
      height: "120",
      txhash: `${address.slice(-6)}HASH`,
      ...(options.timestamp ? { timestamp: options.timestamp } : {}),
      events:
        options.verified === false
          ? []
          : [{ type: "pqc_hybrid_verify", attributes: [{ key: "status", value: "verified" }] }],
    },
  };
}

type Tx = ReturnType<typeof tx>;
const page = (txs: Tx[], total = txs.length) => ({
  txs,
  tx_responses: txs.map((entry) => entry.response),
  total: String(total),
});
const jsonFetch = (body: unknown) => (async () => Response.json(body)) as typeof fetch;

const base = (fetchImpl: typeof fetch, over: Partial<LeaderboardOptions> = {}): LeaderboardOptions => ({
  restUrl: "/lcd",
  registry: REGISTRY,
  kind: "overall",
  dailySeed: run.seed,
  fetchImpl,
  ...over,
});

describe("QoreChain leaderboard filtering", () => {
  it("returns only valid verified history for the requested wallet", async () => {
    const mine = tx(encodeRecord(run), WALLET);
    const other = tx(encodeRecord({ ...run, score: 99999 }), "qor1anotherwallet");
    const failed = tx(encodeRecord({ ...run, score: 88888 }), WALLET, { code: 4 });
    const unverified = tx(encodeRecord({ ...run, score: 77777 }), WALLET, { verified: false });
    const forged = tx(encodeRecord(run).replace(/\|[0-9a-f]+$/, "|00000000"), WALLET);
    const bundled = tx(encodeRecord(run), WALLET, { messages: 2 });
    const history = await fetchWalletHistory({
      restUrl: "/lcd",
      registry: REGISTRY,
      address: WALLET,
      fetchImpl: jsonFetch(page([mine, other, failed, unverified, forged, bundled])),
    });
    expect(history).toHaveLength(1);
    expect(history[0]).toMatchObject({ address: WALLET, score: run.score });
  });

  it("searches sender and registry together and falls back to repeated events", async () => {
    const urls: string[] = [];
    const fetchImpl = (async (url: string) => {
      urls.push(String(url));
      return urls.length === 1 ? new Response("bad request", { status: 400 }) : Response.json(page([]));
    }) as typeof fetch;
    await fetchWalletHistory({ restUrl: "/lcd", registry: REGISTRY, address: WALLET, fetchImpl });
    const query = new URL(urls[0]!, "https://example.test");
    const events = new URL(urls[1]!, "https://example.test").searchParams.getAll("events");
    expect(query.searchParams.get("query")).toBe(`transfer.sender='${WALLET}' AND transfer.recipient='${REGISTRY}'`);
    expect(events).toEqual([`transfer.sender='${WALLET}'`, `transfer.recipient='${REGISTRY}'`]);
  });

  it("exposes page validation with its transaction timestamp", () => {
    const timestamp = "2026-11-28T12:30:00Z";
    const entry = entriesFromPage(page([tx(encodeRecord(run), WALLET, { timestamp })]), REGISTRY);
    expect(entry).toHaveLength(1);
    expect(entry[0]).toMatchObject({ address: WALLET, score: run.score, timestamp });
  });

  it("rejects an invalid address for wallet history", async () => {
    await expect(
      fetchWalletHistory({
        restUrl: "/lcd",
        registry: REGISTRY,
        address: "not-an-address",
        fetchImpl: jsonFetch(page([])),
      }),
    ).rejects.toThrow("valid QoreChain wallet address");
  });

  it("includes only successful, matching, hybrid-verified score records sent to the registry", async () => {
    const valid = tx(encodeRecord(run), "qor1playerexampleaddress");
    const unverified = tx(encodeRecord({ ...run, score: 99999 }), "qor1unverifiedaddress", { verified: false });
    const wrongExtension = tx(encodeRecord({ ...run, score: 88888 }), "qor1classicaladdress", {
      extension: "/cosmos.tx.v1beta1.Other",
    });
    const failed = tx(encodeRecord({ ...run, score: 77777 }), "qor1failedaddress", { code: 5 });
    const elsewhere = tx(encodeRecord({ ...run, score: 66666 }), "qor1elsewhereaddress", { to: "qor1notregistry" });
    const bundled = tx(encodeRecord({ ...run, score: 55555 }), "qor1bundledaddress", { messages: 2 });
    const notARecord = tx("hello world", "qor1chatteraddress");
    const forgedChecksum = tx(encodeRecord(run).replace(/\|[0-9a-f]+$/, "|00000000"), "qor1forgeraddress");
    const all = [valid, unverified, wrongExtension, failed, elsewhere, bundled, notARecord, forgedChecksum];
    const result = await fetchQorechainLeaderboard(base(jsonFetch(page(all))));
    expect(result.scanned).toBe(all.length);
    expect(result.entries).toHaveLength(1);
    expect(result.entries[0]).toMatchObject({ address: "qor1playerexampleaddress", score: run.score, seed: run.seed });
  });

  it("filters daily records by the shared seed but keeps any sealed run overall", async () => {
    const a = tx(encodeRecord(run), "qor1playerA");
    const b = tx(encodeRecord({ ...run, seed: run.seed + 1, score: run.score + 100 }), "qor1playerB");
    const fetchImpl = jsonFetch(page([a, b]));
    const daily = await fetchQorechainLeaderboard(base(fetchImpl, { kind: "daily" }));
    const overall = await fetchQorechainLeaderboard(base(fetchImpl));
    expect(daily.entries.map((entry) => entry.address)).toEqual(["qor1playerA"]);
    expect(overall.entries.map((entry) => entry.address)).toEqual(["qor1playerB", "qor1playerA"]);
  });

  it("keeps only each player's best record", async () => {
    const low = tx(encodeRecord({ ...run, score: 1000 }), "qor1sameplayer");
    const high = tx(encodeRecord({ ...run, score: 9000 }), "qor1sameplayer");
    const result = await fetchQorechainLeaderboard(base(jsonFetch(page([low, high]))));
    expect(result.entries).toHaveLength(1);
    expect(result.entries[0]?.score).toBe(9000);
  });

  it("asks the chain for transfers to the registry, newest first", async () => {
    const urls: string[] = [];
    const fetchImpl = (async (url: string) => {
      urls.push(decodeURIComponent(String(url)));
      return Response.json(page([]));
    }) as typeof fetch;
    await fetchQorechainLeaderboard(base(fetchImpl));
    expect(urls).toHaveLength(1);
    expect(urls[0]).toContain(`transfer.recipient='${REGISTRY}'`);
    expect(urls[0]).toContain("order_by=ORDER_BY_DESC");
    expect(urls[0]).not.toContain("message.action");
  });

  it("retries with the older `events` parameter when the node refuses `query`", async () => {
    const urls: string[] = [];
    const fetchImpl = (async (url: string) => {
      const u = decodeURIComponent(String(url));
      urls.push(u);
      return u.includes("query=")
        ? new Response("bad request", { status: 400 })
        : Response.json(page([tx(encodeRecord(run), "qor1playerA")]));
    }) as typeof fetch;
    const result = await fetchQorechainLeaderboard(base(fetchImpl));
    expect(urls).toHaveLength(2);
    expect(urls[1]).toContain("events=");
    expect(result.entries).toHaveLength(1);
  });

  it("reads more pages while the chain says there are more, and reports when it stops", async () => {
    let calls = 0;
    const full = Array.from({ length: 100 }, (_, i) => tx(encodeRecord({ ...run, score: 1000 + i }), `qor1player${i}`));
    const fetchImpl = (async () => {
      calls++;
      return Response.json(page(full, 10_000));
    }) as typeof fetch;
    const result = await fetchQorechainLeaderboard(base(fetchImpl));
    expect(calls).toBe(5);
    expect(result.truncated).toBe(true);
    expect(result.scanned).toBe(500);
    expect(result.entries.length).toBeLessThanOrEqual(50);
  });

  it("calls fetch the way the browser requires (not as a method of another object)", async () => {
    // The browser's fetch throws "Illegal invocation" when `this` is anything but the window or undefined.
    const strictFetch = function (this: unknown): Promise<Response> {
      if (this !== undefined && this !== globalThis) throw new TypeError("Illegal invocation");
      return Promise.resolve(Response.json(page([])));
    } as unknown as typeof fetch;
    await expect(fetchQorechainLeaderboard(base(strictFetch))).resolves.toMatchObject({ scanned: 0 });
  });

  it("throws a clear error when the REST endpoint fails", async () => {
    const fetchImpl = (async () => new Response("unavailable", { status: 503 })) as typeof fetch;
    await expect(fetchQorechainLeaderboard(base(fetchImpl))).rejects.toThrow("HTTP 503");
  });

  it("returns an empty list, not made-up entries, when nothing has been sealed", async () => {
    const result = await fetchQorechainLeaderboard(base(jsonFetch(page([]))));
    expect(result).toEqual({ entries: [], scanned: 0, truncated: false });
  });
});

describe("registry address check", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("accepts a qor1 address and rejects mistakes", () => {
    expect(isQorAddress("qor1v3cu4x2zfmp6djtnpqgcewpanwuyur288hapuk")).toBe(true);
    expect(isQorAddress("cosmos1v3cu4x2zfmp6djtnpqgcewpanwuyur288hapuk")).toBe(false);
    expect(isQorAddress("qor1short")).toBe(false);
    expect(isQorAddress("")).toBe(false);
    expect(isQorAddress(undefined)).toBe(false);
  });

  it("uses the built-in registry for an empty variable and allows a set variable to override it", async () => {
    vi.resetModules();
    vi.stubEnv("VITE_QDS_REGISTRY_ADDRESS", "   ");
    let config = await import("../src/chain/config");
    expect(config.REGISTRY_ADDRESS).toBe(config.DEFAULT_REGISTRY_ADDRESS);

    vi.resetModules();
    vi.stubEnv("VITE_QDS_REGISTRY_ADDRESS", "qor1v3cu4x2zfmp6djtnpqgcewpanwuyur288hapuk");
    config = await import("../src/chain/config");
    expect(config.REGISTRY_ADDRESS).toBe("qor1v3cu4x2zfmp6djtnpqgcewpanwuyur288hapuk");
  });
});
