// A simple player that kites enemies and picks up gems. It exists for two jobs: tests that check the
// game is neither impossible nor trivial, and the attract mode behind the title screen.

import { ARENA, BLAST, PLAYER } from "./config";
import { createRng } from "./rng";
import { choose, createRun, step, summarize, type Run } from "./sim";
import type { Input, RunSummary, UpgradeId } from "./types";

// The shield is taken once, early; after that the bot builds firepower and only tops the shield up late.
const PRIORITY: UpgradeId[] = ["pqc", "rapid", "multi", "power", "plating", "speed", "magnet"];
const AFTER_FIRST_SHIELD: UpgradeId[] = ["rapid", "multi", "power", "plating", "pqc", "speed", "magnet"];

export function botInput(run: Run): Input {
  const p = run.player;
  let fx = 0;
  let fy = 0;
  let nearest = Infinity;
  for (const e of run.enemies) {
    const dx = p.x - e.x;
    const dy = p.y - e.y;
    const d = Math.hypot(dx, dy) || 1;
    nearest = Math.min(nearest, d - e.r);
    if (d < 170) {
      const w = (170 - d) / 170;
      fx += (dx / d) * w * w * 3;
      fy += (dy / d) * w * w * 3;
    }
  }
  // Walls push back, so the bot does not pin itself in a corner.
  const m = 90;
  if (p.x < m) fx += (m - p.x) / m;
  if (p.x > ARENA - m) fx -= (p.x - (ARENA - m)) / m;
  if (p.y < m) fy += (m - p.y) / m;
  if (p.y > ARENA - m) fy -= (p.y - (ARENA - m)) / m;
  // Collect gems when nothing is close.
  if (nearest > 120) {
    let best = Infinity;
    let gx = 0;
    let gy = 0;
    for (const g of run.gems) {
      const d = Math.hypot(g.x - p.x, g.y - p.y);
      if (d < best) {
        best = d;
        gx = g.x - p.x;
        gy = g.y - p.y;
      }
    }
    if (best < Infinity) {
      fx += (gx / best) * 0.8;
      fy += (gy / best) * 0.8;
    } else {
      fx += (ARENA / 2 - p.x) / ARENA;
      fy += (ARENA / 2 - p.y) / ARENA;
    }
  }
  const len = Math.hypot(fx, fy);
  const move = len > 0.001 ? { x: fx / Math.max(1, len), y: fy / Math.max(1, len) } : { x: 0, y: 0 };
  return wantsBlast(run) ? { ...move, blast: true } : move;
}

/** The bot fires a full Power Blast when it is crowded or something is about to touch it. */
function wantsBlast(run: Run): boolean {
  if (run.blast.charge < BLAST.cost) return false;
  const p = run.player;
  let crowd = 0;
  for (const e of run.enemies) {
    const d = Math.hypot(e.x - p.x, e.y - p.y);
    if (d < e.r + PLAYER.radius + 40) return true;
    if (d < BLAST.radius * 0.9) crowd++;
  }
  return crowd >= 4;
}

export function botChoice(run: Run, skipPqc = false): number {
  let best = 0;
  let rank = Infinity;
  run.offer.forEach((id, i) => {
    const order = run.levels.pqc === 0 ? PRIORITY : AFTER_FIRST_SHIELD;
    const r = skipPqc && id === "pqc" ? 99 : order.indexOf(id);
    if (r < rank) {
      rank = r;
      best = i;
    }
  });
  return best;
}

/** Play a whole run with the bot, up to `maxSeconds` of game time. */
/**
 * `sloppy` bots look at the screen only every `sloppy` ticks and sometimes steer the wrong way,
 * which is closer to a person than a perfect dodger.
 */
export function playBot(
  seed: number,
  opts: { maxSeconds?: number; skipPqc?: boolean; sloppy?: number } = {},
): RunSummary {
  const maxSeconds = opts.maxSeconds ?? 600;
  const run = createRun(seed);
  if (opts.skipPqc) run.levels.pqc = 3; // marked as maxed, so it is never offered
  const limit = Math.floor(maxSeconds * 60);
  const noise = createRng(seed ^ 0xabcdef);
  const hold = opts.sloppy ?? 1;
  let held: Input = { x: 0, y: 0 };
  for (let i = 0; i < limit && run.phase !== "over"; i++) {
    if (run.phase === "choosing") {
      choose(run, botChoice(run, opts.skipPqc));
      continue;
    }
    if (i % hold === 0) {
      held = botInput(run);
      if (hold > 1) {
        const a = noise.range(-1, 1) * 0.9;
        held = {
          x: held.x * Math.cos(a) - held.y * Math.sin(a),
          y: held.x * Math.sin(a) + held.y * Math.cos(a),
          ...(held.blast ? { blast: true } : {}),
        };
      }
    }
    step(run, held);
  }
  return summarize(run);
}
