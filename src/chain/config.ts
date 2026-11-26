// Where the game talks to QoreChain. Everything here can be overridden with VITE_ variables (see .env.example).

/** Base URL the browser uses for REST calls. In the browser this is the /lcd proxy, because the public API sends no CORS headers. */
export const REST_URL: string = (import.meta.env.VITE_QORE_REST_URL as string | undefined) || "/lcd";

/** The public REST host, for links a person opens in a tab (a plain link needs no CORS). */
export const PUBLIC_REST_URL: string =
  (import.meta.env.VITE_QORE_PUBLIC_REST_URL as string | undefined) || "https://api-testnet.qore.host";

/** The block explorer. Its network selector must be switched to Testnet before searching a hash. */
export const EXPLORER_URL = "https://explore.qore.network";

/** bech32 characters (no 1, b, i or o). The length range is loose on purpose: it only has to reject obvious mistakes. */
const QOR_ADDRESS = /^qor1[02-9ac-hj-np-z]{38,90}$/;

export function isQorAddress(value: string | undefined): value is string {
  return typeof value === "string" && QOR_ADDRESS.test(value);
}

export const DEFAULT_REGISTRY_ADDRESS = "qor13k8wlkwetd8k2tztf0fenkhsdxnlvrszktq0zu";

/**
 * The address every score record is sent to. All records going to one address is what lets the leaderboard
 * ask the chain for exactly those transfers. Without it a record is sent back to the player's own address
 * and the shared leaderboard is switched off. This uses the built-in testnet address unless a valid override is set.
 */
const configured = (import.meta.env.VITE_QDS_REGISTRY_ADDRESS as string | undefined)?.trim();
export const REGISTRY_ADDRESS: string | undefined =
  configured
    ? isQorAddress(configured)
      ? configured
      : undefined
    : isQorAddress(DEFAULT_REGISTRY_ADDRESS)
      ? DEFAULT_REGISTRY_ADDRESS
      : undefined;

export function restTxUrl(txHash: string): string {
  return `${PUBLIC_REST_URL}/cosmos/tx/v1beta1/txs/${txHash.replace(/^0x/i, "").toUpperCase()}`;
}
