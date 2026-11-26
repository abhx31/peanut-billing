"use client";

import { Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConfirmDestructive } from "@/components/confirm-destructive";
import { money } from "@/lib/format";
import { LOAN_IN, loanKindLabel, type LoanKind } from "@/lib/loan-kinds";
import { deleteLoan } from "./actions";

export function DeleteLoanButton({
  id,
  party,
  amount,
  kind,
}: {
  id: string;
  party: string;
  amount: number;
  kind: LoanKind;
}) {
  return (
    <ConfirmDestructive
      title="Delete this entry?"
      description={`${loanKindLabel(kind)} · ${party} · ${money(amount)}. ${
        LOAN_IN.includes(kind)
          ? "It comes off Cash / Bank in the Daily ledger."
          : "It goes back into Cash / Bank in the Daily ledger."
      }`}
      confirmLabel="Delete entry"
      successMessage="Entry deleted"
      onConfirm={() => deleteLoan({ id })}
      trigger={
        <Button
          type="button"
          size="icon-sm"
          variant="outline"
          className="text-destructive"
          title="Delete"
        >
          <Trash2 className="h-3.5 w-3.5" />
          <span className="sr-only">Delete</span>
        </Button>
      }
    />
  );
}
