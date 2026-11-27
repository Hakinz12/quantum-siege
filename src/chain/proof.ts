// The checks behind a leaderboard row's "verify" panel. They are the same facts the seal flow and the leaderboard
// require, shown one by one so a person can see why a record counts. Pure: it only reads what the chain returned.
import { decodeRecord } from "../siege/record";
import type { RunSummary } from "../siege/types";
import { hasHybridExtension } from "./hybrid";
import type { ReadBack } from "./readback";

export interface ProofCheck {
  id: "success" | "memo" | "parties" | "extension" | "verified";
  label: string;
  ok: boolean;
  detail: string;
}

export interface ProofInput {
  /** What the chain returned for the transaction. */
  read: ReadBack;
  /** The score shown on the leaderboard row. */
  entry: RunSummary;
  /** The account that sent it, as the leaderboard shows it. */
  pilot: string;
  /** The score registry address, when one is configured. */
  registry: string | undefined;
}

function sameRun(a: RunSummary, b: RunSummary): boolean {
  return (
    a.seed === b.seed &&
    a.score === b.score &&
    a.kills === b.kills &&
    a.seconds === b.seconds &&
    a.level === b.level &&
    a.survivedQDay === b.survivedQDay
  );
}

/** The five checks for one transaction, in the order a person would read them. Empty when the chain returned nothing. */
export function proofChecks({ read, entry, pilot, registry }: ProofInput): ProofCheck[] {
  if (!read.found) return [];
  const decoded = read.memo === undefined ? undefined : decodeRecord(read.memo);
  const partiesOk = read.signer === pilot && (registry === undefined || read.recipient === registry);
  return [
    {
      id: "success",
      label: "The transaction succeeded on chain",
      ok: read.code === 0,
      detail:
        read.code === 0
          ? read.height
            ? `Result code 0, block ${read.height}.`
            : "Result code 0."
          : `The chain returned result code ${read.code ?? "none"}.`,
    },
    {
      id: "memo",
      label: "The memo holds this exact score",
      ok: decoded !== undefined && sameRun(decoded, entry),
      detail:
        decoded === undefined
          ? "The memo is not a valid score record (it does not match its checksum)."
          : sameRun(decoded, entry)
            ? "The record's checksum is valid and its numbers match the row."
            : "The record is valid but its numbers differ from the row.",
    },
    {
      id: "parties",
      label: "Sent by this pilot to the score registry",
      ok: partiesOk,
      detail: partiesOk
        ? "The sender and the recipient are the ones expected."
        : "The sender or the recipient is not the one expected.",
    },
    {
      id: "extension",
      label: "Carries the post-quantum signature extension",
      ok: hasHybridExtension(read.extensionTypes),
      detail: hasHybridExtension(read.extensionTypes)
        ? "The transaction body includes the PQCHybridSignature extension."
        : "No PQCHybridSignature extension was found in the transaction body.",
    },
    {
      id: "verified",
      label: "The chain verified the hybrid signature",
      ok: read.hybridVerified,
      detail: read.hybridVerified
        ? "The chain emitted a pqc_hybrid_verify event with status verified."
        : "No pqc_hybrid_verify event with status verified was found.",
    },
  ];
}
