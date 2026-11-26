export type EnemyKind = "bot" | "runner" | "brute" | "shor";
export type Phase = "playing" | "choosing" | "over";
export type QDayState = "before" | "warning" | "after";
export type UpgradeId = "pqc" | "rapid" | "power" | "multi" | "speed" | "magnet" | "plating";
export type ShieldLayer = "classical" | "pqc";

export interface Enemy {
  id: number;
  kind: EnemyKind;
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  r: number;
  /** Seconds of white flash left after a hit (drawing only). */
  flash: number;
}

export interface Bullet {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  dmg: number;
}

export interface Gem {
  id: number;
  x: number;
  y: number;
  xp: number;
}

export interface Shield {
  enabled: boolean;
  charges: number;
  max: number;
  /** Seconds since the last charge came back or was lost. */
  timer: number;
}

export interface Player {
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  invuln: number;
  fireCd: number;
  /** Direction of the last shot, for drawing. */
  aim: number;
}

/** What happened during a step. The renderer and the sound player react to these; the rules never read them. */
export type SimEvent =
  | { type: "shoot" }
  | { type: "kill"; kind: EnemyKind; x: number; y: number }
  | { type: "pop"; x: number; y: number }
  | { type: "hit"; layer: ShieldLayer | "hp"; x: number; y: number }
  | { type: "shield-back"; layer: ShieldLayer }
  | { type: "pickup" }
  | { type: "levelup" }
  | { type: "upgrade"; id: UpgradeId }
  | { type: "warning" }
  | { type: "qday" }
  | { type: "blast"; x: number; y: number; radius: number }
  | { type: "blast-ready" }
  | { type: "death" };

/**
 * Movement input: each axis -1..1, the pair is clamped to length 1. `blast` asks for a Power Blast on this
 * step; it is ignored unless the meter is full, so holding it down cannot fire twice.
 */
export interface Input {
  x: number;
  y: number;
  blast?: boolean;
}

export interface RunSummary {
  seed: number;
  score: number;
  kills: number;
  /** Whole seconds survived. */
  seconds: number;
  survivedQDay: boolean;
  level: number;
  /** Optional fields retained for decoding previously submitted QDS2 records. */
  threatLevel?: number;
  coins?: number;
  gameVersion?: string;
}
