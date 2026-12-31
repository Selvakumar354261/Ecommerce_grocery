import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Alert, Button, FormControlLabel, Paper, Stack, Switch, TextField, Typography } from '@mui/material';
import { api } from '../../lib/api';
import { useApp } from '../../lib/context';

type Rules={enabled:boolean;retailer_percentage:string;wholesaler_percentage:string;eligible_purchases:number;minimum_bill_amount:string};
export default function ReferralRewardSettings(){
  const {notify}=useApp();
  const query=useQuery({queryKey:['referral-reward-settings'],queryFn:()=>api<Rules>('/admin/settings/referral-rewards'),refetchOnWindowFocus:false});
  const [form,setForm]=useState({enabled:false,retailer_percentage:'0',wholesaler_percentage:'0',eligible_purchases:'1',minimum_bill_amount:'0'});
  const [busy,setBusy]=useState(false),[error,setError]=useState('');
  useEffect(()=>{if(query.data)setForm({...query.data,eligible_purchases:String(query.data.eligible_purchases)});},[query.data]);
  async function save(){setBusy(true);setError('');try{
    await api('/admin/settings/referral-rewards',{method:'PUT',body:JSON.stringify({...form,eligible_purchases:Number(form.eligible_purchases)})});
    await query.refetch();notify('Referral reward settings saved. New purchases use the new rules.');
  }catch(e){setError((e as Error).message);}finally{setBusy(false);}}
  return <Paper variant="outlined" sx={{p:3,mb:3,maxWidth:720}}>
    <Typography variant="h6">Referral rewards</Typography>
    <Typography color="text.secondary" sx={{my:1}}>The referring customer earns a percentage of the referred buyer’s completed POS bill, after discounts. The rate follows the buyer’s customer type.</Typography>
    <Stack spacing={2}>
      {(error||query.isError)&&<Alert severity="error">{error||query.error?.message}</Alert>}
      <FormControlLabel control={<Switch checked={form.enabled} disabled={busy} onChange={e=>setForm({...form,enabled:e.target.checked})}/>} label="Enable earning referral rewards"/>
      <Stack direction={{xs:'column',sm:'row'}} spacing={2}>
        <TextField fullWidth required type="number" label="Retailer reward (%)" value={form.retailer_percentage} onChange={e=>setForm({...form,retailer_percentage:e.target.value})} inputProps={{min:0,max:100,step:0.01}}/>
        <TextField fullWidth required type="number" label="Wholesaler reward (%)" value={form.wholesaler_percentage} onChange={e=>setForm({...form,wholesaler_percentage:e.target.value})} inputProps={{min:0,max:100,step:0.01}}/>
      </Stack>
      <TextField required type="number" label="Eligible purchases per referred family" value={form.eligible_purchases} onChange={e=>setForm({...form,eligible_purchases:e.target.value})} inputProps={{min:1,max:100000,step:1}} helperText="The first N reward-earning purchases per ration-card identity across all branches. Changing mobile numbers or refunding does not restart the count."/>
      <TextField required type="number" label="Minimum bill amount for referral rewards (₹)" value={form.minimum_bill_amount} onChange={e=>setForm({...form,minimum_bill_amount:e.target.value})} inputProps={{min:0,max:1000000000,step:0.01}} helperText="Each bill must reach this amount after quantity pricing and all discounts. Smaller bills do not earn rewards or use an eligible purchase. Enter 0 for no minimum."/>
      <Typography variant="body2" color="text.secondary">If a return reduces a qualifying bill below its original minimum, its referral reward is reversed. Settings changes apply only to future purchases.</Typography>
      <Alert severity="warning">Both buyer and referrer must have different, uniquely registered ration cards. Same-family referrals and missing or duplicate cards cannot earn rewards. Entered card numbers are checked for uniqueness, not verified against government records.</Alert>
      <Alert severity="success">Rewards are direct rupee credit. For example, a 2% rate on a ₹1,000 bill earns ₹20 that can be used as a discount.</Alert>
      <Alert severity="info">Customers may use any part of their reward balance as a POS discount. Disabling earning does not remove existing credit. Changes apply to future purchases only; no historical rewards are created.</Alert>
      <Button variant="contained" disabled={busy||query.isPending||query.isError} onClick={()=>void save()}>{busy?'Saving…':'Save referral reward settings'}</Button>
    </Stack>
  </Paper>;
}
