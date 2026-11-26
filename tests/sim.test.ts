import { describe, expect, it } from "vitest";
import { ARENA, BLAST, DT, PLAYER, QDAY_AT, QDAY_BONUS, WARN_BEFORE, xpNeeded } from "../src/siege/config";
import { choose, createRun, step, summarize, totalScore, type Run } from "../src/siege/sim";
import type { Enemy, EnemyKind, Input, SimEvent } from "../src/siege/types";
import { UPGRADE_IDS, UPGRADES, makeOffer, emptyLevels } from "../src/siege/upgrades";
import { createRng } from "../src/siege/rng";

const IDLE: Input = { x: 0, y: 0 };

function enemy(run: Run, kind: EnemyKind, x: number, y: number, hp = 1): Enemy {
  const e: Enemy = {
    id: run.nextId++,
    kind,
    x,
    y,
    hp,
    maxHp: hp,
    r: kind === "brute" ? 18 : kind === "shor" ? 11 : kind === "runner" ? 8 : 10,
    flash: 0,
  };
  run.enemies.push(e);
  return e;
}

/** A run with spawning pushed far into the future, so a test controls every enemy. */
function quiet(seed = 1): Run {
  const run = createRun(seed);
  run.spawnTimer = 9999;
  return run;
}

const has = (events: SimEvent[], type: SimEvent["type"]) => events.some((e) => e.type === type);

describe("random numbers and determinism", () => {
  it("same seed gives the same sequence, different seed does not", () => {
    const a = createRng(7);
    const b = createRng(7);
    const c = createRng(8);
    const sa = Array.from({ length: 5 }, () => a.next());
    expect(Array.from({ length: 5 }, () => b.next())).toEqual(sa);
    expect(Array.from({ length: 5 }, () => c.next())).not.toEqual(sa);
    expect(sa.every((n) => n >= 0 && n < 1)).toBe(true);
  });

  it("the same seed and inputs always give the same run", () => {
    const play = (seed: number) => {
      const run = createRun(seed);
      for (let i = 0; i < 60 * 40; i++) {
        if (run.phase === "choosing") choose(run, 0);
        else step(run, { x: Math.sin(i / 50), y: Math.cos(i / 70) });
      }
      return { s: summarize(run), enemies: run.enemies.map((e) => [e.kind, Math.round(e.x), Math.round(e.y)]) };
    };
    expect(play(5)).toEqual(play(5));
    expect(play(5)).not.toEqual(play(6));
  });
});

describe("movement and shooting", () => {
  it("moves at the player's speed and keeps diagonals the same speed", () => {
    const run = quiet();
    const x0 = run.player.x;
    for (let i = 0; i < 60; i++) step(run, { x: 1, y: 0 });
    expect(run.player.x - x0).toBeCloseTo(PLAYER.speed, 0);
    const r2 = quiet();
    for (let i = 0; i < 60; i++) step(r2, { x: 1, y: 1 });
    expect(Math.hypot(r2.player.x - ARENA / 2, r2.player.y - ARENA / 2)).toBeCloseTo(PLAYER.speed, 0);
  });

  it("cannot leave the arena", () => {
    const run = quiet();
    for (let i = 0; i < 600; i++) step(run, { x: -1, y: -1 });
    expect(run.player.x).toBe(PLAYER.radius);
    expect(run.player.y).toBe(PLAYER.radius);
  });

  it("fires at an enemy in range and not at one out of range", () => {
    const near = quiet();
    enemy(near, "bot", near.player.x + 200, near.player.y);
    expect(has(step(near, IDLE), "shoot")).toBe(true);
    expect(near.bullets).toHaveLength(1);
    const far = quiet();
    enemy(far, "bot", far.player.x + 700, far.player.y);
    expect(has(step(far, IDLE), "shoot")).toBe(false);
  });

  it("a bullet kills a one-hit enemy, scores, and leaves a gem", () => {
    const run = quiet();
    enemy(run, "bot", run.player.x + 120, run.player.y);
    let kills = 0;
    for (let i = 0; i < 60 && kills === 0; i++) kills += step(run, IDLE).filter((e) => e.type === "kill").length;
    expect(kills).toBe(1);
    expect(run.kills).toBe(1);
    expect(run.points).toBe(10);
    expect(run.gems).toHaveLength(1);
    expect(run.enemies).toHaveLength(0);
  });

  it("gems are pulled in and turned into XP", () => {
    const run = quiet();
    run.gems.push({ id: 99, x: run.player.x + 60, y: run.player.y, xp: 2 });
    for (let i = 0; i < 60 && run.gems.length > 0; i++) step(run, IDLE);
    expect(run.gems).toHaveLength(0);
    expect(run.xp).toBe(2);
  });
});

describe("shields and damage", () => {
  const touch = (run: Run, kind: EnemyKind) => enemy(run, kind, run.player.x, run.player.y, 5);

  it("a classical enemy is stopped by the classical shield first", () => {
    const run = quiet();
    touch(run, "bot");
    const ev = step(run, IDLE);
    expect(run.classical.charges).toBe(2);
    expect(run.player.hp).toBe(3);
    expect(ev).toContainEqual(expect.objectContaining({ type: "hit", layer: "classical" }));
  });

  it("with no shields a classical enemy costs one heart", () => {
    const run = quiet();
    run.classical.charges = 0;
    touch(run, "bot");
    step(run, IDLE);
    expect(run.player.hp).toBe(2);
  });

  it("a quantum enemy slips past the classical shield and costs two hearts", () => {
    const run = quiet();
    touch(run, "shor");
    step(run, IDLE);
    expect(run.classical.charges).toBe(3);
    expect(run.player.hp).toBe(1);
  });

  it("the post-quantum shield stops a quantum enemy", () => {
    const run = quiet();
    run.pqc = { enabled: true, charges: 2, max: 2, timer: 0 };
    touch(run, "shor");
    const ev = step(run, IDLE);
    expect(run.pqc.charges).toBe(1);
    expect(run.player.hp).toBe(3);
    expect(ev).toContainEqual(expect.objectContaining({ type: "hit", layer: "pqc" }));
  });

  it("is safe for a moment after a hit, and the enemy that touched is not a free kill", () => {
    const run = quiet();
    touch(run, "bot");
    step(run, IDLE);
    expect(run.player.invuln).toBeGreaterThan(0);
    touch(run, "bot");
    const ev = step(run, IDLE);
    expect(run.classical.charges).toBe(2); // unchanged
    expect(has(ev, "pop")).toBe(true);
    expect(run.kills).toBe(0);
  });

  it("a brute survives touching the player", () => {
    const run = quiet();
    touch(run, "brute");
    step(run, IDLE);
    expect(run.enemies).toHaveLength(1);
  });

  it("shields come back over time", () => {
    const run = quiet();
    run.classical.charges = 1;
    let back = false;
    for (let i = 0; i < 60 * 6 && !back; i++) back = has(step(run, IDLE), "shield-back");
    expect(back).toBe(true);
    expect(run.classical.charges).toBe(2);
  });

  it("losing the last heart ends the run, and an ended run stops changing", () => {
    const run = quiet();
    run.classical.charges = 0;
    run.player.hp = 1;
    touch(run, "bot");
    const ev = step(run, IDLE);
    expect(run.phase).toBe("over");
    expect(has(ev, "death")).toBe(true);
    const t = run.t;
    expect(step(run, { x: 1, y: 0 })).toEqual([]);
    expect(run.t).toBe(t);
  });
});

describe("Q-Day", () => {
  it("warns ten seconds ahead, once", () => {
    const run = quiet();
    run.t = QDAY_AT - WARN_BEFORE - DT * 1.5;
    const first = step(run, IDLE);
    const second = step(run, IDLE);
    const third = step(run, IDLE);
    expect([first, second, third].filter((e) => has(e, "warning"))).toHaveLength(1);
    expect(run.qday).toBe("warning");
  });

  it("breaks the classical shield for good, clears the field and sends a ring of quantum enemies", () => {
    const run = quiet();
    enemy(run, "bot", 100, 100);
    enemy(run, "runner", 700, 700);
    run.t = QDAY_AT - DT / 2;
    run.qday = "warning";
    const before = run.points;
    const ev = step(run, IDLE);
    expect(has(ev, "qday")).toBe(true);
    expect(run.qday).toBe("after");
    expect(run.classical.enabled).toBe(false);
    expect(run.classical.charges).toBe(0);
    expect(run.enemies.length).toBe(12);
    expect(run.enemies.every((e) => e.kind === "shor")).toBe(true);
    expect(run.points).toBe(before + QDAY_BONUS);
    expect(run.gems.length).toBe(2); // the cleared enemies left their gems
    // It never comes back.
    for (let i = 0; i < 60 * 10; i++) step(run, IDLE);
    expect(run.classical.charges).toBe(0);
  });

  it("only fires once", () => {
    const run = quiet();
    run.t = QDAY_AT - DT / 2;
    run.qday = "warning";
    let count = 0;
    for (let i = 0; i < 30; i++) count += step(run, IDLE).filter((e) => e.type === "qday").length;
    expect(count).toBe(1);
  });

  it("a player who built a post-quantum shield walks through the first hit", () => {
    const run = quiet();
    run.pqc = { enabled: true, charges: 2, max: 2, timer: 0 };
    run.t = QDAY_AT - DT / 2;
    run.qday = "warning";
    step(run, IDLE);
    // Put one of the ring's enemies on the player.
    const ring = run.enemies[0]!;
    ring.x = run.player.x;
    ring.y = run.player.y;
    step(run, IDLE);
    expect(run.player.hp).toBe(3);
    expect(run.pqc.charges).toBe(1);
  });
});

describe("levels and upgrades", () => {
  it("enough XP pauses the game with three choices, led by the post-quantum shield", () => {
    const run = quiet();
    run.xp = xpNeeded(1);
    const ev = step(run, IDLE);
    expect(has(ev, "levelup")).toBe(true);
    expect(run.phase).toBe("choosing");
    expect(run.level).toBe(2);
    expect(run.offer).toHaveLength(3);
    expect(run.offer).toContain("pqc");
    // The game is paused while choosing.
    const t = run.t;
    step(run, IDLE);
    expect(run.t).toBe(t);
  });

  it("choosing the shield turns it on and resumes play", () => {
    const run = quiet();
    run.xp = xpNeeded(1);
    step(run, IDLE);
    const ev = choose(run, run.offer.indexOf("pqc"));
    expect(has(ev, "upgrade")).toBe(true);
    expect(run.phase).toBe("playing");
    expect(run.pqc).toMatchObject({ enabled: true, max: 2, charges: 1 });
    expect(run.levels.pqc).toBe(1);
  });

  it("plating adds a heart and heals one", () => {
    const run = quiet();
    run.phase = "choosing";
    run.offer = ["plating"];
    run.player.hp = 1;
    choose(run, 0);
    expect(run.player.maxHp).toBe(4);
    expect(run.player.hp).toBe(2);
  });

  it("choosing outside a level-up, or a bad index, does nothing", () => {
    const run = quiet();
    expect(choose(run, 0)).toEqual([]);
    run.phase = "choosing";
    run.offer = ["rapid"];
    expect(choose(run, 5)).toEqual([]);
    expect(run.phase).toBe("choosing");
  });

  it("a big pile of XP gives several level-ups, one choice at a time", () => {
    const run = quiet();
    run.xp = xpNeeded(1) + xpNeeded(2) + 1;
    step(run, IDLE);
    expect(run.level).toBe(2);
    choose(run, 0);
    expect(run.phase).toBe("choosing");
    expect(run.level).toBe(3);
  });

  it("offers are distinct, skip maxed upgrades, and always include the shield until it is owned", () => {
    const rng = createRng(3);
    for (let i = 0; i < 50; i++) {
      const levels = emptyLevels();
      levels.rapid = UPGRADES.rapid.max;
      const offer = makeOffer(levels, rng);
      expect(new Set(offer).size).toBe(offer.length);
      expect(offer).toContain("pqc");
      expect(offer).not.toContain("rapid");
    }
    const owned = emptyLevels();
    owned.pqc = 1;
    let sawNoShield = false;
    for (let i = 0; i < 50; i++) if (!makeOffer(owned, rng).includes("pqc")) sawNoShield = true;
    expect(sawNoShield).toBe(true);
  });

  it("with everything maxed a level-up gives points instead of a menu", () => {
    const run = quiet();
    for (const id of UPGRADE_IDS) run.levels[id] = UPGRADES[id].max;
    run.xp = xpNeeded(1);
    step(run, IDLE);
    expect(run.phase).toBe("playing");
    expect(run.points).toBe(50);
  });

  it("upgrades change the numbers they say they change", () => {
    const run = quiet();
    run.levels.multi = 2;
    enemy(run, "bot", run.player.x + 200, run.player.y);
    step(run, IDLE);
    expect(run.bullets).toHaveLength(3);
  });
});

describe("Power Blast", () => {
  const FIRE: Input = { x: 0, y: 0, blast: true };
  const centre = ARENA / 2;

  /** Steps until the run has made `kills` kills, so a test can watch a normal bullet kill fill the meter. */
  function stepUntilKills(run: Run, kills: number): SimEvent[] {
    const all: SimEvent[] = [];
    for (let i = 0; i < 240 && run.kills < kills; i++) all.push(...step(run, IDLE));
    return all;
  }

  it("starts empty, and each kill fills the meter by the enemy's XP value", () => {
    const run = quiet();
    expect(run.blast).toEqual({ charge: 0, uses: 0 });
    enemy(run, "brute", centre + 100, centre, 1); // a brute is worth 5
    stepUntilKills(run, 1);
    expect(run.kills).toBe(1);
    expect(run.blast.charge).toBe(5);
  });

  it("holds one charge: extra kills are wasted, and 'ready' is announced once", () => {
    const run = quiet();
    run.blast.charge = BLAST.cost - 1;
    enemy(run, "brute", centre + 100, centre, 1);
    enemy(run, "brute", centre - 100, centre, 1);
    const events = stepUntilKills(run, 2);
    expect(run.blast.charge).toBe(BLAST.cost);
    expect(events.filter((e) => e.type === "blast-ready")).toHaveLength(1);
  });

  it("does nothing without a full meter", () => {
    const run = quiet();
    run.blast.charge = BLAST.cost - 1;
    const target = enemy(run, "brute", centre + 120, centre, 50);
    const events = step(run, FIRE);
    expect(has(events, "blast")).toBe(false);
    expect(target.hp).toBe(50);
    expect(run.blast.uses).toBe(0);
    expect(run.blast.charge).toBe(BLAST.cost - 1);
  });

  it("does nothing when the meter is full but the blast was not asked for", () => {
    const run = quiet();
    run.blast.charge = BLAST.cost;
    const events = step(run, IDLE);
    expect(has(events, "blast")).toBe(false);
    expect(run.blast.charge).toBe(BLAST.cost);
  });

  it("hurts everything in reach, spares what is out of reach, and throws survivors back", () => {
    const run = quiet();
    run.blast.charge = BLAST.cost;
    const near = enemy(run, "bot", centre + 100, centre, 1); // dies
    const heavy = enemy(run, "brute", centre, centre + 150, 10); // survives, is thrown back
    const far = enemy(run, "bot", centre + 300, centre, 1); // beyond radius + its own size
    const before = run.points;
    const events = step(run, FIRE);

    const blast = events.find((e) => e.type === "blast");
    expect(blast).toEqual({ type: "blast", x: centre, y: centre, radius: BLAST.radius });
    expect(run.enemies).not.toContain(near);
    expect(run.kills).toBe(1);
    expect(run.points - before).toBe(10); // a bot's score, nothing extra
    expect(run.gems).toHaveLength(1);
    expect(far.hp).toBe(1);
    expect(heavy.hp).toBe(10 - (BLAST.baseDamage + 1));
    // Thrown straight away from the ship (it also walks about one pixel back toward it in the same step).
    expect(heavy.y).toBeGreaterThan(centre + 150 + BLAST.push - 2);
    expect(Math.abs(heavy.x - centre)).toBeLessThan(0.5);
  });

  it("empties the meter, and kills made by the blast do not refill it", () => {
    const run = quiet();
    run.blast.charge = BLAST.cost;
    for (let i = 0; i < 20; i++) enemy(run, "bot", centre + 40 + i * 6, centre + (i % 2 ? 30 : -30), 1);
    step(run, FIRE);
    expect(run.kills).toBe(20);
    expect(run.blast.charge).toBe(0);
    expect(run.blast.uses).toBe(1);
  });

  it("is stronger with power upgrades", () => {
    const weak = quiet();
    weak.blast.charge = BLAST.cost;
    const a = enemy(weak, "brute", centre + 100, centre, 6);
    step(weak, FIRE);
    expect(weak.enemies).toContain(a); // 3 + 1 = 4 damage leaves a 6 hp brute alive

    const strong = quiet();
    strong.blast.charge = BLAST.cost;
    strong.levels.power = 2; // bullet damage 3, so the blast does 6
    const b = enemy(strong, "brute", centre + 100, centre, 6);
    step(strong, FIRE);
    expect(strong.enemies).not.toContain(b);
  });

  it("copes with an enemy exactly on the ship", () => {
    const run = quiet();
    run.blast.charge = BLAST.cost;
    const e = enemy(run, "brute", centre, centre, 50);
    step(run, FIRE);
    expect(Number.isFinite(e.x) && Number.isFinite(e.y)).toBe(true);
    expect(e.x).toBeGreaterThan(centre + BLAST.push - 2);
  });

  it("fires once however long the button is held", () => {
    const run = quiet();
    run.blast.charge = BLAST.cost;
    const events: SimEvent[] = [];
    for (let i = 0; i < 30; i++) events.push(...step(run, FIRE));
    expect(events.filter((e) => e.type === "blast")).toHaveLength(1);
    expect(run.blast.uses).toBe(1);
  });

  it("does not fire during a level-up menu or after the run has ended", () => {
    for (const phase of ["choosing", "over"] as const) {
      const run = quiet();
      run.blast.charge = BLAST.cost;
      run.phase = phase;
      expect(step(run, FIRE)).toEqual([]);
      expect(run.blast.charge).toBe(BLAST.cost);
    }
  });

  it("keeps runs repeatable, and changes the result when it is used", () => {
    const play = (seed: number, useBlast: boolean) => {
      const run = createRun(seed);
      run.blast.charge = BLAST.cost; // start with a full meter in both versions, so only the button differs
      for (let i = 0; i < 60 * 50; i++) {
        if (run.phase === "choosing") choose(run, 0);
        else step(run, { x: Math.sin(i / 50), y: Math.cos(i / 70), blast: useBlast && i % 25 === 0 });
      }
      return { s: summarize(run), uses: run.blast.uses, enemies: run.enemies.length };
    };
    expect(play(9, true)).toEqual(play(9, true));
    expect(play(9, true).uses).toBeGreaterThan(0);
    expect(play(9, true)).not.toEqual(play(9, false));
  });
});

describe("score", () => {
  it("adds five points for every second survived", () => {
    const run = quiet();
    run.points = 100;
    run.t = 12.4;
    expect(totalScore(run)).toBe(160);
    expect(summarize(run)).toMatchObject({ score: 160, seconds: 12, kills: 0, survivedQDay: false, level: 1 });
  });
});
