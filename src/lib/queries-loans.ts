import { and, asc, desc, eq, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { atLoc, type Loc } from "@/lib/loc";

// Loans: money taken from a party (SRC, CJ, Nasik Mahavir …) and paid back.
// Each store keeps its own. They move Cash / Bank but never profit.

/** One store's loan entries on one date (Daily ledger). */
export async function getLoansOnDate(date: string, loc: Loc) {
  return db
    .select()
    .from(schema.loans)
    .where(and(eq(schema.loans.date, date), atLoc(schema.loans.loc, loc)))
    .orderBy(asc(schema.loans.createdAt));
}

/** One store's loan entries in a "YYYY-MM" month, newest first. */
export async function getLoansForMonth(ym: string, loc: Loc) {
  return db
    .select()
    .from(schema.loans)
    .where(and(sql`to_char(${schema.loans.date}, 'YYYY-MM') = ${ym}`, atLoc(schema.loans.loc, loc)))
    .orderBy(desc(schema.loans.date), desc(schema.loans.createdAt));
}

/** Per party: total taken, total paid back, and what's still owed to them. */
export async function getLoanBalances(loc: Loc) {
  const rows = await db
    .select({
      party: schema.loans.party,
      taken: sql<string>`coalesce(sum(case when ${schema.loans.kind} = 'taken' then ${schema.loans.amount} else 0 end), 0)`,
      repaid: sql<string>`coalesce(sum(case when ${schema.loans.kind} = 'repaid' then ${schema.loans.amount} else 0 end), 0)`,
      last: sql<string>`max(${schema.loans.date})::text`,
    })
    .from(schema.loans)
    .where(atLoc(schema.loans.loc, loc))
    .groupBy(schema.loans.party);

  // Merge spellings that differ only in case / spaces ("SRC", "src ").
  const map = new Map<string, { party: string; taken: number; repaid: number; last: string }>();
  for (const r of rows) {
    const k = r.party.trim().toLowerCase();
    const cur = map.get(k) ?? { party: r.party.trim(), taken: 0, repaid: 0, last: "" };
    cur.taken += Number(r.taken);
    cur.repaid += Number(r.repaid);
    if (r.last > cur.last) cur.last = r.last;
    map.set(k, cur);
  }
  return [...map.values()]
    .map((p) => ({ ...p, owed: p.taken - p.repaid }))
    .sort((a, b) => b.owed - a.owed || a.party.localeCompare(b.party));
}
