-- Loans go both ways: money we borrowed ('taken', then 'repaid') and money we
-- lent ('given', then 'received' back). Cash in: taken, received. Cash out:
-- repaid, given. None of it is income or an expense.

ALTER TABLE "loans" DROP CONSTRAINT IF EXISTS "loans_kind_check";--> statement-breakpoint
ALTER TABLE "loans" ADD CONSTRAINT "loans_kind_check"
  CHECK ("kind" IN ('taken', 'repaid', 'given', 'received'));
