import { usePagedList } from "../../components/pagination";
import { Alert, Typography } from "@mui/material";
import { date } from "../../lib/api";
import type { RecordData } from "../shared";
import { DataTable, Heading } from "../shared";

export function AuditPage() {
  const query = usePagedList<{id:number;actor_id:number|null;action:string;reference:string;details:RecordData;created_at:string}>({queryKey:["audit"],url:"/admin/audit"});
  return (
    <>
      <Heading
        title="Audit history"
        subtitle="A traceable, paginated record of significant changes."
      />
      {query.isError && <Alert severity="error">{query.error.message}</Alert>}
      <DataTable
        rows={query.data || []}
        columns={[
          { label: "Time", value: (a) => date(a.created_at) },
          { label: "Actor ID", value: (a) => a.actor_id || "System" },
          { label: "Action", value: (a) => <strong>{a.action}</strong> },
          { label: "Reference", value: (a) => a.reference },
          {
            label: "Details",
            value: (a) => (
              <Typography variant="caption">
                {Object.entries(a.details)
                  .map(([k, v]) => `${k}: ${String(v)}`)
                  .join(" · ") || "—"}
              </Typography>
            ),
          },
        ]}
      />
    </>
  );
}
