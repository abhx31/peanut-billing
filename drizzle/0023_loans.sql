-- Money borrowed from a party (SRC, CJ, Nasik Mahavir …) and paid back to it.
-- It moves Cash / Bank in the Daily ledger like any receipt or payment, but it
-- is never income or an expense, so profit is untouched. kind: 'taken' = money
-- came in, 'repaid' = money went back.

CREATE TABLE IF NOT EXISTS "loans" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "party" text NOT NULL,
  "kind" text NOT NULL,
  "date" date NOT NULL,
  "mode" "payment_mode" NOT NULL,
  "amount" numeric(14, 2) NOT NULL,
  "note" text,
  "loc" text,
  "created_by" uuid REFERENCES "users"("id") ON DELETE SET NULL,
  "created_at" timestamp DEFAULT now() NOT NULL,
  CONSTRAINT "loans_kind_check" CHECK ("kind" IN ('taken', 'repaid')),
  CONSTRAINT "loans_mode_check" CHECK ("mode" IN ('Cash', 'UPI')),
  CONSTRAINT "loans_amount_check" CHECK ("amount" > 0)
);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "loans_date_idx" ON "loans" ("date");
