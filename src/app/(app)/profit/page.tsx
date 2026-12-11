import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { requireOwner } from "@/lib/auth-helpers";
import { getAllBills, hamaliCharged } from "@/lib/queries";
import { db, schema } from "@/db";
import { atLoc, getCurrentLoc, locLabel } from "@/lib/loc";
import { fmtDate, fyOf, money, pad2, r2, today } from "@/lib/format";
import { SumGrid } from "@/components/sum-grid";
import { FYFilter } from "./fy-filter";
import { MonthFilter } from "./month-filter";
import { StoreFilter } from "./store-filter";

export const dynamic = "force-dynamic";

const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

function monthLabel(month: string) {
  const [y, m] = month.split("-");
  return `${MONTH_NAMES[Number(m) - 1]} ${y}`;
}

type Props = { searchParams: Promise<{ fy?: string; m?: string; s?: string }> };

/** Lots that share a name (case and spaces aside) are batches of one product. */
const lotKey = (name: string) => name.trim().replace(/\s+/g, " ").toLowerCase();

export default async function ProfitPage({ searchParams }: Props) {
  await requireOwner();
  const sp = await searchParams;
  const loc = await getCurrentLoc();
  // "Both stores" adds the two stores' books together; otherwise just this one.
  const both = sp.s === "all";

  const [allBills, expenses] = await Promise.all([
    getAllBills(true, both ? "all" : loc),
    db
      .select()
      .from(schema.expenses)
      .where(both ? undefined : atLoc(schema.expenses.loc, loc)),
  ]);

  const allFys = Array.from(
    new Set(allBills.map((b) => b.fy).concat(fyOf(today()))),
  ).sort().reverse();

  const fy = sp.fy || allFys[0] || fyOf(today());
  const useAll = fy === "all";

  const fyBills = useAll ? allBills : allBills.filter((b) => b.fy === fy);
  const fyExpenses = useAll
    ? expenses
    : expenses.filter((e) => fyOf(e.date) === fy);

  const monthOptions = Array.from(new Set(fyBills.map((b) => b.date.slice(0, 7))))
    .sort()
    .reverse()
    .map((m) => ({ value: m, label: monthLabel(m) }));
  const month =
    sp.m && monthOptions.some((o) => o.value === sp.m) ? sp.m : "all";
  const useAllMonths = month === "all";

  const bills = fyBills.filter((b) => useAllMonths || b.date.slice(0, 7) === month);
  const scopedExpenses = fyExpenses.filter(
    (e) => useAllMonths || e.date.slice(0, 7) === month,
  );

  const totalProfit = bills.reduce((s, b) => s + (b.profit ?? 0), 0);
  const kgSold = bills.reduce((s, b) => s + b.kg, 0);
  const sales = bills.reduce((s, b) => s + b.amount, 0);
  const exp = scopedExpenses.reduce((s, e) => s + Number(e.amount), 0);
  // Hamali paid out is in expenses; the hamali customers pay on their bills
  // comes back in, so it counts toward profit after expenses.
  const hamaliIn = bills.reduce((s, b) => s + hamaliCharged(b), 0);

  // Day-wise profit — group bills + expenses by date (matches the top
  // "Expenses" tile, which also includes Hamali).
  const byDayMap = new Map<
    string,
    { bills: number; bags: number; sales: number; profit: number; ham: number; exp: number }
  >();
  for (const b of bills) {
    const row = byDayMap.get(b.date) ?? {
      bills: 0,
      bags: 0,
      sales: 0,
      profit: 0,
      ham: 0,
      exp: 0,
    };
    row.bills += 1;
    row.bags += b.bags;
    row.sales += b.amount;
    row.profit += b.profit ?? 0;
    row.ham += hamaliCharged(b);
    byDayMap.set(b.date, row);
  }
  for (const e of scopedExpenses) {
    const row = byDayMap.get(e.date) ?? {
      bills: 0,
      bags: 0,
      sales: 0,
      profit: 0,
      ham: 0,
      exp: 0,
    };
    row.exp += Number(e.amount);
    byDayMap.set(e.date, row);
  }
  const byDay = Array.from(byDayMap.entries())
    .map(([date, row]) => ({ date, ...row }))
    .sort((a, b) => b.date.localeCompare(a.date));
  const dayTotals = {
    bills: byDay.reduce((s, r) => s + r.bills, 0),
    bags: byDay.reduce((s, r) => s + r.bags, 0),
    sales: byDay.reduce((s, r) => s + r.sales, 0),
    profit: byDay.reduce((s, r) => s + r.profit, 0),
    ham: byDay.reduce((s, r) => s + r.ham, 0),
    exp: byDay.reduce((s, r) => s + r.exp, 0),
  };

  // One row per lot name. A new purchase of the same quality is a new lot (a
  // batch with its own cost), so "MOBILE BRAND" can be two or more lots; each
  // sale keeps its own batch's cost, and the rows add the batches together.
  const byLotMap = new Map<
    string,
    {
      name: string;
      bags: number;
      bagsMain: number;
      bagsNm: number;
      kg: number;
      sales: number;
      profit: number;
      billIds: Set<string>;
      lotIds: Set<string>;
    }
  >();
  for (const b of bills) {
    for (const it of b.items) {
      const key = lotKey(it.lotName);
      const row = byLotMap.get(key) ?? {
        name: it.lotName,
        bags: 0,
        bagsMain: 0,
        bagsNm: 0,
        kg: 0,
        sales: 0,
        profit: 0,
        billIds: new Set<string>(),
        lotIds: new Set<string>(),
      };
      row.bags += it.bags;
      if (b.loc === "NM") row.bagsNm += it.bags;
      else row.bagsMain += it.bags;
      row.kg += it.kg;
      row.sales += it.amount;
      row.profit += it.profit ?? 0;
      row.billIds.add(b.id);
      row.lotIds.add(it.lotId);
      byLotMap.set(key, row);
    }
  }
  const byLot = Array.from(byLotMap.entries())
    .map(([key, l]) => ({ ...l, key, bills: l.billIds.size, batches: l.lotIds.size }))
    .sort((a, b) => b.profit - a.profit);

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>Profit · {both ? "Both stores" : locLabel(loc)}</CardTitle>
          <CardDescription>Accounting period runs 1 Apr – 31 Mar.</CardDescription>
          <CardAction>
            <StoreFilter storeName={locLabel(loc)} both={both} />
            <FYFilter options={allFys} value={fy} />
            <MonthFilter options={monthOptions} value={month} />
          </CardAction>
        </CardHeader>
        <CardContent>
          <SumGrid
            items={[
              ["Total profit", money(totalProfit)],
              ["Hamali charged to customers", money(hamaliIn)],
              ["Expenses", money(exp)],
              ["Profit after expenses", money(totalProfit + hamaliIn - exp)],
              ["Sales (before hamali & GST)", money(sales)],
              ["Bills", String(bills.length)],
              ["Kg sold", r2(kgSold).toLocaleString("en-IN")],
              ["Profit per kg", money(kgSold ? totalProfit / kgSold : 0)],
            ]}
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Day-wise profit</CardTitle>
        </CardHeader>
        <CardContent>
          {byDay.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No bills in this period yet.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-muted-foreground border-b">
                    <th className="py-2 pr-4">Date</th>
                    <th className="py-2 pr-4 text-right">Bills</th>
                    <th className="py-2 pr-4 text-right">Bags</th>
                    <th className="py-2 pr-4 text-right">Sales</th>
                    <th className="py-2 pr-4 text-right">Profit</th>
                    <th className="py-2 pr-4 text-right">Hamali in</th>
                    <th className="py-2 pr-4 text-right">Expenses</th>
                    <th className="py-2 pr-4 text-right">Profit after expenses</th>
                  </tr>
                </thead>
                <tbody>
                  {byDay.map((r) => (
                    <tr key={r.date} className="border-b last:border-0">
                      <td className="py-2 pr-4">{fmtDate(r.date)}</td>
                      <td className="py-2 pr-4 text-right">{r.bills}</td>
                      <td className="py-2 pr-4 text-right">{r.bags}</td>
                      <td className="py-2 pr-4 text-right">{money(r.sales)}</td>
                      <td
                        className={`py-2 pr-4 text-right ${r.profit < 0 ? "text-destructive" : ""}`}
                      >
                        {money(r.profit)}
                      </td>
                      <td className="py-2 pr-4 text-right">{money(r.ham)}</td>
                      <td className="py-2 pr-4 text-right">{money(r.exp)}</td>
                      <td
                        className={`py-2 pr-4 text-right ${r.profit + r.ham - r.exp < 0 ? "text-destructive" : ""}`}
                      >
                        {money(r.profit + r.ham - r.exp)}
                      </td>
                    </tr>
                  ))}
                  <tr className="font-semibold">
                    <td className="py-2 pr-4">Total</td>
                    <td className="py-2 pr-4 text-right">{dayTotals.bills}</td>
                    <td className="py-2 pr-4 text-right">{dayTotals.bags}</td>
                    <td className="py-2 pr-4 text-right">{money(dayTotals.sales)}</td>
                    <td
                      className={`py-2 pr-4 text-right ${dayTotals.profit < 0 ? "text-destructive" : ""}`}
                    >
                      {money(dayTotals.profit)}
                    </td>
                    <td className="py-2 pr-4 text-right">{money(dayTotals.ham)}</td>
                    <td className="py-2 pr-4 text-right">{money(dayTotals.exp)}</td>
                    <td
                      className={`py-2 pr-4 text-right ${dayTotals.profit + dayTotals.ham - dayTotals.exp < 0 ? "text-destructive" : ""}`}
                    >
                      {money(dayTotals.profit + dayTotals.ham - dayTotals.exp)}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Profit by lot</CardTitle>
        </CardHeader>
        <CardContent>
          {byLot.length === 0 ? (
            <p className="text-sm text-muted-foreground">No bills in this period yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-muted-foreground border-b">
                    <th className="py-2 pr-4">Lot / quality</th>
                    <th className="py-2 pr-4 text-right">Bills</th>
                    <th className="py-2 pr-4 text-right">Bags</th>
                    {both && <th className="py-2 pr-4 text-right">Main / NM</th>}
                    <th className="py-2 pr-4 text-right">Kg</th>
                    <th className="py-2 pr-4 text-right">Sales</th>
                    <th className="py-2 pr-4 text-right">Cost</th>
                    <th className="py-2 pr-4 text-right">Profit</th>
                    <th className="py-2 pr-4 text-right">Per kg</th>
                  </tr>
                </thead>
                <tbody>
                  {byLot.map((l) => (
                    <tr key={l.key} className="border-b last:border-0">
                      <td className="py-2 pr-4">
                        {l.name}
                        {l.batches > 1 && (
                          <span
                            className="ml-1.5 text-xs text-muted-foreground"
                            title="Bought in separate batches, each with its own cost"
                          >
                            ({l.batches} batches)
                          </span>
                        )}
                      </td>
                      <td className="py-2 pr-4 text-right">{l.bills}</td>
                      <td className="py-2 pr-4 text-right">{l.bags}</td>
                      {both && (
                        <td className="py-2 pr-4 text-right text-muted-foreground whitespace-nowrap">
                          {l.bagsMain} / {l.bagsNm}
                        </td>
                      )}
                      <td className="py-2 pr-4 text-right">{r2(l.kg)}</td>
                      <td className="py-2 pr-4 text-right">{money(l.sales)}</td>
                      <td className="py-2 pr-4 text-right">{money(l.sales - l.profit)}</td>
                      <td
                        className={`py-2 pr-4 text-right ${l.profit < 0 ? "text-destructive" : ""}`}
                      >
                        {money(l.profit)}
                      </td>
                      <td className="py-2 pr-4 text-right">
                        {money(l.kg ? l.profit / l.kg : 0)}
                      </td>
                    </tr>
                  ))}
                  <tr className="font-semibold">
                    <td className="py-2 pr-4">Total</td>
                    <td className="py-2 pr-4 text-right">{bills.length}</td>
                    <td className="py-2 pr-4 text-right">
                      {byLot.reduce((s, l) => s + l.bags, 0)}
                    </td>
                    {both && (
                      <td className="py-2 pr-4 text-right text-muted-foreground whitespace-nowrap">
                        {byLot.reduce((s, l) => s + l.bagsMain, 0)} /{" "}
                        {byLot.reduce((s, l) => s + l.bagsNm, 0)}
                      </td>
                    )}
                    <td className="py-2 pr-4 text-right">{r2(kgSold)}</td>
                    <td className="py-2 pr-4 text-right">{money(sales)}</td>
                    <td className="py-2 pr-4 text-right">{money(sales - totalProfit)}</td>
                    <td className="py-2 pr-4 text-right">{money(totalProfit)}</td>
                    <td />
                  </tr>
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Profit on each bill</CardTitle>
        </CardHeader>
        <CardContent>
          {bills.length === 0 ? (
            <p className="text-sm text-muted-foreground">No bills in this period yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-muted-foreground border-b">
                    <th className="py-2 pr-4">Bill no.</th>
                    {both && <th className="py-2 pr-4">Store</th>}
                    <th className="py-2 pr-4">Date</th>
                    <th className="py-2 pr-4">Customer</th>
                    <th className="py-2 pr-4">Lot</th>
                    <th className="py-2 pr-4 text-right">Kg</th>
                    <th className="py-2 pr-4 text-right">Sales</th>
                    <th className="py-2 pr-4 text-right">Profit</th>
                  </tr>
                </thead>
                <tbody>
                  {[...bills]
                    .sort((a, b) => b.date.localeCompare(a.date) || b.no - a.no)
                    .map((b) => (
                    <tr key={b.id} className="border-b last:border-0">
                      <td className="py-2 pr-4 font-mono">{pad2(b.no)}</td>
                      {both && <td className="py-2 pr-4">{b.loc === "NM" ? "NM" : "Main"}</td>}
                      <td className="py-2 pr-4">{fmtDate(b.date)}</td>
                      <td className="py-2 pr-4">{b.customer}</td>
                      <td className="py-2 pr-4">{b.lotSummary}</td>
                      <td className="py-2 pr-4 text-right">{r2(b.kg)}</td>
                      <td className="py-2 pr-4 text-right">{money(b.amount)}</td>
                      <td
                        className={`py-2 pr-4 text-right ${(b.profit ?? 0) < 0 ? "text-destructive" : ""}`}
                      >
                        {money(b.profit ?? 0)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
