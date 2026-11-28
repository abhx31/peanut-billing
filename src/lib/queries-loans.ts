import { and, asc, desc, eq } from "drizzle-orm";
import { KNOWN_PARTIES } from "@/lib/loan-kinds";
import { db, schema } from "@/db";
import { atLoc, type Loc } from "@/lib/loc";
import { LOAN_IN, type LoanKind } from "@/lib/loan-kinds";

// Loans with a party (SRC, CJ, Nasik Mahavir …), both ways. Each store keeps
// its own. They move Cash / Bank but never profit.

export { LOAN_IN, loanLedgerLabel, type LoanKind } from "@/lib/loan-kinds";

/** One store's loan entries on one date (Daily ledger). */
export async function getLoansOnDate(date: string, loc: Loc) {
  return db
    .select()
    .from(schema.loans)
    .where(and(eq(schema.loans.date, date), atLoc(schema.loans.loc, loc)))
    .orderBy(asc(schema.loans.createdAt));
}

/** Every loan entry of one store, newest first. */
export async function getAllLoans(loc: Loc) {
  return db
    .select()
    .from(schema.loans)
    .where(atLoc(schema.loans.loc, loc))
    .orderBy(desc(schema.loans.date), desc(schema.loans.createdAt));
}

export type PartyLoanBalance = {
  party: string;
  /** Borrowed and not yet repaid — what we owe them. */
  weOwe: number;
  /** Lent and not yet got back — what they owe us. */
  theyOwe: number;
};

/**
 * Per party: what we owe them and what they owe us. Spellings that differ only
 * in case / spaces ("SRC", "src ") count as one party.
 */
export function loanBalances(
  rows: { party: string; kind: LoanKind; amount: string | number }[],
): PartyLoanBalance[] {
  const map = new Map<string, PartyLoanBalance>();
  for (const r of rows) {
    const k = r.party.trim().toLowerCase();
    const cur = map.get(k) ?? { party: r.party.trim(), weOwe: 0, theyOwe: 0 };
    const n = Number(r.amount);
    if (r.kind === "taken") cur.weOwe += n;
    else if (r.kind === "repaid") cur.weOwe -= n;
    else if (r.kind === "given") cur.theyOwe += n;
    else cur.theyOwe -= n;
    map.set(k, cur);
  }
  return [...map.values()].sort((a, b) => a.party.localeCompare(b.party));
}

/** Party names for the "from / to" box: the usual ones plus every one used. */
export async function getLoanParties(loc: Loc) {
  const rows = await db
    .selectDistinct({ party: schema.loans.party })
    .from(schema.loans)
    .where(atLoc(schema.loans.loc, loc));
  const seen = new Set<string>();
  return [...KNOWN_PARTIES, ...rows.map((r) => r.party.trim())].filter((p) => {
    const k = p.toLowerCase();
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

/** Whether a kind brings money in (vs. sends it out). */
export const isLoanIn = (kind: LoanKind) => LOAN_IN.includes(kind);
