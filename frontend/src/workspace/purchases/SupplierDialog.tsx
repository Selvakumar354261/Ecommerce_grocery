import { useEffect, useState } from "react";
import { Alert, Button, Dialog, DialogActions, DialogContent, DialogTitle, Stack, TextField } from "@mui/material";
import { useQueryClient } from "@tanstack/react-query";
import { api, post } from "../../lib/api";
import { PartyAdditionalFields, emptyPartyExtra } from "../AdditionalFields";
import type { PartyExtra } from "../AdditionalFields";

export type Supplier = { id: number; name: string; phone: string; address: string; gstin: string; products: number; last_purchase: string | null };
export type SupplierStart = { id?: number; name?: string; gstin?: string };

/** Adds a supplier, or edits one when an id is given. */
export function SupplierDialog({ start, onClose, onSaved }: { start: SupplierStart; onClose: () => void; onSaved: (id: number) => void }) {
  const qc = useQueryClient();
  const [name, setName] = useState(start.name || ""), [phone, setPhone] = useState("");
  const [details, setDetails] = useState<PartyExtra>({ ...emptyPartyExtra(), gstin: start.gstin || "" });
  const [loading, setLoading] = useState(!!start.id), [busy, setBusy] = useState(false), [error, setError] = useState("");
  useEffect(() => {
    if (!start.id) return;
    let open = true;
    api<{ name: string; phone: string; address: string; details: PartyExtra | null }>(`/admin/suppliers/${start.id}`).then((data) => {
      if (!open) return;
      setName(data.name); setPhone(data.phone);
      setDetails({ ...emptyPartyExtra(), ...data.details, address: data.details?.address || data.address });
      setLoading(false);
    }).catch((e) => { if (open) setError((e as Error).message); });
    return () => { open = false; };
  }, [start.id]);
  async function save() {
    setBusy(true); setError("");
    try {
      const body = { name: name.trim(), phone, address: details.address, details };
      const saved = start.id ? await api<{ id: number }>(`/admin/suppliers/${start.id}`, { method: "PUT", body: JSON.stringify(body) }) : await post<{ id: number }>("/suppliers", body);
      await qc.invalidateQueries({ queryKey: ["suppliers"] });
      onSaved(saved.id);
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }
  return (
    <Dialog open onClose={() => { if (!busy) onClose(); }} fullWidth maxWidth="sm">
      <DialogTitle>{start.id ? "Edit supplier" : "Add supplier"}</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ pt: 1 }}>
          {error && <Alert severity="error">{error}</Alert>}
          <TextField label="Supplier name" required autoFocus disabled={loading} value={name} onChange={(e) => setName(e.target.value)} inputProps={{ maxLength: 180 }} />
          <TextField label="Phone" type="tel" disabled={loading} value={phone} onChange={(e) => setPhone(e.target.value)} inputProps={{ maxLength: 30 }} />
          {!loading && <PartyAdditionalFields value={details} onChange={setDetails} />}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button disabled={busy} onClick={onClose}>Cancel</Button>
        <Button variant="contained" disabled={busy || loading || name.trim().length < 2} onClick={() => void save()}>{start.id ? "Save supplier" : "Add supplier"}</Button>
      </DialogActions>
    </Dialog>
  );
}
