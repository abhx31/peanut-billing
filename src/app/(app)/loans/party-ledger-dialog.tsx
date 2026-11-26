"use client";

import { BookOpen } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { fmtDate, money } from "@/lib/format";
import { LOAN_IN, loanKindLabel } from "@/lib/loan-kinds";
import type { LoanEntry } from "./loan-dialog";

/** "They owe ₹X" / "We owe ₹X" / "Settled" for a running net (+ = they owe us). */
function netText(net: number) {
  if (net > 0.5) return { text: `They owe ${money(net)}`, cls: "text-success" };
  if (net < -0.5) return { text: `We owe ${money(-net)}`, cls: "text-destructive" };
  return { text: "Settled", cls: "text-muted-foreground" };
}

/**
 * One party's loan ledger: every entry oldest first, money in / out, and the
 * running position — what they owe us (lent, not yet back) less what we owe
 * them (borrowed, not yet repaid).
 */
export function PartyLedgerDialog({ party, entries }: { party: string; entries: LoanEntry[] }) {
  const rows = [...entries].sort((a, b) => a.date.localeCompare(b.date));
  // Lending (or repaying them) moves the position our way; borrowing (or
  // getting our money back) moves it theirs. Running total per row.
  const step = (e: LoanEntry) => (e.kind === "given" || e.kind === "repaid" ? e.amount : -e.amount);
  const lines = rows.reduce<(LoanEntry & { net: number })[]>(
    (acc, e) => [...acc, { ...e, net: (acc.at(-1)?.net ?? 0) + step(e) }],
    [],
  );
  const end = netText(lines.at(-1)?.net ?? 0);

  return (
    <Dialog>
      <DialogTrigger
        render={
          <Button type="button" size="sm" variant="outline" title={`Ledger of ${party}`}>
            <BookOpen className="h-3.5 w-3.5" />
            Ledger
          </Button>
        }
      />
      <DialogContent className="sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>Loan ledger · {party}</DialogTitle>
          <DialogDescription>
            Every loan entry with {party}, oldest first. Now: <b className={end.cls}>{end.text}</b>
          </DialogDescription>
        </DialogHeader>
        <div className="overflow-x-auto max-h-[60vh] overflow-y-auto">
          <table className="w-full text-sm">
            <thead className="sticky top-0 bg-popover">
              <tr className="text-left text-muted-foreground border-b">
                <th className="py-2 pr-4">Date</th>
                <th className="py-2 pr-4">Entry</th>
                <th className="py-2 pr-4 text-right">Money in</th>
                <th className="py-2 pr-4 text-right">Money out</th>
                <th className="py-2 pr-0 text-right">Position</th>
              </tr>
            </thead>
            <tbody>
              {lines.map((l) => {
                const pos = netText(l.net);
                const isIn = LOAN_IN.includes(l.kind);
                return (
                  <tr key={l.id} className="border-b last:border-0">
                    <td className="py-2 pr-4 whitespace-nowrap">{fmtDate(l.date)}</td>
                    <td className="py-2 pr-4">
                      {loanKindLabel(l.kind)} · {l.mode === "UPI" ? "UPI" : "Cash"}
                      {l.note && (
                        <span className="block text-xs text-muted-foreground">{l.note}</span>
                      )}
                    </td>
                    <td className="py-2 pr-4 text-right tabular-nums">{isIn ? money(l.amount) : ""}</td>
                    <td className="py-2 pr-4 text-right tabular-nums">{isIn ? "" : money(l.amount)}</td>
                    <td className={`py-2 pr-0 text-right whitespace-nowrap ${pos.cls}`}>{pos.text}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </DialogContent>
    </Dialog>
  );
}
