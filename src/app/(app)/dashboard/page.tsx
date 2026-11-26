import Link from "next/link";
import {
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  Banknote,
  Boxes,
  CreditCard,
  HandCoins,
  Package,
  Receipt,
  ShoppingBasket,
  Store,
  TrendingUp,
  Wallet,
} from "lucide-react";
import { sql } from "drizzle-orm";
import { requireSession } from "@/lib/auth-helpers";
import {
  cashBalanceBefore,
  getAllPaymentsOnDate,
  getBillsByDate,
  getCustomerBalances,
  getLatestBills,
  getLotsWithStock,
  getSalesSeries,
  lotStockAt,
} from "@/lib/queries";
import { getCjTotals } from "@/lib/queries-cj";
import { getOldDuesSummary } from "@/lib/queries-recv";
import { db, schema } from "@/db";
import { atLoc, getCurrentLoc, locLabel } from "@/lib/loc";
import { fmtDate, money, moneyRounded, pad2, today } from "@/lib/format";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { SalesChart } from "@/components/sales-chart";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const session = await requireSession();
  const role = session.user.role;
  const isPrivileged = role === "owner" || role === "editor";
  const isOwner = role === "owner";
  const date = today();
  const loc = await getCurrentLoc();
  const storeName = locLabel(loc);
  // Use a sentinel that's clearly past any real business date to get the all-time position.
  const futureAnchor = "9999-12-31";

  const [
    bills,
    paysToday,
    lots,
    balances,
    cashBal,
    upiBal,
    latestAll,
    series,
    cj,
    dues,
    pattiUnpaidRow,
  ] = await Promise.all([
    getBillsByDate(date, isOwner, loc),
    getAllPaymentsOnDate(date, loc),
    getLotsWithStock(),
    getCustomerBalances(loc),
    // Cash / bank balances are owner & editor only — not worked out for staff.
    isPrivileged ? cashBalanceBefore("Cash", futureAnchor, loc) : Promise.resolve(0),
    isPrivileged ? cashBalanceBefore("UPI", futureAnchor, loc) : Promise.resolve(0),
    getLatestBills(8, isOwner, loc),
    getSalesSeries(14, loc),
    getCjTotals(loc),
    getOldDuesSummary(loc),
    isPrivileged
      ? db
          .select({ s: sql<string>`coalesce(sum(${schema.pattiBills.net}), 0)` })
          .from(schema.pattiBills)
          .where(
            sql`(${schema.pattiBills.paidMode} IS NULL OR ${schema.pattiBills.paidMode} = '') AND ${atLoc(schema.pattiBills.loc, loc)}`,
          )
          .then((r) => r[0])
      : Promise.resolve(undefined),
  ]);
  // Everything on this page is the current store's only.
  const latest = latestAll;
  const billsHere = bills;

  const sumPay = (m: "Cash" | "UPI" | "CJ") =>
    paysToday.filter((p) => p.mode === m).reduce((s, p) => s + Number(p.amount), 0);
  const todayStats = {
    bills: bills.length,
    bags: bills.reduce((s, b) => s + b.bags, 0),
    sales: bills.reduce((s, b) => s + b.total, 0),
    cashIn: sumPay("Cash"),
    upiIn: sumPay("UPI"),
    cjIn: sumPay("CJ"),
    creditGiven: bills.reduce((s, b) => s + b.balance, 0),
    profit: isOwner ? bills.reduce((s, b) => s + (b.profit ?? 0), 0) : 0,
  };

  const pattiUnpaid = Number(pattiUnpaidRow?.s ?? 0);
  const salesToday = billsHere.reduce((s, b) => s + b.total, 0);
  const salesYesterday = series[series.length - 2]?.total ?? 0;
  const salesDelta =
    salesYesterday > 0
      ? ((salesToday - salesYesterday) / salesYesterday) * 100
      : salesToday > 0
        ? 100
        : 0;

  // What customers owe: each customer's full balance (bills + old dues), only
  // where it's above zero. A customer who paid in advance has a negative
  // balance; that's money we hold for them and must not cut what others owe.
  const owing = balances.filter((c) => c.totalBalance > 0.5);
  const pendingCredit = owing.reduce((s, c) => s + c.totalBalance, 0);
  const dueCount = owing.length;
  const advanceHeld = balances
    .filter((c) => c.totalBalance < -0.5)
    .reduce((s, c) => s - c.totalBalance, 0);
  // This store's stock only. Lots never stocked here aren't "out of stock" here.
  const lotsHere = lots
    .map((l) => ({ id: l.id, name: l.name, ...lotStockAt(l, loc) }))
    .filter((l) => l.known);
  const totalBagsLeft = lotsHere.reduce((s, l) => s + l.left, 0);
  const lowStockLots = lotsHere.filter((l) => l.left > 0 && l.left <= 5).length;
  const outOfStock = lotsHere.filter((l) => l.left <= 0).length;
  const salesLast14 = series.reduce((s, d) => s + d.total, 0);

  return (
    <div className="space-y-8">
      <section className="flex items-start justify-between gap-4 flex-wrap">
        <div>
          <h2 className="text-2xl font-bold tracking-tight">
            Hello{session.user.name ? `, ${session.user.name.split(" ")[0]}` : ""}
          </h2>
          <p className="text-sm text-muted-foreground mt-1">
            {new Date().toLocaleDateString("en-IN", {
              weekday: "long",
              day: "numeric",
              month: "long",
              year: "numeric",
            })}
            <span className="mx-2">·</span>
            Viewing <b>{storeName}</b>
          </p>
        </div>
        <div className="flex gap-2">
          <Link href="/bills/new">
            <Button className="shadow-sm">
              <Receipt className="mr-2 h-4 w-4" />
              New bill
            </Button>
          </Link>
          <Link href="/lots">
            <Button variant="outline">
              <Boxes className="mr-2 h-4 w-4" />
              Add lot
            </Button>
          </Link>
        </div>
      </section>

      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KPICard
          title={`Sales today · ${storeName}`}
          value={moneyRounded(salesToday)}
          sub={`${billsHere.length} bill${billsHere.length === 1 ? "" : "s"}`}
          icon={Receipt}
          delta={salesDelta}
          href="/day"
        />
        {isPrivileged && (
          <>
            <KPICard
              title="Cash in hand"
              value={moneyRounded(cashBal)}
              sub="Book balance"
              icon={Banknote}
              href="/ledger"
            />
            <KPICard
              title="Bank / UPI"
              value={moneyRounded(upiBal)}
              sub="Book balance"
              icon={Wallet}
              href="/ledger"
            />
          </>
        )}
        <KPICard
          title="Owed by customers"
          value={moneyRounded(pendingCredit)}
          sub={`${dueCount} customer${dueCount === 1 ? "" : "s"} owe${dueCount === 1 ? "s" : ""}${advanceHeld > 0.5 ? ` · ${money(advanceHeld)} paid in advance` : ""}`}
          icon={CreditCard}
          tone={pendingCredit > 0.5 ? "warn" : undefined}
          href="/balances"
        />
      </section>

      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KPICard
          title="With CJ (to collect)"
          value={moneyRounded(cj.outstanding)}
          sub={`Received today: ${money(cj.receivedToday)}`}
          icon={HandCoins}
          tone={cj.outstanding > 0.5 ? "warn" : undefined}
          href="/cj"
        />
        <KPICard
          title={`Stock · ${storeName}`}
          value={`${totalBagsLeft} bags`}
          sub={`${lotsHere.length} lot${lotsHere.length === 1 ? "" : "s"}`}
          icon={Store}
          href="/stock"
        />
        <KPICard
          title="Old dues (to collect)"
          value={moneyRounded(dues.toCollect)}
          sub={`${dues.owingCustomers} customer${dues.owingCustomers === 1 ? "" : "s"}`}
          icon={CreditCard}
          tone={dues.toCollect > 0.5 ? "warn" : undefined}
          href="/recv"
        />
        {isPrivileged && (
          <KPICard
            title="Purchases not yet paid"
            value={moneyRounded(pattiUnpaid)}
            sub="Purchases pending payment"
            icon={ShoppingBasket}
            tone={pattiUnpaid > 0.5 ? "warn" : undefined}
            href="/patti"
          />
        )}
      </section>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2">
            <Store className="h-4 w-4 text-primary" />
            Today · {storeName}
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-muted-foreground border-b">
                  <th className="py-2 pr-4 text-right">Bills</th>
                  <th className="py-2 pr-4 text-right">Bags</th>
                  <th className="py-2 pr-4 text-right">Sales</th>
                  <th className="py-2 pr-4 text-right">Cash in</th>
                  <th className="py-2 pr-4 text-right">UPI in</th>
                  <th className="py-2 pr-4 text-right">CJ in</th>
                  <th className="py-2 pr-4 text-right">Credit given</th>
                  {isOwner && <th className="py-2 pr-4 text-right">Profit</th>}
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td className="py-2 pr-4 text-right">{todayStats.bills}</td>
                  <td className="py-2 pr-4 text-right">{todayStats.bags}</td>
                  <td className="py-2 pr-4 text-right">{money(todayStats.sales)}</td>
                  <td className="py-2 pr-4 text-right">{money(todayStats.cashIn)}</td>
                  <td className="py-2 pr-4 text-right">{money(todayStats.upiIn)}</td>
                  <td className="py-2 pr-4 text-right">{money(todayStats.cjIn)}</td>
                  <td className="py-2 pr-4 text-right">{money(todayStats.creditGiven)}</td>
                  {isOwner && (
                    <td className="py-2 pr-4 text-right">{money(todayStats.profit)}</td>
                  )}
                </tr>
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      <section className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2 overflow-hidden">
          <CardHeader className="flex-row items-start justify-between gap-2 pb-4">
            <div>
              <CardTitle className="flex items-center gap-2">
                <TrendingUp className="h-4 w-4 text-primary" />
                Sales — last 14 days · {storeName}
              </CardTitle>
              <p className="text-xs text-muted-foreground mt-1">
                Total: {money(salesLast14)}
              </p>
            </div>
            <Badge variant="secondary" className="shrink-0">
              {series.filter((s) => s.total > 0).length} active days
            </Badge>
          </CardHeader>
          <CardContent className="pb-6">
            <SalesChart data={series} />
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex-row items-center justify-between pb-3">
            <CardTitle className="flex items-center gap-2">
              <Boxes className="h-4 w-4 text-primary" />
              Stock snapshot · {storeName}
            </CardTitle>
            <Link
              href="/stock"
              className="text-xs text-muted-foreground hover:text-foreground"
            >
              All stock →
            </Link>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-3 gap-2 text-center">
              <StockStat label="Lots" value={lotsHere.length} />
              <StockStat label="Bags left" value={totalBagsLeft} />
              <StockStat
                label="Low / out"
                value={lowStockLots + outOfStock}
                tone={outOfStock > 0 || lowStockLots > 0 ? "warn" : undefined}
              />
            </div>
            <div className="divide-y">
              {lotsHere.length === 0 ? (
                <EmptyState
                  title="No stock here yet"
                  description="Add a lot, or transfer bags from the other store."
                  cta={
                    <Link href="/lots">
                      <Button size="sm">Add lot</Button>
                    </Link>
                  }
                />
              ) : (
                lotsHere.slice(0, 5).map((l) => (
                  <div
                    key={l.id}
                    className="py-2.5 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0 flex items-center gap-2">
                      <span
                        className={`h-2 w-2 rounded-full shrink-0 ${
                          l.left <= 0
                            ? "bg-destructive"
                            : l.left <= 5
                              ? "bg-warning"
                              : "bg-success"
                        }`}
                      />
                      <span className="text-sm truncate">{l.name}</span>
                    </div>
                    <span
                      className={`text-sm font-mono font-semibold tabular-nums ${
                        l.left <= 0
                          ? "text-destructive"
                          : l.left <= 5
                            ? "text-warning"
                            : ""
                      }`}
                    >
                      {l.left}
                    </span>
                  </div>
                ))
              )}
            </div>
          </CardContent>
        </Card>
      </section>

      <Card>
        <CardHeader className="flex-row items-center justify-between pb-3">
          <CardTitle className="flex items-center gap-2">
            <Receipt className="h-4 w-4 text-primary" />
            Latest bills · {storeName}
          </CardTitle>
          <Link
            href="/day"
            className="text-xs text-muted-foreground hover:text-foreground"
          >
            View today →
          </Link>
        </CardHeader>
        <CardContent>
          {latest.length === 0 ? (
            <EmptyState
              title="No bills yet"
              description="Your first bill will show up here."
              cta={
                <Link href="/bills/new">
                  <Button size="sm">
                    Create bill <ArrowRight className="ml-1 h-3 w-3" />
                  </Button>
                </Link>
              }
            />
          ) : (
            <div className="divide-y">
              {latest.map((b) => (
                <div
                  key={b.id}
                  className="py-3 flex items-center justify-between gap-4"
                >
                  <div className="min-w-0 flex items-center gap-3">
                    <div className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-primary/10 text-primary">
                      <span className="font-mono text-xs font-semibold">
                        #{pad2(b.no)}
                      </span>
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-medium truncate">{b.customer}</span>
                        <PaymentBadge balance={b.balance} total={b.total} />
                      </div>
                      <div className="text-xs text-muted-foreground mt-0.5 truncate">
                        {fmtDate(b.date)} · {b.lotSummary} · {b.bags} bags · {b.kg} kg
                      </div>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="font-semibold tabular-nums">{money(b.total)}</div>
                    {isOwner && b.profit !== null && (
                      <div
                        className={`text-xs tabular-nums ${b.profit < 0 ? "text-destructive" : "text-muted-foreground"}`}
                      >
                        {money(b.profit)} profit
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {outOfStock + lowStockLots > 0 && (
        <Card className="border-warning/50 bg-warning/5">
          <CardContent className="p-4 flex items-start gap-3">
            <div className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-warning/15 text-warning">
              <Package className="h-5 w-5" />
            </div>
            <div className="flex-1 min-w-0">
              <div className="text-sm font-semibold">Low stock warning</div>
              <div className="text-xs text-muted-foreground mt-0.5">
                {outOfStock > 0 && `${outOfStock} lot${outOfStock === 1 ? "" : "s"} out of stock. `}
                {lowStockLots > 0 && `${lowStockLots} lot${lowStockLots === 1 ? "" : "s"} with ≤5 bags left.`}
              </div>
            </div>
            <Link href="/stock">
              <Button variant="outline" size="sm">
                Review stock
              </Button>
            </Link>
          </CardContent>
        </Card>
      )}
    </div>
  );
}

type KPIProps = {
  title: string;
  value: string;
  sub?: string;
  icon: React.ComponentType<{ className?: string }>;
  href?: string;
  tone?: "warn";
  delta?: number;
};

function KPICard({ title, value, sub, icon: Icon, href, tone, delta }: KPIProps) {
  const content = (
    <Card
      className={`h-full transition-all hover:shadow-md hover:-translate-y-0.5 ${href ? "cursor-pointer" : ""}`}
    >
      <CardContent className="p-5">
        {/* Title and icon share the top row so the figure below gets the
            card's full width — large lakh / crore amounts never run into the icon. */}
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0 text-xs uppercase tracking-wider text-muted-foreground font-medium leading-snug">
            {title}
          </div>
          <div
            className={`shrink-0 grid h-8 w-8 place-items-center rounded-lg ${
              tone === "warn"
                ? "bg-destructive/10 text-destructive"
                : "bg-primary/10 text-primary"
            }`}
          >
            <Icon className="h-4 w-4" />
          </div>
        </div>
        <div
          className={`mt-2 text-2xl font-bold tabular-nums tracking-tight whitespace-nowrap ${tone === "warn" ? "text-destructive" : ""}`}
        >
          {value}
        </div>
        <div className="mt-1 flex items-center gap-2 text-xs text-muted-foreground">
          {sub && <span>{sub}</span>}
          {delta !== undefined && delta !== 0 && (
            <span
              className={`inline-flex items-center gap-0.5 font-medium ${
                delta > 0 ? "text-success" : "text-destructive"
              }`}
            >
              {delta > 0 ? (
                <ArrowUpRight className="h-3 w-3" />
              ) : (
                <ArrowDownRight className="h-3 w-3" />
              )}
              {Math.abs(delta).toFixed(0)}%
            </span>
          )}
        </div>
      </CardContent>
    </Card>
  );
  return href ? (
    <Link href={href} aria-label={title}>
      {content}
    </Link>
  ) : (
    content
  );
}

function StockStat({
  label,
  value,
  tone,
}: {
  label: string;
  value: number;
  tone?: "warn";
}) {
  return (
    <div className="rounded-md bg-muted/60 p-2">
      <div className="text-[10px] uppercase tracking-wider text-muted-foreground">
        {label}
      </div>
      <div
        className={`text-lg font-bold tabular-nums ${tone === "warn" ? "text-destructive" : ""}`}
      >
        {value}
      </div>
    </div>
  );
}

function PaymentBadge({ balance, total }: { balance: number; total: number }) {
  if (balance <= 0.5) {
    return (
      <Badge variant="secondary" className="text-[10px] bg-success/15 text-success border-0">
        Paid
      </Badge>
    );
  }
  if (balance >= total - 0.5) {
    return (
      <Badge variant="destructive" className="text-[10px]">
        Credit
      </Badge>
    );
  }
  return (
    <Badge
      variant="outline"
      className="text-[10px] border-warning/40 text-warning bg-warning/10"
    >
      Partial
    </Badge>
  );
}

function EmptyState({
  title,
  description,
  cta,
}: {
  title: string;
  description: string;
  cta?: React.ReactNode;
}) {
  return (
    <div className="py-8 text-center">
      <div className="text-sm font-medium">{title}</div>
      <div className="text-xs text-muted-foreground mt-1 mb-4">{description}</div>
      {cta}
    </div>
  );
}
