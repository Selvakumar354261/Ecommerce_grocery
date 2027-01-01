import { useEffect, useState, type ReactNode } from "react";
import {
  Alert, Box, Button, Chip, CircularProgress, Dialog, DialogActions,
  DialogContent, DialogTitle, Divider, IconButton, MenuItem, Paper, Stack, Table,
  TableBody, TableCell, TableContainer, TableHead, TableRow, TextField, Typography,
} from "@mui/material";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, date, money, post, quantity } from "../../lib/api";
import { useApp } from "../../lib/context";
import type { Order } from "../../lib/types";
import OrderPaymentPanel from "../../components/OrderPayment";
import { OrderVehicle } from "../orders/VehicleDialog";
import UndeliveredActions from "../orders/UndeliveredActions";
import { PageControls, useLocalPage } from "../../components/pagination";
import Add from "@mui/icons-material/Add";
import CheckCircleOutlined from "@mui/icons-material/CheckCircleOutlined";
import DeliveryDiningOutlined from "@mui/icons-material/DeliveryDiningOutlined";
import Inventory2Outlined from "@mui/icons-material/Inventory2Outlined";
import PersonSearchOutlined from "@mui/icons-material/PersonSearchOutlined";
import PlaceOutlined from "@mui/icons-material/PlaceOutlined";
import RefreshOutlined from "@mui/icons-material/RefreshOutlined";
import ScheduleOutlined from "@mui/icons-material/ScheduleOutlined";
import WarningAmberOutlined from "@mui/icons-material/WarningAmberOutlined";
import { Stretch } from "../../festive/Festive";
import { Scooter, Truck } from "../../festive/pictures";
import { ago } from "../../lib/orderFlow";
import { CountUp } from "../../components/CountUp";
import { DriverDialog } from "./DriverDialog";
import { OrderHistory, OrderSteps, TripButtons } from "../orders/OrderSteps";
import "./deliveries.css";

const street = { hills: ["#2f8f4e", "#2b2a2e"], street: ["palm", "banana"] };
const tiles = [
  { state: "awaiting_ready", name: "Being packed", icon: <Inventory2Outlined /> },
  { state: "unassigned", name: "Need a person", icon: <PersonSearchOutlined /> },
  { state: "assigned", name: "Ready to leave", icon: <ScheduleOutlined /> },
  { state: "in_transit", name: "On the way", icon: <DeliveryDiningOutlined /> },
  { state: "unsuccessful", name: "Need attention", icon: <WarningAmberOutlined /> },
  { state: "completed", name: "Delivered", icon: <CheckCircleOutlined /> },
];
const stateName = (state: string, label: string) => tiles.find((t) => t.state === state)?.name || label;

type DeliveryRow = {
  id: number; number: string; branch_id: number; branch_name: string;
  customer_name: string; customer_phone: string; address: string;
  driver_id: number | null; driver_name: string | null; status: string;
  delivery_state: string; delivery_state_label: string; payment_status: string;
  total: string; created_at: string; assigned_at: string | null;
  started_at: string | null; completed_at: string | null; trip_minutes: number | null;
  failed_attempts: number; last_issue: string; can_assign: boolean;
  destination_latitude: string | null; destination_longitude: string | null;
};
type Driver = {
  id: number; name: string; branch_id: number; branch_name: string; active: boolean;
  total_assigned: number; assigned: number; in_transit: number; current_workload: number; completed: number;
  unsuccessful: number; failed_attempts: number; cancelled: number; rejected: number;
  expired: number; average_trip_minutes: number | null;
};
type Report = {
  summary: Record<string, number>;
  statuses: { value: string; label: string; count: number }[];
  drivers: Driver[]; orders: DeliveryRow[]; total: number; page: number;
  pages: number; page_size: number; period_basis: string;
};
type Detail = Order & DeliveryRow & {
  history: { id: number; status: string; note: string; created_at: string; actor_name: string; actor_role: string }[];
  available_drivers: { id: number; name: string; current_workload: number }[];
};
type Column<T> = { label: string; value: (row: T) => ReactNode };
function DeliveryTable<T>({ rows, columns, paginate=true }: { rows: T[]; columns: Column<T>[];paginate?:boolean }) {
  const local=useLocalPage(rows);
  const displayed=paginate?local.rows:rows;
  return <><TableContainer component={Paper} variant="outlined"><Table size="small" sx={{ minWidth: 700 }}>
    <TableHead><TableRow>{columns.map(column => <TableCell key={column.label} sx={{ whiteSpace: "nowrap" }}>{column.label}</TableCell>)}</TableRow></TableHead>
    <TableBody>{displayed.map((row, index) => <TableRow key={index} hover>{columns.map(column => <TableCell key={column.label}>{column.value(row)}</TableCell>)}</TableRow>)}
      {!rows.length && <TableRow><TableCell colSpan={columns.length} sx={{ py: 4, textAlign: "center" }}>No matching records.</TableCell></TableRow>}
    </TableBody>
  </Table></TableContainer>{paginate&&<PageControls pager={local.pager}/>}</>;
}
const statusColors: Record<string, "success" | "error" | "warning" | "primary" | "default"> = {
  completed: "success", unsuccessful: "error", rejected: "error", expired: "warning",
  unassigned: "warning", assigned: "primary", in_transit: "primary", cancelled: "default",
};
function DeliveryStatus({ value, label }: { value: string; label?: string }) {
  return <Chip size="small" variant="outlined" color={statusColors[value] || "default"} label={label || value.replaceAll("_", " ")} />;
}
const when = (value: string | null) => value ? date(value) : "Not recorded";

export default function DeliveryManagement({ branch }: { branch: number }) {
  const { notify, user } = useApp(), qc = useQueryClient(), admin = user?.role === "admin";
  const [adding, setAdding] = useState(false);
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [driver, setDriver] = useState("");
  const [status, setStatus] = useState("all");
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize,setPageSize]=useState(25);
  const [selected, setSelected] = useState<number | null>(null);
  const [assignment, setAssignment] = useState("");
  const [saving, setSaving] = useState(false);
  const [assignmentError, setAssignmentError] = useState("");
  useEffect(() => { setDriver(""); setPage(1); setSelected(null); }, [branch]);
  const params = new URLSearchParams({ status, page: String(page),page_size:String(pageSize) });
  if (branch) params.set("branch_id", String(branch));
  if (driver) params.set("driver_id", driver);
  if (fromDate) params.set("from_date", fromDate);
  if (toDate) params.set("to_date", toDate);
  if (search) params.set("search", search);
  const report = useQuery({
    queryKey: ["delivery-operations", branch, driver, status, fromDate, toDate, search, page,pageSize],
    queryFn: () => api<Report>(`/delivery/operations?${params}`), refetchInterval: 15000, placeholderData: keepPreviousData,
  });
  const detail = useQuery({
    queryKey: ["delivery-operation-detail", selected], enabled: selected !== null,
    queryFn: () => api<Detail>(`/delivery/operations/${selected}`), refetchInterval: 15000,
  });
  useEffect(() => {
    const assigned = detail.data?.available_drivers.find(person => person.id === detail.data?.driver_id);
    setAssignment(assigned ? String(assigned.id) : "");
    setAssignmentError("");
  }, [selected, detail.data?.driver_id]);
  const data = report.data, order = detail.data;
  function chooseStatus(value: string) { setStatus(value); setPage(1); }
  async function assignTask() {
    if (!order || !assignment || saving) return;
    setSaving(true); setAssignmentError("");
    try {
      await post(`/orders/${order.id}/assign-delivery`, { delivery_user_id: Number(assignment) });
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["delivery-operations"] }),
        qc.invalidateQueries({ queryKey: ["delivery-operation-detail"] }),
        qc.invalidateQueries({ queryKey: ["orders"] }),
      ]);
      notify("Delivery person chosen. The order also appears in their app.");
    } catch (error) { setAssignmentError((error as Error).message); }
    finally { setSaving(false); }
  }
  return <>
    <header className="trip-hero fx-box">
      <div className="trip-hero-text">
        <h1>Deliveries</h1>
        <strong>{!data ? "Loading…" : data.summary.in_transit ? <><CountUp value={data.summary.in_transit} /> on the way now</> : data.summary.unassigned + data.summary.assigned ? <><CountUp value={data.summary.unassigned + data.summary.assigned} /> ready to go out</> : "No one is on the road"}</strong>
        <div>{admin && <Button variant="contained" startIcon={<Add />} onClick={() => setAdding(true)}>Add delivery person</Button>}<IconButton aria-label="Refresh" disabled={report.isFetching} onClick={() => void report.refetch()}><RefreshOutlined /></IconButton></div>
      </div>
      <div className="fx-street" aria-hidden="true">
        <div className="fx-road">{[0, 1, 2].map((i) => <Stretch key={i} scene={street} pictures />)}</div>
        <svg className="fx-vehicle one" viewBox="-110 -110 260 114"><Truck /></svg>
        <svg className="fx-vehicle two" viewBox="-116 -136 172 140"><Scooter /></svg>
      </div>
    </header>
    {report.isError && <Alert severity="error" sx={{ mb: 2 }}>{report.error.message}</Alert>}
    {report.isPending && <Box sx={{ py: 4, textAlign: "center" }}><CircularProgress /></Box>}
    {data && <>
      <div className="trip-tiles" role="group" aria-label="Deliveries by step">
        {tiles.map((t) => <button type="button" key={t.state} className={t.state} aria-pressed={status === t.state} onClick={() => chooseStatus(status === t.state ? "all" : t.state)}><span>{t.icon}</span><strong><CountUp value={data.summary[t.state] || 0} /></strong><small>{t.name}</small></button>)}
      </div>

      {data.drivers.length ? <section className="trip-team" aria-label="Delivery people">
        <h2>Delivery people</h2>
        <ul>{data.drivers.map((person) => {
          const trouble = [[person.unsuccessful, "need attention"], [person.failed_attempts, "failed attempts"], [person.cancelled, "cancelled"], [person.rejected, "rejected"], [person.expired, "expired"]].filter(([n]) => n).map(([n, text]) => `${n} ${text}`).join(" · ");
          return <li key={person.id} className={(person.in_transit ? "riding" : "") + (person.active ? "" : " off") + (driver === String(person.id) ? " chosen" : "")}>
            <button type="button" aria-pressed={driver === String(person.id)} onClick={() => { setDriver(driver === String(person.id) ? "" : String(person.id)); chooseStatus("all"); }}>
              <span className="trip-face" aria-hidden="true">{person.name.trim().charAt(0)}</span>
              <span><strong>{person.name}</strong><small>{!branch && `${person.branch_name} · `}{!person.active ? "Account off" : person.in_transit ? "On the road" : person.current_workload ? `${person.current_workload} to deliver` : "Free now"}</small></span>
            </button>
            <dl><div><dt>To deliver</dt><dd>{person.current_workload}</dd></div><div><dt>Delivered</dt><dd>{person.completed} of {person.total_assigned}</dd></div><div><dt>Average trip</dt><dd>{person.average_trip_minutes === null ? "–" : `${person.average_trip_minutes} min`}</dd></div></dl>
            {trouble && <p>{trouble}</p>}
          </li>;
        })}</ul>
      </section> : <section className="trip-start">
        <h2>Start delivering in three steps</h2>
        <ol><li><b>1</b><div><strong>Add a delivery person</strong><p>{admin ? "Give a name, a branch and a password." : "Ask an administrator to add one for your branch."}</p>{admin && <Button variant="contained" startIcon={<Add />} onClick={() => setAdding(true)}>Add delivery person</Button>}</div></li>
          <li><b>2</b><div><strong>Pack the order</strong><p>Accept it under Online orders and mark it ready.</p></div></li>
          <li><b>3</b><div><strong>Send it out</strong><p>Choose the person, then tap “Send out now”.</p></div></li></ol>
      </section>}

      <section className="trip-jobs" aria-label="Deliveries">
        <Box component="form" className="trip-find" onSubmit={(event) => { event.preventDefault(); setSearch(searchInput.trim()); setPage(1); }}>
          <h2>{status === "all" ? "All deliveries" : stateName(status, data.statuses.find((x) => x.value === status)?.label || status)}</h2>
          <TextField size="small" label="Order, customer or mobile" value={searchInput} onChange={(event) => setSearchInput(event.target.value)} inputProps={{ maxLength: 100 }} />
          <TextField size="small" label="Ordered from" type="date" value={fromDate} slotProps={{ inputLabel: { shrink: true } }} onChange={(e) => { setFromDate(e.target.value); setPage(1); }} />
          <TextField size="small" label="Ordered until" type="date" value={toDate} slotProps={{ inputLabel: { shrink: true } }} onChange={(e) => { setToDate(e.target.value); setPage(1); }} />
          <Button type="submit" variant="outlined">Search</Button>
          {(fromDate || toDate || driver || search || searchInput || status !== "all") && <Button onClick={() => { setFromDate(""); setToDate(""); setDriver(""); setSearch(""); setSearchInput(""); setStatus("all"); setPage(1); }}>Show all</Button>}
        </Box>
        <div className="order-filters" role="group" aria-label="Other lists">{data.statuses.filter((x) => x.value === "all" || (!tiles.some((t) => t.state === x.value) && (x.count > 0 || status === x.value))).map((x) => <button type="button" key={x.value} aria-pressed={status === x.value} onClick={() => chooseStatus(x.value)}>{x.label} <b>{x.count}</b></button>)}</div>
        {data.orders.length ? <ul className="trip-list" aria-busy={report.isPlaceholderData}>{data.orders.map((job) => <li key={job.id} className={job.delivery_state}>
          <span className="trip-dot" aria-hidden="true">{tiles.find((t) => t.state === job.delivery_state)?.icon || <DeliveryDiningOutlined />}</span>
          <div><strong>{job.customer_name}</strong><p><PlaceOutlined />{job.address || "No written address"}</p><small>{job.number} · {ago(job.created_at)}{!branch && ` · ${job.branch_name}`}</small>{job.last_issue && <p className="trip-issue">{job.last_issue}</p>}</div>
          <div className="trip-state"><DeliveryStatus value={job.delivery_state} label={stateName(job.delivery_state, job.delivery_state_label)} /><small>{job.driver_name || "No person yet"}{job.delivery_state === "in_transit" && job.trip_minutes !== null && ` · ${Math.round(job.trip_minutes)} min`}</small></div>
          <div className="trip-money"><strong>{money(job.total)}</strong><small>{job.payment_status === "paid" ? "Paid" : "To be paid"}</small></div>
          <Button variant={job.can_assign ? "contained" : "outlined"} onClick={() => setSelected(job.id)}>{job.can_assign ? job.driver_id ? "Send out" : "Choose person" : "Open"}</Button>
        </li>)}</ul> : <div className="orders-empty"><span><DeliveryDiningOutlined /></span><h2>No deliveries here</h2><p>Home delivery orders appear here by themselves.</p></div>}
        <PageControls pager={{ page: data.page, size: pageSize, total: data.total, loading: report.isFetching, setPage, setSize: (size) => { setPageSize(size); setPage(1); } }} />
      </section>
    </>}
    {adding && <DriverDialog branch={order?.branch_id || branch} onClose={() => setAdding(false)} onSaved={(id) => { if (order) setAssignment(String(id)); }} />}

    <Dialog open={selected !== null} onClose={() => !saving && setSelected(null)} fullWidth maxWidth="md">
      <DialogTitle>{order?.number || "Delivery details"}</DialogTitle>
      <DialogContent>
        {detail.isPending && <CircularProgress />}
        {detail.isError && <Alert severity="error">{detail.error.message}</Alert>}
        {order && <Stack spacing={2.5}>
          <OrderSteps order={order} />
          <Stack direction="row" justifyContent="space-between" flexWrap="wrap" gap={1}><Typography variant="h6">{order.branch_name}</Typography><DeliveryStatus value={order.delivery_state} label={stateName(order.delivery_state, order.delivery_state_label)} /></Stack>
          <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr" }, gap: 3 }}>
            <Box><Typography variant="subtitle2">Customer & destination</Typography><Typography>{order.customer_name}</Typography><Typography>{order.customer_phone}</Typography><Typography sx={{ mt: 1 }}>{order.address}</Typography>
              {order.destination_latitude && order.destination_longitude && <Button href={`https://www.google.com/maps/search/?api=1&query=${order.destination_latitude},${order.destination_longitude}`} target="_blank" rel="noopener noreferrer" sx={{ mt: 1 }}>Customer map pin</Button>}
            </Box>
            <Box><Typography variant="subtitle2">Assignment & timing</Typography><Typography>Delivery person: {order.driver_name || "Not assigned"}</Typography><Typography variant="body2">Assigned: {when(order.assigned_at)}</Typography><Typography variant="body2">Started: {when(order.started_at)}</Typography><Typography variant="body2">Completed: {when(order.completed_at)}</Typography><Typography variant="body2">{order.completed_at ? "Trip time" : "Elapsed trip time"}: {order.trip_minutes === null ? "Not started" : `${order.trip_minutes} min`}</Typography><Typography variant="body2">Failed attempts: {order.failed_attempts}</Typography></Box>
          </Box>
          {order.last_issue && <Alert severity={order.delivery_state === "completed" ? "info" : "warning"}><strong>Last recorded issue:</strong> {order.last_issue}</Alert>}
          {order.can_assign ? <Paper variant="outlined" sx={{ p: 2 }}>
            <Typography variant="subtitle1" sx={{ mb: 1.5 }}>{order.driver_id ? "Give it to someone else" : "Who delivers it?"}</Typography>
            {order.available_drivers.length ? <Stack direction={{ xs: "column", sm: "row" }} gap={2}>
              <TextField select fullWidth label="Delivery person" value={assignment} disabled={saving} onChange={event => setAssignment(event.target.value)}>
                {order.available_drivers.map(person => <MenuItem key={person.id} value={String(person.id)}>{person.name} · {person.current_workload} to deliver</MenuItem>)}
              </TextField>
              <Button variant="contained" disabled={saving || !assignment || assignment === String(order.driver_id)} onClick={() => void assignTask()} sx={{ minWidth: 150 }}>{saving ? "Saving…" : "Choose"}</Button>
            </Stack> : <Alert severity="warning" action={admin && <Button color="inherit" onClick={() => setAdding(true)}>Add</Button>}>This branch has no delivery person yet.</Alert>}
            {assignmentError && <Alert severity="error" sx={{ mt: 2 }}>{assignmentError}</Alert>}
          </Paper> : <Alert severity="info">{["in_transit", "unsuccessful"].includes(order.delivery_state) ? "The delivery person has left with this order." : "You can choose a delivery person once the order is packed and ready."}</Alert>}
          <UndeliveredActions key={`undelivered-${order.id}`} order={order} />
          <Divider />
          <Typography variant="h6">Order items & payment</Typography>
          <DeliveryTable rows={order.items} columns={[
            { label: "Item", value: item => item.name },
            { label: "Quantity", value: item => `${quantity(item.quantity)} ${item.unit}` },
            { label: "Line total", value: item => money(item.line_total) },
          ]} />
          <Stack direction="row" justifyContent="space-between" flexWrap="wrap" gap={1}><Typography>Delivery charge: {money(order.delivery_fee)}</Typography><Typography fontWeight={700}>Total: {money(order.total)} · {order.payment_status}</Typography></Stack>
          <OrderVehicle order={order} />
          <OrderPaymentPanel key={order.id} order={order} />
          <Typography variant="h6">What happened</Typography>
          <OrderHistory events={order.history} />
        </Stack>}
      </DialogContent>
      <DialogActions><Button disabled={saving} onClick={() => setSelected(null)}>Close</Button>{order && <TripButtons order={{ ...order, assigned_delivery_user_id: order.driver_id, assigned_delivery_name: order.driver_name }} />}</DialogActions>
    </Dialog>
  </>;
}
