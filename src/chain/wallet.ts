// Small wallet helpers shared by the chain code: finding QoreX, and turning its errors into
// something a player can act on.
import { getQorexNative, hasCapability, type QorexNativeProvider } from "@qorechain/qorex-types";
import { isQorAddress } from "./config";

export const CHAIN_ID = "qorechain-diana";
export const FAUCET_URL = "https://dashboard.qorechain.io/faucet";

export type Sleep = (ms: number) => Promise<void>;
export const defaultSleep: Sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** The extension injects `window.qorex` after the page starts, so poll briefly. */
export async function waitForQorex(
  timeoutMs = 2500,
  sleep: Sleep = defaultSleep,
): Promise<QorexNativeProvider | undefined> {
  const started = Date.now();
  for (;;) {
    const native = getQorexNative();
    if (native) return native;
    if (Date.now() - started >= timeoutMs) return undefined;
    await sleep(100);
  }
}

export type WalletErrorKind =
  "rejected" | "wrong-network" | "no-funds" | "no-pqc-key" | "unsupported-message" | "other";

/** Sort a wallet error into the few cases the game explains differently. */
export function classifyWalletError(err: unknown): WalletErrorKind {
  const text = err instanceof Error ? err.message : String(err);
  // The chain's own wording when a hybrid transaction comes from an account with no post-quantum key bound
  // (QoreChain key-binding guide).
  if (/no pqc key|classical fallback is disabled/i.test(text)) return "no-pqc-key";
  if (/unsupported chain|must equal|network|chain id/i.test(text)) return "wrong-network";
  if (/reject|denied|cancel|declin/i.test(text)) return "rejected";
  if (/cannot display|not display|unsupported message|refused/i.test(text)) return "unsupported-message";
  if (/insufficient|fee/i.test(text)) return "no-funds";
  return "other";
}

/** Plain-language message for a wallet error, with the usual fix. */
export function describeWalletError(err: unknown): string {
  const text = err instanceof Error ? err.message : String(err);
  const code = (err as { code?: unknown } | null)?.code;
  const suffix = code !== undefined ? ` (code ${String(code)})` : "";
  const hints: Record<WalletErrorKind, string> = {
    "wrong-network": " Switch QoreX to Testnet (developer mode, then testnet) and try again.",
    rejected: " The request was rejected in QoreX.",
    "unsupported-message": " QoreX refused this message type.",
    "no-funds": ` Get test QOR from the faucet: ${FAUCET_URL}`,
    "no-pqc-key":
      " This account has no post-quantum key yet. Send any transaction from QoreX first (it registers the key, one-time fee of about 0.09 QOR), then upload again.",
    other: "",
  };
  return `${text}${suffix}.${hints[classifyWalletError(err)]}`.replace(/\.\.$/, ".");
}

const SAVED_WALLET_KEY = "qds.wallet.address";
type WalletAddressListener = () => void;
const walletAddressListeners = new Set<WalletAddressListener>();
let hasMemoryAddress = false;
let memoryAddress: string | undefined;

export function subscribeQorexAddress(listener: WalletAddressListener): () => void {
  walletAddressListeners.add(listener);
  return () => walletAddressListeners.delete(listener);
}

function notifyWalletAddressChanged(): void {
  for (const listener of [...walletAddressListeners]) listener();
}

/** Saves the public address for this game and notifies all mounted wallet consumers. */
export function setSavedQorexAddress(address: string): string {
  const normalized = address.trim().toLowerCase();
  if (!isQorAddress(normalized)) throw new Error("QoreX returned an invalid QoreChain address.");
  memoryAddress = normalized;
  hasMemoryAddress = true;
  try {
    localStorage.setItem(SAVED_WALLET_KEY, normalized);
  } catch {
    /* public address remains in memory for this visit */
  }
  notifyWalletAddressChanged();
  return normalized;
}

/** Connect the current page to QoreX and return only the public account address. */
export async function connectQorexWallet(): Promise<string> {
  const native = await waitForQorex(4000);
  if (!native) throw new Error("QoreX was not found. Install or unlock the wallet, then reload the game.");
  if (!hasCapability(native, "signAndBroadcast"))
    throw new Error("This QoreX version does not expose the required native transaction capability.");
  await native.enable(CHAIN_ID);
  const key = await native.getKey(CHAIN_ID);
  const address = key.bech32Address;
  return setSavedQorexAddress(address);
}

export function savedQorexAddress(): string | undefined {
  if (hasMemoryAddress) return memoryAddress;
  try {
    return localStorage.getItem(SAVED_WALLET_KEY) || undefined;
  } catch {
    return undefined;
  }
}

/** Clears this game's remembered public address; it does not revoke QoreX site permissions. */
export function forgetQorexAddress(): void {
  memoryAddress = undefined;
  hasMemoryAddress = true;
  try {
    localStorage.removeItem(SAVED_WALLET_KEY);
  } catch {
    /* ignore unavailable storage */
  }
  notifyWalletAddressChanged();
}

function normalizedAddress(address: string | undefined): string | undefined {
  if (typeof address !== "string") return undefined;
  const normalized = address.trim().toLowerCase();
  return isQorAddress(normalized) ? normalized : undefined;
}

export function walletAddressMatches(savedAddress: string | undefined, signerAddress: string): boolean {
  const saved = normalizedAddress(savedAddress);
  const signer = normalizedAddress(signerAddress);
  return saved !== undefined && signer !== undefined && saved === signer;
}

export function syncSavedQorexAddressToSigner(signerAddress: string): boolean {
  if (walletAddressMatches(savedQorexAddress(), signerAddress)) return false;
  setSavedQorexAddress(signerAddress);
  return true;
}
