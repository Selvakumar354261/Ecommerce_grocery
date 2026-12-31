import { useEffect, useState } from "react";
import ReferralRewardSettings from "./ReferralRewardSettings";
import PurchaseRewardSettings from "./PurchaseRewardSettings";
import { Alert, Button, Paper, TextField, Typography } from "@mui/material";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../../lib/api";
import { useApp } from "../../lib/context";
import { Heading } from "../shared";
import { UnitsPanel } from "../products/Units";

export function Settings() {
  const { notify } = useApp(),
    qc = useQueryClient();
  const [hours, setHours] = useState("1"),
    [busy, setBusy] = useState(false);
  const query = useQuery({
    queryKey: ["reservation-settings"],
    queryFn: () =>
      api<{ reservation_hours: number }>("/admin/settings/reservations"),
  });
  useEffect(() => {
    if (query.data) setHours(String(query.data.reservation_hours));
  }, [query.data]);
  async function save() {
    setBusy(true);
    try {
      await api("/admin/settings/reservations", {
        method: "PUT",
        body: JSON.stringify({ reservation_hours: Number(hours) }),
      });
      await qc.invalidateQueries({ queryKey: ["reservation-settings"] });
      notify(
        "Reservation duration updated. New online orders will use this duration.",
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
        title="Settings"
        subtitle="Units, rewards, order holding time and other rules for the whole business."
      />
      <UnitsPanel />
      <ReferralRewardSettings />
      <PurchaseRewardSettings />
      {query.isError && <Alert severity="error">{query.error.message}</Alert>}
      <Paper variant="outlined" sx={{ p: 3, maxWidth: 620 }}>
        <Typography variant="h6">Online order reservation</Typography>
        <Typography color="text.secondary" sx={{ mt: 1, mb: 3 }}>
          The branch must confirm a newly placed order within this period. After
          it expires, its reserved stock is released.
        </Typography>
        <TextField
          fullWidth
          type="number"
          label="Reservation duration (hours)"
          value={hours}
          onChange={(e) => setHours(e.target.value)}
          inputProps={{ min: 1, max: 168, step: 1 }}
          error={
            Number(hours) < 1 ||
            Number(hours) > 168 ||
            !Number.isInteger(Number(hours))
          }
          helperText="Allowed range: 1–168 hours (up to 7 days). This applies to new orders only."
        />
        <Button
          variant="contained"
          sx={{ mt: 2 }}
          disabled={
            busy ||
            Number(hours) < 1 ||
            Number(hours) > 168 ||
            !Number.isInteger(Number(hours))
          }
          onClick={() => void save()}
        >
          {busy ? "Saving…" : "Save reservation duration"}
        </Button>
      </Paper>
    </>
  );
}
