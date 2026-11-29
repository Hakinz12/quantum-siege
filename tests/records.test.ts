import { describe, expect, it } from "vitest";
import { createRecordsStore, emptyRecords, normalizeOwner, parseRecords, type StorageLike } from "../src/records/store";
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
const ALICE = "qor1v3cu4x2zfmp6djtnpqgcewpanwuyur288hapuk";
const BOB = "qor1a3cu4x2zfmp6djtnpqgcewpanwuyur288hapuk";

describe("records", () => {
  it("starts empty", () => {
    expect(createRecordsStore(memory()).load(undefined)).toEqual(emptyRecords());
  });

  it("keeps the best score and counts runs, and the best survives a reload", () => {
    const storage = memory();
    const a = createRecordsStore(storage);
    expect(a.recordRun(undefined, run(500, 60, false))).toMatchObject({ isBest: true, previousBest: 0 });
    expect(a.recordRun(undefined, run(300))).toMatchObject({ isBest: false, previousBest: 500 });
    expect(a.recordRun(undefined, run(900, 140))).toMatchObject({ isBest: true, previousBest: 500 });
    const reloaded = createRecordsStore(storage).load(undefined);
    expect(reloaded).toMatchObject({ runs: 3, bestScore: 900, bestSeconds: 140, qdaysSurvived: 2 });
  });

  it("keeps sealed entries, newest first, one per transaction", () => {
    const store = createRecordsStore(memory());
    store.addSealed(undefined, { txHash: "A", status: "submitted", score: 1, seed: 1, at: 1 });
    store.addSealed(undefined, { txHash: "B", status: "sealed", score: 2, seed: 1, at: 2 });
    const r = store.addSealed(undefined, { txHash: "A", status: "sealed", score: 1, seed: 1, at: 3 });
    expect(r.sealed.map((s) => `${s.txHash}:${s.status}`)).toEqual(["A:sealed", "B:sealed"]);
  });

  it("upgrades submitted entries through the store without allowing a downgrade", () => {
    const storage = memory();
    const store = createRecordsStore(storage);
    store.addSealed(ALICE, {
      txHash: "TX",
      status: "submitted",
      score: 100,
      seed: 1,
      at: 10,
    });
    expect(store.updateSealedStatus(ALICE, "TX", "recorded", "12").sealed[0]).toMatchObject({
      status: "recorded",
      height: "12",
    });
    expect(store.updateSealedStatus(ALICE, "TX", "sealed", "15").sealed[0]).toMatchObject({
      status: "sealed",
      height: "15",
    });
    expect(store.updateSealedStatus(ALICE, "TX", "submitted").sealed[0]?.status).toBe("sealed");
    expect(createRecordsStore(storage).load(ALICE).sealed[0]?.status).toBe("sealed");
  });

  it("keeps guest and wallet records separate", () => {
    const storage = memory();
    const store = createRecordsStore(storage);
    store.recordRun(ALICE, run(100));
    store.recordRun(BOB, run(200));
    store.recordRun(undefined, run(300));
    expect(store.load(ALICE).bestScore).toBe(100);
    expect(store.load(BOB).bestScore).toBe(200);
    expect(store.load(undefined).bestScore).toBe(300);
  });

  it("normalizes addresses and routes invalid owners to guest", () => {
    const storage = memory();
    const store = createRecordsStore(storage);
    expect(normalizeOwner(` ${ALICE.toUpperCase()} `)).toBe(ALICE);
    store.recordRun(` ${ALICE.toUpperCase()} `, run(123));
    store.recordRun("not-a-qorex-address", run(456));
    expect(store.load(ALICE).bestScore).toBe(123);
    expect(store.load(undefined).bestScore).toBe(456);
  });

  it("copies the v1 record to guest only once and leaves v1 untouched", () => {
    const storage = memory();
    const legacy = JSON.stringify({ runs: 4, bestScore: 800, bestSeconds: 130, qdaysSurvived: 2, sealed: [] });
    storage.data.set("qday-siege.records.v1", legacy);
    const store = createRecordsStore(storage);
    expect(store.load(undefined).bestScore).toBe(800);
    expect(storage.data.get("qday-siege.records.v1")).toBe(legacy);
    store.recordRun(undefined, run(900));
    storage.data.set("qday-siege.records.v1", JSON.stringify({ bestScore: 5000 }));
    expect(createRecordsStore(storage).load(undefined).bestScore).toBe(900);
    expect(createRecordsStore(storage).load(ALICE)).toEqual(emptyRecords());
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
    expect(store.recordRun(undefined, run(100)).records.bestScore).toBe(100);
    expect(createRecordsStore(undefined).load(undefined)).toEqual(emptyRecords());
  });

  it("treats a corrupted v2 record as empty", () => {
    const storage = memory();
    storage.data.set("qday-siege.records.v2:guest", "{broken");
    expect(createRecordsStore(storage).load(undefined)).toEqual(emptyRecords());
  });
});
