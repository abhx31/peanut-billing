"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Pencil } from "lucide-react";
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
import { Textarea } from "@/components/ui/textarea";
import { Field, FormGrid } from "@/components/form";
import { saveGstCustomer } from "./actions";

type Customer = {
  id: string;
  name: string;
  gstin: string | null;
  state: string | null;
  stateCode: string | null;
  phone: string | null;
  address: string | null;
};

/**
 * Correct a GST customer's details — GSTIN, state, phone, address. New
 * invoices use the new details; invoices already made keep the details they
 * were printed with.
 */
export function EditGstCustomerDialog({ customer }: { customer: Customer }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const [name, setName] = useState(customer.name);
  const [gstin, setGstin] = useState(customer.gstin ?? "");
  const [state, setState] = useState(customer.state ?? "");
  const [stateCode, setStateCode] = useState(customer.stateCode ?? "");
  const [phone, setPhone] = useState(customer.phone ?? "");
  const [address, setAddress] = useState(customer.address ?? "");

  function onOpenChange(v: boolean) {
    setOpen(v);
    if (v) {
      setName(customer.name);
      setGstin(customer.gstin ?? "");
      setState(customer.state ?? "");
      setStateCode(customer.stateCode ?? "");
      setPhone(customer.phone ?? "");
      setAddress(customer.address ?? "");
    }
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) {
      toast.error("Enter the customer name.");
      return;
    }
    startTransition(async () => {
      const res = await saveGstCustomer({
        id: customer.id,
        name: name.trim(),
        gstin: gstin.trim().toUpperCase(),
        state: state.trim(),
        stateCode: stateCode.trim(),
        phone: phone.trim(),
        address: address.trim(),
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success("Customer updated");
      setOpen(false);
      router.refresh();
    });
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogTrigger
        render={
          <Button type="button" size="icon-sm" variant="outline" title="Edit">
            <Pencil className="h-3.5 w-3.5" />
            <span className="sr-only">Edit</span>
          </Button>
        }
      />
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Edit GST customer</DialogTitle>
          <DialogDescription>
            New invoices use these details. Invoices already made keep the details they were
            made with.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-4">
          <FormGrid cols={2}>
            <Field label="Name" htmlFor="ec-name" required>
              <Input id="ec-name" value={name} onChange={(e) => setName(e.target.value)} />
            </Field>
            <Field label="GSTIN" htmlFor="ec-gstin" hint="15 characters, uppercase.">
              <Input
                id="ec-gstin"
                maxLength={15}
                value={gstin}
                onChange={(e) => setGstin(e.target.value.toUpperCase())}
                className="font-mono"
              />
            </Field>
            <Field label="State" htmlFor="ec-state">
              <Input id="ec-state" value={state} onChange={(e) => setState(e.target.value)} />
            </Field>
            <Field label="State code" htmlFor="ec-code" hint="Decides CGST+SGST vs IGST.">
              <Input
                id="ec-code"
                maxLength={3}
                value={stateCode}
                onChange={(e) => setStateCode(e.target.value)}
                className="font-mono"
              />
            </Field>
            <Field label="Phone (optional)" htmlFor="ec-phone">
              <Input id="ec-phone" value={phone} onChange={(e) => setPhone(e.target.value)} />
            </Field>
            <Field label="Address" htmlFor="ec-address" span={2}>
              <Textarea
                id="ec-address"
                rows={2}
                value={address}
                onChange={(e) => setAddress(e.target.value)}
              />
            </Field>
          </FormGrid>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={pending}>
              {pending ? "Saving…" : "Save changes"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
