import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Alert, Button, FormControlLabel, Paper, Stack, Switch, TextField, Typography } from '@mui/material';
import { api } from '../../lib/api';
import { useApp } from '../../lib/context';

type Rules={enabled:boolean;retailer_minimum_bill_amount:string;wholesaler_minimum_bill_amount:string;retailer_percentage:string;wholesaler_percentage:string};
export default function PurchaseRewardSettings(){
  const {notify}=useApp();
  const query=useQuery({queryKey:['purchase-reward-settings'],queryFn:()=>api<Rules>('/admin/settings/purchase-rewards'),refetchOnWindowFocus:false});
  const [form,setForm]=useState<Rules>({enabled:false,retailer_minimum_bill_amount:'0',wholesaler_minimum_bill_amount:'0',retailer_percentage:'0',wholesaler_percentage:'0'});
  const [busy,setBusy]=useState(false),[error,setError]=useState('');
  useEffect(()=>{if(query.data)setForm(query.data);},[query.data]);
  async function save(){setBusy(true);setError('');try{
    await api('/admin/settings/purchase-rewards',{method:'PUT',body:JSON.stringify(form)});
    await query.refetch();notify('Purchase reward settings saved. New bills use these rules.');
  }catch(e){setError((e as Error).message);}finally{setBusy(false);}}
  return <Paper variant="outlined" sx={{p:3,mb:3,maxWidth:720}}><Stack spacing={2}>
    <Typography variant="h6">Purchase rewards for customers</Typography>
    <Typography color="text.secondary">Credit the buyer's wallet on every qualifying POS bill. Separate from referral rewards. No ration card or referrer is required.</Typography>
    {(error||query.isError)&&<Alert severity="error">{error||query.error?.message}</Alert>}
    <FormControlLabel control={<Switch checked={form.enabled} disabled={busy} onChange={e=>setForm({...form,enabled:e.target.checked})}/>} label="Enable purchase rewards"/>
    <Stack direction={{xs:'column',sm:'row'}} spacing={2}>
      <TextField fullWidth required type="number" label="Retailer minimum bill (₹)" value={form.retailer_minimum_bill_amount} onChange={e=>setForm({...form,retailer_minimum_bill_amount:e.target.value})} inputProps={{min:0,max:1000000000,step:0.01}} helperText="Retail bills after discounts. Zero means no minimum."/>
      <TextField fullWidth required type="number" label="Wholesaler minimum bill (₹)" value={form.wholesaler_minimum_bill_amount} onChange={e=>setForm({...form,wholesaler_minimum_bill_amount:e.target.value})} inputProps={{min:0,max:1000000000,step:0.01}} helperText="Wholesale bills after discounts. Zero means no minimum."/>
    </Stack>
    <Stack direction={{xs:'column',sm:'row'}} spacing={2}>
      <TextField fullWidth required type="number" label="Retailer purchase reward (%)" value={form.retailer_percentage} onChange={e=>setForm({...form,retailer_percentage:e.target.value})} inputProps={{min:0,max:100,step:0.01}}/>
      <TextField fullWidth required type="number" label="Wholesaler purchase reward (%)" value={form.wholesaler_percentage} onChange={e=>setForm({...form,wholesaler_percentage:e.target.value})} inputProps={{min:0,max:100,step:0.01}}/>
    </Stack>
    <Alert severity="info">Rewards join the customer's existing balance and can be used on a later bill. Referral rewards can also be earned independently. No historical rewards are generated.</Alert>
    <Typography variant="body2" color="text.secondary">Returns reduce earned rewards. If the remaining bill falls below its original minimum, that bill's purchase reward is fully reversed. Disabling earning keeps existing balances.</Typography>
    <Button variant="contained" disabled={busy||query.isPending||query.isError} onClick={()=>void save()}>{busy?'Saving…':'Save purchase reward settings'}</Button>
  </Stack></Paper>;
}
