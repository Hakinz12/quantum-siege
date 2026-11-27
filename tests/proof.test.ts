import { describe, expect, it } from "vitest";
import { proofChecks } from "../src/chain/proof";
import type { ReadBack } from "../src/chain/readback";
import { encodeRecord } from "../src/siege/record";
import type { RunSummary } from "../src/siege/types";

const PILOT = "qor1pilotpilotpilotpilotpilotpilotpilotpil";
const REGISTRY = "qor13k8wlkwetd8k2tztf0fenkhsdxnlvrszktq0zu";
const entry: RunSummary = { seed: 7, score: 1234, kills: 40, seconds: 95, survivedQDay: true, level: 6 };

function good(): ReadBack {
  return {
    found: true,
    code: 0,
    height: "123",
    memo: encodeRecord(entry),
    extensionTypes: ["/qorechain.pqc.v1.PQCHybridSignature"],
    hybridVerified: true,
    signer: PILOT,
    recipient: REGISTRY,
  };
}
const run = (read: ReadBack, e: RunSummary = entry) =>
  proofChecks({ read, entry: e, pilot: PILOT, registry: REGISTRY });
const failing = (read: ReadBack, e?: RunSummary) =>
  run(read, e)
    .filter((c) => !c.ok)
    .map((c) => c.id);

describe("proof checks", () => {
  it("passes all five checks for a good record", () => {
    const checks = run(good());
    expect(checks.map((c) => c.id)).toEqual(["success", "memo", "parties", "extension", "verified"]);
    expect(checks.every((c) => c.ok)).toBe(true);
  });

  it("returns nothing when the chain returned nothing", () => {
    expect(run({ found: false, extensionTypes: [], hybridVerified: false })).toEqual([]);
  });

  it("fails each check on its own", () => {
    expect(failing({ ...good(), code: 5 })).toEqual(["success"]);
    expect(failing({ ...good(), memo: "QDS2|7|1234|40|95|1|6|1|0|deadbeef" })).toEqual(["memo"]);
    expect(failing({ ...good(), memo: "not a record" })).toEqual(["memo"]);
    expect(failing({ ...good(), signer: "qor1someoneelse" })).toEqual(["parties"]);
    expect(failing({ ...good(), recipient: "qor1elsewhere" })).toEqual(["parties"]);
    expect(failing({ ...good(), extensionTypes: [] })).toEqual(["extension"]);
    expect(failing({ ...good(), hybridVerified: false })).toEqual(["verified"]);
  });

  it("fails the memo check when the row shows different numbers than the memo", () => {
    expect(failing(good(), { ...entry, score: 999999 })).toEqual(["memo"]);
  });

  it("accepts the extension in either place in the body (type match is by name)", () => {
    expect(failing({ ...good(), extensionTypes: ["/some.other.PQCHybridSignature"] })).toEqual([]);
  });

  it("does not require a recipient match when no registry is configured", () => {
    const checks = proofChecks({
      read: { ...good(), recipient: "qor1elsewhere" },
      entry,
      pilot: PILOT,
      registry: undefined,
    });
    expect(checks.every((c) => c.ok)).toBe(true);
  });
});
