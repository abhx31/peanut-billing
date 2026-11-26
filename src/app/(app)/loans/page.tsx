import { Handshake } from "lucide-react";
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { requireSession } from "@/lib/auth-helpers";
import { getLoanBalances, getLoansForMonth } from "@/lib/queries-loans";
import { getCurrentLoc, locLabel } from "@/lib/loc";
import { fmtDate, money, today } from "@/lib/format";
import { MonthPicker } from "../gstp/month-picker";
import { LoanDialog } from "./loan-dialog";
import { DeleteLoanButton } from "./delete-loan-button";

export const dynamic = "force-dynamic";

type Props = { searchParams: Promise<{ m?: string }> };

// Names offered in the "from / to" box before any entry exists for them.
const KNOWN_PARTIES = ["SRC", "CJ", "Nasik Mahavir"];

export default async function LoansPage({ searchParams }: Props) {
  await requireSession();
  const sp = await searchParams;
  const month = sp.m && /^\d{4}-\d{2}$/.test(sp.m) ? sp.m : today().slice(0, 7);
  const loc = await getCurrentLoc();
  const storeName = locLabel(loc);
  const [balances, entries] = await Promise.all([
    getLoanBalances(loc),
    getLoansForMonth(month, loc),
  ]);

  const parties = [...new Set([...KNOWN_PARTIES, ...balances.map((b) => b.party)])];
  const totalOwed = balances.reduce((s, b) => s + (b.owed > 0.5 ? b.owed : 0), 0);
  const taken = entries.filter((e) => e.kind === "taken").reduce((s, e) => s + Number(e.amount), 0);
  const repaid = entries.filter((e) => e.kind === "repaid").reduce((s, e) => s + Number(e.amount), 0);

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Handshake className="h-4 w-4 text-primary" />
            Loans · {storeName}
          </CardTitle>
          <p className="text-sm text-muted-foreground">
            Money taken from a party (SRC, CJ, Nasik Mahavir …) and paid back to them. It shows
            in the Daily ledger&apos;s Cash or Bank, but it&apos;s not income or an expense, so
            profit doesn&apos;t change. Don&apos;t record these in Receive or Expenses.
          </p>
        </CardHeader>
        <CardContent className="flex gap-2 flex-wrap">
          <LoanDialog mode="add" kind="taken" parties={parties} />
          <LoanDialog mode="add" kind="repaid" parties={parties} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Still to pay back</CardTitle>
          <p className="text-sm text-muted-foreground">
            Total: <b>{money(totalOwed)}</b>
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
                    <th className="py-2 pr-4 text-right">Taken</th>
                    <th className="py-2 pr-4 text-right">Paid back</th>
                    <th className="py-2 pr-4 text-right">Still owe</th>
                    <th className="py-2 pr-0" />
                  </tr>
                </thead>
                <tbody>
                  {balances.map((b) => (
                    <tr key={b.party} className="border-b last:border-0">
                      <td className="py-2 pr-4">{b.party}</td>
                      <td className="py-2 pr-4 text-right tabular-nums">{money(b.taken)}</td>
                      <td className="py-2 pr-4 text-right tabular-nums">{money(b.repaid)}</td>
                      <td
                        className={`py-2 pr-4 text-right tabular-nums font-semibold ${
                          b.owed > 0.5 ? "text-destructive" : b.owed < -0.5 ? "text-success" : ""
                        }`}
                      >
                        {b.owed < -0.5 ? `${money(-b.owed)} overpaid` : money(b.owed)}
                      </td>
                      <td className="py-2 pr-0 text-right">
                        {b.owed > 0.5 && (
                          <LoanDialog
                            mode="add"
                            kind="repaid"
                            party={b.party}
                            owed={b.owed}
                            parties={parties}
                          />
                        )}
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
          {entries.length === 0 ? (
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
                  {entries.map((e) => (
                    <tr key={e.id} className="border-b last:border-0">
                      <td className="py-2 pr-4 whitespace-nowrap">{fmtDate(e.date)}</td>
                      <td className="py-2 pr-4">{e.party}</td>
                      <td className="py-2 pr-4">
                        <Badge
                          variant={e.kind === "taken" ? "outline" : "secondary"}
                          className="text-xs whitespace-nowrap"
                        >
                          {e.kind === "taken" ? "Taken" : "Paid back"}
                        </Badge>
                      </td>
                      <td className="py-2 pr-4">{e.mode}</td>
                      <td className="py-2 pr-4 text-xs text-muted-foreground">{e.note || "—"}</td>
                      <td className="py-2 pr-4 text-right tabular-nums">{money(e.amount)}</td>
                      <td className="py-2 pr-0 text-right">
                        <div className="flex gap-1 justify-end items-center">
                          <LoanDialog
                            mode="edit"
                            parties={parties}
                            entry={{
                              id: e.id,
                              party: e.party,
                              kind: e.kind,
                              date: e.date,
                              mode: e.mode === "UPI" ? "UPI" : "Cash",
                              amount: Number(e.amount),
                              note: e.note,
                            }}
                          />
                          <DeleteLoanButton
                            id={e.id}
                            party={e.party}
                            amount={Number(e.amount)}
                            kind={e.kind}
                          />
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="font-semibold border-t">
                    <td className="py-2 pr-4" colSpan={5}>
                      This month: taken {money(taken)} · paid back {money(repaid)}
                    </td>
                    <td className="py-2 pr-4" />
                    <td />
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
