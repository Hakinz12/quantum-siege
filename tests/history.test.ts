import { describe, expect, it } from "vitest";
import { filterAndSortHistory, isDailyHistoryEntry, mergeHistory, type HistoryEntry } from "../src/records/history";
import type { LeaderboardEntry } from "../src/chain/leaderboard";
import type { SealedEntry } from "../src/records/store";

const DAY = 20_600;
const AT = DAY * 86_400_000 + 12_345;
const ADDRESS = "qor1v3cu4x2zfmp6djtnpqgcewpanwuyur288hapuk";

const local = (overrides: Partial<SealedEntry> = {}): SealedEntry => ({
  txHash: "LOCAL",
  status: "submitted",
  score: 100,
  seed: 1,
  at: AT,
  seconds: 75,
  kills: 12,
  survivedQDay: false,
  level: 4,
  ...overrides,
});

const chain = (overrides: Partial<LeaderboardEntry> = {}): LeaderboardEntry => ({
  seed: DAY,
  score: 500,
  kills: 40,
  seconds: 180,
  survivedQDay: true,
  level: 9,
  address: ADDRESS,
  txHash: "CHAIN",
  height: 123,
  timestamp: new Date(AT).toISOString(),
  ...overrides,
});

describe("upload history helpers", () => {
  it("deduplicates by transaction hash, lets chain data win, and keeps local-only submissions", () => {
    const merged = mergeHistory(
      [
        local({ txHash: "SHARED", status: "submitted", score: 100 }),
        local({ txHash: "PENDING", status: "submitted", score: 200 }),
      ],
      [chain({ txHash: "SHARED", score: 800, timestamp: new Date(AT + 1000).toISOString() })],
    );

    expect(merged).toHaveLength(2);
    expect(merged.find((entry) => entry.txHash === "SHARED")).toMatchObject({
      status: "sealed",
      score: 800,
      seconds: 180,
      survivedQDay: true,
      at: AT + 1000,
    });
    expect(merged.find((entry) => entry.txHash === "PENDING")).toMatchObject({
      status: "submitted",
      score: 200,
    });
  });

  it("detects daily uploads from the seed for the upload's UTC day", () => {
    const daily: HistoryEntry = { ...local(), seed: DAY, at: AT };
    const random: HistoryEntry = { ...local({ txHash: "RANDOM" }), seed: DAY + 1, at: AT };
    expect(isDailyHistoryEntry(daily)).toBe(true);
    expect(isDailyHistoryEntry(random)).toBe(false);
    expect(isDailyHistoryEntry({ seed: DAY })).toBe(false);
  });

  it("filters sealed and daily uploads and sorts by newest or score", () => {
    const entries: HistoryEntry[] = [
      { ...local({ txHash: "EARLY", status: "sealed", score: 900 }), at: AT - 1000, seed: DAY },
      { ...local({ txHash: "LATEST", status: "submitted", score: 300 }), at: AT, seed: DAY + 1 },
      { ...local({ txHash: "MIDDLE", status: "sealed", score: 500 }), at: AT - 500, seed: DAY },
    ];

    expect(filterAndSortHistory(entries, "daily", "newest").map((entry) => entry.txHash)).toEqual(["MIDDLE", "EARLY"]);
    expect(filterAndSortHistory(entries, "sealed", "score").map((entry) => entry.txHash)).toEqual(["EARLY", "MIDDLE"]);
    expect(filterAndSortHistory(entries, "all", "newest").map((entry) => entry.txHash)).toEqual([
      "LATEST",
      "MIDDLE",
      "EARLY",
    ]);
  });
});
