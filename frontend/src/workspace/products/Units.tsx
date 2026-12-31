import { useEffect, useState } from "react";
import { Alert, Button, Dialog, DialogActions, DialogContent, DialogTitle, IconButton, MenuItem, Paper, TextField, Tooltip } from "@mui/material";
import Add from "@mui/icons-material/Add";
import DeleteOutlined from "@mui/icons-material/DeleteOutlined";
import EditOutlined from "@mui/icons-material/EditOutlined";
import Inventory2Outlined from "@mui/icons-material/Inventory2Outlined";
import ScaleOutlined from "@mui/icons-material/ScaleOutlined";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api, post } from "../../lib/api";
import { useConfirmDialog } from "../../components/ConfirmDialog";
import { useApp } from "../../lib/context";
import { ideasLeft, unitProblem } from "../../lib/units";
import type { ManagedUnit, Unit } from "../../lib/units";
import "./units.css";

/** The value of the "Add a new unit" entry at the end of a unit picker. */
export const NEW_UNIT = "+new";
export const newUnitItem = <MenuItem key={NEW_UNIT} value={NEW_UNIT} className="unit-new"><Add fontSize="small" />Add a new unit</MenuItem>;

const WHOLE = ["1", "2", "3", "12"], PARTS = ["0.25", "0.5", "1.5", "2.75"];

function useUnits() {
  const qc = useQueryClient();
  const query = useQuery({ queryKey: ["managed-units"], queryFn: () => api<ManagedUnit[]>("/admin/units") });
  const refresh = () => Promise.all([qc.invalidateQueries({ queryKey: ["managed-units"] }), qc.invalidateQueries({ queryKey: ["selling-units"] })]);
  return { query, refresh };
}

/** Adds a unit, or changes one when `unit` is given. */
export function UnitDialog({ unit, onClose, onSaved }: { unit?: ManagedUnit; onClose: () => void; onSaved?: (unit: Unit) => void }) {
  const { notify } = useApp(), { query, refresh } = useUnits();
  const [symbol, setSymbol] = useState(unit?.symbol || ""), [name, setName] = useState(unit?.name || ""), [parts, setParts] = useState(!!unit?.decimal_places);
  const [turn, setTurn] = useState(0), [busy, setBusy] = useState(false), [error, setError] = useState("");
  const units = query.data || [], fixed = !!unit && (!unit.own || unit.products > 0);
  useEffect(() => { const timer = setInterval(() => setTurn((t) => t + 1), 1600); return () => clearInterval(timer); }, []);
  const amount = (parts ? PARTS : WHOLE)[turn % 4];
  async function save() {
    const problem = unitProblem(symbol, name, units.filter((u) => u.id !== unit?.id));
    if (problem) { setError(problem); return; }
    setBusy(true); setError("");
    // A unit that already counts in parts keeps its own number of decimals.
    const body = { symbol: symbol.trim(), name: name.trim(), decimal_places: parts ? unit?.decimal_places || 3 : 0 };
    try {
      const saved = unit ? await api<ManagedUnit>(`/admin/units/${unit.id}`, { method: "PUT", body: JSON.stringify(body) }) : await post<ManagedUnit>("/admin/units", body);
      await refresh();
      notify(unit ? `${saved.name} saved.` : `${saved.name} added. You can use it for products now.`);
      onSaved?.(saved); onClose();
    } catch (e) { setError((e as Error).message); setBusy(false); }
  }
  return (
    <Dialog open onClose={() => { if (!busy) onClose(); }} fullWidth maxWidth="sm">
      <DialogTitle>{unit ? `Change ${unit.name}` : "Add a new unit"}</DialogTitle>
      <DialogContent className="unit-form">
        <div className={`unit-demo ${parts ? "parts" : ""}`} aria-hidden="true">
          <span className="unit-demo-icon">{parts ? <ScaleOutlined /> : <Inventory2Outlined />}</span>
          <div><small>On the bill</small><strong><b key={amount + turn}>{amount}</b> <span>{symbol.trim() || "tray"}</span></strong></div>
        </div>
        {error && <Alert severity="error">{error}</Alert>}
        {query.isError && <Alert severity="error">{query.error.message}</Alert>}
        {!unit && ideasLeft(units).length > 0 && <div className="unit-ideas" role="group" aria-label="Quick picks">
          {ideasLeft(units).map((idea) => <button key={idea.symbol} type="button" aria-pressed={symbol === idea.symbol} onClick={() => { setSymbol(idea.symbol); setName(idea.name); setParts(idea.parts); setError(""); }}>{idea.name}</button>)}
        </div>}
        <div className="unit-pair">
          <TextField label="Short name" required disabled={fixed} value={symbol} onChange={(e) => setSymbol(e.target.value)} inputProps={{ maxLength: 20 }} helperText="Shown on bills and in Excel files" />
          <TextField label="Full name" required value={name} onChange={(e) => setName(e.target.value)} inputProps={{ maxLength: 60 }} helperText="Shown in the unit list" />
        </div>
        <fieldset className="unit-rule" disabled={fixed}>
          <legend>How is it sold?</legend>
          <button type="button" aria-pressed={!parts} onClick={() => setParts(false)}><Inventory2Outlined /><b>Whole numbers only</b><small>1, 2, 3, like trays or jars</small></button>
          <button type="button" aria-pressed={parts} onClick={() => setParts(true)}><ScaleOutlined /><b>Parts too</b><small>0.25 or 1.5, like loose goods</small></button>
        </fieldset>
        {fixed && <Alert severity="info">{unit.own ? "Products are already sold by this unit" : "This is a standard unit"}, so only its full name can be changed.</Alert>}
      </DialogContent>
      <DialogActions>
        <Button disabled={busy} onClick={onClose}>Cancel</Button>
        <Button variant="contained" disabled={busy} onClick={() => void save()}>{busy ? "Saving…" : unit ? "Save unit" : "Add unit"}</Button>
      </DialogActions>
    </Dialog>
  );
}

export function UnitsPanel() {
  const { notify } = useApp(), { ask } = useConfirmDialog(), { query, refresh } = useUnits();
  const [editing, setEditing] = useState<ManagedUnit | "new" | null>(null);
  const units = [...(query.data || [])].sort((a, b) => Number(b.own) - Number(a.own) || b.products - a.products || a.name.localeCompare(b.name));
  async function remove(unit: ManagedUnit) {
    if (!(await ask("No product uses it. You can add it again at any time.", { title: `Remove ${unit.name}?`, confirmLabel: "Remove unit" }))) return;
    try { await api(`/admin/units/${unit.id}`, { method: "DELETE" }); await refresh(); notify(`${unit.name} removed.`); }
    catch (e) { notify((e as Error).message); }
  }
  return (
    <Paper variant="outlined" className="units" component="section" aria-label="Units">
      <header>
        <div><h2>Units</h2><p>How products are counted and sold. The standard ones are always here; add your own when you need them.</p></div>
        <Button variant="contained" startIcon={<Add />} onClick={() => setEditing("new")}>Add unit</Button>
      </header>
      {query.isError && <Alert severity="error">{query.error.message}</Alert>}
      <ul aria-busy={query.isPending}>
        {units.map((unit) => <li key={unit.id} className={unit.own ? "own" : ""}>
          <span className="unit-icon">{unit.decimal_places ? <ScaleOutlined /> : <Inventory2Outlined />}</span>
          <div><strong>{unit.name}</strong><small>{unit.symbol} · {unit.decimal_places ? "parts too" : "whole only"}</small>
            <small>{unit.products ? `${unit.products} ${unit.products === 1 ? "product" : "products"}` : "Not used yet"}{unit.own && <em>Yours</em>}</small></div>
          <nav aria-label={unit.name}>
            <Tooltip title="Change"><IconButton size="small" aria-label={`Change ${unit.name}`} onClick={() => setEditing(unit)}><EditOutlined fontSize="small" /></IconButton></Tooltip>
            {unit.own && !unit.products && <Tooltip title="Remove"><IconButton size="small" aria-label={`Remove ${unit.name}`} onClick={() => void remove(unit)}><DeleteOutlined fontSize="small" /></IconButton></Tooltip>}
          </nav>
        </li>)}
      </ul>
      {editing && <UnitDialog unit={editing === "new" ? undefined : editing} onClose={() => setEditing(null)} />}
    </Paper>
  );
}
