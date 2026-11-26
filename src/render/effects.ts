// Cosmetic effects: particles, screen shake, flashes. The rules never read any of this, so it may
// use Math.random freely without touching determinism.
import { ARENA } from "../siege/config";
import type { EnemyKind, SimEvent } from "../siege/types";
import { P } from "./palette";

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  max: number;
  size: number;
  color: string;
  round: boolean;
}

interface Ring {
  x: number;
  y: number;
  radius: number;
  grow: number;
  life: number;
  max: number;
  color: string;
  width: number;
}

const KIND_COLOR: Record<EnemyKind, string> = { bot: P.ink1, runner: P.ink1, brute: P.ink1, shor: P.hot };

export class Effects {
  particles: Particle[] = [];
  rings: Ring[] = [];
  shake = 0;
  flash = 0;

  private burst(x: number, y: number, color: string, n: number, speed: number, round = false): void {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const v = speed * (0.35 + Math.random() * 0.65);
      const life = 0.3 + Math.random() * 0.35;
      this.particles.push({
        x,
        y,
        vx: Math.cos(a) * v,
        vy: Math.sin(a) * v,
        life,
        max: life,
        size: 2 + Math.random() * 3,
        color,
        round,
      });
    }
    if (this.particles.length > 500) this.particles.splice(0, this.particles.length - 500);
  }

  handle(events: readonly SimEvent[], player: { x: number; y: number }): void {
    for (const e of events) {
      switch (e.type) {
        case "kill":
          this.burst(e.x, e.y, KIND_COLOR[e.kind], e.kind === "brute" ? 16 : 7, e.kind === "brute" ? 220 : 150);
          if (e.kind === "brute") this.shake = Math.max(this.shake, 4);
          break;
        case "pop":
          this.burst(e.x, e.y, P.ink0, 4, 90);
          break;
        case "hit": {
          const c = e.layer === "classical" ? P.ink0 : e.layer === "pqc" ? P.teal : P.ink1;
          this.burst(e.x, e.y, c, e.layer === "hp" ? 16 : 10, 220, true);
          this.rings.push({ x: e.x, y: e.y, radius: 14, grow: 220, life: 0.3, max: 0.3, color: c, width: 3 });
          this.shake = Math.max(this.shake, e.layer === "hp" ? 9 : 4);
          if (e.layer === "hp") this.flash = Math.max(this.flash, 0.3);
          break;
        }
        case "qday":
          this.shake = 20;
          this.flash = 1;
          this.rings.push({
            x: ARENA / 2,
            y: ARENA / 2,
            radius: 20,
            grow: 900,
            life: 1,
            max: 1,
            color: P.ink1,
            width: 8,
          });
          this.rings.push({
            x: player.x,
            y: player.y,
            radius: 22,
            grow: 500,
            life: 0.7,
            max: 0.7,
            color: P.ink0,
            width: 4,
          });
          this.burst(player.x, player.y, P.ink0, 28, 320);
          break;
        case "blast": {
          // The rings reach the blast's real radius (the number the rules used), so what you see is what was hit.
          const reach = (e.radius - 20) / 0.3;
          this.rings.push({ x: e.x, y: e.y, radius: 20, grow: reach, life: 0.3, max: 0.3, color: P.teal, width: 10 });
          this.rings.push({
            x: e.x,
            y: e.y,
            radius: 10,
            grow: reach * 0.7,
            life: 0.38,
            max: 0.38,
            color: P.white,
            width: 4,
          });
          this.burst(e.x, e.y, P.teal, 36, 380, true);
          this.shake = Math.max(this.shake, 8);
          this.flash = Math.max(this.flash, 0.18);
          break;
        }
        case "levelup":
          this.rings.push({
            x: player.x,
            y: player.y,
            radius: 16,
            grow: 260,
            life: 0.45,
            max: 0.45,
            color: P.gem,
            width: 4,
          });
          break;
        case "death":
          this.burst(player.x, player.y, P.ink0, 40, 300);
          this.shake = 14;
          break;
        default:
          break;
      }
    }
  }

  update(dt: number): void {
    for (const p of this.particles) {
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 0.93;
      p.vy *= 0.93;
      p.life -= dt;
    }
    this.particles = this.particles.filter((p) => p.life > 0);
    for (const r of this.rings) {
      r.radius += r.grow * dt;
      r.life -= dt;
    }
    this.rings = this.rings.filter((r) => r.life > 0);
    this.shake = Math.max(0, this.shake - dt * 40);
    this.flash = Math.max(0, this.flash - dt * 1.6);
  }
}
