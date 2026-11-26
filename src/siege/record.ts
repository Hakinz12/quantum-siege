import type { RunSummary } from "./types";

export const RECORD_TAG = "QDS2";
export const LEGACY_RECORD_TAG = "QDS1";

export function fnv1a(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, "0");
}
function body(r: RunSummary): string {
  return [
    r.seed >>> 0,
    r.score,
    r.kills,
    r.seconds,
    r.survivedQDay ? 1 : 0,
    r.level,
    r.threatLevel ?? 1,
    r.coins ?? 0,
  ].join("|");
}
export function encodeRecord(r: RunSummary): string {
  const b = body(r);
  return `${RECORD_TAG}|${b}|${fnv1a(`${RECORD_TAG}|${b}`)}`;
}

/** Supports QDS1 records from the original prototype and the expanded QDS2 format. */
export function decodeRecord(memo: string): RunSummary | undefined {
  const parts = memo.split("|");
  const tag = parts[0];
  if (tag !== RECORD_TAG && tag !== LEGACY_RECORD_TAG) return undefined;
  const expected = tag === RECORD_TAG ? 10 : 8;
  if (parts.length !== expected) return undefined;
  const numeric = parts.slice(1, -1).map((part) => (/^\d+$/.test(part) ? Number(part) : NaN));
  if (numeric.some((n) => !Number.isSafeInteger(n) || n < 0)) return undefined;
  const checksum = parts[parts.length - 1]!;
  const signedBody = parts.slice(1, -1).join("|");
  if (fnv1a(`${tag}|${signedBody}`) !== checksum) return undefined;
  const [seed, score, kills, seconds, q, level, threatLevel = 1, coins = 0] = numeric;
  if (q !== 0 && q !== 1) return undefined;
  return {
    seed: seed!,
    score: score!,
    kills: kills!,
    seconds: seconds!,
    survivedQDay: q === 1,
    level: level!,
    threatLevel,
    coins,
    gameVersion: tag === RECORD_TAG ? "2.1.0-space-2d" : "1.x-legacy",
  };
}

/** Everyone who plays on the same UTC day gets the same seed. */
export function dailySeed(now: number = Date.now()): number {
  return Math.floor(now / 86_400_000);
}
