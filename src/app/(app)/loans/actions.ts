"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db, schema } from "@/db";
import { requireSession } from "@/lib/auth-helpers";
import { closedDateError } from "@/lib/year-close";
import { getCurrentLoc } from "@/lib/loc";
import { LOAN_KINDS } from "@/lib/loan-kinds";

type Result = { ok: true } | { ok: false; error: string };

function revalidateAll() {
  revalidatePath("/loans");
  revalidatePath("/ledger");
  revalidatePath("/dashboard");
}

const saveSchema = z.object({
  party: z.string().trim().min(1).max(80),
  kind: z.enum(LOAN_KINDS),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  mode: z.enum(["Cash", "UPI"]),
  amount: z.number().positive(),
  note: z.string().trim().max(240).optional().default(""),
});

// Anyone who can record an expense can record a loan — repayments used to go
// in as expenses.
export async function addLoan(input: z.input<typeof saveSchema>): Promise<Result> {
  const session = await requireSession();
  const parsed = saveSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Enter the party, the amount and the date." };
  const closed = await closedDateError(parsed.data.date);
  if (closed) return { ok: false, error: closed };
  const loc = await getCurrentLoc();

  await db.insert(schema.loans).values({
    party: parsed.data.party,
    kind: parsed.data.kind,
    date: parsed.data.date,
    mode: parsed.data.mode,
    amount: parsed.data.amount.toString(),
    note: parsed.data.note || null,
    loc: loc === "NM" ? "NM" : "MS",
    createdBy: session.user.id,
  });
  revalidateAll();
  return { ok: true };
}

const updateSchema = saveSchema.extend({ id: z.string().uuid() });

/** Correct an entry. It stays with its store. */
export async function updateLoan(input: z.input<typeof updateSchema>): Promise<Result> {
  await requireSession();
  const parsed = updateSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Enter who, the amount and the date." };

  const existing = await db.query.loans.findFirst({
    where: eq(schema.loans.id, parsed.data.id),
  });
  if (!existing) return { ok: false, error: "Entry not found." };
  // Both the old and the new date must be in an open financial year.
  if (parsed.data.date !== existing.date) {
    const closedOld = await closedDateError(existing.date);
    if (closedOld) return { ok: false, error: closedOld };
  }
  const closedNew = await closedDateError(parsed.data.date);
  if (closedNew) return { ok: false, error: closedNew };

  await db
    .update(schema.loans)
    .set({
      party: parsed.data.party,
      kind: parsed.data.kind,
      date: parsed.data.date,
      mode: parsed.data.mode,
      amount: parsed.data.amount.toString(),
      note: parsed.data.note || null,
    })
    .where(eq(schema.loans.id, parsed.data.id));
  revalidateAll();
  return { ok: true };
}

const idSchema = z.object({ id: z.string().uuid() });

export async function deleteLoan(input: z.input<typeof idSchema>): Promise<Result> {
  await requireSession();
  const parsed = idSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Invalid entry." };
  const existing = await db.query.loans.findFirst({
    where: eq(schema.loans.id, parsed.data.id),
  });
  if (!existing) return { ok: false, error: "Entry not found." };
  const closed = await closedDateError(existing.date);
  if (closed) return { ok: false, error: closed };

  await db.delete(schema.loans).where(eq(schema.loans.id, parsed.data.id));
  revalidateAll();
  return { ok: true };
}
