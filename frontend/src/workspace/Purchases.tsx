import { useState } from "react";
import { usePagedList } from "../pagination";
import { Alert, Button, Dialog, DialogActions, DialogContent, DialogTitle, MenuItem, Stack, TextField, Typography } from "@mui/material";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api, key, money, post, quantity } from "../api";
import { useApp } from "../context";
import type { Product } from "../types";
import { PartyAdditionalFields, emptyPartyExtra } from "../AdditionalFields";
import { DataTable, Status, Heading } from "./shared";


type Supplier = { id: number; name: string; phone: string; address: string };

export type Purchase = {
  id: number;
  branch_name: string;
  name: string;
  supplier: string;
  quantity: string;
  received: string;
  unit_cost: string;
  selling_price: string;
  profit_per_unit: string;
  margin_percent: string;
  status: string;
};

export function Purchases({ branch }: { branch: number }) {
  const [supplierDetails,setSupplierDetails]=useState(emptyPartyExtra);
  const [editingSupplier,setEditingSupplier]=useState<number|null>(null);
  const { user, catalogue, notify } = useApp(),
    qc = useQueryClient();
  const [open, setOpen] = useState(false),
    [supplierOpen, setSupplierOpen] = useState(false),
    [supplier, setSupplier] = useState(""),
    [variant, setVariant] = useState(""),
    [qty, setQty] = useState("10"),
    [cost, setCost] = useState(""),
    [busy, setBusy] = useState(false),
    [receive, setReceive] = useState<Purchase | null>(null),
    [received, setReceived] = useState("1"),
    [receivedCost, setReceivedCost] = useState("1"),
    [name, setName] = useState(""),
    [phone, setPhone] = useState("");
  const suppliers = useQuery({
    queryKey: ["suppliers"],
    queryFn: () => api<Supplier[]>("/suppliers"),
  });
  const purchaseCatalogue=useQuery({
    queryKey:['purchase-product-catalogue'],
    queryFn:()=>api<Product[]>('/catalogue'),
    enabled:open,
    staleTime:0,
  });
  const purchaseProducts=purchaseCatalogue.data||catalogue;
  const purchaseVariant=purchaseProducts.flatMap(p=>p.variants).find(v=>v.id===Number(variant));
  const query = usePagedList<Purchase>({queryKey:["purchases",branch],url:branch?`/purchases?branch_id=${branch}`:"/purchases"});
  async function save() {
    if (!branch) {
      notify("Select a specific branch before creating a purchase.");
      return;
    }
    setBusy(true);
    try {
      await post(
        "/purchases",
        {
          branch_id: branch,
          supplier_id: Number(supplier),
          variant_id: Number(variant),
          quantity: qty,
          unit_cost: cost,
        },
        key(),
      );
      setOpen(false);
      await qc.invalidateQueries();
      notify("Purchase order created. Stock changes only when received.");
    } catch (err) {
      notify((err as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function saveSupplier() {
    setBusy(true);
    try {
      const payload={name,phone,address:supplierDetails.address,details:supplierDetails};
      if(editingSupplier) await api(`/admin/suppliers/${editingSupplier}`,{method:'PUT',body:JSON.stringify(payload)});
      else await post("/suppliers", payload);
      setSupplierOpen(false);
      setName("");
      await qc.invalidateQueries();
    } catch (err) {
      notify((err as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function editSupplier(selectedSupplier=supplier) {
    if(!selectedSupplier)return;
    setBusy(true);
    try {
      const data=await api<{id:number;name:string;phone:string;address:string;details:ReturnType<typeof emptyPartyExtra>|null}>(`/admin/suppliers/${selectedSupplier}`);
      setEditingSupplier(data.id);setName(data.name);setPhone(data.phone);setSupplierDetails({...emptyPartyExtra(),...data.details,address:data.details?.address||data.address});setSupplierOpen(true);
    }catch(err){notify((err as Error).message);}finally{setBusy(false);}
  }
  async function accept() {
    if (!receive) return;
    setBusy(true);
    try {
      await post(
        `/purchases/${receive.id}/receive`,
        { quantity: received, unit_cost: receivedCost },
        key(),
      );
      setReceive(null);
      await qc.invalidateQueries();
      notify(
        "Accepted quantity and buying price recorded. Branch inventory updated.",
      );
    } catch (err) {
      notify((err as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <Heading
        title="Purchasing & goods receiving"
        subtitle="Record buying prices, receive goods, and compare cost with the current selling price."
        action={
          <Stack direction="row" spacing={1}>
            {user?.role === "admin" && (
              <Button variant="outlined" onClick={() => {setEditingSupplier(null);setName('');setPhone('');setSupplierDetails(emptyPartyExtra());setSupplierOpen(true);}}>
                Add / edit supplier
              </Button>
            )}
            {user?.role !== "inventory" && (
              <Button variant="contained" onClick={() => {setCost('');setVariant('');setOpen(true);}}>
                New purchase
              </Button>
            )}
          </Stack>
        }
      />
      {query.isError && <Alert severity="error">{query.error.message}</Alert>}
      <DataTable
        rows={query.data || []}
        columns={[
          { label: "Purchase", value: (p) => `PO-${p.id}` },
          { label: "Supplier", value: (p) => p.supplier },
          { label: "Product", value: (p) => p.name },
          { label: "Ordered", value: (p) => quantity(p.quantity) },
          { label: "Received", value: (p) => quantity(p.received) },
          { label: "Buying price", value: (p) => money(p.unit_cost) },
          { label: "Selling price", value: (p) => money(p.selling_price) },
          {
            label: "Profit / unit",
            value: (p) => (
              <>
                <strong>{money(p.profit_per_unit)}</strong>
                <Typography variant="caption" display="block">
                  {p.margin_percent}% margin
                </Typography>
              </>
            ),
          },
          { label: "Status", value: (p) => <Status value={p.status} /> },
          {
            label: "Action",
            value: (p) =>
              p.status !== "received" ? (
                <Button
                  onClick={() => {
                    setReceive(p);
                    setReceived(
                      String(Number(p.quantity) - Number(p.received)),
                    );
                    setReceivedCost(p.unit_cost);
                  }}
                >
                  Receive
                </Button>
              ) : null,
          },
        ]}
      />
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        fullWidth
        maxWidth="sm"
      >
        <DialogTitle>Create purchase order</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ pt: 1 }}>
            {purchaseCatalogue.isError&&<Alert severity="error">Could not fetch current product prices. <Button onClick={()=>void purchaseCatalogue.refetch()}>Retry</Button></Alert>}
            <TextField
              select
              label="Supplier"
              value={supplier}
              onChange={(e) => setSupplier(e.target.value)}
            >
              {suppliers.data?.map((s) => (
                <MenuItem key={s.id} value={s.id}>
                  {s.name}
                </MenuItem>
              ))}
            </TextField>
            <TextField
              select
              label="Product variant"
              value={variant}
              onChange={(e) => setVariant(e.target.value)}
            >
              {purchaseProducts.flatMap((p) =>
                p.variants.map((v) => (
                  <MenuItem key={v.id} value={v.id}>
                    {p.name} · {v.label}
                  </MenuItem>
                )),
              )}
            </TextField>
            <TextField
              label="Quantity"
              type="number"
              value={qty}
              onChange={(e) => setQty(e.target.value)}
              inputProps={{ min: 0.001, step: 0.001 }}
            />
            <TextField
              label={purchaseVariant?`Buying price per ${purchaseVariant.unit}`:'Buying price per unit'}
              required
              type="number"
              value={cost}
              onChange={(e) => setCost(e.target.value)}
              inputProps={{ min: 0.01, step: 0.01 }}
            />
            <TextField
              label={purchaseVariant?`Selling price per ${purchaseVariant.unit}`:'Selling price per unit'}
              value={purchaseCatalogue.isFetching?'Loading current price...':purchaseVariant?money(purchaseVariant.price):''}
              placeholder="Select a product first"
              slotProps={{input:{readOnly:true}}}
              helperText="Automatically fetched from Products. This purchase does not change the selling price."
            />
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setOpen(false)}>Cancel</Button>
          <Button
            variant="contained"
            disabled={
              busy ||
              !supplier ||
              !variant ||
              !purchaseVariant || purchaseCatalogue.isFetching || purchaseCatalogue.isError ||
              Number(qty) <= 0 ||
              Number(cost) <= 0
            }
            onClick={() => void save()}
          >
            Create purchase
          </Button>
        </DialogActions>
      </Dialog>
      <Dialog
        open={supplierOpen}
        onClose={() => setSupplierOpen(false)}
        fullWidth
        maxWidth="sm"
      >
        <DialogTitle>{editingSupplier?'Edit supplier':'Add supplier'}</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ pt: 1 }}>
            <TextField select label="Supplier" value={editingSupplier?String(editingSupplier):''} disabled={busy} onChange={e=>{if(e.target.value)void editSupplier(e.target.value);else{setEditingSupplier(null);setName('');setPhone('');setSupplierDetails(emptyPartyExtra());}}}>
              <MenuItem value="">Create a new supplier</MenuItem>{suppliers.data?.map(s=><MenuItem key={s.id} value={String(s.id)}>{s.name}</MenuItem>)}
            </TextField>
            <TextField
              label="Supplier name"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
            <TextField
              label="Phone"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
            />
            <PartyAdditionalFields value={supplierDetails} onChange={setSupplierDetails}/>
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setSupplierOpen(false)}>Cancel</Button>
          <Button
            variant="contained"
            disabled={busy || name.length < 2}
            onClick={() => void saveSupplier()}
          >
            {editingSupplier?'Save supplier':'Add supplier'}
          </Button>
        </DialogActions>
      </Dialog>
      <Dialog open={!!receive} onClose={() => setReceive(null)}>
        <DialogTitle>Receive PO-{receive?.id}</DialogTitle>
        <DialogContent>
          <Stack spacing={2}>
            <Alert severity="info">
              Receive accepted sellable goods only. Record damaged goods
              separately through inventory.
            </Alert>
            <TextField
              type="number"
              label="Accepted quantity"
              value={received}
              onChange={(e) => setReceived(e.target.value)}
              inputProps={{ min: 0.001, step: 0.001 }}
            />
            <TextField
              type="number"
              label="Actual buying price per unit"
              value={receivedCost}
              onChange={(e) => setReceivedCost(e.target.value)}
              inputProps={{ min: 0.01, step: 0.01 }}
              helperText={
                receive && Number(receive.received) > 0
                  ? "Fixed after the first partial receipt"
                  : "Confirm the supplier invoice price"
              }
            />
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setReceive(null)}>Cancel</Button>
          <Button
            variant="contained"
            disabled={
              busy || Number(received) <= 0 || Number(receivedCost) <= 0
            }
            onClick={() => void accept()}
          >
            Receive goods
          </Button>
        </DialogActions>
      </Dialog>
    </>
  );
}
