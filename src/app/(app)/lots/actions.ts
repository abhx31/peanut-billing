"use server";

import { and, eq, isNull, ne, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db, schema } from "@/db";
import { requireOwner, requireOwnerOrEditor, requireSession } from "@/lib/auth-helpers";
import { closedDateError } from "@/lib/year-close";
import { getCurrentLoc } from "@/lib/loc";
import { today } from "@/lib/format";
import { getLotsWithStock } from "@/lib/queries";

const addLotSchema = z.object({
  name: z.string().trim().min(1).max(120),
  bags: z.number().int().min(0),
  costPerKg: z.number().min(0).nullable(),
});

const addBagsSchema = z.object({
  lotId: z.string().uuid(),
  bags: z.number().int().positive(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});

const deductBagsSchema = z.object({
  lotId: z.string().uuid(),
  bags: z.number().int().positive(),
});

const undoDeductionSchema = z.object({ id: z.string().uuid() });

const setCostSchema = z.object({
  lotId: z.string().uuid(),
  costPerKg: z.number().min(0),
});

const deleteLotSchema = z.object({ lotId: z.string().uuid() });

const renameLotSchema = z.object({
  lotId: z.string().uuid(),
  name: z.string().trim().min(1).max(120),
});

type Result = { ok: true } | { ok: false; error: string };

/**
 * The active lot already called `name` (ignoring case and extra spaces), if
 * any. Two live lots with one name split the bags between them — a sale or
 * transfer picks one and the other's bags look missing — so names are unique.
 */
async function activeLotNamed(name: string, exceptId?: string) {
  const key = name.trim().replace(/\s+/g, " ").toLowerCase();
  const [lot] = await db
    .select({ id: schema.lots.id, name: schema.lots.name })
    .from(schema.lots)
    .where(
      and(
        isNull(schema.lots.deletedAt),
        sql`lower(regexp_replace(trim(${schema.lots.name}), '\s+', ' ', 'g')) = ${key}`,
        exceptId ? ne(schema.lots.id, exceptId) : undefined,
      ),
    )
    .limit(1);
  return lot ?? null;
}

export async function addLot(input: z.input<typeof addLotSchema>): Promise<
  Result & { lotId?: string }
> {
  const session = await requireSession();
  const parsed = addLotSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Please check the form inputs." };

  const { name, bags, costPerKg } = parsed.data;
  const isOwner = session.user.role === "owner";
  const loc = await getCurrentLoc();
  // A lot with this name already active: a new purchase of the same quality
  // (a new batch, with its own cost) may start only once the old batch has
  // no bags left anywhere — then the old, empty batch is retired, so there is
  // only ever one live lot per name and no bags get hidden.
  const same = await activeLotNamed(name);
  if (same) {
    const old = (await getLotsWithStock()).find((l) => l.id === same.id);
    const held = old
      ? ([
          [old.stkM, "Main store"],
          [old.stkN, "New Mahavir"],
          [old.stkC, "Cold storage"],
        ] as const)
          .filter(([n]) => n !== 0)
          .map(([n, place]) => `${n} at ${place}`)
      : [];
    if (held.length) {
      return {
        ok: false,
        error: `"${same.name}" still has ${held.join(", ")}. Use + Bags on it, or add the new batch once those are sold.`,
      };
    }
  }

  const lotId = await db.transaction(async (tx) => {
    if (same) {
      await tx.update(schema.lots).set({ deletedAt: new Date() }).where(eq(schema.lots.id, same.id));
    }
    const [lot] = await tx
      .insert(schema.lots)
      .values({ name, createdBy: session.user.id })
      .returning({ id: schema.lots.id });

    if (bags > 0) {
      await tx.insert(schema.stockIn).values({
        lotId: lot.id,
        bags,
        date: today(),
        loc: loc === "NM" ? "NM" : "MS",
        createdBy: session.user.id,
      });
    }
    if (isOwner && costPerKg !== null && costPerKg > 0) {
      await tx.insert(schema.lotCosts).values({
        lotId: lot.id,
        costPerKg: costPerKg.toString(),
      });
    }
    return lot.id;
  });

  revalidatePath("/lots");
  revalidatePath("/bills/new");
  revalidatePath("/stock");
  return { ok: true, lotId };
}

export async function addBags(input: z.input<typeof addBagsSchema>): Promise<Result> {
  const session = await requireSession();
  const parsed = addBagsSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Enter a positive number of bags." };
  const closed = await closedDateError(parsed.data.date ?? today());
  if (closed) return { ok: false, error: closed };
  const loc = await getCurrentLoc();

  await db.insert(schema.stockIn).values({
    lotId: parsed.data.lotId,
    bags: parsed.data.bags,
    date: parsed.data.date ?? today(),
    loc: loc === "NM" ? "NM" : "MS",
    createdBy: session.user.id,
  });
  revalidatePath("/lots");
  revalidatePath("/stock");
  revalidatePath("/bills/new");
  return { ok: true };
}

/**
 * Take bags out of the current store's stock without a sale (damaged,
 * shortage, used …). Saved as a negative stock entry dated today.
 * Owner / editor only — like deleting a transfer, it changes stock directly.
 */
export async function deductBags(input: z.input<typeof deductBagsSchema>): Promise<Result> {
  const session = await requireOwnerOrEditor();
  const parsed = deductBagsSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Enter a positive number of bags." };
  const date = today();
  const closed = await closedDateError(date);
  if (closed) return { ok: false, error: closed };
  const loc = await getCurrentLoc();

  await db.insert(schema.stockIn).values({
    lotId: parsed.data.lotId,
    bags: -parsed.data.bags,
    date,
    loc: loc === "NM" ? "NM" : "MS",
    src: "deduct",
    createdBy: session.user.id,
  });
  revalidatePath("/lots");
  revalidatePath("/stock");
  revalidatePath("/bills/new");
  revalidatePath("/dashboard");
  revalidatePath("/nm");
  return { ok: true };
}

/** Put a deduction's bags back into stock. */
export async function undoDeduction(input: z.input<typeof undoDeductionSchema>): Promise<Result> {
  await requireOwnerOrEditor();
  const parsed = undoDeductionSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Invalid entry." };
  const row = await db.query.stockIn.findFirst({
    where: and(eq(schema.stockIn.id, parsed.data.id), eq(schema.stockIn.src, "deduct")),
  });
  if (!row) return { ok: false, error: "Deduction not found." };
  const closed = await closedDateError(row.date);
  if (closed) return { ok: false, error: closed };

  await db.delete(schema.stockIn).where(eq(schema.stockIn.id, row.id));
  revalidatePath("/lots");
  revalidatePath("/stock");
  revalidatePath("/bills/new");
  revalidatePath("/dashboard");
  revalidatePath("/nm");
  return { ok: true };
}

export async function setLotCost(input: z.input<typeof setCostSchema>): Promise<Result> {
  await requireOwner();
  const parsed = setCostSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Enter a valid cost." };

  await db
    .insert(schema.lotCosts)
    .values({
      lotId: parsed.data.lotId,
      costPerKg: parsed.data.costPerKg.toString(),
    })
    .onConflictDoUpdate({
      target: schema.lotCosts.lotId,
      set: {
        costPerKg: parsed.data.costPerKg.toString(),
        updatedAt: new Date(),
      },
    });
  revalidatePath("/lots");
  revalidatePath("/profit");
  return { ok: true };
}

export async function renameLot(input: z.input<typeof renameLotSchema>): Promise<Result> {
  await requireSession();
  const parsed = renameLotSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Enter a valid lot name." };
  const same = await activeLotNamed(parsed.data.name, parsed.data.lotId);
  if (same) return { ok: false, error: `Another lot is already called "${same.name}".` };

  // Only the live lot name changes. Past bills keep their own lotNameSnapshot,
  // so old prints and records are unaffected — this is purely a go-forward label.
  await db
    .update(schema.lots)
    .set({ name: parsed.data.name })
    .where(eq(schema.lots.id, parsed.data.lotId));
  revalidatePath("/lots");
  revalidatePath("/bills/new");
  revalidatePath("/stock");
  revalidatePath("/patti");
  return { ok: true };
}

/**
 * Delete (hide) a lot. Only once it holds no bags anywhere: a deleted lot
 * disappears from Stock, bills and transfers, so any bags still in it would
 * look lost. Owner / editor only.
 */
export async function deleteLot(input: z.input<typeof deleteLotSchema>): Promise<Result> {
  await requireOwnerOrEditor();
  const parsed = deleteLotSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Invalid lot." };

  const lot = (await getLotsWithStock()).find((l) => l.id === parsed.data.lotId);
  if (!lot) return { ok: false, error: "Lot not found." };
  const where = [
    [lot.stkM, "Main store"],
    [lot.stkN, "New Mahavir"],
    [lot.stkC, "Cold storage"],
  ] as const;
  const held = where.filter(([n]) => n !== 0).map(([n, place]) => `${n} at ${place}`);
  if (held.length) {
    return {
      ok: false,
      error: `${lot.name} still shows ${held.join(", ")}. Sell, deduct or transfer them to 0 before deleting.`,
    };
  }

  await db
    .update(schema.lots)
    .set({ deletedAt: new Date() })
    .where(eq(schema.lots.id, parsed.data.lotId));
  revalidatePath("/lots");
  revalidatePath("/bills/new");
  revalidatePath("/stock");
  return { ok: true };
}

// Helper used by the Daily summary & Stock pages to show counts quickly.
export async function stockInSumOnDate(date: string) {
  const [row] = await db
    .select({ s: sql<string>`coalesce(sum(${schema.stockIn.bags}), 0)` })
    .from(schema.stockIn)
    .where(eq(schema.stockIn.date, date));
  return Number(row?.s ?? 0);
}
