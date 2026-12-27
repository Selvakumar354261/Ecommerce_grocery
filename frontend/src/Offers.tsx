import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Alert, Autocomplete, Box, Button, Chip, Dialog, DialogActions, DialogContent, DialogTitle, FormControlLabel, MenuItem, Paper, Stack, Switch, TextField, Typography } from '@mui/material';
import { api, date, money } from './api';
import { useApp } from './context';
import type { Branch } from './types';
import { PageControls, usePagedList } from './pagination';

type Offer={id:number;name:string;code:string|null;discount_type:'fixed'|'percent';value:string;min_spend:string;max_discount:string|null;branch_ids:number[];product_ids:number[];starts_at:string|null;ends_at:string|null;total_limit:number|null;per_customer_limit:number|null;active:boolean;uses:number;state:string};
type Draft={name:string;code:string;mode:'automatic'|'voucher';discount_type:'fixed'|'percent';value:string;min_spend:string;max_discount:string;branch_ids:number[];product_ids:number[];starts_at:string;ends_at:string;total_limit:string;per_customer_limit:string;active:boolean};
const fresh=():Draft=>({name:'',code:'',mode:'automatic',discount_type:'percent',value:'10',min_spend:'0',max_discount:'',branch_ids:[],product_ids:[],starts_at:'',ends_at:'',total_limit:'',per_customer_limit:'',active:true});
function localTime(value:string|null){if(!value)return '';const d=new Date(value);return new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,16);}
function body(d:Draft){return {name:d.name,code:d.mode==='voucher'?d.code:null,discount_type:d.discount_type,value:d.value,min_spend:d.min_spend||'0',max_discount:d.max_discount||null,branch_ids:d.branch_ids,product_ids:d.product_ids,starts_at:d.starts_at?new Date(d.starts_at).toISOString():null,ends_at:d.ends_at?new Date(d.ends_at).toISOString():null,total_limit:d.total_limit?Number(d.total_limit):null,per_customer_limit:d.per_customer_limit?Number(d.per_customer_limit):null,active:d.active};}
function draftFor(o:Offer):Draft{return {...o,mode:o.code?'voucher':'automatic',code:o.code||'',max_discount:o.max_discount||'',starts_at:localTime(o.starts_at),ends_at:localTime(o.ends_at),total_limit:o.total_limit?.toString()||'',per_customer_limit:o.per_customer_limit?.toString()||''};}

export default function Offers({branches}:{branches:Branch[]}){
  const {catalogue,notify}=useApp();const qc=useQueryClient();
  const [open,setOpen]=useState(false),[editing,setEditing]=useState<number|null>(null),[draft,setDraft]=useState(fresh),[busy,setBusy]=useState(false),[error,setError]=useState('');
  const query=usePagedList<Offer>({queryKey:['admin-offers'],url:'/admin/offers'});
  const set=(field:keyof Draft,value:unknown)=>setDraft(current=>({...current,[field]:value}));
  function edit(offer?:Offer){setDraft(offer?draftFor(offer):fresh());setEditing(offer?.id??null);setError('');setOpen(true);}
  async function save(event:React.FormEvent){event.preventDefault();setBusy(true);setError('');try{await api(`/admin/offers${editing?'/'+editing:''}`,{method:editing?'PUT':'POST',body:JSON.stringify(body(draft))});await qc.invalidateQueries({queryKey:['admin-offers']});setOpen(false);notify('Offer saved. Eligibility is checked by the backend at checkout.');}catch(e){setError((e as Error).message);}finally{setBusy(false);}}
  async function toggle(offer:Offer){setBusy(true);try{await api(`/admin/offers/${offer.id}`,{method:'PUT',body:JSON.stringify({...body(draftFor(offer)),active:!offer.active})});await qc.invalidateQueries({queryKey:['admin-offers']});}catch(e){notify((e as Error).message);}finally{setBusy(false);}}
  return <>
    <Stack direction="row" justifyContent="space-between" alignItems="center" gap={2} sx={{mb:3}}><Box><Typography variant="h4" component="h1">Offers &amp; vouchers</Typography><Typography color="text.secondary">Create online discounts without changing product prices.</Typography></Box><Button variant="contained" onClick={()=>edit()}>Create offer</Button></Stack>
    <Alert severity="info" sx={{mb:3}}>Automatic offers apply at online checkout. Voucher codes are entered by the customer. One offer applies per order: the best eligible automatic discount, or the entered voucher. POS billing is unchanged.</Alert>
    {query.isError&&<Alert severity="error">{query.error.message}<Button onClick={()=>void query.refetch()}>Retry</Button></Alert>}
    {query.isPending&&<Typography>Loading offers...</Typography>}
    {!query.isPending&&!query.data?.length&&<Paper variant="outlined" sx={{p:4,textAlign:'center'}}><Typography variant="h6">Create your first offer</Typography><Typography color="text.secondary" sx={{my:2}}>For example: 10% off rice, or a WELCOME50 voucher for qualifying orders.</Typography><Button onClick={()=>edit()}>Create offer</Button></Paper>}
    <Box sx={{display:'grid',gridTemplateColumns:{xs:'1fr',md:'1fr 1fr'},gap:2}}>{query.data?.map(o=><Paper key={o.id} variant="outlined" sx={{p:3}}>
      <Stack direction="row" justifyContent="space-between" gap={1}><Typography variant="h6">{o.name}</Typography><Chip label={o.state} color={o.state==='active'?'success':'default'}/></Stack>
      <Typography variant="h4" color="primary" sx={{my:2}}>{o.discount_type==='percent'?`${o.value}% off`:`${money(o.value)} off`}</Typography>
      <Typography>{o.code?`Voucher: ${o.code}`:'Applied automatically'}</Typography>
      <Typography variant="body2">Minimum eligible spend: {money(o.min_spend)}{o.max_discount?` · Maximum saving: ${money(o.max_discount)}`:''}</Typography>
      <Typography variant="body2">{o.product_ids.length?`${o.product_ids.length} selected products`:'All products'} · {o.branch_ids.length?`${o.branch_ids.length} selected branches`:'All branches'}</Typography>
      <Typography variant="body2" color="text.secondary">{o.starts_at?date(o.starts_at):'Starts immediately'} → {o.ends_at?date(o.ends_at):'No end date'}</Typography>
      <Typography variant="body2" sx={{my:1}}>Used {o.uses}{o.total_limit?` / ${o.total_limit}`:''} times{o.per_customer_limit?` · ${o.per_customer_limit} per customer`:''}</Typography>
      <Stack direction="row" gap={1}><Button disabled={busy} onClick={()=>edit(o)}>Edit offer</Button><Button disabled={busy} onClick={()=>void toggle(o)}>{o.active?'Pause':'Enable'}</Button></Stack>
    </Paper>)}</Box>
    <PageControls pager={query.pager}/>
    <Dialog open={open} onClose={()=>!busy&&setOpen(false)} fullWidth maxWidth="md"><Box component="form" onSubmit={save}><DialogTitle>{editing?'Edit offer':'Create offer'}</DialogTitle><DialogContent>
      <Stack spacing={3} sx={{pt:1}}>
        <Typography variant="h6">1. Name &amp; discount</Typography>
        <TextField required label="Offer name" value={draft.name} inputProps={{maxLength:120}} onChange={e=>set('name',e.target.value)} placeholder="Weekend rice offer"/>
        <Box sx={{display:'grid',gridTemplateColumns:{xs:'1fr',sm:'1fr 1fr'},gap:2}}>
          <TextField select label="How customers get it" value={draft.mode} onChange={e=>set('mode',e.target.value)}><MenuItem value="automatic">Automatically at checkout</MenuItem><MenuItem value="voucher">Enter a voucher code</MenuItem></TextField>
          {draft.mode==='voucher'&&<TextField required label="Voucher code" value={draft.code} inputProps={{maxLength:40}} onChange={e=>set('code',e.target.value.toUpperCase())} helperText="For example WELCOME50. Letters, numbers, _ and - only."/>}
          <TextField select label="Discount type" value={draft.discount_type} onChange={e=>set('discount_type',e.target.value)}><MenuItem value="percent">Percentage off</MenuItem><MenuItem value="fixed">Fixed amount off</MenuItem></TextField>
          <TextField required type="number" label={draft.discount_type==='percent'?'Discount (%)':'Discount amount (₹)'} value={draft.value} inputProps={{min:.01,max:draft.discount_type==='percent'?99:1000000,step:.01}} onChange={e=>set('value',e.target.value)}/>
        </Box>
        <Typography variant="h6">2. Eligible products &amp; branches</Typography>
        <Autocomplete multiple options={catalogue} value={catalogue.filter(p=>draft.product_ids.includes(p.id))} getOptionLabel={p=>p.name} isOptionEqualToValue={(a,b)=>a.id===b.id} onChange={(_,items)=>set('product_ids',items.map(p=>p.id))} renderInput={p=><TextField {...p} label="Eligible products" helperText="Leave empty for all products. All selling options of selected products qualify."/>}/>
        <Autocomplete multiple options={branches} value={branches.filter(b=>draft.branch_ids.includes(b.id))} getOptionLabel={b=>b.name} isOptionEqualToValue={(a,b)=>a.id===b.id} onChange={(_,items)=>set('branch_ids',items.map(b=>b.id))} renderInput={p=><TextField {...p} label="Eligible branches" helperText="Leave empty for all branches."/>}/>
        <Box sx={{display:'grid',gridTemplateColumns:{xs:'1fr',sm:'1fr 1fr'},gap:2}}><TextField type="number" label="Minimum eligible product spend (₹)" value={draft.min_spend} inputProps={{min:0,step:.01}} onChange={e=>set('min_spend',e.target.value)}/><TextField type="number" label="Maximum discount (₹, optional)" value={draft.max_discount} inputProps={{min:.01,step:.01}} onChange={e=>set('max_discount',e.target.value)}/></Box>
        <Typography variant="h6">3. Dates &amp; usage limits</Typography>
        <Box sx={{display:'grid',gridTemplateColumns:{xs:'1fr',sm:'1fr 1fr'},gap:2}}>
          <TextField type="datetime-local" label="Start (optional)" value={draft.starts_at} slotProps={{inputLabel:{shrink:true}}} onChange={e=>set('starts_at',e.target.value)}/><TextField type="datetime-local" label="End (optional)" value={draft.ends_at} slotProps={{inputLabel:{shrink:true}}} onChange={e=>set('ends_at',e.target.value)}/>
          <TextField type="number" label="Total uses (optional)" value={draft.total_limit} inputProps={{min:1,step:1}} onChange={e=>set('total_limit',e.target.value)}/><TextField type="number" label="Uses per customer (optional)" value={draft.per_customer_limit} inputProps={{min:1,step:1}} onChange={e=>set('per_customer_limit',e.target.value)}/>
        </Box>
        <FormControlLabel label="Enable this offer" control={<Switch checked={draft.active} onChange={e=>set('active',e.target.checked)}/>}/>
        <Alert severity="info">Blank dates mean immediate start / no expiry. Times use your device timezone. Usage is consumed when an order is placed, including orders cancelled later. Discounts exclude delivery charges and leave at least ₹0.01 payable for products. Past orders keep their saved discount when an offer is edited.</Alert>
        {error&&<Alert severity="error">{error}</Alert>}
      </Stack>
    </DialogContent><DialogActions><Button disabled={busy} onClick={()=>setOpen(false)}>Cancel</Button><Button type="submit" variant="contained" disabled={busy}>{busy?'Saving...':'Save offer'}</Button></DialogActions></Box></Dialog>
  </>;
}
