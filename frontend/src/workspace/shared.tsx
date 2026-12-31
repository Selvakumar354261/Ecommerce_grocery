import { useState } from "react";
import { PageControls, pagerFor } from "../components/pagination";
import { Button, Chip, Paper, Stack, Table, TableBody, TableCell, TableContainer, TableHead, TableRow, Typography } from "@mui/material";




export type RecordData = Record<string, unknown>;

type Column<T> = { label: string; value: (row: T) => React.ReactNode };

export function DataTable<T>({
  rows,
  columns,
  responsive = false,
  paginate = true,
}: {
  rows: T[];
  columns: Column<T>[];
  responsive?: boolean;
  paginate?: boolean;
}) {
  const [page,setPage]=useState(1),[size,setSize]=useState(25);
  const remote=paginate ? pagerFor(rows) : undefined;
  const localPage=Math.min(page,Math.max(1,Math.ceil(rows.length/size)));
  const displayed=!paginate||remote?rows:rows.slice((localPage-1)*size,localPage*size);
  const pager=remote||{page:localPage,size,total:rows.length,setPage,setSize:(value:number)=>{setSize(value);setPage(1);}};
  return (
    <>
    <TableContainer component={Paper} variant="outlined" className={responsive ? "customer-directory-table" : undefined}>
      <Table size="small">
        <TableHead>
          <TableRow>
            {columns.map((c) => (
              <TableCell key={c.label}>{c.label}</TableCell>
            ))}
          </TableRow>
        </TableHead>
        <TableBody>
          {displayed.map((r, i) => (
            <TableRow key={i} hover>
              {columns.map((c) => (
                <TableCell key={c.label} data-label={c.label}>{responsive ? <div>{c.value(r)}</div> : c.value(r)}</TableCell>
              ))}
            </TableRow>
          ))}
          {!rows.length && (
            <TableRow>
              <TableCell
                colSpan={columns.length}
                sx={{ py: 5, textAlign: "center", color: "text.secondary" }}
              >
                {remote?.loading ? "Loading records…" : "No records yet."}
              </TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>
    </TableContainer>
    {paginate&&<PageControls pager={pager}/>}
    </>
  );
}

export function Status({ value }: { value: string }) {
  return (
    <Chip
      size="small"
      label={value.replaceAll("_", " ")}
      color={
        ["paid", "received", "completed", "active"].includes(value)
          ? "success"
          : value === "approval_pending"
            ? "warning"
            : value === "rejected"
              ? "error"
              : ["cancelled", "inactive"].includes(value)
                ? "default"
                : "primary"
      }
      variant="outlined"
    />
  );
}

export function Heading({
  title,
  subtitle,
  action,
}: {
  title: string;
  subtitle: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="workspace-heading">
      <div>
        <Typography variant="h4" component="h1">{title}</Typography>
        <Typography color="text.secondary" sx={{ mt: 1 }}>
          {subtitle}
        </Typography>
      </div>
      {title === "Branch inventory" ? (
        <Stack direction={{ xs: "column", sm: "row" }} spacing={1}>
          <Button
            href="/api/v1/inventory/barcode-sheet"
            target="_blank"
            rel="noopener noreferrer"
            variant="outlined"
          >
            Barcode labels
          </Button>
          {action}
        </Stack>
      ) : (
        action
      )}
    </div>
  );
}
