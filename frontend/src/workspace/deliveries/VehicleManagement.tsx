import {useState,type FormEvent} from 'react';
import {Alert,Box,Button,Chip,Dialog,DialogActions,DialogContent,DialogTitle,FormControlLabel,Paper,Stack,Switch,TextField,Typography} from '@mui/material';
import Add from '@mui/icons-material/Add';
import LocalShippingOutlined from '@mui/icons-material/LocalShippingOutlined';
import {useQuery,useQueryClient} from '@tanstack/react-query';
import {api,money} from '../../lib/api';
import {useApp} from '../../lib/context';
import {PageControls,useLocalPage} from '../../components/pagination';

type Slab={up_to_km:string;fee:string};
type VehicleType={id:number;name:string;active:boolean;created_at:string;delivery_slabs:Slab[]};
type BranchPricing={id:number;name:string;radius_km:string;delivery_fee:string;delivery_slabs:Slab[]};

function SlabFields({value,onChange}:{value:Slab[];onChange:(slabs:Slab[])=>void}){
  return <Stack spacing={2}>
    <Typography variant="body2" color="text.secondary">The first slab starts at 0 km. Each following slab starts above the previous limit. Distances use straight-line estimates.</Typography>
    {value.map((slab,index)=><Stack key={index} direction={{xs:'column',sm:'row'}} spacing={1} alignItems={{sm:'center'}}>
      <TextField required type="number" label={index===0?'0 km up to (km)':`Over ${value[index-1].up_to_km||'previous'} km up to (km)`} value={slab.up_to_km} inputProps={{min:.01,max:500,step:.01}}
        onChange={e=>onChange(value.map((s,i)=>i===index?{...s,up_to_km:e.target.value}:s))}/>
      <TextField required type="number" label="Delivery charge (₹)" value={slab.fee} inputProps={{min:0,max:10000,step:.01}}
        onChange={e=>onChange(value.map((s,i)=>i===index?{...s,fee:e.target.value}:s))}/>
      <Button color="error" onClick={()=>onChange(value.filter((_,i)=>i!==index))}>Remove</Button>
    </Stack>)}
    <Button variant="outlined" disabled={value.length>=30} onClick={()=>onChange([...value,{up_to_km:'',fee:''}])}>Add distance slab</Button>
  </Stack>;
}

function CurrentCheckoutPricing({branch}:{branch:number}){
  const qc=useQueryClient(),{notify}=useApp();
  const query=useQuery({queryKey:['branch-delivery-pricing',branch],queryFn:()=>api<BranchPricing[]>('/admin/vehicle-types/branch-pricing'+(branch?`?branch_id=${branch}`:''))});
  const pricingPage=useLocalPage(query.data||[],String(branch));
  const [editing,setEditing]=useState<BranchPricing|null>(null),[slabs,setSlabs]=useState<Slab[]>([]),[flat,setFlat]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState('');
  async function save(event:FormEvent){event.preventDefault();if(!editing)return;setBusy(true);setError('');try{
    await api(`/admin/vehicle-types/branch-pricing/${editing.id}`,{method:'PUT',body:JSON.stringify({delivery_fee:flat,delivery_slabs:slabs})});
    await qc.invalidateQueries();setEditing(null);notify('Checkout delivery charges updated.');
  }catch(e){setError((e as Error).message);}finally{setBusy(false);}}
  return <Box sx={{mt:4}}>
    <Typography variant="h6">Current checkout delivery charges</Typography>
    <Typography color="text.secondary" sx={{my:2}}>The existing branch charge editor has moved here. These rates remain in use until a vehicle-selection rule is configured.</Typography>
    {query.isPending&&<Typography>Loading checkout charges...</Typography>}
    {query.isError&&<Alert severity="error">{query.error.message}<Button onClick={()=>void query.refetch()}>Retry</Button></Alert>}
    {query.isSuccess&&query.data.length===0&&<Alert severity="info">Add a branch first to configure its current checkout charges.</Alert>}
    <Stack spacing={2}>{pricingPage.rows.map(branch=><Paper key={branch.id} variant="outlined" sx={{p:2.5}}>
      <Stack direction={{xs:'column',sm:'row'}} justifyContent="space-between" gap={2}><Box><Typography fontWeight={700}>{branch.name}</Typography>
        <Typography color="text.secondary">Coverage: {branch.radius_km} km. {branch.delivery_slabs.length?`${branch.delivery_slabs.length} distance slabs`:`Flat charge: ${money(branch.delivery_fee)}`}</Typography></Box>
        <Button onClick={()=>{setEditing(branch);setSlabs(branch.delivery_slabs);setFlat(branch.delivery_fee);setError('');}}>Configure checkout charges</Button>
      </Stack>
    </Paper>)}</Stack>
    <PageControls pager={pricingPage.pager}/>
    <Dialog open={!!editing} onClose={()=>!busy&&setEditing(null)} fullWidth maxWidth="sm"><Box component="form" onSubmit={save}>
      <DialogTitle>Delivery charges — {editing?.name}</DialogTitle><DialogContent><Stack spacing={2} sx={{pt:1}}>
        <Typography>The final slab must end at the branch delivery radius: {editing?.radius_km} km.</Typography>
        <TextField required type="number" label="Flat charge (used only without slabs)" value={flat} onChange={e=>setFlat(e.target.value)} inputProps={{min:0,max:10000,step:.01}}/>
        <SlabFields value={slabs} onChange={setSlabs}/>
        <Typography variant="caption">Outside branch coverage, manager approval and a manual delivery charge are still required. Existing orders keep their recorded charges.</Typography>
        {error&&<Alert severity="error">{error}</Alert>}
      </Stack></DialogContent><DialogActions><Button disabled={busy} onClick={()=>setEditing(null)}>Cancel</Button><Button disabled={busy} type="submit" variant="contained">{busy?'Saving...':'Save charges'}</Button></DialogActions>
    </Box></Dialog>
  </Box>;
}

export default function VehicleManagement({branch}:{branch:number}){
  const qc=useQueryClient(),{notify}=useApp();
  const query=useQuery({queryKey:['vehicle-types'],queryFn:()=>api<VehicleType[]>('/admin/vehicle-types')});
  const typePage=useLocalPage(query.data||[]);
  const [open,setOpen]=useState(false),[editing,setEditing]=useState<VehicleType|null>(null),[name,setName]=useState(''),[active,setActive]=useState(true),[busy,setBusy]=useState(false),[error,setError]=useState('');
  const [slabs,setSlabs]=useState<Slab[]>([]);
  function edit(type?:VehicleType){setEditing(type||null);setName(type?.name||'');setActive(type?.active??true);setSlabs(type?.delivery_slabs||[]);setError('');setOpen(true);}
  async function save(event:FormEvent){
    event.preventDefault();setBusy(true);setError('');
    try{
      await api('/admin/vehicle-types'+(editing?`/${editing.id}`:''),{method:editing?'PUT':'POST',body:JSON.stringify({name,active,delivery_slabs:slabs})});
      await qc.invalidateQueries({queryKey:['vehicle-types']});setOpen(false);notify(editing?'Vehicle type updated.':'Vehicle type added.');
    }catch(e){setError((e as Error).message);}finally{setBusy(false);}
  }
  return <>
    <Stack direction={{xs:'column',sm:'row'}} justifyContent="space-between" alignItems={{xs:'stretch',sm:'center'}} gap={2} sx={{mb:3}}>
      <Box><Typography variant="h4" component="h1">Vehicle management</Typography>
        <Typography color="text.secondary" sx={{mt:1}}>Create the vehicle types used by your business, such as 2 wheeler and 4 wheeler.</Typography></Box>
      <Button variant="contained" startIcon={<Add/>} onClick={()=>edit()}>Add vehicle type</Button>
    </Stack>
    <Typography variant="h6" sx={{mb:1}}>Vehicle types</Typography>
    <Typography color="text.secondary" sx={{mb:3}}>Types are shared across all branches. Deactivate a type when it is no longer needed.</Typography>
    <Alert severity="info" sx={{mb:3}}>Configure separate distance slabs for each vehicle type. Vehicle-specific checkout pricing will be connected after deciding how the vehicle is selected. Existing checkout charges are managed below.</Alert>
    {query.isPending&&<Typography>Loading vehicle types...</Typography>}
    {query.isError&&<Alert severity="error">{query.error.message}<Button onClick={()=>void query.refetch()}>Retry</Button></Alert>}
    {query.isSuccess&&query.data.length===0&&<Paper variant="outlined" sx={{p:4,textAlign:'center'}}>
      <LocalShippingOutlined sx={{fontSize:44,color:'primary.main',mb:1}}/><Typography variant="h6">Add your first vehicle type</Typography>
      <Typography color="text.secondary" sx={{my:2}}>For example: 2 wheeler, 3 wheeler, 4 wheeler or Mini truck.</Typography>
      <Button variant="outlined" onClick={()=>edit()}>Add vehicle type</Button>
    </Paper>}
    <Stack spacing={2}>{typePage.rows.map(type=><Paper key={type.id} variant="outlined" sx={{p:2.5}}>
      <Stack direction={{xs:'column',sm:'row'}} justifyContent="space-between" alignItems={{xs:'flex-start',sm:'center'}} gap={2}>
        <Stack direction="row" gap={2} alignItems="center"><LocalShippingOutlined color="primary"/><Typography variant="h6">{type.name}</Typography></Stack>
        <Stack direction="row" spacing={2} alignItems="center"><Chip label={type.active?'Active':'Inactive'} color={type.active?'success':'default'} variant="outlined"/><Button onClick={()=>edit(type)}>Edit type &amp; charges</Button></Stack>
      </Stack>
      <Stack spacing={.5} sx={{mt:2}}>{type.delivery_slabs.length?type.delivery_slabs.map((slab,index)=><Typography key={index} variant="body2">Up to {slab.up_to_km} km: {money(slab.fee)}</Typography>):<Typography variant="body2" color="text.secondary">No vehicle-specific slabs configured.</Typography>}</Stack>
    </Paper>)}</Stack>
    <PageControls pager={typePage.pager}/>
    <CurrentCheckoutPricing branch={branch}/>
    <Dialog open={open} onClose={()=>!busy&&setOpen(false)} fullWidth maxWidth="sm">
      <Box component="form" onSubmit={save}><DialogTitle>{editing?'Edit vehicle type':'Add vehicle type'}</DialogTitle>
        <DialogContent><Stack spacing={2} sx={{pt:1}}>
          <TextField required autoFocus label="Vehicle type name" value={name} onChange={e=>setName(e.target.value)} inputProps={{maxLength:80}} helperText="For example: 2 wheeler or 4 wheeler"/>
          {!editing&&<Stack direction="row" gap={1} flexWrap="wrap">{['2 wheeler','3 wheeler','4 wheeler','Mini truck'].map(suggestion=><Chip key={suggestion} label={suggestion} variant="outlined" onClick={()=>setName(suggestion)}/>)}</Stack>}
          <FormControlLabel label="Active" control={<Switch checked={active} onChange={e=>setActive(e.target.checked)}/>}/>
          <Typography variant="h6">Delivery charge slabs</Typography>
          <SlabFields value={slabs} onChange={setSlabs}/>
          {error&&<Alert severity="error">{error}</Alert>}
        </Stack></DialogContent>
        <DialogActions><Button disabled={busy} onClick={()=>setOpen(false)}>Cancel</Button><Button type="submit" variant="contained" disabled={busy}>{busy?'Saving...':editing?'Save changes':'Add type'}</Button></DialogActions>
      </Box>
    </Dialog>
  </>;
}
