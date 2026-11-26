/** Every tunable number of the game in one place. Distances are pixels of a 800 x 800 arena, times are seconds. */
export const DT = 1 / 60;
export const ARENA = 800;

/** Seconds into a run when Q-Day arrives, and how long before it the warning starts. */
export const QDAY_AT = 90;
export const WARN_BEFORE = 10;
export const QDAY_BONUS = 500;

export const PLAYER = {
  radius: 14,
  speed: 190,
  hp: 3,
  /** Seconds of safety after being hit. */
  invuln: 0.7,
};

export const GUN = {
  interval: 0.55,
  speed: 520,
  range: 360,
  radius: 4.5,
  /** Angle between bullets when firing several. */
  spread: 0.16,
};

export const SHIELD = {
  classicalMax: 3,
  classicalRegen: 5,
  pqcBaseRegen: 8,
  pqcMinRegen: 3.5,
};

/**
 * Power Blast: a shockwave the player releases when the meter is full. Every kill adds the enemy's XP value
 * (bot 1, runner 1, shor 3, brute 5) to the meter, so it fills from fighting, not from waiting. Kills made by
 * the blast itself add nothing, so it can never chain into another one.
 */
export const BLAST = {
  /**
   * Meter needed for one blast; the meter holds one charge and extra kills are wasted. Tuned with the test bot
   * over 30 seeds: at 25 the blast fed itself (about 90 blasts a run, some runs past ten minutes); at 60 it
   * is a clear help (about 6 blasts in an average two-minute run) without taking over the game.
   */
  cost: 60,
  /** How far the shockwave reaches from the ship's centre; an enemy is hit if any part of it is inside. */
  radius: 200,
  /** Damage dealt on top of the ship's bullet damage (so power upgrades make the blast stronger too). */
  baseDamage: 3,
  /** How far enemies that survive are thrown back from the ship. */
  push: 80,
};

export const XP = {
  pickupExtra: 8,
  magnetBase: 70,
  magnetPerLevel: 45,
  gemSpeed: 260,
  maxGems: 150,
};

/** XP needed to leave `level` for the next one. */
export function xpNeeded(level: number): number {
  return 6 + level * 5;
}

export const MAX_ENEMIES = 160;
