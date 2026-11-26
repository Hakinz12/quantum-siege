// Draws the original 2D top-down arena, using the updated Quantum Siege space palette.
// Gameplay remains flat 2D; all positions and collisions are still handled by the deterministic simulation.
import { ARENA, BLAST, GUN, PLAYER, QDAY_AT, WARN_BEFORE } from "../siege/config";
import { Q_RING, Q_RING_RADIUS, type Run } from "../siege/sim";
import type { Enemy } from "../siege/types";
import type { Effects } from "./effects";
import { P } from "./palette";

function outline(ctx: CanvasRenderingContext2D, fill: string, width = 2): void {
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.lineWidth = width;
  ctx.strokeStyle = P.text;
  ctx.lineJoin = "round";
  ctx.stroke();
}

function polygon(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, sides: number, rot: number): void {
  ctx.beginPath();
  for (let i = 0; i < sides; i++) {
    const a = rot + (i / sides) * Math.PI * 2;
    const px = x + Math.cos(a) * r;
    const py = y + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
}

function drawEnemy(ctx: CanvasRenderingContext2D, e: Enemy, run: Run, time: number): void {
  const fill = (base: string): string => (e.flash > 0 ? P.white : base);
  const toward = Math.atan2(run.player.y - e.y, run.player.x - e.x);
  ctx.save();
  ctx.translate(e.x, e.y);
  switch (e.kind) {
    case "bot": {
      // Small attack drone with four fins.
      ctx.rotate(time * 0.65 + e.id);
      ctx.shadowColor = P.ink1;
      ctx.shadowBlur = 9;
      polygon(ctx, 0, 0, e.r * 1.12, 4, Math.PI / 4);
      outline(ctx, fill(P.ink1), 1.8);
      ctx.shadowBlur = 0;
      polygon(ctx, 0, 0, e.r * 0.42, 4, 0);
      ctx.fillStyle = P.text;
      ctx.fill();
      for (let i = 0; i < 4; i++) {
        ctx.rotate(Math.PI / 2);
        ctx.fillStyle = P.ink1;
        ctx.fillRect(-2, -e.r * 1.45, 4, e.r * 0.42);
      }
      break;
    }
    case "runner": {
      // Fast interceptor: pointed nose faces the player.
      ctx.rotate(toward);
      ctx.shadowColor = P.ink1;
      ctx.shadowBlur = 10;
      ctx.beginPath();
      ctx.moveTo(e.r * 1.55, 0);
      ctx.lineTo(-e.r * 0.95, -e.r * 0.95);
      ctx.lineTo(-e.r * 0.42, 0);
      ctx.lineTo(-e.r * 0.95, e.r * 0.95);
      ctx.closePath();
      outline(ctx, fill(P.ink1), 1.8);
      ctx.shadowBlur = 0;
      ctx.fillStyle = P.text;
      ctx.fillRect(-e.r * 0.45, -2, e.r * 0.8, 4);
      break;
    }
    case "brute": {
      // Armoured battleship with a reinforced outer hull and glowing core.
      ctx.rotate(time * 0.12);
      ctx.shadowColor = P.ink1;
      ctx.shadowBlur = 13;
      polygon(ctx, 0, 0, e.r, 8, Math.PI / 8);
      outline(ctx, fill(P.ink1), 2.5);
      ctx.shadowBlur = 0;
      polygon(ctx, 0, 0, e.r * 0.62, 8, -Math.PI / 8);
      ctx.strokeStyle = P.text;
      ctx.lineWidth = 1.6;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 0, e.r * 0.25, 0, Math.PI * 2);
      ctx.fillStyle = P.hot;
      ctx.fill();
      break;
    }
    case "shor": {
      // Quantum entity: a rift-like core with a pulsing orange halo.
      const pulse = 1 + 0.12 * Math.sin(time * 9 + e.id);
      ctx.beginPath();
      ctx.arc(0, 0, e.r * 1.7 * pulse, 0, Math.PI * 2);
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = P.hot;
      ctx.globalAlpha = 0.55;
      ctx.stroke();
      ctx.globalAlpha = 1;
      ctx.shadowColor = P.hot;
      ctx.shadowBlur = 16;
      ctx.beginPath();
      ctx.arc(0, 0, e.r, 0, Math.PI * 2);
      outline(ctx, fill(P.hot));
      ctx.shadowBlur = 0;
      ctx.beginPath();
      ctx.arc(0, 0, e.r * 0.4, 0, Math.PI * 2);
      ctx.fillStyle = P.text;
      ctx.fill();
      break;
    }
  }
  ctx.restore();
}

function shieldRing(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  charges: number,
  max: number,
  color: string,
  width: number,
  spin: number,
): void {
  if (max <= 0) return;
  const seg = (Math.PI * 2) / max;
  const gap = Math.min(0.5, seg * 0.35);
  ctx.lineWidth = width;
  ctx.lineCap = "butt";
  for (let i = 0; i < max; i++) {
    ctx.beginPath();
    ctx.arc(x, y, radius, spin + i * seg, spin + (i + 1) * seg - gap);
    ctx.strokeStyle = color;
    ctx.globalAlpha = i < charges ? 1 : 0.16;
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}

export function drawArena(ctx: CanvasRenderingContext2D, run: Run, fx: Effects, time: number): void {
  const after = run.qday === "after";
  const paper = after ? P.paper1 : P.paper0;
  const p = run.player;

  ctx.save();
  ctx.fillStyle = paper;
  ctx.fillRect(0, 0, ARENA, ARENA);

  // Subtle 2D space backdrop: a soft nebula glow and deterministic star field.
  const nebula = ctx.createRadialGradient(ARENA * 0.52, ARENA * 0.46, 35, ARENA * 0.52, ARENA * 0.46, 570);
  nebula.addColorStop(0, after ? "rgba(143, 43, 132, 0.22)" : "rgba(35, 115, 190, 0.18)");
  nebula.addColorStop(1, "rgba(2, 7, 18, 0)");
  ctx.fillStyle = nebula;
  ctx.fillRect(0, 0, ARENA, ARENA);
  for (let i = 0; i < 115; i++) {
    const sx = (i * 193 + 37) % ARENA;
    const sy = (i * 317 + 91) % ARENA;
    const radius = i % 13 === 0 ? 1.8 : i % 4 === 0 ? 1.2 : 0.7;
    ctx.globalAlpha = 0.22 + ((i * 7) % 10) / 30;
    ctx.fillStyle = i % 9 === 0 ? "#8CDFFF" : "#DCEEFF";
    ctx.beginPath();
    ctx.arc(sx, sy, radius, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  if (fx.shake > 0) ctx.translate((Math.random() - 0.5) * fx.shake * 2, (Math.random() - 0.5) * fx.shake * 2);

  // Faint tactical grid: preserves the original square arena while fitting the space theme.
  ctx.strokeStyle = after ? "rgba(243,77,155,.11)" : "rgba(66,185,255,.10)";
  ctx.lineWidth = 1;
  for (let gx = 40; gx < ARENA; gx += 40) {
    ctx.beginPath();
    ctx.moveTo(gx, 0);
    ctx.lineTo(gx, ARENA);
    ctx.stroke();
  }
  for (let gy = 40; gy < ARENA; gy += 40) {
    ctx.beginPath();
    ctx.moveTo(0, gy);
    ctx.lineTo(ARENA, gy);
    ctx.stroke();
  }
  ctx.fillStyle = after ? P.ink1 : P.ink0;
  ctx.globalAlpha = 0.22;
  for (let gx = 20; gx < ARENA; gx += 40) for (let gy = 20; gy < ARENA; gy += 40) ctx.fillRect(gx - 1, gy - 1, 2, 2);
  ctx.globalAlpha = 1;

  // Telegraph: where the quantum ring will appear.
  if (run.qday === "warning") {
    const left = QDAY_AT - run.t;
    const pulse = 0.35 + 0.35 * Math.sin(time * (left < 3 ? 18 : 7));
    ctx.save();
    ctx.globalAlpha = Math.max(0.15, pulse);
    ctx.strokeStyle = P.ink1;
    ctx.lineWidth = 2;
    ctx.setLineDash([10, 9]);
    ctx.beginPath();
    ctx.arc(ARENA / 2, ARENA / 2, Q_RING_RADIUS, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    for (let i = 0; i < Q_RING; i++) {
      const a = (i / Q_RING) * Math.PI * 2;
      ctx.beginPath();
      ctx.arc(ARENA / 2 + Math.cos(a) * Q_RING_RADIUS, ARENA / 2 + Math.sin(a) * Q_RING_RADIUS, 9, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  // Gems.
  for (const g of run.gems) {
    polygon(ctx, g.x, g.y, g.xp >= 3 ? 9 : 7, 4, Math.PI / 4);
    outline(ctx, P.gem, 1.5);
  }

  // Enemies.
  for (const e of run.enemies) drawEnemy(ctx, e, run, time);

  // Bullets, printed slightly out of register.
  for (const b of run.bullets) {
    ctx.beginPath();
    ctx.arc(b.x + 1.8, b.y + 1.8, GUN.radius, 0, Math.PI * 2);
    ctx.fillStyle = P.ink1;
    ctx.globalAlpha = 0.6;
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.beginPath();
    ctx.arc(b.x, b.y, GUN.radius, 0, Math.PI * 2);
    ctx.fillStyle = P.ink0;
    ctx.fill();
  }

  // Player: a crisp 2D top-down spacecraft, oriented toward its last target.
  const blink = p.invuln > 0 && Math.floor(time * 20) % 2 === 0;
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.rotate(p.aim);
  ctx.globalAlpha = blink ? 0.35 : 1;
  ctx.shadowColor = P.ink0;
  ctx.shadowBlur = 16;
  ctx.fillStyle = "rgba(66,185,255,.8)";
  ctx.beginPath();
  ctx.moveTo(-PLAYER.radius - 7, 0);
  ctx.lineTo(-PLAYER.radius - 15, -4);
  ctx.lineTo(-PLAYER.radius - 11, 0);
  ctx.lineTo(-PLAYER.radius - 15, 4);
  ctx.closePath();
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.beginPath();
  ctx.moveTo(PLAYER.radius + 9, 0);
  ctx.lineTo(-PLAYER.radius + 2, -10);
  ctx.lineTo(-PLAYER.radius / 2, 0);
  ctx.lineTo(-PLAYER.radius + 2, 10);
  ctx.closePath();
  ctx.fillStyle = P.ink0;
  ctx.strokeStyle = P.white;
  ctx.lineWidth = 2;
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(4, 0);
  ctx.lineTo(-6, -4);
  ctx.lineTo(-3, 0);
  ctx.lineTo(-6, 4);
  ctx.closePath();
  ctx.fillStyle = P.white;
  ctx.fill();
  ctx.restore();
  ctx.globalAlpha = 1;

  // Shields: classical (cobalt) outside the player, post-quantum (teal) outside that.
  if (run.classical.enabled)
    shieldRing(ctx, p.x, p.y, 27, run.classical.charges, run.classical.max, P.ink0, 3, time * 0.8);
  if (run.pqc.enabled) shieldRing(ctx, p.x, p.y, 35, run.pqc.charges, run.pqc.max, P.teal, 4.5, -time * 0.6);

  // A slowly turning gold ring around the ship while a Power Blast is ready to fire.
  if (run.phase === "playing" && run.blast.charge >= BLAST.cost) {
    const pulse = 0.5 + 0.5 * Math.sin(time * 6);
    ctx.save();
    ctx.globalAlpha = 0.4 + 0.35 * pulse;
    ctx.strokeStyle = P.gem;
    ctx.lineWidth = 2;
    ctx.setLineDash([5, 7]);
    ctx.lineDashOffset = -time * 30;
    ctx.beginPath();
    ctx.arc(p.x, p.y, 44 + pulse * 3, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // Particles and rings.
  for (const r of fx.rings) {
    ctx.globalAlpha = Math.max(0, r.life / r.max);
    ctx.beginPath();
    ctx.arc(r.x, r.y, r.radius, 0, Math.PI * 2);
    ctx.lineWidth = r.width * (r.life / r.max);
    ctx.strokeStyle = r.color;
    ctx.stroke();
  }
  for (const q of fx.particles) {
    ctx.globalAlpha = Math.max(0, q.life / q.max);
    ctx.fillStyle = q.color;
    if (q.round) {
      ctx.beginPath();
      ctx.arc(q.x, q.y, q.size / 2, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.fillRect(q.x - q.size / 2, q.y - q.size / 2, q.size, q.size);
    }
  }
  ctx.globalAlpha = 1;
  ctx.restore();

  if (fx.flash > 0) {
    ctx.globalAlpha = Math.min(1, fx.flash) * 0.75;
    ctx.fillStyle = P.white;
    ctx.fillRect(0, 0, ARENA, ARENA);
    ctx.globalAlpha = 1;
  }

  // Thin neon arena frame keeps the playable boundary easy to read.
  ctx.lineWidth = 3;
  ctx.shadowColor = after ? P.ink1 : P.ink0;
  ctx.shadowBlur = 14;
  ctx.strokeStyle = after ? P.ink1 : P.ink0;
  ctx.strokeRect(2, 2, ARENA - 4, ARENA - 4);
  ctx.shadowBlur = 0;
  void WARN_BEFORE;
}
