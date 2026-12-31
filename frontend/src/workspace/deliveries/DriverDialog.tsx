import { useState } from "react";
import { Alert, Button, Dialog, DialogActions, DialogContent, DialogTitle, MenuItem, Stack, TextField, Typography } from "@mui/material";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api, post } from "../../lib/api";
import { useApp } from "../../lib/context";
import type { Branch } from "../../lib/types";

/** A delivery person is a staff account, so only administrators can add one. */
export function DriverDialog({ branch, onClose, onSaved }: { branch: number; onClose: () => void; onSaved?: (id: number) => void }) {
  const { notify } = useApp(), qc = useQueryClient();
  const branches = useQuery({ queryKey: ["branches"], queryFn: () => api<Branch[]>("/branches") });
  const [form, setForm] = useState({ name: "", email: "", password: "", branch: branch ? String(branch) : "" }), [busy, setBusy] = useState(false), [error, setError] = useState("");
  const field = (name: keyof typeof form) => ({ value: form[name], onChange: (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [name]: e.target.value }) });
  const problem = form.name.trim().length < 2 ? "Enter the name." : !/^\S+@\S+\.\S+$/.test(form.email.trim()) ? "Enter an email address. It is used to sign in." : form.password.length < 10 ? "The password needs at least 10 characters." : !form.branch ? "Choose the branch." : "";
  async function save() {
    if (problem) { setError(problem); return; }
    setBusy(true); setError("");
    try {
      const made = await post<{ id: number }>("/admin/users", { name: form.name.trim(), email: form.email.trim(), password: form.password, role: "delivery", branch_id: Number(form.branch) });
      await qc.invalidateQueries();
      notify(`${form.name.trim()} can take deliveries now.`); onSaved?.(made.id); onClose();
    } catch (e) { setError((e as Error).message); setBusy(false); }
  }
  return (
    <Dialog open onClose={() => { if (!busy) onClose(); }} fullWidth maxWidth="xs">
      <DialogTitle>Add a delivery person</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ pt: 1 }}>
          {error && <Alert severity="error">{error}</Alert>}
          <TextField autoFocus required label="Name" {...field("name")} inputProps={{ maxLength: 100 }} />
          <TextField required select label="Branch" {...field("branch")}>{(branches.data || []).map((b) => <MenuItem key={b.id} value={String(b.id)}>{b.name}</MenuItem>)}</TextField>
          <TextField required type="email" label="Email" {...field("email")} inputProps={{ autoComplete: "off" }} />
          <TextField required type="password" label="Password" {...field("password")} inputProps={{ autoComplete: "new-password", maxLength: 128 }} helperText="At least 10 characters" />
          <Typography variant="body2" color="text.secondary">They sign in to the delivery app with this email and password. Without the app, you can send out and finish deliveries here for them.</Typography>
        </Stack>
      </DialogContent>
      <DialogActions><Button disabled={busy} onClick={onClose}>Cancel</Button><Button variant="contained" disabled={busy} onClick={() => void save()}>{busy ? "Saving…" : "Add delivery person"}</Button></DialogActions>
    </Dialog>
  );
}
