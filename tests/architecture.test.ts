// The rules of the game must not depend on how it is drawn. If a file under src/siege ever imports the
// renderer, React, Three.js, the wallet code or the audio, or reaches for Math.random / the clock, this fails.
import { describe, expect, it } from "vitest";

const sources = import.meta.glob("../src/siege/*.ts", { query: "?raw", import: "default", eager: true }) as Record<
  string,
  string
>;
const files = Object.keys(sources).map((path) => path.split("/").pop()!);

/** record.ts holds dailySeed(), which defaults its argument to the clock; the UI calls it, the rules never do. */
const MAY_READ_CLOCK = new Set(["record.ts"]);

const code = (file: string): string =>
  sources[`../src/siege/${file}`]!.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");

describe("the simulation is independent of rendering", () => {
  it("found the simulation files", () => {
    expect(files).toContain("sim.ts");
    expect(files.length).toBeGreaterThanOrEqual(7);
  });

  for (const file of files) {
    it(`${file} imports nothing from the renderer, UI, wallet, audio, React or Three.js`, () => {
      const imports = [...code(file).matchAll(/from\s+["']([^"']+)["']/g)].map((m) => m[1]!);
      for (const spec of imports) {
        expect(spec, `${file} imports ${spec}`).not.toMatch(/render|\/ui|chain|audio|records|react|three/);
      }
    });

    it(`${file} uses no Math.random and (except where listed) no clock`, () => {
      const src = code(file);
      expect(src).not.toMatch(/Math\.random\s*\(/);
      if (!MAY_READ_CLOCK.has(file)) expect(src).not.toMatch(/Date\.now\s*\(|new Date\s*\(|performance\.now\s*\(/);
    });
  }
});
