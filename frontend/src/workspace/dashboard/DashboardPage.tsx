import { useState } from "react";
import { Link } from "react-router-dom";
import { Alert, Button, Paper, Typography } from "@mui/material";
import AssessmentOutlined from "@mui/icons-material/AssessmentOutlined";
import DownloadOutlined from "@mui/icons-material/DownloadOutlined";
import PointOfSaleOutlined from "@mui/icons-material/PointOfSaleOutlined";
import Inventory2Outlined from "@mui/icons-material/Inventory2Outlined";
import AddShoppingCartOutlined from "@mui/icons-material/AddShoppingCartOutlined";
import SwapHorizOutlined from "@mui/icons-material/SwapHorizOutlined";
import ReceiptLongOutlined from "@mui/icons-material/ReceiptLongOutlined";
import CategoryOutlined from "@mui/icons-material/CategoryOutlined";
import WarningAmberOutlined from "@mui/icons-material/WarningAmberOutlined";
import CheckCircleOutlined from "@mui/icons-material/CheckCircleOutlined";
import DeliveryDiningOutlined from "@mui/icons-material/DeliveryDiningOutlined";
import ShoppingBagOutlined from "@mui/icons-material/ShoppingBagOutlined";
import AccountBalanceWalletOutlined from "@mui/icons-material/AccountBalanceWalletOutlined";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { api, money, quantity } from "../../lib/api";
import { useApp } from "../../lib/context";
import type { Dashboard } from "../../lib/types";
import { Loading } from "../../App";
import { CountUp } from "../../components/CountUp";
import { WelcomeBanner } from "./WelcomeBanner";
import { canOpen } from "../navigation";
import { SalesChart } from "./SalesChart";
import { PeriodCalendar } from "../../components/PeriodCalendar";
import { indiaDay } from "../../lib/salary";
import { dayCount, periodName, rangeOf, showRange, type Period } from "../../lib/period";

const actions = [
  { page: "pos", label: "New bill", icon: <PointOfSaleOutlined /> },
  { page: "orders", label: "Online orders", icon: <ShoppingBagOutlined /> },
  { page: "deliveries", label: "Deliveries", icon: <DeliveryDiningOutlined /> },
  { page: "inventory", label: "Update stock", icon: <Inventory2Outlined /> },
  { page: "purchases", label: "Record purchase", icon: <AddShoppingCartOutlined /> },
  { page: "expenses", label: "Expenses", icon: <AccountBalanceWalletOutlined /> },
  { page: "transfers", label: "Move stock", icon: <SwapHorizOutlined /> },
  { page: "products", label: "Manage products", icon: <CategoryOutlined /> },
  { page: "sales", label: "Find a receipt", icon: <ReceiptLongOutlined /> },
];

function Ranking({ rows, empty }: { rows: { key: string | number; name: string; note?: string; value: number }[]; empty: string }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  if (!rows.length) return <p className="panel-empty">{empty}</p>;
  return (
    <ol className="ranking">
      {rows.map((r) => (
        <li key={r.key}>
          <div><span><strong>{r.name}</strong>{r.note && <small>{r.note}</small>}</span><b>{money(r.value)}</b></div>
          <i style={{ width: `${Math.max(0, r.value / max) * 100}%` }} />
        </li>
      ))}
    </ol>
  );
}

export function DashboardPage({ branch }: { branch: number }) {
  const { user } = useApp();
  const [period, setPeriod] = useState<Period>({ preset: "last7" });
  const today = indiaDay(), range = rangeOf(period, today);
  // The side menu reads the 7-day answer too, so that one keeps its own key.
  const days = "preset" in period ? { last7: 7, last30: 30 }[period.preset as string] : undefined;
  const all = branch === 0;
  const query = useQuery({
    queryKey: ["dashboard", branch, days ?? `${range.start}/${range.end}`],
    queryFn: () => api<Dashboard>(`/dashboard?${days ? `days=${days}` : `start=${range.start}&end=${range.end}`}` + (all ? "" : `&branch_id=${branch}`)),
    refetchInterval: 15000,
    placeholderData: keepPreviousData,
  });
  const d = query.data;
  // While new dates load, the old figures stay on screen, so describe the dates they really cover.
  const covered = d?.trend.length ? { start: d.trend[0].day, end: d.trend[d.trend.length - 1].day } : range;
  const name = query.isPlaceholderData ? showRange(covered) : periodName(period, today);
  const shown = dayCount(covered), dates = showRange(covered);
  const links = actions.filter((x) => canOpen(user, x.page));
  const stockLink = canOpen(user, "inventory");
  return (
    <>
      <WelcomeBanner name={user?.name || ""} text={all ? "Here is how all branches are doing." : "Here is how this branch is doing."} news={[
        ...(d?.pending_orders && canOpen(user, "orders") ? [{ to: "/workspace/orders", text: `${d.pending_orders} online ${d.pending_orders === 1 ? "order" : "orders"} in progress` }] : []),
        ...(d?.low_stock && stockLink ? [{ to: "/workspace/inventory?low=1", text: `${d.low_stock} ${d.low_stock === 1 ? "item" : "items"} to restock` }] : []),
      ]} />
      <div className="dashboard-bar">
        <h2>Business overview</h2>
          <div className="dashboard-filters">
            <PeriodCalendar value={period} today={today} onChange={setPeriod} />
            {canOpen(user, "reports") && <Button variant="outlined" component={Link} to="/workspace/reports" startIcon={<AssessmentOutlined />}>Full report</Button>}
            <Button variant="outlined" href={"/api/v1/reports/sales.csv" + (all ? "" : `?branch_id=${branch}`)} startIcon={<DownloadOutlined />}>Download all sales</Button>
          </div>
      </div>
      {query.isError && <Alert severity="error" sx={{ mb: 2 }} action={<Button color="inherit" onClick={() => void query.refetch()}>Retry</Button>}>{query.error.message}</Alert>}
      {!d ? (
        !query.isError && <Loading />
      ) : (
        <div className="dashboard" aria-busy={query.isPlaceholderData} style={{ opacity: query.isPlaceholderData ? 0.55 : 1 }}>
          <div className="metric-grid">
            <Paper className="metric metric-0" variant="outlined">
              <span>Today's sales</span>
              <strong><CountUp value={Number(d.today_sales)} show={money} /></strong>
              <small>{d.today_bills} in-store {d.today_bills === 1 ? "bill" : "bills"} · {money(d.yesterday_sales)} all day yesterday</small>
            </Paper>
            <Paper className="metric" variant="outlined">
              <span>{name}</span>
              <strong><CountUp value={Number(d.period_sales)} show={money} /></strong>
              <small>{money(d.previous_sales)} {shown === 1 ? "the day before" : `in the ${shown} days before`}</small>
            </Paper>
            <Paper className="metric" variant="outlined">
              <span>Expenses, {name.toLowerCase()}</span>
              <strong><CountUp value={Number(d.period_expenses)} show={money} /></strong>
              {canOpen(user, "expenses") ? <Link className="metric-link" to="/workspace/expenses">{Number(d.period_expenses) ? "See where it went" : "Add an expense"}</Link> : <small>{dates}</small>}
            </Paper>
            <Paper className="metric" variant="outlined">
              <span>Online orders in progress</span>
              <strong><CountUp value={d.pending_orders} /></strong>
              {canOpen(user, "orders") ? <Link className="metric-link" to="/workspace/orders">Open online orders</Link> : <small>{d.orders_count} online {d.orders_count === 1 ? "order" : "orders"} so far</small>}
            </Paper>
            <Paper className="metric" variant="outlined">
              <span>Items to restock</span>
              <strong><CountUp value={d.low_stock} /></strong>
              {stockLink && d.low_stock > 0 ? <Link className="metric-link" to="/workspace/inventory?low=1">See what is running low</Link> : <small>{d.low_stock ? "At or below their restock level" : "Everything is above its restock level"}</small>}
            </Paper>
          </div>
          {links.length > 0 && (
            <nav className="quick-actions" aria-label="Quick actions">
              {links.map((x) => <Link key={x.page} to={"/workspace/" + x.page}>{x.icon}<span>{x.label}</span></Link>)}
            </nav>
          )}
          <div className="dashboard-grid">
            <SalesChart trend={d.trend} />
            <Paper variant="outlined" className="panel">
              <div className="panel-head">
                <div><Typography variant="h6" component="h2">Running low</Typography><p>Available stock against the restock level</p></div>
                {stockLink && d.low_stock > d.low_items.length && <Button size="small" component={Link} to="/workspace/inventory?low=1">See all {d.low_stock}</Button>}
              </div>
              {d.low_items.length ? (
                <ul className="low-list">
                  {d.low_items.map((x, i) => {
                    const out = Number(x.available) <= 0;
                    return (
                      <li key={i}>
                        <span><strong>{x.name}</strong><small>{x.label}{all && ` · ${x.branch}`}</small></span>
                        <span className={"stock-flag" + (out ? " out" : "")}><WarningAmberOutlined />{out ? "Out of stock" : `${quantity(x.available)} of ${quantity(x.reorder)} ${x.unit}`}</span>
                      </li>
                    );
                  })}
                </ul>
              ) : <p className="panel-empty good"><CheckCircleOutlined />Nothing needs restocking right now.</p>}
            </Paper>
            <Paper variant="outlined" className="panel">
              <div className="panel-head"><div><Typography variant="h6" component="h2">Best sellers</Typography><p>By sales value after returns, {dates}</p></div></div>
              <Ranking empty="No sales in this period." rows={d.top_products.map((x, i) => ({ key: i, name: x.name, note: `${x.label} · ${quantity(x.quantity)} ${x.unit} sold`, value: Number(x.total) }))} />
            </Paper>
            <Paper variant="outlined" className="panel">
              {all ? <>
                <div className="panel-head"><div><Typography variant="h6" component="h2">Sales by branch</Typography><p>{dates}</p></div></div>
                <Ranking empty="No branches yet." rows={d.branch_sales.map((x) => ({ key: x.id, name: x.name, value: Number(x.total) }))} />
              </> : <div className="panel-head"><div><Typography variant="h6" component="h2">Since the beginning</Typography></div></div>}
              <dl className={"lifetime" + (all ? " divided" : "")}>
                {all && <dt className="lifetime-title">Since the beginning</dt>}
                <div><dt>In-store ({d.sales_count} {d.sales_count === 1 ? "bill" : "bills"})</dt><dd>{money(d.pos_sales)}</dd></div>
                <div><dt>Online, completed</dt><dd>{money(d.online_sales)}</dd></div>
                <div className="sum"><dt>Total after refunds</dt><dd>{money(d.net_sales)}</dd></div>
              </dl>
            </Paper>
          </div>
        </div>
      )}
    </>
  );
}
