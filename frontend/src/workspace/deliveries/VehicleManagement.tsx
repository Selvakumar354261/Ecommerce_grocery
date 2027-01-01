import { useState, type FormEvent } from "react";
import { Alert, Button, Chip, Dialog, DialogActions, DialogContent, DialogTitle, FormControlLabel, IconButton, Skeleton, Stack, Switch, TextField } from "@mui/material";
import Add from "@mui/icons-material/Add";
import DeleteOutline from "@mui/icons-material/DeleteOutline";
import StorefrontOutlined from "@mui/icons-material/StorefrontOutlined";
import WarningAmberOutlined from "@mui/icons-material/WarningAmberOutlined";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api, money } from "../../lib/api";
import { useApp } from "../../lib/context";
import { PageControls, useLocalPage } from "../../components/pagination";
import { VehicleArt } from "./VehicleArt";
import "./vehicles.css";

type Slab = { up_to_km: string; fee: string };
type VehicleType = { id: number; name: string; active: boolean; delivery_slabs: Slab[] };
type BranchPricing = { id: number; name: string; radius_km: string; delivery_fee: string; delivery_slabs: Slab[] };
const charge = (fee: string) => (Number(fee) ? money(fee) : "Free");
const ends = (slabs: Slab[]) => Number(slabs[slabs.length - 1]?.up_to_km || 0);

/** Charges as steps of distance. */
function Ladder({ slabs }: { slabs: Slab[] }) {
  return <ol className="km-ladder">{slabs.map((s, i) => <li key={i}><span>{i ? `${Number(slabs[i - 1].up_to_km)} to ${Number(s.up_to_km)} km` : `Up to ${Number(s.up_to_km)} km`}</span><b>{charge(s.fee)}</b></li>)}</ol>;
}

function SlabFields({ value, onChange, limit }: { value: Slab[]; onChange: (slabs: Slab[]) => void; limit?: string }) {
  const set = (index: number, more: Partial<Slab>) => onChange(value.map((s, i) => (i === index ? { ...s, ...more } : s)));
  return (
    <div className="km-fields">
      {value.map((slab, index) => (
        <div key={index}>
          <TextField required type="number" size="small" label={index ? `Over ${value[index - 1].up_to_km || "…"} km, up to (km)` : "From 0 km, up to (km)"} value={slab.up_to_km} inputProps={{ min: 0.01, max: 500, step: 0.01 }} onChange={(e) => set(index, { up_to_km: e.target.value })} />
          <TextField required type="number" size="small" label="Delivery charge (₹)" value={slab.fee} inputProps={{ min: 0, max: 10000, step: 0.01 }} onChange={(e) => set(index, { fee: e.target.value })} />
          <IconButton color="error" aria-label={`Remove distance ${index + 1}`} onClick={() => onChange(value.filter((_, i) => i !== index))}><DeleteOutline /></IconButton>
        </div>
      ))}
      <Button variant="outlined" startIcon={<Add />} disabled={value.length >= 30} onClick={() => onChange([...value, { up_to_km: limit && ends(value) < Number(limit) ? String(Number(limit)) : "", fee: "" }])}>{value.length ? "Add another distance" : "Add charge by distance"}</Button>
    </div>
  );
}

function VehicleForm({ vehicle, reach, onClose }: { vehicle: VehicleType | null; reach: number; onClose: () => void }) {
  const qc = useQueryClient(), { notify } = useApp();
  const [name, setName] = useState(vehicle?.name || ""), [active, setActive] = useState(vehicle?.active ?? true), [slabs, setSlabs] = useState<Slab[]>(vehicle?.delivery_slabs || []), [busy, setBusy] = useState(false), [error, setError] = useState("");
  async function save(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError("");
    try {
      await api("/admin/vehicle-types" + (vehicle ? `/${vehicle.id}` : ""), { method: vehicle ? "PUT" : "POST", body: JSON.stringify({ name, active, delivery_slabs: slabs }) });
      await qc.invalidateQueries(); notify(vehicle ? "Vehicle saved." : "Vehicle added."); onClose();
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }
  return (
    <Dialog open onClose={() => { if (!busy) onClose(); }} fullWidth maxWidth="sm">
      <form onSubmit={save}>
        <DialogTitle>{vehicle ? `Edit ${vehicle.name}` : "Add vehicle"}</DialogTitle>
        <DialogContent><Stack spacing={2} sx={{ pt: 1 }}>
          {error && <Alert severity="error">{error}</Alert>}
          <Stack direction="row" gap={2} alignItems="center"><VehicleArt name={name} /><TextField fullWidth required autoFocus label="Vehicle name" value={name} onChange={(e) => setName(e.target.value)} inputProps={{ maxLength: 80 }} /></Stack>
          {!vehicle && <Stack direction="row" gap={1} flexWrap="wrap">{["2 wheeler", "3 wheeler", "4 wheeler", "Mini truck"].map((s) => <Chip key={s} label={s} variant="outlined" onClick={() => setName(s)} />)}</Stack>}
          <h3 className="km-title">Delivery charge by distance</h3>
          <SlabFields value={slabs} onChange={setSlabs} limit={reach ? String(reach) : undefined} />
          <p className="km-help">{slabs.length ? `Beyond the last distance this vehicle is not offered.${reach ? ` Your branches deliver up to ${reach} km.` : ""}` : "Without charges here, the branch charge is used for this vehicle."}</p>
          <FormControlLabel label="In use" control={<Switch checked={active} onChange={(e) => setActive(e.target.checked)} />} />
        </Stack></DialogContent>
        <DialogActions><Button disabled={busy} onClick={onClose}>Cancel</Button><Button type="submit" variant="contained" disabled={busy}>{busy ? "Saving…" : vehicle ? "Save vehicle" : "Add vehicle"}</Button></DialogActions>
      </form>
    </Dialog>
  );
}

function BranchForm({ branch, onClose }: { branch: BranchPricing; onClose: () => void }) {
  const qc = useQueryClient(), { notify } = useApp();
  const [radius, setRadius] = useState(String(Number(branch.radius_km))), [flat, setFlat] = useState(String(Number(branch.delivery_fee))), [slabs, setSlabs] = useState<Slab[]>(branch.delivery_slabs), [busy, setBusy] = useState(false), [error, setError] = useState("");
  const gap = slabs.length > 0 && ends(slabs) !== Number(radius);
  async function save(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError("");
    try {
      await api(`/admin/vehicle-types/branch-pricing/${branch.id}`, { method: "PUT", body: JSON.stringify({ radius_km: radius, delivery_fee: flat, delivery_slabs: slabs }) });
      await qc.invalidateQueries(); notify(`${branch.name}: delivery charge saved.`); onClose();
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }
  return (
    <Dialog open onClose={() => { if (!busy) onClose(); }} fullWidth maxWidth="sm">
      <form onSubmit={save}>
        <DialogTitle>{branch.name}</DialogTitle>
        <DialogContent><Stack spacing={2} sx={{ pt: 1 }}>
          {error && <Alert severity="error">{error}</Alert>}
          <TextField required type="number" label="Delivers up to (km)" value={radius} onChange={(e) => setRadius(e.target.value)} inputProps={{ min: 0.01, max: 500, step: 0.01 }} helperText="Orders from farther away wait for a manager, who sets the charge." />
          {!slabs.length && <TextField required type="number" label="Delivery charge (₹)" value={flat} onChange={(e) => setFlat(e.target.value)} inputProps={{ min: 0, max: 10000, step: 0.01 }} helperText="The same for every distance." />}
          <h3 className="km-title">Or a charge by distance</h3>
          <SlabFields value={slabs} onChange={setSlabs} limit={radius} />
          {gap && <Alert severity="warning">The last distance must be {radius || "…"} km, as far as this branch delivers.</Alert>}
          <p className="km-help">Accepted orders keep their charge.</p>
        </Stack></DialogContent>
        <DialogActions><Button disabled={busy} onClick={onClose}>Cancel</Button><Button disabled={busy || gap} type="submit" variant="contained">{busy ? "Saving…" : "Save charge"}</Button></DialogActions>
      </form>
    </Dialog>
  );
}

export default function VehicleManagement({ branch }: { branch: number }) {
  const types = useQuery({ queryKey: ["vehicle-types"], queryFn: () => api<VehicleType[]>("/admin/vehicle-types") });
  const places = useQuery({ queryKey: ["branch-delivery-pricing", 0], queryFn: () => api<BranchPricing[]>("/admin/vehicle-types/branch-pricing") });
  const shown = (places.data || []).filter((b) => !branch || b.id === branch), page = useLocalPage(shown, String(branch));
  const [form, setForm] = useState<VehicleType | "new" | null>(null), [place, setPlace] = useState<BranchPricing | null>(null);
  const list = types.data || [], inUse = list.filter((t) => t.active), priced = inUse.filter((t) => t.delivery_slabs.length), reach = Math.max(0, ...(places.data || []).map((b) => Number(b.radius_km)));
  const failed = types.error || places.error;
  return (
    <>
      <header className="vehicle-hero">
        <div><h1>Vehicles and delivery charges</h1>
          <strong>{!types.data ? "…" : !inUse.length ? "Add your first vehicle" : priced.length === inUse.length ? "Every vehicle has its charges" : `${inUse.length - priced.length} of ${inUse.length} vehicles ${inUse.length - priced.length === 1 ? "has" : "have"} no charge yet`}</strong>
          <Button startIcon={<Add />} onClick={() => setForm("new")}>Add vehicle</Button></div>
        <div className="vehicle-parade" aria-hidden="true">{["Mini truck", "3 wheeler", "2 wheeler"].map((n) => <VehicleArt key={n} name={n} />)}</div>
      </header>
      <ol className="charge-steps">
        <li><b>1</b><span><strong>Customer orders</strong>{priced.length ? "Checkout shows the lowest and highest charge for the distance." : "Checkout shows the branch charge."}</span></li>
        <li><b>2</b><span><strong>Branch picks the vehicle</strong>While accepting the order in Online orders.</span></li>
        <li><b>3</b><span><strong>Charge is set</strong>The customer sees it at once and can still cancel until packing starts.</span></li>
      </ol>
      {failed && <Alert severity="error" action={<Button color="inherit" onClick={() => { void types.refetch(); void places.refetch(); }}>Try again</Button>}>{failed.message}</Alert>}
      <h2 className="vehicle-h2">Vehicles <small>The same charges for all branches</small></h2>
      {types.isPending ? <Skeleton height={200} /> : <div className="vehicle-grid">
        {list.map((t) => { const short = (places.data || []).filter((b) => t.delivery_slabs.length && ends(t.delivery_slabs) < Number(b.radius_km)); return (
          <article key={t.id} className={t.active ? "" : "off"}>
            <VehicleArt name={t.name} /><header><h3>{t.name}</h3>{!t.active && <Chip size="small" label="Not in use" />}</header>
            {t.delivery_slabs.length ? <Ladder slabs={t.delivery_slabs} /> : <p>No charges yet. The branch charge is used.</p>}
            {t.active && short.length > 0 && <p className="vehicle-short"><WarningAmberOutlined />Stops at {ends(t.delivery_slabs)} km, but {short.length === 1 ? `${short[0].name} delivers` : `${short.length} branches deliver`} farther. It is not offered beyond that.</p>}
            <Button variant={t.active && !t.delivery_slabs.length ? "contained" : "outlined"} onClick={() => setForm(t)} aria-label={`${t.delivery_slabs.length ? "Edit" : "Set charges for"} ${t.name}`}>{t.delivery_slabs.length ? "Edit" : "Set charges"}</Button>
          </article>); })}
      </div>}
      <h2 className="vehicle-h2">Branch charge <small>Used for a vehicle without its own charges</small></h2>
      <div className="vehicle-grid places">{page.rows.map((b) => (
        <article key={b.id}><header><StorefrontOutlined /><h3>{b.name}</h3></header><p>Delivers up to {Number(b.radius_km)} km</p>
          {b.delivery_slabs.length ? <Ladder slabs={b.delivery_slabs} /> : <ol className="km-ladder"><li><span>Any distance</span><b>{charge(b.delivery_fee)}</b></li></ol>}
          <Button variant="outlined" onClick={() => setPlace(b)} aria-label={`Edit charge of ${b.name}`}>Edit</Button></article>
      ))}</div>
      {places.isSuccess && !shown.length && <Alert severity="info">Add a branch first.</Alert>}
      <PageControls pager={page.pager} />
      {form && <VehicleForm vehicle={form === "new" ? null : form} reach={reach} onClose={() => setForm(null)} />}
      {place && <BranchForm branch={place} onClose={() => setPlace(null)} />}
    </>
  );
}
