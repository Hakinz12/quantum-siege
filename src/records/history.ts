import type { LeaderboardEntry } from "../chain/leaderboard";
import { dailySeed } from "../siege/record";
import type { SealedEntry } from "./store";

export type HistoryEntry = Omit<SealedEntry, "at" | "height"> & {
  at?: number;
  address?: string;
  seconds?: number;
  kills?: number;
  survivedQDay?: boolean;
  level?: number;
  height?: string | number;
};

export type HistoryFilter = "all" | "sealed" | "daily";
export type HistorySort = "newest" | "score";

export function mergeHistory(local: readonly SealedEntry[], chain: readonly LeaderboardEntry[]): HistoryEntry[] {
  const merged = new Map<string, HistoryEntry>();
  for (const entry of local) merged.set(entry.txHash, { ...entry });

  for (const entry of chain) {
    const previous = merged.get(entry.txHash);
    const timestamp = entry.timestamp ? Date.parse(entry.timestamp) : Number.NaN;
    merged.set(entry.txHash, {
      ...previous,
      ...entry,
      status: "sealed",
      at: Number.isFinite(timestamp) ? timestamp : previous?.at,
    });
  }

  return [...merged.values()];
}

export function isDailyHistoryEntry(entry: Pick<HistoryEntry, "seed" | "at">): boolean {
  return entry.at !== undefined && entry.seed === dailySeed(entry.at);
}

export function filterAndSortHistory(
  entries: readonly HistoryEntry[],
  filter: HistoryFilter,
  sort: HistorySort,
): HistoryEntry[] {
  const filtered = entries.filter((entry) => {
    if (filter === "sealed") return entry.status === "sealed";
    if (filter === "daily") return isDailyHistoryEntry(entry);
    return true;
  });
  return filtered.sort((a, b) =>
    sort === "score" ? b.score - a.score || (b.at ?? 0) - (a.at ?? 0) : (b.at ?? 0) - (a.at ?? 0) || b.score - a.score,
  );
}
