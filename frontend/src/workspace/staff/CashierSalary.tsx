import { useState, type FormEvent } from 'react';
import { Accordion, AccordionDetails, AccordionSummary, Alert, Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, IconButton, MenuItem, Paper, Stack, Table, TableBody, TableCell, TableContainer, TableHead, TableRow, TextField, Typography } from '@mui/material';
import ExpandMore from '@mui/icons-material/ExpandMore';
import ChevronLeft from '@mui/icons-material/ChevronLeft';
import ChevronRight from '@mui/icons-material/ChevronRight';
import CheckCircleOutlined from '@mui/icons-material/CheckCircleOutlined';
import PendingOutlined from '@mui/icons-material/PendingOutlined';
import ScheduleOutlined from '@mui/icons-material/ScheduleOutlined';
import WarningAmberOutlined from '@mui/icons-material/WarningAmberOutlined';
import DownloadOutlined from '@mui/icons-material/DownloadOutlined';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, date, money } from '../../lib/api';
import { useApp } from '../../lib/context';
import CommissionSetup from './CommissionSetup';
import { PageControls, useLocalPage } from '../../components/pagination';
import { Loading } from '../../App';
import { Heading } from '../shared';
import { currentRule, describeRule, indiaDay, monthRange, recentMonths, type Rule } from '../../lib/salary';
import './cashier-salary.css';

type Config = { cashiers: { id: number; name: string; branch_id: number | null; active: boolean }[]; rules: Rule[]; can_configure: boolean };
type Day = { earning_date: string; gross_sales: string; commission: string; sales_count: number; shift_count: number; status: string; fingerprint: string; can_confirm: boolean; needs_rate: boolean; blockers: string[]; approved_by: string | null; approved_at: string | null; approval_note: string };
type Totals = { commission: string; confirmed: string; pending: string; gross_sales: string; sales_count: number; ready_days: number; confirmed_days: number };
type Person = Totals & { cashier_id: number; cashier_name: string; branch_id: number; branch_name: string; days: Day[] };
type Summary = { rows: Person[]; totals: Totals };
type Line = { sale_item_id: number; receipt: string; name: string; sales: string; eligible: boolean; percentage: string; commission: string };
type Daily = { rows: { cashier_id: number; branch_id: number; commission: string; lines: Line[] }[] };
type Pick = { person: Person; days: Day[] };

const dayLabel = (day: string) => new Date(day + 'T12:00:00').toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });
const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? '' : 's'}`;
const sum = (days: Day[]) => days.reduce((total, d) => total + Number(d.commission), 0);

function DayState({ day }: { day: Day }) {
  if (day.status === 'confirmed') return <><span className="day-state confirmed"><CheckCircleOutlined />Confirmed</span><small>by {day.approved_by}{day.approved_at ? `, ${date(day.approved_at)}` : ''}{day.approval_note ? ` · ${day.approval_note}` : ''}</small></>;
  if (day.can_confirm) return <span className="day-state ready"><PendingOutlined />Ready to confirm</span>;
  if (day.earning_date >= indiaDay()) return <><span className="day-state"><ScheduleOutlined />Today so far</span>{day.needs_rate && <small>No commission rate is set.</small>}</>;
  return <><span className="day-state blocked"><WarningAmberOutlined />Not ready</span>{(day.blockers.length ? day.blockers : ['Another manager or administrator must confirm this.']).map((x) => <small key={x}>{x}</small>)}</>;
}

/** Every bill line behind one day's commission. */
function DayDialog({ person, day, onClose }: { person: Person; day: Day; onClose: () => void }) {
  const query = useQuery({ queryKey: ['salary-days', person.branch_id, day.earning_date], queryFn: () => api<Daily>(`/cashier-commissions/days?day=${day.earning_date}&branch_id=${person.branch_id}`) });
  const lines = query.data?.rows.find((r) => r.cashier_id === person.cashier_id)?.lines || [];
  const page = useLocalPage(lines, day.fingerprint);
  return <Dialog open onClose={onClose} fullWidth maxWidth="md">
    <DialogTitle>{person.cashier_name}, {dayLabel(day.earning_date)}<Typography color="text.secondary">{person.branch_name} · {plural(day.sales_count, 'bill')} · {money(day.commission)} commission</Typography></DialogTitle>
    <DialogContent>
      {query.isPending ? <Loading /> : query.isError ? <Alert severity="error">{query.error.message}</Alert> : !lines.length ? <Typography>No bills on this day.</Typography> : <>
        <TableContainer><Table size="small"><TableHead><TableRow><TableCell>Receipt</TableCell><TableCell>Product</TableCell><TableCell align="right">Sale</TableCell><TableCell align="right">Rate</TableCell><TableCell align="right">Commission</TableCell></TableRow></TableHead>
          <TableBody>{page.rows.map((line) => <TableRow key={line.sale_item_id}><TableCell>{line.receipt}</TableCell><TableCell>{line.name}</TableCell><TableCell align="right">{money(line.sales)}</TableCell><TableCell align="right">{line.eligible ? `${Number(line.percentage)}%` : 'None'}</TableCell><TableCell align="right">{money(line.commission)}</TableCell></TableRow>)}</TableBody></Table></TableContainer>
        <PageControls pager={page.pager} />
      </>}
    </DialogContent>
    <DialogActions><Button onClick={onClose}>Close</Button></DialogActions>
  </Dialog>;
}

function ConfirmDays({ picks, onClose, onDone }: { picks: Pick[]; onClose: () => void; onDone: (count: number) => Promise<void> }) {
  const [note, setNote] = useState(''), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const count = picks.reduce((n, p) => n + p.days.length, 0), total = picks.reduce((n, p) => n + sum(p.days), 0);
  const single = picks.length === 1;
  async function submit(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError('');
    try {
      const items = picks.flatMap((p) => p.days.map((d) => ({ cashier_id: p.person.cashier_id, branch_id: p.person.branch_id, earning_date: d.earning_date, fingerprint: d.fingerprint })));
      const result = await api<{ confirmed: number }>('/cashier-commissions/confirm-days', { method: 'POST', body: JSON.stringify({ items, note }) });
      await onDone(result.confirmed);
    } catch (e) { setError((e as Error).message); setBusy(false); }
  }
  return <Dialog open onClose={() => !busy && onClose()} fullWidth maxWidth="sm"><Box component="form" onSubmit={submit}>
    <DialogTitle>Confirm {plural(count, 'day')}{single && ` for ${picks[0].person.cashier_name}`}</DialogTitle>
    <DialogContent><Stack spacing={2}>
      <Typography variant="h4" component="p" color="primary">{money(total)}</Typography>
      <ul className="confirm-list">{single
        ? picks[0].days.map((d) => <li key={d.earning_date}><span>{dayLabel(d.earning_date)}</span><b>{money(d.commission)}</b></li>)
        : picks.map((p) => <li key={`${p.person.cashier_id}-${p.person.branch_id}`}><span>{p.person.cashier_name}, {p.person.branch_name} ({plural(p.days.length, 'day')})</span><b>{money(sum(p.days))}</b></li>)}</ul>
      <Alert severity="warning">Confirming locks these amounts. Later returns or rate changes will not alter them. It does not record that the money was paid.</Alert>
      <TextField label="Note (optional)" value={note} onChange={(e) => setNote(e.target.value)} inputProps={{ maxLength: 500 }} />
      {error && <Alert severity="error">{error} Nothing was confirmed. Close this and check the updated figures.</Alert>}
    </Stack></DialogContent>
    <DialogActions><Button disabled={busy} onClick={onClose}>{error ? 'Close' : 'Cancel'}</Button><Button type="submit" variant="contained" disabled={busy || !!error}>{busy ? 'Confirming…' : 'Confirm'}</Button></DialogActions>
  </Box></Dialog>;
}

function PersonCard({ person, onConfirm, onDay }: { person: Person; onConfirm: (days: Day[]) => void; onDay: (day: Day) => void }) {
  const [open, setOpen] = useState(false);
  const ready = person.days.filter((d) => d.can_confirm);
  const blocked = person.days.filter((d) => d.status === 'pending' && !d.can_confirm && d.earning_date < indiaDay()).length;
  return <Paper variant="outlined" className="salary-card" component="article">
    <div className="salary-row">
      <div><h3>{person.cashier_name}</h3><small>{person.branch_name} · {plural(person.days.length, 'day')} · {plural(person.sales_count, 'bill')}</small></div>
      <div className="earned"><small>Commission</small><strong>{money(person.commission)}</strong></div>
      <div><small>Confirmed</small><strong>{money(person.confirmed)}</strong></div>
      <div><small>To confirm</small><strong>{money(person.pending)}</strong>{blocked > 0 && <small className="day-state blocked">{plural(blocked, 'day')} not ready</small>}</div>
      <div className="salary-actions">
        {ready.length > 0 && <Button variant="contained" onClick={() => onConfirm(ready)}>Confirm {plural(ready.length, 'day')}</Button>}
        <Button variant="outlined" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? 'Hide days' : 'Show days'}</Button>
      </div>
    </div>
    {open && <div className="salary-days"><Table size="small">
      <TableHead><TableRow><TableCell>Day</TableCell><TableCell align="right">Bills</TableCell><TableCell align="right">Sales</TableCell><TableCell align="right">Commission</TableCell><TableCell>Status</TableCell><TableCell /></TableRow></TableHead>
      <TableBody>{[...person.days].reverse().map((d) => <TableRow key={d.earning_date}>
        <TableCell>{dayLabel(d.earning_date)}</TableCell><TableCell className="hide" align="right">{d.sales_count}</TableCell><TableCell className="hide" align="right">{money(d.gross_sales)}</TableCell><TableCell align="right"><strong>{money(d.commission)}</strong></TableCell>
        <TableCell className="wide"><DayState day={d} /></TableCell>
        <TableCell className="wide" align="right"><Button size="small" onClick={() => onDay(d)}>See bills</Button>{d.can_confirm && <Button size="small" onClick={() => onConfirm([d])}>Confirm</Button>}</TableCell>
      </TableRow>)}</TableBody>
    </Table></div>}
  </Paper>;
}

function Rates({ config, admin, onEdit }: { config: Config; admin: boolean; onEdit: (cashier: number) => void }) {
  const [shown, setShown] = useState<Rule | null>(null);
  const today = indiaDay();
  const cashiers = useLocalPage(config.cashiers.filter((c) => c.active || config.rules.some((r) => r.cashier_id === c.id)));
  const history = useLocalPage(config.rules);
  const rates = useLocalPage(shown?.product_rates || [], String(shown?.id || ''));
  const name = (id: number) => config.cashiers.find((c) => c.id === id)?.name;
  return <section>
    <div className="salary-head"><div><h2>Commission rates</h2><p>The share of each sale a cashier earns.</p></div></div>
    {!config.cashiers.length ? <Alert severity="info">No cashier accounts here yet. Add them in People &amp; access first.</Alert> : <>
      <TableContainer component={Paper} variant="outlined" className="salary-rates"><Table size="small">
        <TableHead><TableRow><TableCell>Cashier</TableCell><TableCell>Current rate</TableCell><TableCell className="hide">Since</TableCell><TableCell /></TableRow></TableHead>
        <TableBody>{cashiers.rows.map((c) => {
          const rule = currentRule(config.rules, c.id, today);
          const next = config.rules.filter((r) => r.cashier_id === c.id && r.effective_date > today).at(-1);
          return <TableRow key={c.id}>
            <TableCell>{c.name}{!c.active && ' (inactive)'}</TableCell>
            <TableCell>{rule ? describeRule(rule) : <span className="day-state blocked"><WarningAmberOutlined />Not set</span>}{next && <Typography variant="body2" color="text.secondary">Changes on {dayLabel(next.effective_date)}</Typography>}</TableCell>
            <TableCell className="hide">{rule ? new Date(rule.effective_date + 'T12:00:00').toLocaleDateString('en-IN', { dateStyle: 'medium' }) : ''}</TableCell>
            <TableCell align="right">{!!rule?.product_rates.length && <Button size="small" onClick={() => setShown(rule)}>See rates</Button>}{admin && <Button size="small" onClick={() => onEdit(c.id)}>{rule ? 'Change' : 'Set rate'}</Button>}</TableCell>
          </TableRow>;
        })}</TableBody></Table></TableContainer>
      {config.cashiers.length > 10 && <PageControls pager={cashiers.pager} />}
      {config.rules.length > 0 && <Accordion sx={{ mt: 2 }} variant="outlined"><AccordionSummary expandIcon={<ExpandMore />}><Typography fontWeight={600}>History of rate changes</Typography></AccordionSummary><AccordionDetails>
        <TableContainer><Table size="small"><TableHead><TableRow><TableCell>Cashier</TableCell><TableCell>Starts from</TableCell><TableCell>Rate</TableCell><TableCell /></TableRow></TableHead>
          <TableBody>{history.rows.map((r) => <TableRow key={r.id}><TableCell>{name(r.cashier_id)}</TableCell><TableCell>{r.effective_date}</TableCell><TableCell>{describeRule(r)}</TableCell><TableCell align="right">{r.product_rates.length > 0 && <Button size="small" onClick={() => setShown(r)}>See rates</Button>}</TableCell></TableRow>)}</TableBody></Table></TableContainer>
        <PageControls pager={history.pager} />
      </AccordionDetails></Accordion>}
    </>}
    <Dialog open={!!shown} onClose={() => setShown(null)} fullWidth maxWidth="sm"><DialogTitle>Rates for {shown && name(shown.cashier_id)}<Typography color="text.secondary">From {shown?.effective_date}</Typography></DialogTitle><DialogContent>
      <ul className="confirm-list">{rates.rows.map((r) => <li key={r.product_id}><span>{r.product_name || `Product ${r.product_id}`}</span><b>{Number(r.percentage)}%</b></li>)}</ul><PageControls pager={rates.pager} />
    </DialogContent><DialogActions><Button onClick={() => setShown(null)}>Close</Button></DialogActions></Dialog>
  </section>;
}

export default function CashierSalary({ branch }: { branch: number }) {
  const { user, notify } = useApp(), qc = useQueryClient();
  const admin = !!user?.permissions.includes('salary.configure');
  const months = recentMonths(indiaDay(), 24);
  const [month, setMonth] = useState(months[0].id);
  const [setup, setSetup] = useState<{ cashier: string; date?: string } | null>(null);
  const [picks, setPicks] = useState<Pick[] | null>(null), [detail, setDetail] = useState<{ person: Person; day: Day } | null>(null);
  const { start, end } = monthRange(month, indiaDay());
  const at = months.findIndex((m) => m.id === month);
  const filters = `start=${start}&end=${end}` + (branch ? `&branch_id=${branch}` : '');
  const config = useQuery({ queryKey: ['salary-config', branch], queryFn: () => api<Config>('/cashier-commissions/configuration' + (branch ? `?branch_id=${branch}` : '')) });
  // A month of bills is heavy to total, so it is not reloaded on every window switch.
  const report = useQuery({ queryKey: ['salary-summary', branch, start, end], queryFn: () => api<Summary>('/cashier-commissions/summary?' + filters), staleTime: 60000, refetchOnWindowFocus: false });
  const rows = report.data?.rows || [], totals = report.data?.totals;
  const people = useLocalPage(rows, `${branch}:${month}`);
  const ready = rows.map((person) => ({ person, days: person.days.filter((d) => d.can_confirm) })).filter((p) => p.days.length);
  const unrated = rows.filter((p) => p.days.some((d) => d.needs_rate));
  const firstUnrated = unrated.flatMap((p) => p.days.filter((d) => d.needs_rate).map((d) => d.earning_date)).sort()[0];
  const unratedIds = new Set(unrated.map((p) => p.cashier_id));
  async function reload() { await Promise.all(['salary-config', 'salary-summary', 'salary-days'].map((key) => qc.invalidateQueries({ queryKey: [key] }))); }
  return <>
    <Heading title="Cashier salary" subtitle="Commission each cashier earned on in-store sales." action={admin ? <Button variant="contained" onClick={() => setSetup({ cashier: '' })}>Set commission rates</Button> : undefined} />
    <div className="salary-bar">
      <div className="month">
        <IconButton aria-label="Previous month" disabled={at >= months.length - 1} onClick={() => setMonth(months[at + 1].id)}><ChevronLeft /></IconButton>
        <TextField select size="small" label="Month" value={month} onChange={(e) => setMonth(e.target.value)}>{months.map((m) => <MenuItem key={m.id} value={m.id}>{m.name}</MenuItem>)}</TextField>
        <IconButton aria-label="Next month" disabled={at <= 0} onClick={() => setMonth(months[at - 1].id)}><ChevronRight /></IconButton>
      </div>
      <Button disabled={report.isFetching} onClick={() => void reload()}>{report.isFetching ? 'Updating…' : 'Refresh'}</Button>
      <span className="spacer" />
      <Button variant="outlined" startIcon={<DownloadOutlined />} href={'/api/v1/cashier-commissions/summary.csv?' + filters}>Download for Excel</Button>
    </div>
    {report.isError && <Alert severity="error" action={<Button color="inherit" onClick={() => void report.refetch()}>Retry</Button>}>{report.error.message}</Alert>}
    {report.isPending && <Loading />}
    {totals && <>
      <div className="metric-grid salary-tiles">
        <Paper variant="outlined" className="metric metric-0"><span>Commission in {months[at].name}</span><strong>{money(totals.commission)}</strong><small>On {money(totals.gross_sales)} of sales, before returns</small></Paper>
        <Paper variant="outlined" className="metric"><span>Confirmed</span><strong>{money(totals.confirmed)}</strong><small>{plural(totals.confirmed_days, 'cashier day')} locked</small></Paper>
        <Paper variant="outlined" className="metric"><span>To confirm</span><strong>{money(totals.pending)}</strong><small>{totals.ready_days ? `${plural(totals.ready_days, 'cashier day')} ready now` : 'Nothing ready right now'}</small></Paper>
      </div>
      {unrated.length > 0 && <Alert severity="warning" sx={{ mb: 2 }} action={admin && <Button color="inherit" onClick={() => setSetup({ cashier: unratedIds.size === 1 ? String(unrated[0].cashier_id) : '', date: firstUnrated })}>Set rates</Button>}>
        <strong>{[...new Set(unrated.map((p) => p.cashier_name))].slice(0, 3).join(', ')}{unratedIds.size > 3 && ` and ${unratedIds.size - 3} more`}</strong> had sales with no commission rate, so those days show ₹0. {admin ? `Set a rate starting ${dayLabel(firstUnrated)} or earlier.` : 'Ask an administrator to set a rate.'}
      </Alert>}
      <div className="salary-head"><div><h2>Cashiers</h2><p>A day can be confirmed once it is over and its shifts are closed and approved.</p></div>{ready.length > 1 && <Button variant="contained" onClick={() => setPicks(ready)}>Confirm all {totals.ready_days} ready days</Button>}</div>
      {!rows.length ? <Paper variant="outlined" sx={{ p: 4, textAlign: 'center' }}><Typography variant="h6">No cashier activity in {months[at].name}</Typography><Typography color="text.secondary">Sales and shifts will show here once cashiers start billing.</Typography></Paper>
        : <div className="salary-list">{people.rows.map((p) => <PersonCard key={`${p.cashier_id}-${p.branch_id}-${month}`} person={p} onConfirm={(days) => setPicks([{ person: p, days }])} onDay={(day) => setDetail({ person: p, day })} />)}</div>}
      {rows.length > 10 && <PageControls pager={people.pager} />}
      <Typography variant="body2" color="text.secondary" sx={{ mt: 2 }}>Commission is worked out on the original bill. Returns are not deducted, and online orders and exchange items are not counted.</Typography>
    </>}
    {config.isError && <Alert severity="error" action={<Button color="inherit" onClick={() => void config.refetch()}>Retry</Button>}>{config.error.message}</Alert>}
    {config.data && <Rates config={config.data} admin={admin} onEdit={(id) => setSetup({ cashier: String(id) })} />}
    {admin && <CommissionSetup open={!!setup} initialCashierId={setup?.cashier || ''} initialDate={setup?.date} cashiers={config.data?.cashiers || []} branch={branch} onClose={() => setSetup(null)} onSaved={async () => { await reload(); notify('Commission rates saved. Confirmed days stay unchanged.'); }} />}
    {picks && <ConfirmDays picks={picks} onClose={() => { setPicks(null); void reload(); }} onDone={async (count) => { await reload(); setPicks(null); notify(`${plural(count, 'day')} confirmed.`); }} />}
    {detail && <DayDialog person={detail.person} day={detail.day} onClose={() => setDetail(null)} />}
  </>;
}
