import type { Rng } from "./rng";
import type { UpgradeId } from "./types";

export interface UpgradeDef {
  id: UpgradeId;
  name: string;
  max: number;
  /** What the next level does. */
  blurb: (nextLevel: number) => string;
}

export const UPGRADES: Record<UpgradeId, UpgradeDef> = {
  pqc: {
    id: "pqc",
    name: "Lattice shield",
    max: 3,
    blurb: (n) =>
      n === 1
        ? "A post-quantum shield. It still stands after Q-Day."
        : `The shield holds ${n + 1} hits and recovers faster.`,
  },
  rapid: { id: "rapid", name: "Rapid fire", max: 5, blurb: () => "Shoot 22% faster." },
  power: { id: "power", name: "Heavy rounds", max: 3, blurb: () => "Each shot does 1 more damage." },
  multi: { id: "multi", name: "Split shot", max: 2, blurb: () => "Fire one more bullet at a time." },
  speed: { id: "speed", name: "Quick feet", max: 3, blurb: () => "Move 12% faster." },
  magnet: { id: "magnet", name: "Gem magnet", max: 3, blurb: () => "Pull gems in from further away." },
  plating: { id: "plating", name: "Plating", max: 2, blurb: () => "One more heart, and heal one." },
};

export const UPGRADE_IDS = Object.keys(UPGRADES) as UpgradeId[];

export type UpgradeLevels = Record<UpgradeId, number>;

export function emptyLevels(): UpgradeLevels {
  return { pqc: 0, rapid: 0, power: 0, multi: 0, speed: 0, magnet: 0, plating: 0 };
}

/**
 * Three upgrades to choose from. The lattice shield is always on offer until the player has one:
 * Q-Day is the whole point of the game, so nobody should reach it unwarned.
 */
export function makeOffer(levels: UpgradeLevels, rng: Rng): UpgradeId[] {
  const pool = UPGRADE_IDS.filter((id) => levels[id] < UPGRADES[id].max);
  const offer: UpgradeId[] = [];
  if (levels.pqc === 0 && pool.includes("pqc")) {
    offer.push("pqc");
    pool.splice(pool.indexOf("pqc"), 1);
  }
  while (offer.length < 3 && pool.length > 0) {
    offer.push(pool.splice(rng.int(pool.length), 1)[0]!);
  }
  return offer;
}
