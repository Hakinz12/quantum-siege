// Personal records kept in localStorage. Everything here works without storage (private windows,
// blocked cookies): the game just forgets between visits.
import type { RunSummary } from "../siege/types";

export interface SealedEntry {
  txHash: string;
  status: "sealed" | "recorded" | "submitted";
  score: number;
  seed: number;
  /** Unix time in milliseconds. */
  at: number;
  height?: string;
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

const KEY = "qday-siege.records.v1";
const MAX_SEALED = 50;

export function emptyRecords(): Records {
  return { runs: 0, bestScore: 0, bestSeconds: 0, qdaysSurvived: 0, sealed: [] };
}

const count = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? Math.floor(v) : 0);

export function parseRecords(raw: string | null): Records {
  if (!raw) return emptyRecords();
  try {
    const j = JSON.parse(raw) as Partial<Records> | null;
    if (!j || typeof j !== "object") return emptyRecords();
    const sealed = Array.isArray(j.sealed)
      ? j.sealed.filter(
          (s): s is SealedEntry =>
            !!s &&
            typeof s.txHash === "string" &&
            (s.status === "sealed" || s.status === "recorded" || s.status === "submitted") &&
            typeof s.score === "number",
        )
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
  const read = (): Records => {
    try {
      return parseRecords(storage?.getItem(KEY) ?? null);
    } catch {
      return emptyRecords();
    }
  };
  const write = (r: Records): void => {
    try {
      storage?.setItem(KEY, JSON.stringify(r));
    } catch {
      // storage full or blocked: records last for this visit only
    }
  };
  return {
    load: read,
    recordRun(run: RunSummary): RecordedRun {
      const before = read();
      const records: Records = {
        ...before,
        runs: before.runs + 1,
        bestScore: Math.max(before.bestScore, run.score),
        bestSeconds: Math.max(before.bestSeconds, run.seconds),
        qdaysSurvived: before.qdaysSurvived + (run.survivedQDay ? 1 : 0),
      };
      write(records);
      return { records, previousBest: before.bestScore, isBest: run.score > before.bestScore };
    },
    addSealed(entry: SealedEntry): Records {
      const before = read();
      const rest = before.sealed.filter((s) => s.txHash !== entry.txHash);
      const records = { ...before, sealed: [entry, ...rest].slice(0, MAX_SEALED) };
      write(records);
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
