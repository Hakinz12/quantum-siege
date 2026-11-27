import { describe, expect, it } from "vitest";
import { musicPlan } from "../src/audio/music";

describe("music plan", () => {
  it("speeds up and adds layers as Q-Day gets closer", () => {
    const start = musicPlan(0, false);
    const mid = musicPlan(0.5, false);
    const late = musicPlan(1, false);
    expect(start.bpm).toBeLessThan(mid.bpm);
    expect(mid.bpm).toBeLessThan(late.bpm);
    expect([start.arp, start.kick, start.hat]).toEqual([false, false, false]);
    expect([mid.arp, mid.kick, mid.hat]).toEqual([true, true, false]);
    expect([late.arp, late.kick, late.hat]).toEqual([true, true, true]);
  });

  it("turns darker and faster after Q-Day", () => {
    const before = musicPlan(1, false);
    const after = musicPlan(1, true);
    expect(after.bpm).toBeGreaterThan(before.bpm);
    expect(after.arpRate).toBe(4);
    expect(after.chords).not.toBe(before.chords);
  });

  it("has four bars of three finite notes and a bass in every progression", () => {
    for (const dark of [false, true]) {
      const { chords } = musicPlan(0.5, dark);
      expect(chords).toHaveLength(4);
      for (const c of chords) {
        expect(Number.isFinite(c.bass) && c.bass > 20).toBe(true);
        expect(c.tones.every((f) => Number.isFinite(f) && f > 100)).toBe(true);
      }
    }
  });

  it("copes with out-of-range or broken tension values", () => {
    expect(musicPlan(-5, false)).toEqual(musicPlan(0, false));
    expect(musicPlan(9, false)).toEqual(musicPlan(1, false));
    expect(musicPlan(Number.NaN, false)).toEqual(musicPlan(0, false));
  });
});
