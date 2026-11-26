import { describe, expect, it } from "vitest";
import { HYBRID_SIG_TYPE_URL } from "@qorechain/sdk";
import { hasHybridExtension } from "../src/chain/hybrid";

describe("hasHybridExtension", () => {
  it("recognises the extension by name, which is what the leaderboard relies on", () => {
    expect(hasHybridExtension(["/qorechain.pqc.v1.PQCHybridSignature"])).toBe(true);
    expect(hasHybridExtension(["/cosmos.tx.v1beta1.Other", "/qorechain.pqc.v1.PQCHybridSignature"])).toBe(true);
  });

  it("agrees with the SDK's own type URL, which the seal flow passes for an exact match", () => {
    expect(hasHybridExtension([HYBRID_SIG_TYPE_URL])).toBe(true);
    expect(hasHybridExtension([HYBRID_SIG_TYPE_URL], HYBRID_SIG_TYPE_URL)).toBe(true);
  });

  it("does not match other extensions or an empty list", () => {
    expect(hasHybridExtension([])).toBe(false);
    expect(hasHybridExtension(["/cosmos.tx.v1beta1.ExtensionOptionsWeb3Tx"])).toBe(false);
  });
});
