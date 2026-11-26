"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ArrowDownLeft, ArrowUpRight, Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Field, FormGrid } from "@/components/form";
import { money, today } from "@/lib/format";
import { addLoan, updateLoan } from "./actions";

type Kind = "taken" | "repaid";
type Mode = "Cash" | "UPI";

export type LoanEntry = {
  id: string;
  party: string;
  kind: Kind;
  date: string;
  mode: Mode;
  amount: number;
  note: string | null;
};

type Props =
  | { mode: "add"; kind: Kind; parties: string[]; party?: string; owed?: number }
  | { mode: "edit"; entry: LoanEntry; parties: string[] };

/**
 * Record money taken from a party, or paid back to it — or correct an entry.
 * From the Loans page, and from a party's row ("Pay back").
 */
export function LoanDialog(props: Props) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const initial =
    props.mode === "edit"
      ? props.entry
      : {
          party: props.party ?? "",
          kind: props.kind,
          date: today(),
          mode: "Cash" as Mode,
          amount: 0,
          note: "",
        };
  const [party, setParty] = useState(initial.party);
  const [kind, setKind] = useState<Kind>(initial.kind);
  const [date, setDate] = useState(initial.date);
  const [mode, setMode] = useState<Mode>(initial.mode);
  const [amount, setAmount] = useState(initial.amount ? String(initial.amount) : "");
  const [note, setNote] = useState(initial.note ?? "");

  function onOpenChange(v: boolean) {
    setOpen(v);
    // A fresh form each time "add" opens; "edit" starts from the saved entry.
    if (v) {
      setParty(initial.party);
      setKind(initial.kind);
      setDate(initial.date);
      setMode(initial.mode);
      setAmount(initial.amount ? String(initial.amount) : "");
      setNote(initial.note ?? "");
    }
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const n = Number(amount);
    if (!party.trim()) {
      toast.error("Enter who the money is from / to.");
      return;
    }
    if (!Number.isFinite(n) || n <= 0) {
      toast.error("Enter a positive amount.");
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      toast.error("Pick a valid date.");
      return;
    }
    const data = { party: party.trim(), kind, date, mode, amount: n, note: note.trim() };
    startTransition(async () => {
      const res =
        props.mode === "edit"
          ? await updateLoan({ id: props.entry.id, ...data })
          : await addLoan(data);
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success(
        props.mode === "edit"
          ? "Entry updated"
          : kind === "taken"
            ? `Recorded ${money(n)} taken from ${data.party}`
            : `Recorded ${money(n)} paid back to ${data.party}`,
      );
      setOpen(false);
      router.refresh();
    });
  }

  const listId = props.mode === "edit" ? `loan-parties-${props.entry.id}` : `loan-parties-${props.kind}`;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogTrigger
        render={
          props.mode === "edit" ? (
            <Button type="button" size="icon-sm" variant="outline" title="Edit">
              <Pencil className="h-3.5 w-3.5" />
              <span className="sr-only">Edit</span>
            </Button>
          ) : props.party ? (
            <Button type="button" size="sm" variant="outline">
              <ArrowUpRight className="h-3.5 w-3.5" />
              Pay back
            </Button>
          ) : props.kind === "taken" ? (
            <Button type="button">
              <ArrowDownLeft className="mr-2 h-4 w-4" />
              Money taken
            </Button>
          ) : (
            <Button type="button" variant="outline">
              <ArrowUpRight className="mr-2 h-4 w-4" />
              Money paid back
            </Button>
          )
        }
      />
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {props.mode === "edit"
              ? "Edit loan entry"
              : kind === "taken"
                ? "Money taken (loan)"
                : "Money paid back"}
          </DialogTitle>
          <DialogDescription>
            {kind === "taken"
              ? "Comes into Cash or Bank in the Daily ledger. Not income — profit doesn't change."
              : "Goes out of Cash or Bank in the Daily ledger. Not an expense — profit doesn't change."}
            {props.mode === "add" && props.owed !== undefined && props.owed > 0.5
              ? ` Still owed to ${props.party}: ${money(props.owed)}.`
              : ""}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-4">
          <FormGrid cols={2}>
            <Field label={kind === "taken" ? "Taken from" : "Paid back to"} htmlFor="ln-party" required>
              <Input
                id="ln-party"
                list={listId}
                value={party}
                onChange={(e) => setParty(e.target.value)}
                placeholder="e.g. SRC"
                autoComplete="off"
              />
              <datalist id={listId}>
                {props.parties.map((p) => (
                  <option key={p} value={p} />
                ))}
              </datalist>
            </Field>
            {props.mode === "edit" && (
              <Field label="Type" required>
                <Select value={kind} onValueChange={(v) => v && setKind(v as Kind)}>
                  <SelectTrigger className="w-full">
                    <SelectValue>{(v) => (v === "repaid" ? "Paid back" : "Taken")}</SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="taken" label="Taken">
                      Taken
                    </SelectItem>
                    <SelectItem value="repaid" label="Paid back">
                      Paid back
                    </SelectItem>
                  </SelectContent>
                </Select>
              </Field>
            )}
            <Field label="Amount (₹)" htmlFor="ln-amount" required>
              <Input
                id="ln-amount"
                type="number"
                min="0"
                step="0.01"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
              />
            </Field>
            <Field label="Date" htmlFor="ln-date" required>
              <Input id="ln-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
            </Field>
            <Field label={kind === "taken" ? "Received in" : "Paid by"} required>
              <Select value={mode} onValueChange={(v) => v && setMode(v as Mode)}>
                <SelectTrigger className="w-full">
                  <SelectValue>{(v) => (v as string) ?? "Cash"}</SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="Cash" label="Cash">
                    Cash
                  </SelectItem>
                  <SelectItem value="UPI" label="UPI">
                    UPI / Bank
                  </SelectItem>
                </SelectContent>
              </Select>
            </Field>
            <Field label="Note" htmlFor="ln-note" span={2}>
              <Input id="ln-note" value={note} onChange={(e) => setNote(e.target.value)} />
            </Field>
          </FormGrid>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={pending}>
              {pending ? "Saving…" : "Save"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
