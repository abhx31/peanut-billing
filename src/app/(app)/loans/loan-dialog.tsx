"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ArrowDownLeft, ArrowUpRight, Pencil, Plus } from "lucide-react";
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
import { LOAN_IN, LOAN_KINDS, loanKindHint, loanKindLabel, type LoanKind } from "@/lib/loan-kinds";
import { addLoan, updateLoan } from "./actions";

type Mode = "Cash" | "UPI";

export type LoanEntry = {
  id: string;
  party: string;
  kind: LoanKind;
  date: string;
  mode: Mode;
  amount: number;
  note: string | null;
};

type Props =
  | {
      mode: "add";
      parties: string[];
      /** Preset from a party's row: "Pay back" (repaid) or "Got back" (received). */
      kind?: LoanKind;
      party?: string;
      /** What's outstanding with this party, shown as a reminder. */
      outstanding?: number;
      /** Date to start from (e.g. the Daily ledger's day); today by default. */
      defaultDate?: string;
      /** Small outline "Loan" button, for a toolbar like the Daily ledger's. */
      compact?: boolean;
    }
  | { mode: "edit"; entry: LoanEntry; parties: string[] };

/** Record a loan entry (any of the four kinds), or correct one. */
export function LoanDialog(props: Props) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const initial =
    props.mode === "edit"
      ? props.entry
      : {
          party: props.party ?? "",
          kind: props.kind ?? ("given" as LoanKind),
          date: props.defaultDate ?? today(),
          mode: "Cash" as Mode,
          amount: 0,
          note: "",
        };
  const [party, setParty] = useState(initial.party);
  const [kind, setKind] = useState<LoanKind>(initial.kind);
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
      toast.error("Enter the party's name.");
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
          : `${loanKindLabel(kind)}: ${money(n)} · ${data.party}`,
      );
      setOpen(false);
      router.refresh();
    });
  }

  const listId =
    props.mode === "edit" ? `loan-parties-${props.entry.id}` : `loan-parties-${props.party ?? "new"}`;
  const moneyIn = LOAN_IN.includes(kind);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogTrigger
        render={
          props.mode === "edit" ? (
            <Button type="button" size="icon-sm" variant="outline" title="Edit">
              <Pencil className="h-3.5 w-3.5" />
              <span className="sr-only">Edit</span>
            </Button>
          ) : props.party && props.kind === "repaid" ? (
            <Button type="button" size="sm" variant="outline">
              <ArrowUpRight className="h-3.5 w-3.5" />
              Pay back
            </Button>
          ) : props.party && props.kind === "received" ? (
            <Button type="button" size="sm" variant="outline">
              <ArrowDownLeft className="h-3.5 w-3.5" />
              Got back
            </Button>
          ) : props.compact ? (
            <Button type="button" variant="outline" size="sm">
              <Plus className="h-4 w-4 mr-1" />
              Loan
            </Button>
          ) : (
            <Button type="button">
              <Plus className="mr-2 h-4 w-4" />
              New loan entry
            </Button>
          )
        }
      />
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{props.mode === "edit" ? "Edit loan entry" : "New loan entry"}</DialogTitle>
          <DialogDescription>
            {loanKindHint(kind)} Not income or an expense — profit doesn&apos;t change.
            {props.mode === "add" && props.outstanding !== undefined && props.outstanding > 0.5
              ? ` Outstanding with ${props.party}: ${money(props.outstanding)}.`
              : ""}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-4">
          <FormGrid cols={2}>
            <Field label="Type" required span={2}>
              <Select value={kind} onValueChange={(v) => v && setKind(v as LoanKind)}>
                <SelectTrigger className="w-full">
                  <SelectValue>
                    {(v) =>
                      `${loanKindLabel(v as LoanKind)} (money ${LOAN_IN.includes(v as LoanKind) ? "in" : "out"})`
                    }
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {LOAN_KINDS.map((k) => (
                    <SelectItem key={k} value={k} label={loanKindLabel(k)}>
                      {loanKindLabel(k)} (money {LOAN_IN.includes(k) ? "in" : "out"})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field label="Party" htmlFor="ln-party" required>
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
            <Field label={moneyIn ? "Received in" : "Paid by"} required>
              <Select value={mode} onValueChange={(v) => v && setMode(v as Mode)}>
                <SelectTrigger className="w-full">
                  <SelectValue>{(v) => (v === "UPI" ? "UPI / Bank" : "Cash")}</SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="Cash" label="Cash">
                    Cash
                  </SelectItem>
                  <SelectItem value="UPI" label="UPI / Bank">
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
