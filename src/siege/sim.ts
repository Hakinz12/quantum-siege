// The whole game as plain data and plain functions. No DOM, no wallet, no clock, no Math.random:
// the same seed and the same inputs give the same run on every device.
//
// One call to `step` advances the world by DT seconds. Enemies come from `spawnRng`, which is only
// used on a fixed schedule, so two players with the same seed face the same enemies. Upgrade offers
// come from their own generator.

import {
  ARENA,
  BLAST,
  DT,
  GUN,
  MAX_ENEMIES,
  PLAYER,
  QDAY_AT,
  QDAY_BONUS,
  SHIELD,
  WARN_BEFORE,
  XP,
  xpNeeded,
} from "./config";
import { createRng, type Rng } from "./rng";
import type {
  Bullet,
  Enemy,
  EnemyKind,
  Gem,
  Input,
  Phase,
  Player,
  QDayState,
  RunSummary,
  Shield,
  ShieldLayer,
  SimEvent,
  UpgradeId,
} from "./types";
import { emptyLevels, makeOffer, UPGRADES, type UpgradeLevels } from "./upgrades";

interface EnemyDef {
  r: number;
  speed: number;
  score: number;
  xp: number;
}

export const ENEMY_DEFS: Record<EnemyKind, EnemyDef> = {
  bot: { r: 13, speed: 80, score: 10, xp: 1 },
  runner: { r: 10, speed: 155, score: 15, xp: 1 },
  brute: { r: 23, speed: 52, score: 60, xp: 5 },
  shor: { r: 14, speed: 118, score: 40, xp: 3 },
};

/** How many quantum enemies arrive together at Q-Day. */
export const Q_RING = 12;
/** Distance from the arena centre where the ring appears (the screen draws it during the warning). */
export const Q_RING_RADIUS = 270;

export interface Run {
  seed: number;
  /** Seconds since the run began. */
  t: number;
  phase: Phase;
  qday: QDayState;
  player: Player;
  classical: Shield;
  pqc: Shield;
  enemies: Enemy[];
  bullets: Bullet[];
  gems: Gem[];
  level: number;
  xp: number;
  offer: UpgradeId[];
  levels: UpgradeLevels;
  /** Points from kills and bonuses; time points are added on top by `totalScore`. */
  points: number;
  kills: number;
  /** Power Blast meter (0 to BLAST.cost) and how many blasts have been fired. */
  blast: { charge: number; uses: number };
  spawnTimer: number;
  nextId: number;
  spawnRng: Rng;
  dropRng: Rng;
  offerRng: Rng;
}

export function createRun(seed: number): Run {
  return {
    seed: seed >>> 0,
    t: 0,
    phase: "playing",
    qday: "before",
    player: { x: ARENA / 2, y: ARENA / 2, hp: PLAYER.hp, maxHp: PLAYER.hp, invuln: 0, fireCd: 0, aim: -Math.PI / 2 },
    classical: { enabled: true, charges: SHIELD.classicalMax, max: SHIELD.classicalMax, timer: 0 },
    pqc: { enabled: false, charges: 0, max: 0, timer: 0 },
    enemies: [],
    bullets: [],
    gems: [],
    level: 1,
    xp: 0,
    offer: [],
    levels: emptyLevels(),
    points: 0,
    kills: 0,
    blast: { charge: 0, uses: 0 },
    spawnTimer: 0.6,
    nextId: 1,
    spawnRng: createRng(seed),
    dropRng: createRng(seed ^ 0x51ed270b),
    offerRng: createRng(seed ^ 0x9e3779b9),
  };
}

/** Numbers that follow from the upgrades the player has taken. */
export function stats(run: Run): {
  fireInterval: number;
  damage: number;
  bullets: number;
  speed: number;
  magnetRadius: number;
} {
  const l = run.levels;
  return {
    fireInterval: GUN.interval * Math.pow(0.78, l.rapid),
    damage: 1 + l.power,
    bullets: 1 + l.multi,
    speed: PLAYER.speed * (1 + 0.12 * l.speed),
    magnetRadius: XP.magnetBase + XP.magnetPerLevel * l.magnet,
  };
}

export function totalScore(run: Run): number {
  return run.points + Math.floor(run.t) * 5;
}

export function summarize(run: Run): RunSummary {
  return {
    seed: run.seed,
    score: totalScore(run),
    kills: run.kills,
    seconds: Math.floor(run.t),
    survivedQDay: run.qday === "after",
    level: run.level,
  };
}

// ---------------------------------------------------------------------------------------------
// Director: how fast and what kind of enemies arrive.

function spawnInterval(t: number, after: boolean): number {
  if (!after) return Math.max(0.45, 1.15 - t * 0.0042);
  return Math.max(0.2, 0.72 - (t - QDAY_AT) * 0.003);
}

function groupSize(t: number, after: boolean): number {
  return after ? 2 + Math.floor((t - QDAY_AT) / 30) : 1 + Math.floor(t / 60);
}

function enemyWeights(t: number, after: boolean): Array<[EnemyKind, number]> {
  const w: Array<[EnemyKind, number]> = [["bot", after ? 3 : 10]];
  if (t >= 22) w.push(["runner", 3 + Math.min(4, (t - 22) / 25)]);
  if (t >= 40) w.push(["brute", after ? 1.5 : 1 + (t - 40) / 60]);
  if (after) w.push(["shor", 8 + (t - QDAY_AT) / 20]);
  return w;
}

function enemyHp(kind: EnemyKind, t: number): number {
  switch (kind) {
    case "bot":
      return 1 + Math.floor(t / 100);
    case "runner":
      return 1;
    case "brute":
      return 6 + 2 * Math.floor(t / 60);
    case "shor":
      return 3 + Math.floor(Math.max(0, t - QDAY_AT) / 60);
  }
}

function spawnOne(run: Run): void {
  const rng = run.spawnRng;
  // Always draw the same numbers, even when the arena is full, so the schedule never depends on play.
  const side = rng.int(4);
  const along = rng.range(0, ARENA);
  const pick = rng.next();
  const weights = enemyWeights(run.t, run.qday === "after");
  const total = weights.reduce((s, [, w]) => s + w, 0);
  let acc = 0;
  let kind: EnemyKind = weights[0]![0];
  for (const [k, w] of weights) {
    acc += w;
    if (pick * total < acc) {
      kind = k;
      break;
    }
  }
  if (run.enemies.length >= MAX_ENEMIES) return;
  const m = 24;
  const x = side === 0 ? -m : side === 1 ? ARENA + m : along;
  const y = side === 2 ? -m : side === 3 ? ARENA + m : along;
  const hp = enemyHp(kind, run.t);
  run.enemies.push({ id: run.nextId++, kind, x, y, hp, maxHp: hp, r: ENEMY_DEFS[kind].r, flash: 0 });
}

// ---------------------------------------------------------------------------------------------
// Rules

function dropGem(run: Run, x: number, y: number, xp: number): void {
  if (run.gems.length >= XP.maxGems) {
    // Too many on the floor: bank the oldest one so no XP is lost.
    const old = run.gems.shift()!;
    run.xp += old.xp;
  }
  const a = run.dropRng.range(0, Math.PI * 2);
  const d = run.dropRng.range(0, 10);
  run.gems.push({ id: run.nextId++, x: x + Math.cos(a) * d, y: y + Math.sin(a) * d, xp });
}

/** `charges` is false for kills made by the blast itself, which never fill the meter. */
function killEnemy(run: Run, e: Enemy, events: SimEvent[], charges = true): void {
  const def = ENEMY_DEFS[e.kind];
  run.points += def.score;
  run.kills++;
  dropGem(run, e.x, e.y, def.xp);
  events.push({ type: "kill", kind: e.kind, x: e.x, y: e.y });
  if (charges && run.blast.charge < BLAST.cost) {
    run.blast.charge = Math.min(BLAST.cost, run.blast.charge + def.xp);
    if (run.blast.charge >= BLAST.cost) events.push({ type: "blast-ready" });
  }
}

/** Release the Power Blast: hurt everything in reach, throw back what survives, empty the meter. */
function fireBlast(run: Run, damage: number, events: SimEvent[]): void {
  const p = run.player;
  run.blast.charge = 0;
  run.blast.uses++;
  events.push({ type: "blast", x: p.x, y: p.y, radius: BLAST.radius });
  for (const e of run.enemies) {
    const dx = e.x - p.x;
    const dy = e.y - p.y;
    const d2 = dx * dx + dy * dy;
    const reach = BLAST.radius + e.r;
    if (d2 > reach * reach) continue;
    e.hp -= damage;
    e.flash = 0.12;
    if (e.hp <= 0) {
      killEnemy(run, e, events, false);
      continue;
    }
    const d = Math.sqrt(d2);
    // An enemy exactly on the ship has no direction to be thrown in; pick one, always the same.
    const nx = d > 0 ? dx / d : 1;
    const ny = d > 0 ? dy / d : 0;
    e.x += nx * BLAST.push;
    e.y += ny * BLAST.push;
  }
  run.enemies = run.enemies.filter((e) => e.hp > 0);
}

function hurtPlayer(run: Run, e: Enemy, events: SimEvent[]): void {
  const p = run.player;
  // Quantum enemies slip through classical shields.
  const layers: Array<ShieldLayer | "hp"> = e.kind === "shor" ? ["pqc", "hp"] : ["classical", "pqc", "hp"];
  for (const layer of layers) {
    if (layer === "hp") {
      p.hp -= e.kind === "shor" ? 2 : 1; // a quantum hit costs two hearts
      events.push({ type: "hit", layer, x: p.x, y: p.y });
      break;
    }
    const s = layer === "classical" ? run.classical : run.pqc;
    if (s.enabled && s.charges > 0) {
      s.charges--;
      s.timer = 0;
      events.push({ type: "hit", layer, x: p.x, y: p.y });
      break;
    }
  }
  p.invuln = PLAYER.invuln;
}

function triggerQDay(run: Run, events: SimEvent[]): void {
  run.qday = "after";
  run.classical.enabled = false;
  run.classical.charges = 0;
  for (const e of run.enemies) dropGem(run, e.x, e.y, ENEMY_DEFS[e.kind].xp);
  run.enemies = [];
  run.points += QDAY_BONUS;
  run.spawnTimer = 3;
  // A ring of quantum enemies closes in from all sides: the first test of whatever the player built.
  const hp = enemyHp("shor", run.t);
  for (let i = 0; i < Q_RING; i++) {
    const a = (i / Q_RING) * Math.PI * 2;
    run.enemies.push({
      id: run.nextId++,
      kind: "shor",
      x: ARENA / 2 + Math.cos(a) * Q_RING_RADIUS,
      y: ARENA / 2 + Math.sin(a) * Q_RING_RADIUS,
      hp,
      maxHp: hp,
      r: ENEMY_DEFS.shor.r,
      flash: 0,
    });
  }
  events.push({ type: "qday" });
}

function checkLevelUp(run: Run, events: SimEvent[]): void {
  while (run.phase === "playing" && run.xp >= xpNeeded(run.level)) {
    run.xp -= xpNeeded(run.level);
    run.level++;
    events.push({ type: "levelup" });
    const offer = makeOffer(run.levels, run.offerRng);
    if (offer.length === 0) {
      run.points += 50; // everything is maxed: take points instead
      continue;
    }
    run.offer = offer;
    run.phase = "choosing";
  }
}

/** Apply the upgrade at `index` of the current offer. */
export function choose(run: Run, index: number): SimEvent[] {
  const events: SimEvent[] = [];
  const id = run.offer[index];
  if (run.phase !== "choosing" || id === undefined) return events;
  run.levels[id]++;
  const lv = run.levels[id];
  if (id === "pqc") {
    run.pqc.enabled = true;
    run.pqc.max = 1 + lv;
    run.pqc.charges = Math.min(run.pqc.max, run.pqc.charges + 1);
  } else if (id === "plating") {
    run.player.maxHp++;
    run.player.hp = Math.min(run.player.maxHp, run.player.hp + 1);
  }
  events.push({ type: "upgrade", id });
  run.offer = [];
  run.phase = "playing";
  checkLevelUp(run, events);
  return events;
}

function regenShield(s: Shield, every: number, layer: ShieldLayer, events: SimEvent[]): void {
  if (!s.enabled || s.charges >= s.max) {
    s.timer = 0;
    return;
  }
  s.timer += DT;
  if (s.timer >= every) {
    s.timer = 0;
    s.charges++;
    events.push({ type: "shield-back", layer });
  }
}

/** Advance the world by one fixed step. Returns what happened. */
export function step(run: Run, input: Input): SimEvent[] {
  const events: SimEvent[] = [];
  if (run.phase !== "playing") return events;
  const p = run.player;
  const s = stats(run);
  run.t += DT;

  // Q-Day timeline.
  if (run.qday === "before" && run.t >= QDAY_AT - WARN_BEFORE) {
    run.qday = "warning";
    events.push({ type: "warning" });
  }
  if (run.qday !== "after" && run.t >= QDAY_AT) triggerQDay(run, events);

  // Player movement.
  let mx = input.x;
  let my = input.y;
  const len = Math.hypot(mx, my);
  if (len > 1) {
    mx /= len;
    my /= len;
  }
  p.x = Math.min(ARENA - PLAYER.radius, Math.max(PLAYER.radius, p.x + mx * s.speed * DT));
  p.y = Math.min(ARENA - PLAYER.radius, Math.max(PLAYER.radius, p.y + my * s.speed * DT));

  // Power Blast: only when asked for and only with a full meter, so a held key fires once.
  if (input.blast === true && run.blast.charge >= BLAST.cost) fireBlast(run, BLAST.baseDamage + s.damage, events);

  // Shields.
  regenShield(run.classical, SHIELD.classicalRegen, "classical", events);
  regenShield(
    run.pqc,
    Math.max(SHIELD.pqcMinRegen, SHIELD.pqcBaseRegen - 1.5 * Math.max(0, run.levels.pqc - 1)),
    "pqc",
    events,
  );

  // Spawning.
  run.spawnTimer -= DT;
  if (run.spawnTimer <= 0) {
    const n = groupSize(run.t, run.qday === "after");
    for (let i = 0; i < n; i++) spawnOne(run);
    run.spawnTimer += spawnInterval(run.t, run.qday === "after");
  }

  // Enemies walk at the player; shor drifts side to side.
  for (const e of run.enemies) {
    const dx = p.x - e.x;
    const dy = p.y - e.y;
    const d = Math.hypot(dx, dy) || 1;
    const sp = ENEMY_DEFS[e.kind].speed;
    let vx = (dx / d) * sp;
    let vy = (dy / d) * sp;
    if (e.kind === "shor") {
      const wob = 55 * Math.sin(run.t * 5 + e.id);
      vx += (-dy / d) * wob;
      vy += (dx / d) * wob;
    }
    e.x += vx * DT;
    e.y += vy * DT;
    if (e.flash > 0) e.flash = Math.max(0, e.flash - DT);
  }
  // Keep them from stacking into one dot.
  const es = run.enemies;
  for (let i = 0; i < es.length; i++) {
    const a = es[i]!;
    for (let j = i + 1; j < es.length; j++) {
      const b = es[j]!;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const min = (a.r + b.r) * 0.85;
      const d2 = dx * dx + dy * dy;
      if (d2 < min * min && d2 > 0.0001) {
        const d = Math.sqrt(d2);
        const push = (min - d) / 2;
        const nx = dx / d;
        const ny = dy / d;
        a.x -= nx * push;
        a.y -= ny * push;
        b.x += nx * push;
        b.y += ny * push;
      }
    }
  }

  // Auto-aim and fire at the nearest enemy in range.
  p.fireCd = Math.max(0, p.fireCd - DT);
  if (p.fireCd === 0) {
    let target: Enemy | undefined;
    let best = GUN.range * GUN.range;
    for (const e of run.enemies) {
      const d2 = (e.x - p.x) ** 2 + (e.y - p.y) ** 2;
      if (d2 < best) {
        best = d2;
        target = e;
      }
    }
    if (target) {
      const base = Math.atan2(target.y - p.y, target.x - p.x);
      p.aim = base;
      for (let i = 0; i < s.bullets; i++) {
        const a = base + (i - (s.bullets - 1) / 2) * GUN.spread;
        run.bullets.push({
          id: run.nextId++,
          x: p.x,
          y: p.y,
          vx: Math.cos(a) * GUN.speed,
          vy: Math.sin(a) * GUN.speed,
          life: GUN.range / GUN.speed,
          dmg: s.damage,
        });
      }
      p.fireCd = s.fireInterval;
      events.push({ type: "shoot" });
    }
  }

  // Bullets.
  const liveBullets: Bullet[] = [];
  for (const b of run.bullets) {
    b.x += b.vx * DT;
    b.y += b.vy * DT;
    b.life -= DT;
    if (b.life <= 0) continue;
    let hit: Enemy | undefined;
    for (const e of run.enemies) {
      if (e.hp <= 0) continue;
      const rr = e.r + GUN.radius;
      if ((e.x - b.x) ** 2 + (e.y - b.y) ** 2 < rr * rr) {
        hit = e;
        break;
      }
    }
    if (hit) {
      hit.hp -= b.dmg;
      hit.flash = 0.08;
      if (hit.hp <= 0) killEnemy(run, hit, events);
    } else {
      liveBullets.push(b);
    }
  }
  run.bullets = liveBullets;
  run.enemies = run.enemies.filter((e) => e.hp > 0);

  // Enemies touching the player.
  const survivors: Enemy[] = [];
  for (const e of run.enemies) {
    const rr = e.r + PLAYER.radius;
    if ((e.x - p.x) ** 2 + (e.y - p.y) ** 2 >= rr * rr) {
      survivors.push(e);
      continue;
    }
    if (p.invuln > 0) {
      if (e.kind === "brute")
        survivors.push(e); // too big to pop
      else events.push({ type: "pop", x: e.x, y: e.y });
      continue;
    }
    hurtPlayer(run, e, events);
    if (e.kind === "brute") survivors.push(e);
    else events.push({ type: "pop", x: e.x, y: e.y });
  }
  run.enemies = survivors;
  p.invuln = Math.max(0, p.invuln - DT);

  // Gems.
  const keep: Gem[] = [];
  for (const g of run.gems) {
    const dx = p.x - g.x;
    const dy = p.y - g.y;
    const d = Math.hypot(dx, dy);
    if (d < PLAYER.radius + XP.pickupExtra) {
      run.xp += g.xp;
      events.push({ type: "pickup" });
      continue;
    }
    if (d < s.magnetRadius) {
      g.x += (dx / d) * XP.gemSpeed * DT;
      g.y += (dy / d) * XP.gemSpeed * DT;
    }
    keep.push(g);
  }
  run.gems = keep;

  if (p.hp <= 0) {
    run.phase = "over";
    events.push({ type: "death" });
  } else {
    checkLevelUp(run, events);
  }
  return events;
}

/** Names for the upgrade the player is about to be offered, for the UI. */
export function offerCards(
  run: Run,
): Array<{ id: UpgradeId; name: string; blurb: string; level: number; max: number }> {
  return run.offer.map((id) => {
    const def = UPGRADES[id];
    const next = run.levels[id] + 1;
    return { id, name: def.name, blurb: def.blurb(next), level: next, max: def.max };
  });
}
