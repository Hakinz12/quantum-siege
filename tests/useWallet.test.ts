import { afterEach, describe, expect, it } from "vitest";
import { forgetQorexAddress, savedQorexAddress, syncSavedQorexAddressToSigner } from "../src/chain/wallet";
import { walletAddressReducer } from "../src/chain/useWallet";

const WALLET = "qor1v3cu4x2zfmp6djtnpqgcewpanwuyur288hapuk";
const OTHER_WALLET = "qor1a3cu4x2zfmp6djtnpqgcewpanwuyur288hapuk";

afterEach(() => {
  forgetQorexAddress();
});

describe("wallet state", () => {
  it("normalizes the shared wallet state and treats invalid addresses as disconnected", () => {
    expect(walletAddressReducer(undefined, ` ${WALLET.toUpperCase()} `)).toBe(WALLET);
    expect(walletAddressReducer(WALLET, "not-a-wallet")).toBeUndefined();
    expect(walletAddressReducer(WALLET, undefined)).toBeUndefined();
  });

  it("updates the saved wallet when the signing account differs", () => {
    expect(syncSavedQorexAddressToSigner(WALLET)).toBe(true);
    expect(savedQorexAddress()).toBe(WALLET);
    expect(syncSavedQorexAddressToSigner(WALLET.toUpperCase())).toBe(false);
    expect(syncSavedQorexAddressToSigner(OTHER_WALLET)).toBe(true);
    expect(savedQorexAddress()).toBe(OTHER_WALLET);
  });
});
