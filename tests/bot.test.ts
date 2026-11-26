import { describe, expect, it } from "vitest";
import { botInput, playBot } from "../src/siege/bot";
import { createRun, choose, step } from "../src/siege/sim";

// The bot is a rough stand-in for a player. These checks only guard against a game that is
// impossible or that never ends; how it feels is for people to judge.
describe("the game with a bot at the controls", () => {
  it("is repeatable", () => {
    expect(playBot(11, { sloppy: 15 })).toEqual(playBot(11, { sloppy: 15 }));
  });

  it("can be survived past Q-Day, and does eventually end", () => {
    for (const seed of [1, 2, 3, 4]) {
      const r = playBot(seed, { sloppy: 15 });
      expect(r.survivedQDay).toBe(true);
      expect(r.seconds).toBeLessThan(500);
      expect(r.score).toBeGreaterThan(1000);
    }
  });

  it("uses the Power Blast when it is crowded, and the result stays repeatable", () => {
    const uses = (seed: number) => {
      const run = createRun(seed);
      for (let i = 0; i < 60 * 300 && run.phase !== "over"; i++) {
        if (run.phase === "choosing") choose(run, 0);
        else step(run, botInput(run));
      }
      return run.blast.uses;
    };
    // Played to the end, every one of these runs asks for at least one blast.
    for (const seed of [1, 3, 5]) expect(uses(seed)).toBeGreaterThan(0);
    expect(uses(5)).toBe(uses(5));
  });
});
