import { useState } from "react";
import { Link } from "react-router-dom";
import { PageControls, useLocalPage } from "../../components/pagination";
import { Alert, Button, Chip, Dialog, DialogActions, DialogContent, DialogTitle, MenuItem, Paper, Stack, TextField, Typography } from "@mui/material";
import StorefrontOutlined from "@mui/icons-material/StorefrontOutlined";
import { useQueryClient } from "@tanstack/react-query";
import { api, post } from "../../lib/api";
import { useApp } from "../../lib/context";
import type { Branch } from "../../lib/types";
import { Heading } from "../shared";

const emptyBranch = {
  name: "",
  address: "",
  latitude: "",
  longitude: "",
  radius_km: "12",
  hours: "09:00–21:00",
  gstin: "",
  accepting_orders: true,
  active: true,
};

export function Branches({ branches }: { branches: Branch[] }) {
  const branchPage=useLocalPage(branches);
  const [stockLocationName,setStockLocationName]=useState('');
  const { notify } = useApp(),
    qc = useQueryClient();
  const [open, setOpen] = useState(false),
    [editing, setEditing] = useState<number | null>(null),
    [form, setForm] = useState(emptyBranch),
    [busy, setBusy] = useState(false);
  async function save() {
    setBusy(true);
    try {
      const data = {
        ...form,
        stock_location_name:stockLocationName,
        latitude: Number(form.latitude),
        longitude: Number(form.longitude),
      };
      if (editing)
        await api(`/admin/branches/${editing}`, {
          method: "PUT",
          body: JSON.stringify(data),
        });
      else await post("/admin/branches", data);
      setOpen(false);
      await qc.invalidateQueries();
      notify("Branch saved.");
    } catch (err) {
      notify((err as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function edit(b: Branch) {
    setBusy(true);
    try {
    const details=await api<{stock_location_name:string}>(`/admin/branches/${b.id}/details`);
    setStockLocationName(details.stock_location_name);
    setEditing(b.id);
    setForm({
      name: b.name,
      address: b.address,
      latitude: String(b.latitude),
      longitude: String(b.longitude),
      radius_km: String(b.radius_km),
      hours: b.hours,
      gstin: b.gstin || "",
      accepting_orders: b.accepting_orders,
      active: b.active,
    });
    setOpen(true);
    }catch(err){notify((err as Error).message);}finally{setBusy(false);}
  }
  return (
    <>
      <Heading
        title="Branch management"
        subtitle="Configure locations, delivery coverage, and online order availability. Delivery charges are set in Vehicles."
        action={
          <Button
            variant="contained"
            onClick={() => {
              setEditing(null);
              setStockLocationName('');
              setForm(emptyBranch);
              setOpen(true);
            }}
          >
            Add branch
          </Button>
        }
      />
      <div className="branch-grid branch-management-grid">
        {branchPage.rows.map((b) => (
          <Paper key={b.id} variant="outlined" className="branch-management-card">
            <div className="branch-card-header">
              <span className="branch-card-icon"><StorefrontOutlined /></span>
              <Chip size="small" label={!b.active ? "Inactive" : b.accepting_orders ? "Accepting orders" : "Orders paused"}
                color={!b.active ? "default" : b.accepting_orders ? "success" : "warning"} variant="outlined" />
            </div>
            <Typography variant="h6">{b.name}</Typography>
            <Typography className="branch-card-address" color="text.secondary">
              {b.address}
            </Typography>
            <dl className="branch-card-details">
              <div><dt>Opening hours</dt><dd>{b.hours}</dd></div>
              <div><dt>Delivery radius</dt><dd>{Number(b.radius_km)} km</dd></div>
              <div><dt>GSTIN</dt><dd>{b.gstin || "Not added"}</dd></div>
              <div><dt>Delivery pricing</dt><dd><Link to="/workspace/vehicles">Manage charges</Link></dd></div>
            </dl>
            <div className="branch-card-footer">
              <Button size="small" component="a" href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${b.latitude},${b.longitude}`)}`} target="_blank" rel="noopener noreferrer">View location ↗</Button>
              <Button variant="outlined" disabled={busy} onClick={() => void edit(b)}>
                Edit branch
              </Button>
            </div>
          </Paper>
        ))}
      </div>
      {!branches.length && <Alert severity="info">No branches yet. Add your first branch to configure its location and delivery coverage.</Alert>}
      <PageControls pager={branchPage.pager}/>
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        fullWidth
        maxWidth="sm"
      >
        <DialogTitle>{editing ? "Edit branch" : "Add branch"}</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ pt: 1 }}>
            <TextField label="Stock location / godown name (optional)" value={stockLocationName} onChange={e=>setStockLocationName(e.target.value)} inputProps={{maxLength:260}} helperText="Saved with this branch. Does not move existing stock."/>
            {(
              [
                "name",
                "address",
                "latitude",
                "longitude",
                "radius_km",
                "hours",
              ] as const
            ).map((k) => (
              <TextField
                key={k}
                label={
                  {
                    name: "Branch name",
                    address: "Branch address",
                    latitude: "Latitude",
                    longitude: "Longitude",
                    radius_km: "Delivery radius in km",
                    hours: "Displayed operating hours",
                  }[k]
                }
                value={form[k]}
                onChange={(e) => setForm({ ...form, [k]: e.target.value })}
              />
            ))}
            <TextField label="GSTIN (optional)" value={form.gstin} onChange={(e) => setForm({ ...form, gstin: e.target.value.toUpperCase().replace(/\s/g, "") })} inputProps={{ maxLength: 15, autoCapitalize: "characters", spellCheck: false }} helperText="15 characters, from your GST certificate. Printed on this branch's receipts." />
            <Alert severity="info">Delivery charges are set in <Link to="/workspace/vehicles">Vehicles</Link>. Saving here does not change them.</Alert>
            <TextField
              select
              label="Online orders"
              value={String(form.accepting_orders)}
              onChange={(e) =>
                setForm({
                  ...form,
                  accepting_orders: e.target.value === "true",
                })
              }
            >
              <MenuItem value="true">Accepting orders</MenuItem>
              <MenuItem value="false">Paused</MenuItem>
            </TextField>
            <Typography variant="caption">
              Hours are displayed to customers. Use the accepting orders control
              to open or pause checkout.
            </Typography>
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setOpen(false)}>Cancel</Button>
          <Button
            variant="contained"
            disabled={
              busy ||
              !form.name ||
              !form.address ||
              !form.latitude ||
              !form.longitude
            }
            onClick={() => void save()}
          >
            Save branch
          </Button>
        </DialogActions>
      </Dialog>
    </>
  );
}
