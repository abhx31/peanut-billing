import Link from "next/link";
import { and, sql } from "drizzle-orm";
import { PieChart, TriangleAlert } from "lucide-react";
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { requireOwner } from "@/lib/auth-helpers";
import { db, schema } from "@/db";
import { getAllBills, getLotCosts, getLotsWithStock, hamaliCharged } from "@/lib/queries";
import { atLoc, getCurrentLoc } from "@/lib/loc";
import { fmtDate, money, r2, today } from "@/lib/format";
import { SumGrid } from "@/components/sum-grid";
import { MonthPicker } from "../gstp/month-picker";

export const dynamic = "force-dynamic";

type Props = { searchParams: Promise<{ m?: string }> };

// Bags carry no weight of their own, so stock worth uses an average bag.
const AVG_BAG_KG = 49;

const monthName = (ym: string) =>
  new Date(`${ym}-01T00:00:00`).toLocaleDateString("en-IN", { month: "long", year: "numeric" });

/**
 * For the owner at Main store: how New Mahavir is selling the bags sent to it
 * — bags sent and sold, sales, profit (sale − kg × cost) and its expenses,
 * for a month or all time, plus the bags left there now.
 */
export default async function NmSalesPage({ searchParams }: Props) {
  await requireOwner();
  const loc = await getCurrentLoc();
  if (loc !== "MS") {
    return (
      <Card>
        <CardHeader>
          <CardTitle>New Mahavir sales</CardTitle>
        </CardHeader>
        <CardContent className="text-sm text-muted-foreground">
          This report is viewed from the Main store. Switch to Main store at the top.
        </CardContent>
      </Card>
    );
  }

  const sp = await searchParams;
  const allTime = sp.m === "all";
  const month = !allTime && sp.m && /^\d{4}-\d{2}$/.test(sp.m) ? sp.m : today().slice(0, 7);
  const inPeriod = (date: string) => allTime || date.startsWith(month);
  const periodSql = (col: typeof schema.transfers.date | typeof schema.expenses.date) =>
    allTime ? undefined : sql`to_char(${col}, 'YYYY-MM') = ${month}`;

  const [nmBills, costs, lots, sentRows, expRows] = await Promise.all([
    getAllBills(true, "NM"),
    getLotCosts(),
    getLotsWithStock(),
    // Bags moved in and out of New Mahavir per lot, in the period — kept apart
    // so a move to Cold storage or back to Main doesn't hide what was received.
    db
      .select({
        lotId: schema.transfers.lotId,
        received: sql<number>`coalesce(sum(case when ${schema.transfers.toLoc} = 'NM' then ${schema.transfers.bags} else 0 end), 0)::int`,
        toMain: sql<number>`coalesce(sum(case when ${schema.transfers.fromLoc} = 'NM' and ${schema.transfers.toLoc} = 'MS' then ${schema.transfers.bags} else 0 end), 0)::int`,
        toCold: sql<number>`coalesce(sum(case when ${schema.transfers.fromLoc} = 'NM' and ${schema.transfers.toLoc} = 'CS' then ${schema.transfers.bags} else 0 end), 0)::int`,
      })
      .from(schema.transfers)
      .where(periodSql(schema.transfers.date))
      .groupBy(schema.transfers.lotId),
    db
      .select({ date: schema.expenses.date, amount: schema.expenses.amount })
      .from(schema.expenses)
      .where(and(atLoc(schema.expenses.loc, "NM"), periodSql(schema.expenses.date))),
  ]);

  const bills = nmBills.filter((b) => inPeriod(b.date));
  const moves = new Map(sentRows.map((r) => [r.lotId, r]));
  const moved = (id: string) => moves.get(id) ?? { received: 0, toMain: 0, toCold: 0 };
  const lotName = new Map(lots.map((l) => [l.id, l.name]));
  const leftAtNm = new Map(lots.map((l) => [l.id, l.stkN]));

  // Per lot: bags sold, kg, sales and profit at New Mahavir in the period.
  type LotRow = { lotId: string; name: string; bags: number; kg: number; sales: number; profit: number };
  const byLot = new Map<string, LotRow>();
  for (const b of bills) {
    for (const it of b.items) {
      const row = byLot.get(it.lotId) ?? { lotId: it.lotId, name: it.lotName, bags: 0, kg: 0, sales: 0, profit: 0 };
      row.bags += it.bags;
      row.kg += it.kg;
      row.sales += it.amount;
      row.profit += it.profit ?? 0;
      byLot.set(it.lotId, row);
    }
  }
  // Lots sent over in the period, or still at New Mahavir, appear even with no sales.
  for (const id of new Set([...moves.keys(), ...leftAtNm.keys()])) {
    const m = moved(id);
    if (!byLot.has(id) && (m.received || m.toMain || m.toCold || (leftAtNm.get(id) ?? 0) !== 0)) {
      byLot.set(id, { lotId: id, name: lotName.get(id) ?? "(deleted lot)", bags: 0, kg: 0, sales: 0, profit: 0 });
    }
  }
  const lotRows = [...byLot.values()].sort((a, b) => b.sales - a.sales || a.name.localeCompare(b.name));
  // Worth of the bags received: bags × average bag weight × the lot's cost per kg.
  const worth = (id: string) => {
    const cost = Number(costs[id] ?? 0);
    return cost ? moved(id).received * AVG_BAG_KG * cost : null;
  };
  const noCost = lotRows.filter((l) => (l.kg > 0 || moved(l.lotId).received > 0) && !costs[l.lotId]);

  // One row per lot name: a new purchase of the same quality is a new lot (a
  // batch with its own cost), so batches of one name are added together. Each
  // batch's own cost is still used for its profit and worth.
  type Group = {
    key: string;
    name: string;
    batches: number;
    received: number;
    toMain: number;
    toCold: number;
    sold: number;
    left: number;
    kg: number;
    sales: number;
    profit: number;
    worth: number;
    costs: number[];
    anyNoCost: boolean;
  };
  const groupMap = new Map<string, Group>();
  for (const l of lotRows) {
    const key = l.name.trim().replace(/\s+/g, " ").toLowerCase();
    const g = groupMap.get(key) ?? {
      key, name: l.name, batches: 0, received: 0, toMain: 0, toCold: 0, sold: 0, left: 0,
      kg: 0, sales: 0, profit: 0, worth: 0, costs: [], anyNoCost: false,
    };
    const m = moved(l.lotId);
    g.batches += 1;
    g.received += m.received;
    g.toMain += m.toMain;
    g.toCold += m.toCold;
    g.sold += l.bags;
    g.left += leftAtNm.get(l.lotId) ?? 0;
    g.kg += l.kg;
    g.sales += l.sales;
    g.profit += l.profit;
    g.worth += worth(l.lotId) ?? 0;
    const c = Number(costs[l.lotId] ?? 0);
    if (c) g.costs.push(c);
    else if (l.kg > 0 || m.received > 0) g.anyNoCost = true;
    groupMap.set(key, g);
  }
  const groups = [...groupMap.values()].sort((a, b) => b.sales - a.sales || a.name.localeCompare(b.name));
  const costText = (g: Group) => {
    if (g.costs.length === 0) return null;
    const lo = Math.min(...g.costs), hi = Math.max(...g.costs);
    return lo === hi ? money(lo) : `${money(lo)}–${money(hi)}`;
  };

  // Day by day.
  type DayRow = { date: string; bills: number; bags: number; sales: number; profit: number; ham: number; exp: number };
  const byDay = new Map<string, DayRow>();
  const day = (date: string) => {
    const r = byDay.get(date) ?? { date, bills: 0, bags: 0, sales: 0, profit: 0, ham: 0, exp: 0 };
    byDay.set(date, r);
    return r;
  };
  for (const b of bills) {
    const r = day(b.date);
    r.bills += 1;
    r.bags += b.bags;
    r.sales += b.amount;
    r.profit += b.profit ?? 0;
    r.ham += hamaliCharged(b);
  }
  for (const e of expRows) day(e.date).exp += Number(e.amount);
  const dayRows = [...byDay.values()].sort((a, b) => b.date.localeCompare(a.date));

  const sum = <T,>(rows: T[], f: (r: T) => number) => rows.reduce((s, r) => s + f(r), 0);
  const sales = sum(lotRows, (l) => l.sales);
  const profit = sum(lotRows, (l) => l.profit);
  const kg = sum(lotRows, (l) => l.kg);
  const exp = sum(expRows, (e) => Number(e.amount));
  // Hamali paid out is in expenses; what customers pay on their bills comes back in.
  const hamaliIn = sum(bills, hamaliCharged);
  const bagsReceived = sum(sentRows, (r) => r.received);
  const bagsToMain = sum(sentRows, (r) => r.toMain);
  const bagsToCold = sum(sentRows, (r) => r.toCold);
  const bagsSold = sum(lotRows, (l) => l.bags);
  const bagsLeft = sum(lots, (l) => l.stkN);
  const worthReceived = sum(lotRows, (l) => worth(l.lotId) ?? 0);

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <PieChart className="h-4 w-4 text-primary" />
            New Mahavir sales · {allTime ? "all time" : monthName(month)}
          </CardTitle>
          <p className="text-sm text-muted-foreground">
            How New Mahavir is selling the bags sent from the Main store. Profit is sale − kg ×
            the lot&apos;s cost per kg; sales are before hamali and GST.
          </p>
          <CardAction>
            <MonthPicker key={month} value={month} />
            {allTime ? (
              <Link href="/nm-sales">
                <Button type="button" variant="outline" size="sm">
                  By month
                </Button>
              </Link>
            ) : (
              <Link href="/nm-sales?m=all">
                <Button type="button" variant="outline" size="sm">
                  All time
                </Button>
              </Link>
            )}
          </CardAction>
        </CardHeader>
        <CardContent className="space-y-3">
          <SumGrid
            items={[
              ["Bags received at New Mahavir", String(bagsReceived)],
              [`Worth of bags received (${AVG_BAG_KG} kg × cost)`, money(worthReceived)],
              ["Sent back to Main", String(bagsToMain)],
              ["Moved to Cold storage", String(bagsToCold)],
              ["Bags sold there", String(bagsSold)],
              ["Bags left there now", String(bagsLeft)],
              ["Sales", money(sales)],
              ["Profit on sales", money(profit)],
              ["Hamali charged to customers", money(hamaliIn)],
              ["Expenses at New Mahavir", money(exp)],
              ["Profit after expenses", money(profit + hamaliIn - exp)],
              ["Profit per kg", money(kg ? profit / kg : 0)],
            ]}
          />
          {noCost.length > 0 && (
            <p className="flex items-start gap-2 text-sm text-destructive">
              <TriangleAlert className="h-4 w-4 mt-0.5 shrink-0" />
              No cost per kg set for {noCost.map((l) => l.name).join(", ")} — their whole sale counts
              as profit and they&apos;re left out of the worth. Set the cost in Add lots.
            </p>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>By lot</CardTitle>
        </CardHeader>
        <CardContent>
          {groups.length === 0 ? (
            <p className="text-sm text-muted-foreground">Nothing sent or sold in this period.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-muted-foreground border-b">
                    <th className="py-2 pr-4">Lot</th>
                    <th className="py-2 pr-4 text-right">Received</th>
                    <th className="py-2 pr-4 text-right">Back to Main</th>
                    <th className="py-2 pr-4 text-right">To Cold</th>
                    <th className="py-2 pr-4 text-right">Sold</th>
                    <th className="py-2 pr-4 text-right">Left now</th>
                    <th className="py-2 pr-4 text-right">Kg sold</th>
                    <th className="py-2 pr-4 text-right">Sold at / kg</th>
                    <th className="py-2 pr-4 text-right">Cost / kg</th>
                    <th className="py-2 pr-4 text-right" title={`Received × ${AVG_BAG_KG} kg × cost / kg`}>
                      Worth received
                    </th>
                    <th className="py-2 pr-4 text-right">Sales</th>
                    <th className="py-2 pr-0 text-right">Profit</th>
                  </tr>
                </thead>
                <tbody>
                  {groups.map((g) => {
                    const cost = costText(g);
                    return (
                      <tr key={g.key} className="border-b last:border-0">
                        <td className="py-2 pr-4">
                          {g.name}
                          {g.batches > 1 && (
                            <span
                              className="ml-1.5 text-xs text-muted-foreground"
                              title="Bought in separate batches, each with its own cost"
                            >
                              ({g.batches} batches)
                            </span>
                          )}
                        </td>
                        <td className="py-2 pr-4 text-right tabular-nums">{g.received}</td>
                        <td className="py-2 pr-4 text-right tabular-nums">{g.toMain || ""}</td>
                        <td className="py-2 pr-4 text-right tabular-nums">{g.toCold || ""}</td>
                        <td className="py-2 pr-4 text-right tabular-nums">{g.sold}</td>
                        <td className="py-2 pr-4 text-right tabular-nums">{g.left}</td>
                        <td className="py-2 pr-4 text-right tabular-nums">{r2(g.kg)}</td>
                        <td className="py-2 pr-4 text-right tabular-nums">
                          {g.kg ? money(g.sales / g.kg) : "—"}
                        </td>
                        <td className="py-2 pr-4 text-right tabular-nums whitespace-nowrap">
                          {cost ?? <span className="text-destructive">not set</span>}
                        </td>
                        <td className="py-2 pr-4 text-right tabular-nums">
                          {g.received ? (g.worth ? money(g.worth) : "—") : ""}
                        </td>
                        <td className="py-2 pr-4 text-right tabular-nums">{money(g.sales)}</td>
                        <td
                          className={`py-2 pr-0 text-right tabular-nums font-semibold ${g.profit < 0 ? "text-destructive" : ""}`}
                        >
                          {money(g.profit)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr className="font-semibold border-t">
                    <td className="py-2 pr-4">Total</td>
                    <td className="py-2 pr-4 text-right tabular-nums">{bagsReceived}</td>
                    <td className="py-2 pr-4 text-right tabular-nums">{bagsToMain}</td>
                    <td className="py-2 pr-4 text-right tabular-nums">{bagsToCold}</td>
                    <td className="py-2 pr-4 text-right tabular-nums">{bagsSold}</td>
                    <td className="py-2 pr-4 text-right tabular-nums">{bagsLeft}</td>
                    <td className="py-2 pr-4 text-right tabular-nums">{r2(kg)}</td>
                    <td className="py-2 pr-4 text-right tabular-nums">{kg ? money(sales / kg) : "—"}</td>
                    <td />
                    <td className="py-2 pr-4 text-right tabular-nums">{money(worthReceived)}</td>
                    <td className="py-2 pr-4 text-right tabular-nums">{money(sales)}</td>
                    <td className="py-2 pr-0 text-right tabular-nums">{money(profit)}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Day by day</CardTitle>
        </CardHeader>
        <CardContent>
          {dayRows.length === 0 ? (
            <p className="text-sm text-muted-foreground">No sales or expenses in this period.</p>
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
                    <th className="py-2 pr-4 text-right">Expenses</th>
                    <th className="py-2 pr-0 text-right">After expenses</th>
                  </tr>
                </thead>
                <tbody>
                  {dayRows.map((d) => (
                    <tr key={d.date} className="border-b last:border-0">
                      <td className="py-2 pr-4 whitespace-nowrap">{fmtDate(d.date)}</td>
                      <td className="py-2 pr-4 text-right tabular-nums">{d.bills}</td>
                      <td className="py-2 pr-4 text-right tabular-nums">{d.bags}</td>
                      <td className="py-2 pr-4 text-right tabular-nums">{money(d.sales)}</td>
                      <td className="py-2 pr-4 text-right tabular-nums">{money(d.profit)}</td>
                      <td className="py-2 pr-4 text-right tabular-nums">{money(d.exp)}</td>
                      <td
                        className={`py-2 pr-0 text-right tabular-nums font-semibold ${d.profit + d.ham - d.exp < 0 ? "text-destructive" : ""}`}
                      >
                        {money(d.profit + d.ham - d.exp)}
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
