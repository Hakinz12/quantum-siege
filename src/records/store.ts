// Personal records kept in localStorage. Everything here works without storage (private windows,
// blocked cookies): the game just forgets between visits.
import type { RunSummary } from "../siege/types";
import { isQorAddress } from "../chain/config";

export interface SealedEntry {
  txHash: string;
  status: "sealed" | "recorded" | "submitted";
  score: number;
  seed: number;
  /** Unix time in milliseconds. */
  at: number;
  height?: string;
  seconds?: number;
  kills?: number;
  survivedQDay?: boolean;
  level?: number;
}

export interface Records {
  runs: number;
  bestScore: number;
  bestSeconds: number;
  qdaysSurvived: number;
  sealed: SealedEntry[];
}

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

const LEGACY_KEY = "qday-siege.records.v1";
const KEY_PREFIX = "qday-siege.records.v2:";
const MAX_SEALED = 500;

export function emptyRecords(): Records {
  return { runs: 0, bestScore: 0, bestSeconds: 0, qdaysSurvived: 0, sealed: [] };
}

export function normalizeOwner(owner: string | undefined): string | undefined {
  if (typeof owner !== "string") return undefined;
  const normalized = owner.trim().toLowerCase();
  return isQorAddress(normalized) ? normalized : undefined;
}

function recordsKey(owner: string | undefined): string {
  return `${KEY_PREFIX}${normalizeOwner(owner) ?? "guest"}`;
}

const count = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? Math.floor(v) : 0);

export function parseRecords(raw: string | null): Records {
  if (!raw) return emptyRecords();
  try {
    const j = JSON.parse(raw) as Partial<Records> | null;
    if (!j || typeof j !== "object") return emptyRecords();
    const sealed = Array.isArray(j.sealed)
      ? j.sealed
          .filter(
            (s): s is SealedEntry =>
              !!s &&
              typeof s.txHash === "string" &&
              (s.status === "sealed" || s.status === "recorded" || s.status === "submitted") &&
              typeof s.score === "number",
          )
          .map((s) => ({
            txHash: s.txHash,
            status: s.status,
            score: count(s.score),
            seed: count(s.seed),
            at: count(s.at),
            ...(typeof s.height === "string" ? { height: s.height } : {}),
            ...(typeof s.seconds === "number" ? { seconds: count(s.seconds) } : {}),
            ...(typeof s.kills === "number" ? { kills: count(s.kills) } : {}),
            ...(typeof s.survivedQDay === "boolean" ? { survivedQDay: s.survivedQDay } : {}),
            ...(typeof s.level === "number" ? { level: count(s.level) } : {}),
          }))
      : [];
    return {
      runs: count(j.runs),
      bestScore: count(j.bestScore),
      bestSeconds: count(j.bestSeconds),
      qdaysSurvived: count(j.qdaysSurvived),
      sealed: sealed.slice(0, MAX_SEALED),
    };
  } catch {
    return emptyRecords();
  }
}

export interface RecordedRun {
  records: Records;
  /** Best score before this run. */
  previousBest: number;
  isBest: boolean;
}

export function createRecordsStore(storage: StorageLike | undefined) {
  const write = (key: string, r: Records): void => {
    try {
      storage?.setItem(key, JSON.stringify(r));
    } catch {
      // storage full or blocked: records last for this visit only
    }
  };
  const read = (owner: string | undefined): Records => {
    const key = recordsKey(owner);
    try {
      const current = storage?.getItem(key) ?? null;
      if (current !== null) return parseRecords(current);

      if (normalizeOwner(owner) !== undefined) return emptyRecords();

      const legacy = storage?.getItem(LEGACY_KEY) ?? null;
      const migrated = parseRecords(legacy);
      write(key, migrated);
      return migrated;
    } catch {
      return emptyRecords();
    }
  };
  return {
    load(owner: string | undefined): Records {
      return read(owner);
    },
    recordRun(owner: string | undefined, run: RunSummary): RecordedRun {
      const before = read(owner);
      const records: Records = {
        ...before,
        runs: before.runs + 1,
        bestScore: Math.max(before.bestScore, run.score),
        bestSeconds: Math.max(before.bestSeconds, run.seconds),
        qdaysSurvived: before.qdaysSurvived + (run.survivedQDay ? 1 : 0),
      };
      write(recordsKey(owner), records);
      return { records, previousBest: before.bestScore, isBest: run.score > before.bestScore };
    },
    addSealed(owner: string | undefined, entry: SealedEntry): Records {
      const before = read(owner);
      const rest = before.sealed.filter((s) => s.txHash !== entry.txHash);
      const records = { ...before, sealed: [entry, ...rest].slice(0, MAX_SEALED) };
      write(recordsKey(owner), records);
      return records;
    },
    updateSealedStatus(
      owner: string | undefined,
      txHash: string,
      status: SealedEntry["status"],
      height?: string,
    ): Records {
      const before = read(owner);
      const rank: Record<SealedEntry["status"], number> = { submitted: 0, recorded: 1, sealed: 2 };
      const current = before.sealed.find((entry) => entry.txHash === txHash);
      if (!current || rank[status] <= rank[current.status]) return before;
      const records: Records = {
        ...before,
        sealed: before.sealed.map((entry) =>
          entry.txHash === txHash ? { ...entry, status, ...(height ? { height } : {}) } : entry,
        ),
      };
      write(recordsKey(owner), records);
      return records;
    },
  };
}

export function browserStorage(): StorageLike | undefined {
  try {
    return typeof localStorage === "undefined" ? undefined : localStorage;
  } catch {
    return undefined;
  }
}

export const recordsStore = createRecordsStore(browserStorage());
