import { Handshake } from "lucide-react";
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { requireSession } from "@/lib/auth-helpers";
import { getAllLoans, loanBalances } from "@/lib/queries-loans";
import { LOAN_IN, loanKindLabel } from "@/lib/loan-kinds";
import { getCurrentLoc, locLabel } from "@/lib/loc";
import { fmtDate, money, today } from "@/lib/format";
import { MonthPicker } from "../gstp/month-picker";
import { LoanDialog, type LoanEntry } from "./loan-dialog";
import { DeleteLoanButton } from "./delete-loan-button";
import { PartyLedgerDialog } from "./party-ledger-dialog";

export const dynamic = "force-dynamic";

type Props = { searchParams: Promise<{ m?: string }> };

// Names offered in the party box before any entry exists for them.
const KNOWN_PARTIES = ["SRC", "CJ", "Nasik Mahavir", "Mahendar"];

export default async function LoansPage({ searchParams }: Props) {
  await requireSession();
  const sp = await searchParams;
  const month = sp.m && /^\d{4}-\d{2}$/.test(sp.m) ? sp.m : today().slice(0, 7);
  const loc = await getCurrentLoc();
  const storeName = locLabel(loc);
  const all = await getAllLoans(loc);

  const entries: LoanEntry[] = all.map((e) => ({
    id: e.id,
    party: e.party,
    kind: e.kind,
    date: e.date,
    mode: e.mode === "UPI" ? "UPI" : "Cash",
    amount: Number(e.amount),
    note: e.note,
  }));
  const balances = loanBalances(all);
  const parties = [...new Set([...KNOWN_PARTIES, ...balances.map((b) => b.party)])];
  const ofParty = (p: string) =>
    entries.filter((e) => e.party.trim().toLowerCase() === p.trim().toLowerCase());
  const totalWeOwe = balances.reduce((s, b) => s + Math.max(0, b.weOwe), 0);
  const totalTheyOwe = balances.reduce((s, b) => s + Math.max(0, b.theyOwe), 0);

  const monthEntries = entries.filter((e) => e.date.startsWith(month));
  const monthIn = monthEntries.filter((e) => LOAN_IN.includes(e.kind)).reduce((s, e) => s + e.amount, 0);
  const monthOut = monthEntries.filter((e) => !LOAN_IN.includes(e.kind)).reduce((s, e) => s + e.amount, 0);

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Handshake className="h-4 w-4 text-primary" />
            Loans · {storeName}
          </CardTitle>
          <p className="text-sm text-muted-foreground">
            Money lent to a party or borrowed from one (SRC, CJ, Nasik Mahavir, Mahendar …),
            and paid back. It shows in the Daily ledger&apos;s Cash or Bank, but it&apos;s not
            income or an expense, so profit doesn&apos;t change. Don&apos;t record these in
            Receive or Expenses.
          </p>
        </CardHeader>
        <CardContent>
          <LoanDialog mode="add" parties={parties} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Loans by party</CardTitle>
          <p className="text-sm text-muted-foreground">
            They owe us <b className="text-success">{money(totalTheyOwe)}</b> · We owe{" "}
            <b className="text-destructive">{money(totalWeOwe)}</b>
          </p>
        </CardHeader>
        <CardContent>
          {balances.length === 0 ? (
            <p className="text-sm text-muted-foreground">No loans recorded yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-muted-foreground border-b">
                    <th className="py-2 pr-4">Party</th>
                    <th className="py-2 pr-4 text-right">They owe us (lent)</th>
                    <th className="py-2 pr-4 text-right">We owe them (borrowed)</th>
                    <th className="py-2 pr-0" />
                  </tr>
                </thead>
                <tbody>
                  {balances.map((b) => (
                    <tr key={b.party} className="border-b last:border-0">
                      <td className="py-2 pr-4">{b.party}</td>
                      <td
                        className={`py-2 pr-4 text-right tabular-nums ${b.theyOwe > 0.5 ? "text-success font-semibold" : "text-muted-foreground"}`}
                      >
                        {Math.abs(b.theyOwe) > 0.5 ? money(b.theyOwe) : "—"}
                      </td>
                      <td
                        className={`py-2 pr-4 text-right tabular-nums ${b.weOwe > 0.5 ? "text-destructive font-semibold" : "text-muted-foreground"}`}
                      >
                        {Math.abs(b.weOwe) > 0.5 ? money(b.weOwe) : "—"}
                      </td>
                      <td className="py-2 pr-0 text-right">
                        <div className="flex gap-1 justify-end items-center flex-wrap">
                          <PartyLedgerDialog party={b.party} entries={ofParty(b.party)} />
                          {b.theyOwe > 0.5 && (
                            <LoanDialog
                              mode="add"
                              kind="received"
                              party={b.party}
                              outstanding={b.theyOwe}
                              parties={parties}
                            />
                          )}
                          {b.weOwe > 0.5 && (
                            <LoanDialog
                              mode="add"
                              kind="repaid"
                              party={b.party}
                              outstanding={b.weOwe}
                              parties={parties}
                            />
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Entries</CardTitle>
          <CardAction>
            <MonthPicker key={month} value={month} />
          </CardAction>
        </CardHeader>
        <CardContent>
          {monthEntries.length === 0 ? (
            <p className="text-sm text-muted-foreground">No loan entries in this month.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-muted-foreground border-b">
                    <th className="py-2 pr-4">Date</th>
                    <th className="py-2 pr-4">Party</th>
                    <th className="py-2 pr-4">Type</th>
                    <th className="py-2 pr-4">Mode</th>
                    <th className="py-2 pr-4">Note</th>
                    <th className="py-2 pr-4 text-right">Amount</th>
                    <th className="py-2 pr-0" />
                  </tr>
                </thead>
                <tbody>
                  {monthEntries.map((e) => (
                    <tr key={e.id} className="border-b last:border-0">
                      <td className="py-2 pr-4 whitespace-nowrap">{fmtDate(e.date)}</td>
                      <td className="py-2 pr-4">{e.party}</td>
                      <td className="py-2 pr-4">
                        <Badge
                          variant={LOAN_IN.includes(e.kind) ? "outline" : "secondary"}
                          className="text-xs whitespace-nowrap"
                        >
                          {loanKindLabel(e.kind)} · {LOAN_IN.includes(e.kind) ? "in" : "out"}
                        </Badge>
                      </td>
                      <td className="py-2 pr-4">{e.mode}</td>
                      <td className="py-2 pr-4 text-xs text-muted-foreground">{e.note || "—"}</td>
                      <td className="py-2 pr-4 text-right tabular-nums">{money(e.amount)}</td>
                      <td className="py-2 pr-0 text-right">
                        <div className="flex gap-1 justify-end items-center">
                          <LoanDialog mode="edit" parties={parties} entry={e} />
                          <DeleteLoanButton
                            id={e.id}
                            party={e.party}
                            amount={e.amount}
                            kind={e.kind}
                          />
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="font-semibold border-t">
                    <td className="py-2 pr-4" colSpan={7}>
                      This month: money in {money(monthIn)} · money out {money(monthOut)}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
