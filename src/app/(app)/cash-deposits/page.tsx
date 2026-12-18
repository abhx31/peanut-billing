import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { requireSession } from "@/lib/auth-helpers";
import { getAllCashDeposits } from "@/lib/queries";
import { getCurrentLoc, locLabel } from "@/lib/loc";
import { fmtDate, money } from "@/lib/format";
import { CashDepositDialog } from "./cash-deposit-dialog";
import { DeleteCashDepositButton } from "./delete-cash-deposit-button";

export const dynamic = "force-dynamic";

export default async function CashDepositsPage() {
  const session = await requireSession();
  // Anyone can record or correct a deposit; deleting one is owner / editor only.
  const canDelete = session.user.role === "owner" || session.user.role === "editor";
  const loc = await getCurrentLoc();
  const deposits = await getAllCashDeposits(loc);
  const total = deposits.reduce((s, d) => s + Number(d.amount), 0);
  // New Mahavir doesn't bank its cash: it hands it to the Main store.
  const toMain = loc === "NM";

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>
            {toMain ? "Cash given to Main store" : "Cash deposits"} · {locLabel(loc)}
          </CardTitle>
          <p className="text-sm text-muted-foreground">
            {toMain
              ? "Every time New Mahavir's cash is handed over to the Main store, record it here — it moves the amount out of New Mahavir's Cash and into the Main store's Cash in the Daily ledger from that date onward."
              : `Every time ${locLabel(loc)}'s cash in hand gets physically deposited into the bank, record it here — it moves the amount out of Cash and into Bank / UPI in this store's Daily ledger from that date onward.`}
          </p>
        </CardHeader>
        <CardContent>
          <CashDepositDialog mode="add" toMain={toMain} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{toMain ? "All cash given" : "All deposits"}</CardTitle>
          <p className="text-sm text-muted-foreground">
            {toMain ? "Total given to Main store" : "Total deposited"}: <b>{money(total)}</b>
          </p>
        </CardHeader>
        <CardContent>
          {deposits.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              {toMain ? "No cash given to Main store yet." : "No cash deposits recorded yet."}
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-muted-foreground border-b">
                    <th className="py-2 pr-4">Date</th>
                    <th className="py-2 pr-4 text-right">Amount</th>
                    <th className="py-2 pr-4">Note</th>
                    <th className="py-2 pr-0" />
                  </tr>
                </thead>
                <tbody>
                  {deposits.map((d) => (
                    <tr key={d.id} className="border-b last:border-0">
                      <td className="py-2 pr-4">{fmtDate(d.date)}</td>
                      <td className="py-2 pr-4 text-right font-semibold">
                        {money(d.amount)}
                      </td>
                      <td className="py-2 pr-4 text-xs text-muted-foreground">
                        {d.note || "—"}
                      </td>
                      <td className="py-2 pr-0 text-right">
                        <div className="flex gap-1 justify-end items-center">
                          <CashDepositDialog
                            mode="edit"
                            id={d.id}
                            initialDate={d.date}
                            initialAmount={Number(d.amount)}
                            initialNote={d.note ?? ""}
                            toMain={toMain}
                          />
                          {canDelete && (
                            <DeleteCashDepositButton id={d.id} amount={d.amount} toMain={toMain} />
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
    </div>
  );
}
