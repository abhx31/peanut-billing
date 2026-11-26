"use client";

import { Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConfirmDestructive } from "@/components/confirm-destructive";
import { money } from "@/lib/format";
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
  kind: "taken" | "repaid";
}) {
  return (
    <ConfirmDestructive
      title="Delete this entry?"
      description={
        kind === "taken"
          ? `${money(amount)} taken from ${party} comes off Cash / Bank in the Daily ledger.`
          : `${money(amount)} paid back to ${party} goes back into Cash / Bank in the Daily ledger.`
      }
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
