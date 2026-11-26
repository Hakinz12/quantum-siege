import { describe, expect, it } from "vitest";
import { createRecordsStore, emptyRecords, parseRecords, type StorageLike } from "../src/records/store";
import type { RunSummary } from "../src/siege/types";

function memory(): StorageLike & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return { data, getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v) };
}

const run = (score: number, seconds = 100, survivedQDay = true): RunSummary => ({
  seed: 1,
  score,
  kills: 10,
  seconds,
  survivedQDay,
  level: 5,
});

describe("records", () => {
  it("starts empty", () => {
    expect(createRecordsStore(memory()).load()).toEqual(emptyRecords());
  });

  it("keeps the best score and counts runs, and the best survives a reload", () => {
    const storage = memory();
    const a = createRecordsStore(storage);
    expect(a.recordRun(run(500, 60, false))).toMatchObject({ isBest: true, previousBest: 0 });
    expect(a.recordRun(run(300))).toMatchObject({ isBest: false, previousBest: 500 });
    expect(a.recordRun(run(900, 140))).toMatchObject({ isBest: true, previousBest: 500 });
    const reloaded = createRecordsStore(storage).load();
    expect(reloaded).toMatchObject({ runs: 3, bestScore: 900, bestSeconds: 140, qdaysSurvived: 2 });
  });

  it("keeps sealed entries, newest first, one per transaction", () => {
    const store = createRecordsStore(memory());
    store.addSealed({ txHash: "A", status: "submitted", score: 1, seed: 1, at: 1 });
    store.addSealed({ txHash: "B", status: "sealed", score: 2, seed: 1, at: 2 });
    const r = store.addSealed({ txHash: "A", status: "sealed", score: 1, seed: 1, at: 3 });
    expect(r.sealed.map((s) => `${s.txHash}:${s.status}`)).toEqual(["A:sealed", "B:sealed"]);
  });

  it("copes with broken storage and with no storage at all", () => {
    expect(parseRecords("{not json")).toEqual(emptyRecords());
    expect(parseRecords('{"runs":"many","bestScore":-5,"sealed":[1,{"txHash":"x"}]}')).toEqual(emptyRecords());
    const broken: StorageLike = {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("blocked");
      },
    };
    const store = createRecordsStore(broken);
    expect(store.recordRun(run(100)).records.bestScore).toBe(100);
    expect(createRecordsStore(undefined).load()).toEqual(emptyRecords());
  });
});
