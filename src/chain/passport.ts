// The Passport: put one small record on QoreChain and read it back. It knows nothing about the game;
// it takes a memo string and returns an honest result.
//
// A run is called "sealed" only when ALL of these hold after reading the transaction back over REST:
//   - the wallet's broadcast returned code 0 and did not report a classical-only commit
//   - the chain returns the same transaction with code 0
//   - the memo on chain is exactly the memo we sent
//   - the transaction body carries the PQCHybridSignature extension
//   - the chain emitted a pqc_hybrid_verify event with status "verified" (QoreChain Workshop 1, step 8)
//   - the first message was sent by the connected account to the recipient we chose
// Anything less is reported as what it is: "recorded" (on chain, hybrid layer not visible), "submitted"
// (broadcast, not found yet) or "failed". A missing wallet, a rejection or a failure never affects play.

import { getQorexNative, hasCapability, type QorexNativeProvider } from "@qorechain/qorex-types";
import { hasHybridExtension } from "./hybrid";
import { readBackTx, readBalance, readPqcAccount, type PqcAccount, type ReadBack } from "./readback";
import {
  CHAIN_ID,
  FAUCET_URL,
  classifyWalletError,
  defaultSleep,
  describeWalletError,
  waitForQorex,
  type Sleep,
} from "./wallet";

/** QoreX refuses memos longer than this many bytes. */
export const MAX_MEMO_BYTES = 256;

export type SealFailure =
  | "memo-too-long"
  | "no-wallet"
  | "no-capability"
  | "wrong-network"
  | "rejected"
  | "no-funds"
  | "wallet-error"
  | "chain-rejected"
  | "no-pqc-key"
  | "sdk-load"
  | "not-hybrid";

export interface SealStep {
  id: "wallet" | "connect" | "balance" | "pqckey" | "approve" | "readback";
  label: string;
  status: "running" | "ok" | "warn" | "fail";
  detail?: string;
}

export interface SealEvidence {
  code: number;
  height?: string;
  shield: string;
  memoMatches: boolean;
  hybridExtension: boolean;
  /** The pqc_hybrid_verify event with status "verified" was present. */
  hybridVerified: boolean;
  /** Sender and recipient on chain matched the connected account and the chosen recipient. Undefined when the chain's answer did not show them. */
  partiesMatch?: boolean;
  /** The account's post-quantum key record, when it could be read. Informational. */
  pqcKey?: PqcAccount;
}

export type SealResult =
  | { status: "sealed"; address: string; txHash: string; memo: string; evidence: SealEvidence }
  | { status: "recorded"; address: string; txHash: string; memo: string; evidence: SealEvidence; note: string }
  | { status: "submitted"; address: string; txHash: string; memo: string; note: string }
  | { status: "failed"; reason: SealFailure; message: string; address?: string; txHash?: string };

export interface SealDeps {
  /** QoreX native provider. Omit in the page: it waits for the extension to appear. */
  native?: QorexNativeProvider | undefined;
  /** Base URL of the REST API (the /lcd proxy path in the browser). */
  restUrl: string;
  /** Where the 1 uqor record transfer goes. Defaults to the player's own address. */
  recipient?: string | undefined;
  fetchImpl?: typeof fetch;
  sleep?: Sleep;
  /** How long to wait for the extension to inject itself. */
  waitMs?: number;
  /** Read-back retry settings (tests make these tiny). */
  readBack?: { attempts?: number; delayMs?: number };
  onStep?: (e: SealStep) => void;
}

export function memoBytes(memo: string): number {
  return new TextEncoder().encode(memo).length;
}

export { hasHybridExtension };

/**
 * The QoreChain SDK is several megabytes, and only the upload needs it. It is loaded on demand so the menu
 * and the game start without it. The game-over panel asks for it early, but only when QoreX is present,
 * so it is ready by the time the player presses Upload.
 */
const loadSdk = (): Promise<typeof import("@qorechain/sdk")> => import("@qorechain/sdk");

export function preloadSdk(): void {
  // Players without QoreX never upload, so they never pay for the download.
  if (!getQorexNative()) return;
  loadSdk().catch(() => {
    // Not fatal here: the upload tries again and reports the problem if it still cannot load.
  });
}

export async function sealRecord(memo: string, deps: SealDeps): Promise<SealResult> {
  const sleep = deps.sleep ?? defaultSleep;
  // Start loading the SDK now so it downloads while the player is connecting; it is awaited at step 4.
  const sdkLoading = loadSdk();
  sdkLoading.catch(() => {});
  const step = (id: SealStep["id"], label: string, status: SealStep["status"], detail?: string): void =>
    deps.onStep?.({ id, label, status, ...(detail !== undefined ? { detail } : {}) });
  const fail = (
    reason: SealFailure,
    message: string,
    extra: { address?: string; txHash?: string } = {},
  ): SealResult => ({
    status: "failed",
    reason,
    message,
    ...(extra.address !== undefined ? { address: extra.address } : {}),
    ...(extra.txHash !== undefined ? { txHash: extra.txHash } : {}),
  });

  if (memoBytes(memo) > MAX_MEMO_BYTES) {
    return fail("memo-too-long", `The record is ${memoBytes(memo)} bytes; QoreX allows ${MAX_MEMO_BYTES}.`);
  }

  // 1. Wallet and capability.
  step("wallet", "Find the QoreX wallet", "running");
  const native = deps.native ?? (await waitForQorex(deps.waitMs ?? 4000, sleep));
  if (!native) {
    const message =
      "QoreX was not found in this browser. Install it, unlock it, and allow it on this site (on a phone, open the game inside the QoreX app).";
    step("wallet", "Find the QoreX wallet", "fail", message);
    return fail("no-wallet", message);
  }
  if (!hasCapability(native, "signAndBroadcast")) {
    const message = "This version of QoreX cannot sign and broadcast from a page. Update QoreX and try again.";
    step("wallet", "Find the QoreX wallet", "fail", message);
    return fail("no-capability", message);
  }
  step("wallet", "Find the QoreX wallet", "ok");

  // 2. Connect.
  step("connect", "Connect on testnet", "running");
  let address: string;
  try {
    await native.enable(CHAIN_ID);
    address = (await native.getKey(CHAIN_ID)).bech32Address;
  } catch (err) {
    const message = describeWalletError(err);
    step("connect", "Connect on testnet", "fail", message);
    const kind = classifyWalletError(err);
    return fail(
      kind === "rejected" ? "rejected" : kind === "wrong-network" ? "wrong-network" : "wallet-error",
      message,
    );
  }
  step("connect", "Connect on testnet", "ok", address);

  // 3. Fee balance. Zero is a stop; an unreadable balance is only a warning.
  step("balance", "Check test QOR for the fee", "running");
  const balance = await readBalance(deps.restUrl, address, "uqor", deps.fetchImpl);
  if (balance === undefined) {
    step("balance", "Check test QOR for the fee", "warn", "Could not read the balance. Continuing.");
  } else if (balance === 0n) {
    const message = `This account has no test QOR for the fee. Claim some at ${FAUCET_URL}.`;
    step("balance", "Check test QOR for the fee", "fail", message);
    return fail("no-funds", message, { address });
  } else {
    step("balance", "Check test QOR for the fee", "ok");
  }

  // 3b. The account's post-quantum key. QoreX binds one on an account's first send, so a brand-new account may
  // not have it yet. This only informs the player; it never blocks the upload and cannot change the label.
  const keyBefore = await readPqcAccount(deps.restUrl, address, deps.fetchImpl);
  if (keyBefore?.found === true) {
    step("pqckey", "Post-quantum key on record", "ok");
  } else if (keyBefore?.found === false) {
    step(
      "pqckey",
      "Post-quantum key",
      "warn",
      "None on record yet. QoreX registers one with this account's first send (one-time fee of about 0.09 QOR). If the result is not 'sealed', upload once more.",
    );
  }

  // 4. Build the message with the official SDK and ask the wallet to sign and send it.
  let sdk: Awaited<typeof sdkLoading>;
  try {
    sdk = await sdkLoading;
  } catch {
    return fail("sdk-load", "The QoreChain library could not be loaded. Check your connection and try again.", {
      address,
    });
  }
  const { msg, qorechainRegistry, HYBRID_SIG_TYPE_URL } = sdk;
  const recipient = deps.recipient ?? address;
  const any = qorechainRegistry().encodeAsAny(
    msg.bank.send({ fromAddress: address, toAddress: recipient, amount: [{ denom: "uqor", amount: "1" }] }),
  );
  step("approve", "Approve in QoreX", "running");
  let txHash: string;
  let shield: string;
  let code: number;
  let height: string | undefined;
  try {
    const res = await native.signAndBroadcast({
      chainId: CHAIN_ID,
      messages: [{ typeUrl: any.typeUrl, value: any.value }],
      memo,
      gasLimit: 400000,
    });
    txHash = res.txHash;
    code = res.code;
    shield = String(res.shield);
    height = res.height !== undefined ? String(res.height) : undefined;
  } catch (err) {
    const message = describeWalletError(err);
    step("approve", "Approve in QoreX", "fail", message);
    const kind = classifyWalletError(err);
    const reason: SealFailure =
      kind === "rejected"
        ? "rejected"
        : kind === "wrong-network"
          ? "wrong-network"
          : kind === "no-funds"
            ? "no-funds"
            : kind === "no-pqc-key"
              ? "no-pqc-key"
              : "wallet-error";
    return fail(reason, message, { address });
  }
  if (code !== 0) {
    const message = `The chain refused the transaction (code ${code}).`;
    step("approve", "Approve in QoreX", "fail", message);
    return fail("chain-rejected", message, { address, txHash });
  }
  if (shield === "downgraded" || shield === "classical") {
    const message = "The transaction went through without the post-quantum signature layer, so it is not counted.";
    step("approve", "Approve in QoreX", "fail", message);
    return fail("not-hybrid", message, { address, txHash });
  }
  step("approve", "Approve in QoreX", "ok", `hash ${txHash}`);

  // 5. Read it back. This, not the wallet's answer, decides the label.
  step("readback", "Read the transaction back from the chain", "running");
  const rb: ReadBack = await readBackTx(deps.restUrl, txHash, {
    ...(deps.fetchImpl ? { fetchImpl: deps.fetchImpl } : {}),
    sleep,
    ...(deps.readBack?.attempts !== undefined ? { attempts: deps.readBack.attempts } : {}),
    ...(deps.readBack?.delayMs !== undefined ? { delayMs: deps.readBack.delayMs } : {}),
  });
  if (!rb.found) {
    const note =
      "The transaction was sent but the chain did not return it yet. It is not counted as sealed until it can be read back.";
    step("readback", "Read the transaction back from the chain", "warn", note);
    return { status: "submitted", address, txHash, memo, note };
  }
  const memoMatches = rb.memo === memo;
  const hybridExtension = hasHybridExtension(rb.extensionTypes, HYBRID_SIG_TYPE_URL);
  const partiesShown = rb.signer !== undefined && rb.recipient !== undefined;
  const partiesMatch = partiesShown ? rb.signer === address && rb.recipient === recipient : undefined;
  const pqcKey = await readPqcAccount(deps.restUrl, address, deps.fetchImpl);
  const evidence: SealEvidence = {
    code: rb.code ?? -1,
    ...(rb.height !== undefined ? { height: rb.height } : {}),
    shield,
    memoMatches,
    hybridExtension,
    hybridVerified: rb.hybridVerified,
    ...(partiesMatch !== undefined ? { partiesMatch } : {}),
    ...(pqcKey ? { pqcKey } : {}),
  };
  if (rb.code !== 0) {
    const message = `The chain returned the transaction with code ${rb.code ?? "unknown"}.`;
    step("readback", "Read the transaction back from the chain", "fail", message);
    return fail("chain-rejected", message, { address, txHash });
  }
  if (!memoMatches) {
    const note =
      "The chain returned a transaction, but its memo is not the record we sent. It is not counted as sealed.";
    step("readback", "Read the transaction back from the chain", "warn", note);
    return { status: "submitted", address, txHash, memo, note };
  }
  if (partiesMatch === false) {
    const note =
      "The chain returned a transaction with this memo, but it was not sent by your account to the score registry. It is not counted as sealed.";
    step("readback", "Read the transaction back from the chain", "warn", note);
    return { status: "submitted", address, txHash, memo, note };
  }
  if (!hybridExtension || !rb.hybridVerified) {
    const note = `Recorded on QoreChain at height ${rb.height ?? "?"}, but the PQC hybrid extension and verified pqc_hybrid_verify event were not both confirmed in the REST read-back, so it is not labelled sealed.`;
    step("readback", "Read the transaction back from the chain", "warn", note);
    return { status: "recorded", address, txHash, memo, evidence, note };
  }
  step("readback", "Read the transaction back from the chain", "ok", `height ${rb.height ?? "?"}`);
  return { status: "sealed", address, txHash, memo, evidence };
}
