import { describe, expect, it } from "vitest";
import { HYBRID_SIG_TYPE_URL } from "@qorechain/sdk";
import type { QorexNativeProvider } from "@qorechain/qorex-types";
import { MAX_MEMO_BYTES, memoBytes, sealRecord, type SealStep } from "../src/chain/passport";

const ADDR = "qor1v3cu4x2zfmp6djtnpqgcewpanwuyur288hapuk";
const HASH = "ABCDEF0123456789";
const MEMO = "QDS2|123|4560|88|120|1|7|1|0|deadbeef";
const REGISTRY = "qor1registryaddressforscorerecordsonly0000000";

/** Reads the two address strings out of an encoded MsgSend (protobuf fields 1 and 2). */
function sendParties(value: Uint8Array): { from: string; to: string } {
  const strings: string[] = [];
  let i = 0;
  while (i < value.length && strings.length < 2) {
    const tag = value[i++]!;
    const len = value[i++]!;
    if (tag === 0x0a || tag === 0x12) strings.push(new TextDecoder().decode(value.slice(i, i + len)));
    i += len;
  }
  return { from: strings[0] ?? "", to: strings[1] ?? "" };
}

interface FakeOpts {
  caps?: string[];
  enableError?: Error;
  signError?: Error;
  res?: { txHash?: string; code?: number; height?: number; shield?: string };
}

function fakeWallet(o: FakeOpts = {}): {
  native: QorexNativeProvider;
  sent: Array<{ memo?: string; chainId: string }>;
  messages: Array<{ typeUrl: string; value: Uint8Array }>;
} {
  const sent: Array<{ memo?: string; chainId: string }> = [];
  const messages: Array<{ typeUrl: string; value: Uint8Array }> = [];
  const native = {
    isQoreX: true,
    capabilities: o.caps ?? ["getKey", "signDirect", "signAndBroadcast"],
    enable: async () => {
      if (o.enableError) throw o.enableError;
    },
    getKey: async () => ({ bech32Address: ADDR }),
    signAndBroadcast: async (req: {
      memo?: string;
      chainId: string;
      messages: Array<{ typeUrl: string; value: Uint8Array }>;
    }) => {
      messages.push(...req.messages);
      sent.push({ chainId: req.chainId, ...(req.memo !== undefined ? { memo: req.memo } : {}) });
      if (o.signError) throw o.signError;
      return { txHash: HASH, code: 0, height: 99, shield: "shielded", ...o.res };
    },
  } as unknown as QorexNativeProvider;
  return { native, sent, messages };
}

interface ChainOpts {
  balance?: string | "fail";
  tx?:
    | "missing"
    | {
        code?: number;
        memo?: string;
        ext?: string[];
        verified?: boolean;
        /** Sender and recipient the chain reports for the first message. Defaults to a self-send. */
        from?: string;
        to?: string;
      };
  /** Answer for the account's post-quantum key record. Omitted: the endpoint is not available. */
  pqc?: { found: boolean; possession_proven: boolean };
}

/** A fake REST API: balances plus the transaction read-back. */
function fakeRest(o: ChainOpts = {}): typeof fetch {
  return (async (url: string) => {
    const u = String(url);
    if (u.includes("/cosmos/bank/v1beta1/balances/")) {
      if (o.balance === "fail") return new Response("nope", { status: 500 });
      const amount = o.balance ?? "5000000";
      return Response.json({ balances: amount === "0" ? [] : [{ denom: "uqor", amount }] });
    }
    if (u.includes("/qorechain/pqc/v1/account/")) {
      return o.pqc ? Response.json(o.pqc) : new Response("not available", { status: 404 });
    }
    if (u.includes("/cosmos/tx/v1beta1/txs/")) {
      if (o.tx === "missing") return new Response("not found", { status: 404 });
      const t = o.tx ?? {};
      const ext = (t.ext ?? [HYBRID_SIG_TYPE_URL]).map((x) => ({ "@type": x }));
      return Response.json({
        tx_response: {
          code: t.code ?? 0,
          height: "99",
          events:
            t.verified === false
              ? []
              : [{ type: "pqc_hybrid_verify", attributes: [{ key: "status", value: "verified" }] }],
        },
        tx: {
          body: {
            memo: t.memo ?? MEMO,
            messages: [
              { "@type": "/cosmos.bank.v1beta1.MsgSend", from_address: t.from ?? ADDR, to_address: t.to ?? ADDR },
            ],
            extension_options: [],
            non_critical_extension_options: ext,
          },
          signatures: ["a"],
        },
      });
    }
    return new Response("?", { status: 404 });
  }) as typeof fetch;
}

const fast = { readBack: { attempts: 2, delayMs: 0 }, sleep: async () => {} };
const deps = (
  native: QorexNativeProvider | undefined,
  chain: ChainOpts = {},
  steps?: SealStep[],
  recipient?: string,
) => ({
  native,
  restUrl: "/lcd",
  recipient,
  fetchImpl: fakeRest(chain),
  ...fast,
  ...(steps ? { onStep: (s: SealStep) => steps.push(s) } : {}),
});

describe("memoBytes", () => {
  it("counts bytes, not characters", () => {
    expect(memoBytes("abc")).toBe(3);
    expect(memoBytes("é")).toBe(2);
  });
});

describe("sealRecord", () => {
  it("seals when the chain returns the same memo with the hybrid extension", async () => {
    const { native, sent } = fakeWallet();
    const steps: SealStep[] = [];
    const r = await sealRecord(MEMO, deps(native, {}, steps));
    expect(r.status).toBe("sealed");
    expect(sent).toEqual([{ chainId: "qorechain-diana", memo: MEMO }]);
    if (r.status === "sealed") {
      expect(r.txHash).toBe(HASH);
      expect(r.evidence).toMatchObject({
        code: 0,
        memoMatches: true,
        hybridExtension: true,
        hybridVerified: true,
        shield: "shielded",
      });
    }
    expect(steps.at(-1)).toMatchObject({ id: "readback", status: "ok" });
  });

  it("refuses a memo over the wallet limit without touching the wallet", async () => {
    const { native, sent } = fakeWallet();
    const r = await sealRecord("x".repeat(MAX_MEMO_BYTES + 1), deps(native));
    expect(r).toMatchObject({ status: "failed", reason: "memo-too-long" });
    expect(sent).toHaveLength(0);
  });

  it("reports a missing wallet", async () => {
    const r = await sealRecord(MEMO, { ...deps(undefined), waitMs: 0 });
    expect(r).toMatchObject({ status: "failed", reason: "no-wallet" });
  });

  it("reports a wallet without signAndBroadcast", async () => {
    const { native, sent } = fakeWallet({ caps: ["getKey", "signDirect"] });
    const r = await sealRecord(MEMO, deps(native));
    expect(r).toMatchObject({ status: "failed", reason: "no-capability" });
    expect(sent).toHaveLength(0);
  });

  it("reports a rejected connection", async () => {
    const { native } = fakeWallet({ enableError: new Error("User rejected the request") });
    expect(await sealRecord(MEMO, deps(native))).toMatchObject({ status: "failed", reason: "rejected" });
  });

  it("reports the wrong network", async () => {
    const { native } = fakeWallet({ enableError: new Error("chainId must equal the active network") });
    expect(await sealRecord(MEMO, deps(native))).toMatchObject({ status: "failed", reason: "wrong-network" });
  });

  it("stops before asking the wallet when the account has no QOR", async () => {
    const { native, sent } = fakeWallet();
    const r = await sealRecord(MEMO, deps(native, { balance: "0" }));
    expect(r).toMatchObject({ status: "failed", reason: "no-funds", address: ADDR });
    expect(sent).toHaveLength(0);
  });

  it("continues when the balance cannot be read", async () => {
    const { native } = fakeWallet();
    const steps: SealStep[] = [];
    const r = await sealRecord(MEMO, deps(native, { balance: "fail" }, steps));
    expect(r.status).toBe("sealed");
    expect(steps.find((s) => s.id === "balance" && s.status === "warn")).toBeDefined();
  });

  it("reports a rejected transaction", async () => {
    const { native } = fakeWallet({ signError: new Error("User denied transaction signature") });
    expect(await sealRecord(MEMO, deps(native))).toMatchObject({ status: "failed", reason: "rejected" });
  });

  it("reports insufficient funds from the wallet", async () => {
    const { native } = fakeWallet({ signError: new Error("insufficient funds for fee") });
    expect(await sealRecord(MEMO, deps(native))).toMatchObject({ status: "failed", reason: "no-funds" });
  });

  it("explains the chain's 'no PQC key' refusal in plain words", async () => {
    const { native } = fakeWallet({
      signError: new Error("account has no PQC key and classical fallback is disabled"),
    });
    const r = await sealRecord(MEMO, deps(native));
    expect(r).toMatchObject({ status: "failed", reason: "no-pqc-key" });
    if (r.status === "failed") expect(r.message).toMatch(/send any transaction from QoreX first/i);
  });

  it("tells a new account that QoreX will register its key, and still lets the upload go ahead", async () => {
    const { native, sent } = fakeWallet();
    const steps: SealStep[] = [];
    const r = await sealRecord(MEMO, deps(native, { pqc: { found: false, possession_proven: false } }, steps));
    expect(steps.find((s) => s.id === "pqckey")).toMatchObject({ status: "warn" });
    expect(sent).toHaveLength(1);
    // The pre-check is information only: the label still comes from the read-back.
    expect(r.status).toBe("sealed");
  });

  it("shows the key as on record when the chain already has it, and says nothing when it cannot be read", async () => {
    const withKey: SealStep[] = [];
    await sealRecord(MEMO, deps(fakeWallet().native, { pqc: { found: true, possession_proven: true } }, withKey));
    expect(withKey.find((s) => s.id === "pqckey")).toMatchObject({ status: "ok" });

    const unreadable: SealStep[] = [];
    await sealRecord(MEMO, deps(fakeWallet().native, {}, unreadable));
    expect(unreadable.find((s) => s.id === "pqckey")).toBeUndefined();
  });

  it("never seals a transaction the chain refused", async () => {
    const { native } = fakeWallet({ res: { code: 5 } });
    const r = await sealRecord(MEMO, deps(native));
    expect(r).toMatchObject({ status: "failed", reason: "chain-rejected", txHash: HASH });
  });

  it("never seals a classical-only commit", async () => {
    const { native } = fakeWallet({ res: { shield: "downgraded" } });
    expect(await sealRecord(MEMO, deps(native))).toMatchObject({ status: "failed", reason: "not-hybrid" });
  });

  it("stays 'submitted' when the read-back finds nothing", async () => {
    const { native } = fakeWallet();
    const r = await sealRecord(MEMO, deps(native, { tx: "missing" }));
    expect(r).toMatchObject({ status: "submitted", txHash: HASH });
  });

  it("stays 'submitted' when the memo on chain differs", async () => {
    const { native } = fakeWallet();
    const r = await sealRecord(MEMO, deps(native, { tx: { memo: "something else" } }));
    expect(r.status).toBe("submitted");
  });

  it("fails when the chain returns the transaction with a non-zero code", async () => {
    const { native } = fakeWallet();
    expect(await sealRecord(MEMO, deps(native, { tx: { code: 11 } }))).toMatchObject({
      status: "failed",
      reason: "chain-rejected",
    });
  });

  it("is only 'recorded', not 'sealed', when the hybrid extension is not visible", async () => {
    const { native } = fakeWallet();
    const r = await sealRecord(MEMO, deps(native, { tx: { ext: ["/cosmos.tx.v1beta1.Other"] } }));
    expect(r.status).toBe("recorded");
    if (r.status === "recorded") expect(r.evidence.hybridExtension).toBe(false);
  });
});

describe("hybrid verification read-back", () => {
  it("does not label a transaction sealed without the verified event", async () => {
    const { native } = fakeWallet();
    const r = await sealRecord(MEMO, deps(native, { tx: { verified: false } }));
    expect(r.status).toBe("recorded");
    if (r.status === "recorded") expect(r.evidence.hybridVerified).toBe(false);
  });
});

describe("the score registry", () => {
  it("sends the record to the registry address when one is configured", async () => {
    const { native, messages } = fakeWallet();
    await sealRecord(MEMO, deps(native, { tx: { to: REGISTRY } }, undefined, REGISTRY));
    expect(messages).toHaveLength(1);
    expect(sendParties(messages[0]!.value)).toEqual({ from: ADDR, to: REGISTRY });
  });

  it("sends it to the player's own address when no registry is configured", async () => {
    const { native, messages } = fakeWallet();
    await sealRecord(MEMO, deps(native));
    expect(sendParties(messages[0]!.value)).toEqual({ from: ADDR, to: ADDR });
  });

  it("seals when the chain shows the connected account sending to the registry", async () => {
    const { native } = fakeWallet();
    const r = await sealRecord(MEMO, deps(native, { tx: { to: REGISTRY } }, undefined, REGISTRY));
    expect(r.status).toBe("sealed");
    if (r.status === "sealed") expect(r.evidence.partiesMatch).toBe(true);
  });

  it("does not seal a transaction the chain shows going to a different recipient", async () => {
    const { native } = fakeWallet();
    const r = await sealRecord(MEMO, deps(native, { tx: { to: ADDR } }, undefined, REGISTRY));
    expect(r.status).toBe("submitted");
  });

  it("does not seal a transaction the chain shows coming from a different account", async () => {
    const { native } = fakeWallet();
    const r = await sealRecord(MEMO, deps(native, { tx: { from: "qor1someoneelse" } }));
    expect(r.status).toBe("submitted");
  });
});

describe("post-quantum key record", () => {
  it("includes the account's key record as evidence when the chain returns it", async () => {
    const { native } = fakeWallet();
    const r = await sealRecord(MEMO, deps(native, { pqc: { found: true, possession_proven: true } }));
    expect(r.status).toBe("sealed");
    if (r.status === "sealed") expect(r.evidence.pqcKey).toEqual({ found: true, possessionProven: true });
  });

  it("still seals when the key record endpoint is not available", async () => {
    const { native } = fakeWallet();
    const r = await sealRecord(MEMO, deps(native));
    expect(r.status).toBe("sealed");
    if (r.status === "sealed") expect(r.evidence.pqcKey).toBeUndefined();
  });
});
