import { Alert, Box, Button, Checkbox, FormControlLabel, Stack, TextField, Typography } from '@mui/material';
import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../lib/api';

export type ProductExtra={base_unit:string;unit_decimal_places:number;alternate_unit:string;conversion_factor:string|null;conversion_denominator:string|null;aliases:string[];hsn_code:string;taxability:string;tax_effective_from:string|null;batch_enabled:boolean;perishable:boolean};
export const emptyProductExtra=():ProductExtra=>({base_unit:'',unit_decimal_places:0,alternate_unit:'',conversion_factor:null,conversion_denominator:null,aliases:[],hsn_code:'',taxability:'',tax_effective_from:null,batch_enabled:false,perishable:false});
export type PartyExtra={address:string;email:string;gstin:string;gst_registration_type:string;account_group:string;bill_wise:boolean;credit_limit:string|null;credit_days:number|null};
export const emptyPartyExtra=():PartyExtra=>({address:'',email:'',gstin:'',gst_registration_type:'',account_group:'',bill_wise:false,credit_limit:null,credit_days:null});

export function ProductAdditionalFields({value,onChange,unit}:{value:ProductExtra;onChange:(value:ProductExtra)=>void;unit:string}){
  const set=(field:keyof ProductExtra,next:unknown)=>onChange({...value,[field]:next});
  return <Stack spacing={2}>
    <Typography variant="subtitle1">Units &amp; tax details (optional)</Typography>
    <Box sx={{display:'grid',gridTemplateColumns:{xs:'1fr',sm:'1fr 1fr'},gap:2}}>
      <TextField label="Alternate unit (e.g. kg)" value={value.alternate_unit} inputProps={{maxLength:80}} onChange={e=>onChange({...value,alternate_unit:e.target.value,conversion_factor:e.target.value?value.conversion_factor:null,conversion_denominator:e.target.value?value.conversion_denominator:null})}/>
      <TextField label="Alternate units in conversion" value={value.conversion_factor??''} onChange={e=>set('conversion_factor',e.target.value||null)} helperText={`Example: 1 ${unit} = 26 kg: enter 26.`}/>
      <TextField label="Stock / selling units in conversion" value={value.conversion_denominator??''} onChange={e=>set('conversion_denominator',e.target.value||null)} helperText={`Number of ${unit} in this conversion (default 1).`}/>
      <TextField label="Other names / aliases" value={value.aliases.join(',')} onChange={e=>set('aliases',e.target.value?e.target.value.split(','):[])} helperText="Separate names with commas."/>
      <TextField label="HSN code" value={value.hsn_code} inputProps={{maxLength:32}} onChange={e=>set('hsn_code',e.target.value)}/>
      <TextField label="Tax classification" value={value.taxability} inputProps={{maxLength:100}} onChange={e=>set('taxability',e.target.value)} helperText="For example: taxable, exempt or non-GST."/>
      <TextField label="Classification effective from" type="date" value={value.tax_effective_from??''} slotProps={{inputLabel:{shrink:true}}} onChange={e=>set('tax_effective_from',e.target.value||null)}/>
    </Box>
    <Stack direction={{xs:'column',sm:'row'}}><FormControlLabel label="Batch-based product" control={<Checkbox checked={value.batch_enabled} onChange={e=>set('batch_enabled',e.target.checked)}/>}/><FormControlLabel label="Perishable product" control={<Checkbox checked={value.perishable} onChange={e=>set('perishable',e.target.checked)}/>}/></Stack>
    <Typography variant="caption" color="text.secondary">Stock and billing both use {unit}, selected above. Alternate-unit conversion is reference information only; automatic stock conversion, batch allocation and tax calculation are not enabled.</Typography>
  </Stack>;
}

export function PartyAdditionalFields({value,onChange}:{value:PartyExtra;onChange:(value:PartyExtra)=>void}){
  const set=(field:keyof PartyExtra,next:unknown)=>onChange({...value,[field]:next});
  return <Stack spacing={2}>
    <Typography variant="subtitle1">Billing &amp; credit details (optional)</Typography>
    <TextField label="Billing address" multiline minRows={2} value={value.address} inputProps={{maxLength:500}} onChange={e=>set('address',e.target.value)}/>
    <Box sx={{display:'grid',gridTemplateColumns:{xs:'1fr',sm:'1fr 1fr'},gap:2}}>
      {(['email','gstin','gst_registration_type','account_group'] as const).map(field=><TextField key={field} label={{email:'Billing email',gstin:'GSTIN',gst_registration_type:'GST registration type',account_group:'Account group'}[field]} value={value[field]} onChange={e=>set(field,e.target.value)} helperText={field==='email'?'Does not change the account login email.':undefined}/>)}
      <TextField label="Credit limit" value={value.credit_limit??''} onChange={e=>set('credit_limit',e.target.value||null)}/>
      <TextField label="Credit period (days)" type="number" value={value.credit_days??''} inputProps={{min:0,max:36500,step:1}} onChange={e=>set('credit_days',e.target.value===''?null:Number(e.target.value))}/>
    </Box>
    <FormControlLabel label="Track bills individually" control={<Checkbox checked={value.bill_wise} onChange={e=>set('bill_wise',e.target.checked)}/>}/>
    <Typography variant="caption" color="text.secondary">Credit terms are recorded for reference. They do not enable unpaid POS sales or create outstanding balances.</Typography>
  </Stack>;
}

export function CustomerAdditionalFields({mobile}:{mobile:string}){
  const [value,setValue]=useState<PartyExtra>(emptyPartyExtra),[busy,setBusy]=useState(false),[message,setMessage]=useState(''),[error,setError]=useState('');
  const qc=useQueryClient();
  const query=useQuery({queryKey:['customer-business-details',mobile],queryFn:()=>api<PartyExtra|null>(`/admin/customers/${mobile}/business-details`)});
  useEffect(()=>{setValue(query.data||emptyPartyExtra());setMessage('');setError('');},[query.data,mobile]);
  async function save(){setBusy(true);setError('');setMessage('');try{await api(`/admin/customers/${mobile}/business-details`,{method:'PUT',body:JSON.stringify(value)});await qc.invalidateQueries({queryKey:['customer-business-details',mobile]});setMessage('Customer details saved.');}catch(e){setError((e as Error).message);}finally{setBusy(false);}}
  return <Stack spacing={2}><Box component="fieldset" disabled={busy||query.isPending||query.isError} sx={{border:0,p:0,m:0}}><PartyAdditionalFields value={value} onChange={setValue}/></Box>{query.isPending&&<Typography>Loading customer details...</Typography>}{(query.isError||error)&&<Alert severity="error">{error||query.error?.message}{query.isError&&<Button onClick={()=>void query.refetch()}>Retry</Button>}</Alert>}{message&&<Alert severity="success">{message}</Alert>}<Button variant="outlined" disabled={busy||query.isPending||query.isError} onClick={()=>void save()}>{busy?'Saving...':'Save customer details'}</Button></Stack>;
}
