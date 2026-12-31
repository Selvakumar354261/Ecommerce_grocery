import { useState } from "react";
import { usePagedList } from "../../components/pagination";
import { Alert, Button, Dialog, DialogActions, DialogContent, DialogTitle, MenuItem, Stack, TextField } from "@mui/material";
import { useQueryClient } from "@tanstack/react-query";
import { api, post } from "../../lib/api";
import { useApp } from "../../lib/context";
import type { Branch, User } from "../../lib/types";
import { useConfirmDialog } from "../../components/ConfirmDialog";
import { DataTable, Status, Heading } from "../shared";

export function Users({ branches, selectedBranch }: { branches: Branch[]; selectedBranch: number }) {
  const { user, notify } = useApp(),
    qc = useQueryClient();
  const [open, setOpen] = useState(false),
    [editing, setEditing] = useState<User | null>(null),
    [name, setName] = useState(""),
    [email, setEmail] = useState(""),
    [password, setPassword] = useState(""),
    [role, setRole] = useState("cashier"),
    [branch, setBranch] = useState(""),
    [passwordOpen, setPasswordOpen] = useState(false),
    [currentPassword, setCurrentPassword] = useState(""),
    [newPassword, setNewPassword] = useState(""),
    [confirmPassword, setConfirmPassword] = useState(""),
    [busy, setBusy] = useState(false);
  const confirmation = useConfirmDialog();
  const query = usePagedList<User>({queryKey:["users",selectedBranch],url:"/admin/users"+(selectedBranch?`?branch_id=${selectedBranch}`:"")});
  function add() {
    setEditing(null);
    setName("");
    setEmail("");
    setPassword("");
    setRole("cashier");
    setBranch(selectedBranch ? String(selectedBranch) : "");
    setOpen(true);
  }
  function edit(u: User) {
    setEditing(u);
    setName(u.name);
    setEmail(u.email || "");
    setPassword("");
    setRole(u.role);
    setBranch(String(u.branch_id || ""));
    setOpen(true);
  }
  async function save() {
    setBusy(true);
    try {
      if (editing)
        await api(`/admin/users/${editing.id}`, {
          method: "PUT",
          body: JSON.stringify({
            name,
            email,
            role,
            branch_id: Number(branch),
            password: password || null,
          }),
        });
      else
        await post("/admin/users", {
          name,
          email,
          password,
          role,
          branch_id: Number(branch),
        });
      setOpen(false);
      setPassword("");
      await qc.invalidateQueries();
      notify(editing ? "Staff credentials updated." : "Staff account created.");
    } catch (err) {
      notify((err as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function changeMyPassword() {
    setBusy(true);
    try {
      await api("/admin/password", {
        method: "PUT",
        body: JSON.stringify({
          current_password: currentPassword,
          new_password: newPassword,
        }),
      });
      setPasswordOpen(false);
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      notify(
        "Your password has been changed. Other administrator sessions were signed out.",
      );
    } catch (err) {
      notify((err as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function toggle(u: User) {
    if (
      !(await confirmation.ask(
        `${u.active ? "Disable" : "Enable"} ${u.name}'s account?`,
        {
          title: `${u.active ? "Disable" : "Enable"} account`,
          confirmLabel: u.active ? "Disable" : "Enable",
          danger: u.active,
        },
      ))
    )
      return;
    try {
      await post(`/admin/users/${u.id}/toggle`);
      await qc.invalidateQueries();
    } catch (err) {
      notify((err as Error).message);
    }
  }
  return (
    <>
      <Heading
        title="People & access"
        subtitle="Every staff account has a clear role and one assigned branch."
        action={
          <Button variant="contained" onClick={add}>
            Add staff member
          </Button>
        }
      />
      {query.isError && <Alert severity="error">{query.error.message}</Alert>}
      <DataTable
        rows={query.data || []}
        columns={[
          { label: "Name", value: (u) => <strong>{u.name}</strong> },
          { label: "Email", value: (u) => u.email },
          { label: "Role", value: (u) => u.role },
          {
            label: "Branch",
            value: (u) =>
              branches.find((b) => b.id === u.branch_id)?.name || "—",
          },
          {
            label: "Status",
            value: (u) => <Status value={u.active ? "active" : "inactive"} />,
          },
          {
            label: "Action",
            value: (u) =>
              u.role === "admin" && u.id === user?.id ? (
                <Button onClick={() => setPasswordOpen(true)}>
                  Change my password
                </Button>
              ) : u.role !== "admin" ? (
                <Stack direction="row" spacing={1}>
                  <Button onClick={() => edit(u)}>Edit credentials</Button>
                  <Button onClick={() => void toggle(u)}>
                    {u.active ? "Disable" : "Enable"}
                  </Button>
                </Stack>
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
        <DialogTitle>
          {editing ? "Edit staff credentials" : "Add staff member"}
        </DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ pt: 1 }}>
            <TextField
              label="Name"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
            <TextField
              label="Email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
            <TextField
              label={
                editing
                  ? "New password (leave blank to keep current)"
                  : "Initial password (10+ characters)"
              }
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              helperText={
                editing
                  ? "Entering a new password signs this employee out of existing sessions."
                  : ""
              }
            />
            <TextField
              select
              label="Role"
              value={role}
              onChange={(e) => setRole(e.target.value)}
            >
              {["manager", "cashier", "inventory", "delivery"].map((r) => (
                <MenuItem key={r} value={r}>
                  {r}
                </MenuItem>
              ))}
            </TextField>
            <TextField
              select
              label="Assigned branch"
              value={branch}
              onChange={(e) => setBranch(e.target.value)}
            >
              {branches.map((b) => (
                <MenuItem key={b.id} value={b.id}>
                  {b.name}
                </MenuItem>
              ))}
            </TextField>
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setOpen(false)}>Cancel</Button>
          <Button
            variant="contained"
            disabled={
              busy ||
              name.trim().length < 2 ||
              !email ||
              (!editing && password.length < 10) ||
              (editing && password.length > 0 && password.length < 10) ||
              !branch
            }
            onClick={() => void save()}
          >
            {editing ? "Save changes" : "Create account"}
          </Button>
        </DialogActions>
      </Dialog>
      <Dialog
        open={passwordOpen}
        onClose={() => setPasswordOpen(false)}
        fullWidth
        maxWidth="xs"
      >
        <DialogTitle>Change my password</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ pt: 1 }}>
            <TextField
              autoFocus
              type="password"
              label="Current password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
            />
            <TextField
              type="password"
              label="New password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              helperText="Use at least 10 characters."
            />
            <TextField
              type="password"
              label="Confirm new password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              error={
                confirmPassword.length > 0 && confirmPassword !== newPassword
              }
              helperText={
                confirmPassword.length > 0 && confirmPassword !== newPassword
                  ? "Passwords do not match."
                  : "Other administrator sessions will be signed out."
              }
            />
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setPasswordOpen(false)}>Cancel</Button>
          <Button
            variant="contained"
            disabled={
              busy ||
              !currentPassword ||
              newPassword.length < 10 ||
              newPassword !== confirmPassword
            }
            onClick={() => void changeMyPassword()}
          >
            Change password
          </Button>
        </DialogActions>
      </Dialog>
    </>
  );
}
