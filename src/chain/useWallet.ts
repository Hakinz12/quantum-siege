import { useEffect, useReducer } from "react";
import { isQorAddress } from "./config";
import { savedQorexAddress, subscribeQorexAddress } from "./wallet";

export function normalizeWalletAddress(address: string | undefined): string | undefined {
  if (typeof address !== "string") return undefined;
  const normalized = address.trim().toLowerCase();
  return isQorAddress(normalized) ? normalized : undefined;
}

export function walletAddressReducer(_current: string | undefined, address: string | undefined): string | undefined {
  return normalizeWalletAddress(address);
}

export function useWallet(): { address: string | undefined } {
  const [address, dispatch] = useReducer(walletAddressReducer, savedQorexAddress(), normalizeWalletAddress);

  useEffect(() => subscribeQorexAddress(() => dispatch(savedQorexAddress())), []);

  return { address };
}
