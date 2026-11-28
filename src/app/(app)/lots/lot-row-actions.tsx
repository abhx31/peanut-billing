"use client";

import { Pencil, PlusCircle, Tag, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConfirmDestructive } from "@/components/confirm-destructive";
import { NumberPromptDialog } from "@/components/number-prompt-dialog";
import { TextPromptDialog } from "@/components/text-prompt-dialog";
import { addBags, deleteLot, renameLot, setLotCost } from "./actions";
import { DeductBagsDialog } from "./deduct-bags-dialog";

type Props = {
  lotId: string;
  lotName: string;
  currentCost: string;
  isOwner: boolean;
  /** Owner / editor: may deduct bags and delete the lot. */
  canManage: boolean;
  left: number;
  storeName: string;
};

export function LotRowActions({
  lotId,
  lotName,
  currentCost,
  isOwner,
  canManage,
  left,
  storeName,
}: Props) {
  return (
    <div className="flex gap-1 justify-end items-center">
      <TextPromptDialog
        title={`Rename "${lotName}"`}
        description="Only the go-forward label changes — past bills keep showing the lot name as it was when each bill was made."
        label="Lot / quality name"
        defaultValue={lotName}
        confirmLabel="Rename"
        successMessage="Lot renamed"
        onConfirm={async (name) => renameLot({ lotId, name })}
        trigger={
          <Button type="button" size="icon-sm" variant="outline" title="Rename">
            <Pencil className="h-3.5 w-3.5" />
            <span className="sr-only">Rename</span>
          </Button>
        }
      />
      <NumberPromptDialog
        title={`Add bags to "${lotName}"`}
        label="Bags to add"
        confirmLabel="Add"
        step="1"
        min="1"
        successMessage="Bags added"
        onConfirm={async (bags) => addBags({ lotId, bags: Math.floor(bags) })}
        trigger={
          <Button type="button" size="sm" variant="outline">
            <PlusCircle className="h-3.5 w-3.5" />
            <span className="sr-only sm:not-sr-only sm:ml-1">Bags</span>
          </Button>
        }
      />
      {canManage && (
        <DeductBagsDialog lotId={lotId} lotName={lotName} left={left} storeName={storeName} />
      )}
      {isOwner && (
        <NumberPromptDialog
          title={`Cost per kg for "${lotName}"`}
          label="Cost per kg (₹)"
          confirmLabel="Save cost"
          defaultValue={currentCost}
          successMessage="Cost updated"
          onConfirm={async (costPerKg) => setLotCost({ lotId, costPerKg })}
          trigger={
            <Button type="button" size="sm" variant="outline">
              <Tag className="h-3.5 w-3.5" />
              <span className="sr-only sm:not-sr-only sm:ml-1">Cost</span>
            </Button>
          }
        />
      )}
      {canManage && (
        <ConfirmDestructive
          title={`Delete lot "${lotName}"?`}
          description="Only a lot with no bags left anywhere can be deleted. Old bills keep its name; the lot stops appearing in lists."
          confirmLabel="Delete lot"
          successMessage="Lot deleted"
          onConfirm={() => deleteLot({ lotId })}
          trigger={
            <Button type="button" size="icon-sm" variant="outline" className="text-destructive" title="Delete">
              <Trash2 className="h-3.5 w-3.5" />
              <span className="sr-only">Delete</span>
            </Button>
          }
        />
      )}
    </div>
  );
}
