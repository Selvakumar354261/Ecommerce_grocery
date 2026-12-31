import { useState } from 'react';
import { Alert, Button, Dialog, DialogActions, DialogContent, DialogTitle, Stack, TextField, Typography } from '@mui/material';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, key, post, quantity, upload } from '../../lib/api';
import type { Branch } from '../../lib/types';
import { useApp } from '../../lib/context';
import { PageControls, useLocalPage } from '../../components/pagination';

type Entry={variant_id:number;expected:string;quantity:string;sku:string;name:string;unit:string;change:string};
export default function InventoryBulkImport({branch}:{branch:number}){
  const {notify}=useApp(),qc=useQueryClient();
  const [open,setOpen]=useState(false),[items,setItems]=useState<Entry[]>([]),[reason,setReason]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState('');
  const page=useLocalPage(items);
  const branches=useQuery({queryKey:['branches'],queryFn:()=>api<Branch[]>('/branches'),enabled:open});
  const selectedBranch=branches.data?.find(item=>item.id===branch);
  async function select(file:File){
    setBusy(true);setError('');setItems([]);
    try{const result=await upload<{items:Entry[]}>(`/inventory/import-preview?branch_id=${branch}`,file);setItems(result.items);}
    catch(e){setError((e as Error).message);}finally{setBusy(false);}
  }
  async function save(){
    setBusy(true);setError('');
    try{const result=await post<{changed:number}>('/inventory/bulk-import',{branch_id:branch,reason,items:items.map(({variant_id,expected,quantity})=>({variant_id,expected,quantity}))},key());await qc.invalidateQueries();setOpen(false);notify(`${result.changed} stock entries updated.`);}
    catch(e){setError((e as Error).message);}finally{setBusy(false);}
  }
  return <>
    <span title={!branch?'Select a specific branch to import stock.':undefined}><Button variant="contained" disabled={!branch} onClick={()=>{setItems([]);setReason('');setError('');setOpen(true);}}>Bulk update stock</Button></span>
    <Dialog open={open} onClose={()=>{if(!busy)setOpen(false);}} fullWidth maxWidth="md">
      <DialogTitle>Bulk update stock</DialogTitle>
      <DialogContent><Stack spacing={2} sx={{pt:1}}>
        <Stack spacing={0.5} sx={{p:2,bgcolor:'action.hover',border:'1px solid',borderColor:'divider',borderRadius:2}}>
          <Typography variant="overline" color="text.secondary">Updating stock for</Typography>
          <Typography variant="h6">{selectedBranch?.name || `Branch #${branch}`}</Typography>
          {selectedBranch?.address&&<Typography variant="body2" color="text.secondary">{selectedBranch.address}</Typography>}
          {branches.isError&&<Alert severity="error" action={<Button onClick={()=>void branches.refetch()}>Retry</Button>}>Could not load branch details.</Alert>}
          <Typography variant="caption">Stock changes apply only to this branch.</Typography>
        </Stack>
        <Alert severity="info">Download the current branch template. Edit only new_on_hand with the total stock quantity, not the quantity to add. Blank cells are skipped; enter 0 to set zero. Keep SKU, unit, branch and current_on_hand unchanged. Reserved and damaged quantities are protected.</Alert>
        <Stack direction={{xs:'column',sm:'row'}} spacing={1}>
          <Button component="a" href={`/api/v1/inventory/import-template?branch_id=${branch}`} variant="outlined">Download Excel template</Button>
          <Button component="label" variant="outlined" disabled={busy}>Upload and preview<input hidden type="file" accept=".xlsx" onChange={e=>{const file=e.target.files?.[0];if(file)void select(file);e.target.value='';}}/></Button>
        </Stack>
        {busy&&<Typography>Processing…</Typography>}
        {error&&<Alert severity="error" sx={{whiteSpace:'pre-wrap'}}>{error}</Alert>}
        {!!items.length&&<>
          <Typography>{items.length} items validated. Nothing is saved until you confirm below.</Typography>
          {page.rows.map(item=><Stack key={item.variant_id} spacing={0.5} sx={{p:1.5,border:'1px solid',borderColor:'divider',borderRadius:2}}>
            <Typography fontWeight={600}>{item.name}</Typography><Typography variant="caption">{item.sku} · {item.unit}</Typography>
            <Typography>On-hand: {quantity(item.expected)} → {quantity(item.quantity)} (change: {quantity(item.change)})</Typography>
          </Stack>)}
          <PageControls pager={page.pager}/>
          <TextField label="Reason for stock update" required value={reason} onChange={e=>setReason(e.target.value)} inputProps={{maxLength:500}}/>
          <Alert severity="warning">Confirming replaces the on-hand totals shown above. All rows are checked again; if stock changed, the entire import is rejected.</Alert>
        </>}
      </Stack></DialogContent>
      <DialogActions><Button disabled={busy} onClick={()=>setOpen(false)}>Cancel</Button><Button variant="contained" disabled={busy||!items.length||reason.trim().length<3} onClick={()=>void save()}>Confirm stock update</Button></DialogActions>
    </Dialog>
  </>;
}
