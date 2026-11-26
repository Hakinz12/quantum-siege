import { describe, expect, it } from "vitest";
import { dailySeed, decodeRecord, encodeRecord, fnv1a, LEGACY_RECORD_TAG, RECORD_TAG } from "../src/siege/record";
import { MAX_MEMO_BYTES, memoBytes } from "../src/chain/passport";
import type { RunSummary } from "../src/siege/types";

const run: RunSummary = {
  seed: 123456,
  score: 48210,
  kills: 311,
  seconds: 142,
  survivedQDay: true,
  level: 14,
  threatLevel: 5,
  coins: 77,
  gameVersion: "2.1.0-space-2d",
};

function legacyRecord(): string {
  const body = [123456, 48210, 311, 142, 1, 14].join("|");
  return `${LEGACY_RECORD_TAG}|${body}|${fnv1a(`${LEGACY_RECORD_TAG}|${body}`)}`;
}

describe("run records", () => {
  it("round-trips the current format", () => {
    const memo = encodeRecord(run);
    expect(memo.startsWith(`${RECORD_TAG}|`)).toBe(true);
    expect(decodeRecord(memo)).toEqual(run);
  });
  it("is deterministic", () => {
    expect(encodeRecord(run)).toBe(encodeRecord({ ...run }));
    expect(fnv1a("abc")).toBe("1A47E90B".toLowerCase());
  });
  it("rejects an edited score, bad tag, missing fields and junk", () => {
    const memo = encodeRecord(run);
    expect(decodeRecord(memo.replace("48210", "99999"))).toBeUndefined();
    expect(decodeRecord(memo.replace(RECORD_TAG, "FAKE"))).toBeUndefined();
    expect(decodeRecord(memo.split("|").slice(0, 6).join("|"))).toBeUndefined();
    expect(decodeRecord("hello")).toBeUndefined();
    expect(decodeRecord("")).toBeUndefined();
    expect(decodeRecord(memo.replace(/\|1\|/, "|2|"))).toBeUndefined();
  });
  it("still decodes legacy QDS1 records", () => {
    expect(decodeRecord(legacyRecord())).toMatchObject({
      seed: 123456,
      score: 48210,
      kills: 311,
      seconds: 142,
      survivedQDay: true,
      level: 14,
      gameVersion: "1.x-legacy",
    });
  });
  it("stays below the wallet memo limit", () => {
    const big = encodeRecord({
      seed: 4294967295,
      score: 999999999,
      kills: 99999999,
      seconds: 9999999,
      survivedQDay: true,
      level: 99999,
      threatLevel: 20,
      coins: 99999999,
    });
    expect(memoBytes(big)).toBeLessThan(MAX_MEMO_BYTES);
  });
  it("gives everyone the same seed within a UTC day", () => {
    const noon = Date.UTC(2026, 10, 24, 12);
    expect(dailySeed(noon)).toBe(dailySeed(Date.UTC(2026, 10, 24, 0, 0, 1)));
    expect(dailySeed(noon)).toBe(dailySeed(Date.UTC(2026, 10, 24, 23, 59, 59)));
    expect(dailySeed(noon)).not.toBe(dailySeed(Date.UTC(2026, 10, 25, 0, 0, 1)));
  });
});
