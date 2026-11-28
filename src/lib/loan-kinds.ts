// Loan entry kinds and their wording. Safe to import from client components.
//   taken    — we borrowed from the party      (money in)
//   repaid   — we paid the party back          (money out)
//   given    — we lent to the party            (money out)
//   received — the party paid back what we lent (money in)

export const LOAN_KINDS = ["taken", "repaid", "given", "received"] as const;
export type LoanKind = (typeof LOAN_KINDS)[number];

export const LOAN_IN: readonly LoanKind[] = ["taken", "received"];

/** Names offered in the party box before any entry exists for them. */
export const KNOWN_PARTIES = ["SRC", "CJ", "Nasik Mahavir", "Mahendar"];

/** Short name, e.g. for a badge or a dropdown. */
export function loanKindLabel(kind: LoanKind): string {
  return {
    taken: "Loan taken",
    repaid: "Loan repaid",
    given: "Loan given",
    received: "Loan got back",
  }[kind];
}

/** One-line explanation shown under the type picker. */
export function loanKindHint(kind: LoanKind): string {
  return {
    taken: "We borrowed money from them — comes into Cash / Bank.",
    repaid: "We paid back money we borrowed — goes out of Cash / Bank.",
    given: "We lent money to them — goes out of Cash / Bank.",
    received: "They paid back money we lent — comes into Cash / Bank.",
  }[kind];
}

/** Daily ledger line: "To …" for money in, "By …" for money out. */
export function loanLedgerLabel(kind: LoanKind, party: string): string {
  return {
    taken: `To Loan taken from ${party}`,
    repaid: `By Loan repaid to ${party}`,
    given: `By Loan given to ${party}`,
    received: `To Loan got back from ${party}`,
  }[kind];
}
