import { useState } from "react";
import { connectQorexWallet, forgetQorexAddress } from "../../chain/wallet";
import { useWallet } from "../../chain/useWallet";

function shortAddress(address: string): string {
  return address.length > 18 ? `${address.slice(0, 9)}…${address.slice(-6)}` : address;
}
export function WalletConnect() {
  const { address } = useWallet();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const connect = async (): Promise<void> => {
    setBusy(true);
    setError("");
    try {
      await connectQorexWallet();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not connect QoreX.");
    } finally {
      setBusy(false);
    }
  };
  const clear = (): void => {
    forgetQorexAddress();
    setError("");
  };
  return (
    <div className="wallet-connect">
      {address ? (
        <>
          <span className="wallet-dot" />
          <span className="wallet-address">{shortAddress(address)}</span>
          <button
            type="button"
            className="wallet-link"
            onClick={clear}
            title="Removes the saved address from this browser. Your wallet is not changed."
          >
            DISCONNECT
          </button>
        </>
      ) : (
        <button type="button" className="wallet-connect-btn" onClick={() => void connect()} disabled={busy}>
          {busy ? "CONNECTING…" : "CONNECT QOREX"}
        </button>
      )}
      {error ? (
        <span className="wallet-error" role="alert">
          {error}
        </span>
      ) : null}
    </div>
  );
}
