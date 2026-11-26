// The one check that both the seal flow and the leaderboard share: does a transaction body carry the
// PQCHybridSignature extension? It lives in its own file so the leaderboard does not have to load the
// QoreChain SDK (several megabytes) just to read a type name.

/**
 * `types` are the "@type" values of the body's extension options. The seal flow also passes the SDK's own
 * `HYBRID_SIG_TYPE_URL` for an exact match; the name check on its own is what the leaderboard uses.
 */
export function hasHybridExtension(types: readonly string[], exactTypeUrl?: string): boolean {
  return types.some((t) => (exactTypeUrl !== undefined && t === exactTypeUrl) || /PQCHybridSignature/i.test(t));
}
