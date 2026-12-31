import {useEffect,useState,type FormEvent} from 'react';
import {Alert,Box,Button,Checkbox,Chip,Dialog,DialogActions,DialogContent,DialogTitle,FormControlLabel,InputAdornment,MenuItem,Paper,Stack,Table,TableBody,TableCell,TableContainer,TableHead,TablePagination,TableRow,TextField,Typography} from '@mui/material';
import SearchOutlined from '@mui/icons-material/SearchOutlined';
import {api} from '../../lib/api';
import {useConfirmDialog} from '../../components/ConfirmDialog';

type Cashier={id:number;name:string;active:boolean};
type ProductRow={product_id:number;name:string;category:string;active:boolean;selected:boolean;percentage:string;mixed?:boolean};
type Draft={cashier_id:number|'all';branch_id?:number|null;effective_date:string;expected_rule_id?:number;fingerprint?:string;target_count?:number;rows:ProductRow[];groups:{name:string;count:number}[]};
const indiaDay=()=>{
  const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());
  return ['year','month','day'].map(type=>parts.find(p=>p.type===type)?.value||'').join('-');
};

export default function CommissionSetup({open,initialCashierId,initialDate,cashiers,branch,onClose,onSaved}:{open:boolean;initialCashierId:string;initialDate?:string;cashiers:Cashier[];branch:number;onClose:()=>void;onSaved:()=>Promise<void>}){
  const confirmation=useConfirmDialog();
  const [cashier,setCashier]=useState(''),[effective,setEffective]=useState(indiaDay),[draft,setDraft]=useState<Draft|null>(null),[rows,setRows]=useState<ProductRow[]>([]),[group,setGroup]=useState(''),[search,setSearch]=useState(''),[selectedOnly,setSelectedOnly]=useState(false),[bulk,setBulk]=useState(''),[page,setPage]=useState(0),[dirty,setDirty]=useState(false),[loading,setLoading]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(''),[reload,setReload]=useState(0);
  useEffect(()=>{
    if(!open)return;
    setCashier(initialCashierId);setEffective(initialDate||indiaDay());setDraft(null);setRows([]);setGroup('');setSearch('');setSelectedOnly(false);setBulk('');setPage(0);setDirty(false);setError('');setLoading(false);
  },[open,initialCashierId,initialDate]);
  useEffect(()=>{
    if(!open||!cashier||!effective){setLoading(false);return;}
    let cancelled=false;setLoading(true);setError('');setDirty(false);
    const path=cashier==='all'?`/cashier-commissions/rules/batch-draft?effective_date=${encodeURIComponent(effective)}`+(branch?`&branch_id=${branch}`:''):`/cashier-commissions/rules/draft?cashier_id=${encodeURIComponent(cashier)}&effective_date=${encodeURIComponent(effective)}`;
    api<Draft>(path).then(result=>{
      if(cancelled)return;setDraft(result);setRows(result.rows);setPage(0);
    }).catch(e=>{if(!cancelled){setDraft(null);setRows([]);setError((e as Error).message);}}).finally(()=>{if(!cancelled)setLoading(false);});
    return()=>{cancelled=true;};
  },[open,cashier,effective,branch,reload]);
  const all=cashier==='all';
  const matches=!!draft&&(all?draft.cashier_id==='all'&&draft.branch_id===(branch||null):draft.cashier_id===Number(cashier))&&draft.effective_date===effective;
  const filtered=matches?rows.filter(row=>(!group||row.category===group)&&(!selectedOnly||row.selected)&&(!search.trim()||row.name.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase()))):[];
  const selected=rows.filter(row=>row.selected);
  const missingRates=selected.filter(row=>row.percentage.trim()==='').length;
  const currentPage=Math.min(page,Math.max(0,Math.ceil(filtered.length/25)-1));
  async function discard(){return !dirty||await confirmation.ask('Discard your unsaved commission changes?',{title:'Unsaved changes',confirmLabel:'Discard changes',danger:true});}
  async function close(){if(!busy&&await discard())onClose();}
  async function changeCashier(value:string){if(await discard()){setCashier(value);setGroup('');setSearch('');setSelectedOnly(false);setPage(0);setDirty(false);}}
  async function changeDate(value:string){if(await discard()){setEffective(value);setDirty(false);}}
  async function reloadRates(){if(await discard()){setReload(value=>value+1);setDirty(false);}}
  function percentage(id:number,value:string){setRows(current=>current.map(row=>row.product_id===id?{...row,percentage:value,selected:true}:row));setDirty(true);}
  function include(id:number,value:boolean){setRows(current=>current.map(row=>row.product_id===id?{...row,selected:value,percentage:value?row.percentage:all?(draft?.rows.find(original=>original.product_id===id)?.percentage||''):''}:row));setDirty(true);}
  function applyBulk(){
    const ids=new Set(filtered.map(row=>row.product_id));
    setRows(current=>current.map(row=>ids.has(row.product_id)?{...row,selected:true,percentage:bulk}:row));setDirty(true);
  }
  async function save(event:FormEvent){
    event.preventDefault();if(!matches||!draft)return;
    if(all&&!await confirmation.ask(`Apply the selected ${selected.length} product rates to ${draft.target_count} active cashiers? Other product rates and confirmed earnings will stay unchanged.`,{title:'Apply to all cashiers',confirmLabel:'Apply rates'}))return;
    setBusy(true);setError('');
    try{
      const rates=selected.map(row=>({product_id:row.product_id,percentage:row.percentage}));
      await api(all?'/cashier-commissions/rules/batch':'/cashier-commissions/rules',{method:'POST',body:JSON.stringify(all?{branch_id:branch||null,effective_date:effective,fingerprint:draft.fingerprint,product_rates:rates}:{cashier_id:Number(cashier),effective_date:effective,expected_rule_id:draft.expected_rule_id,percentage:'0',product_ids:selected.map(row=>row.product_id),product_rates:rates})});
      setDirty(false);await onSaved();onClose();
    }catch(e){setError((e as Error).message);}finally{setBusy(false);}
  }
  return <Dialog open={open} onClose={()=>void close()} fullWidth maxWidth="lg" scroll="paper">
    <Box component="form" onSubmit={save} sx={{display:'flex',flexDirection:'column',minHeight:0,maxHeight:'inherit'}}>
      <DialogTitle>Set product commission<Typography variant="body2" color="text.secondary" sx={{mt:.5}}>Choose a cashier, enter the product percentages, then save.</Typography></DialogTitle>
      <DialogContent dividers>
        <Stack direction={{xs:'column',sm:'row'}} gap={2} sx={{mb:2}}>
          <TextField select required fullWidth label="1. Cashier" value={cashier} disabled={busy} onChange={e=>void changeCashier(e.target.value)}><MenuItem value="all" disabled={!cashiers.some(person=>person.active)}>All cashiers ({cashiers.filter(person=>person.active).length} active)</MenuItem>{cashiers.map(person=><MenuItem key={person.id} value={person.id}>{person.name}{person.active?'':' (inactive)'}</MenuItem>)}</TextField>
          <TextField required fullWidth type="date" label="Starts from" value={effective} disabled={busy} onChange={e=>void changeDate(e.target.value)} slotProps={{inputLabel:{shrink:true}}} inputProps={{min:'2000-01-01',max:'2100-12-31'}}/>
        </Stack>
        {cashiers.length===0&&<Alert severity="info">Create a cashier account in People &amp; access first.</Alert>}
        {!cashier&&cashiers.length>0&&<Paper variant="outlined" sx={{p:4,textAlign:'center'}}><Typography variant="h6">Choose a cashier to begin</Typography><Typography color="text.secondary" sx={{mt:1}}>Their existing rates will load automatically.</Typography></Paper>}
        {loading&&<Typography sx={{py:3}}>Loading existing rates and products...</Typography>}
        {matches&&!loading&&<>
          <Alert severity="info" sx={{mb:2}}>{all?`Applies to ${draft.target_count} active cashiers ${branch?'in the selected branch':'across all branches'}. Select only the products you want to update. Other rates and inactive cashiers stay unchanged. Enter 0% to stop commission for a product. Different existing rates are labelled below.`:'Existing rates are already filled in. Edit only what needs to change. Unchecked products earn no commission; confirmed daily earnings stay unchanged.'}</Alert>
          <Stack direction={{xs:'column',sm:'row'}} gap={2} sx={{mb:2}}>
            <TextField select label="2. Stock group" value={group} disabled={busy} onChange={e=>{setGroup(e.target.value);setPage(0);}} sx={{minWidth:{sm:250}}}>
              <MenuItem value="">All stock groups</MenuItem>{draft.groups.map(category=><MenuItem key={category.name} value={category.name}>{category.name} ({category.count})</MenuItem>)}
            </TextField>
            <TextField fullWidth label="Search products" value={search} disabled={busy} onChange={e=>{setSearch(e.target.value);setPage(0);}} slotProps={{input:{startAdornment:<InputAdornment position="start"><SearchOutlined/></InputAdornment>}}}/>
            <FormControlLabel sx={{minWidth:145}} label={all?'Changes only':'Included only'} control={<Checkbox checked={selectedOnly} onChange={e=>{setSelectedOnly(e.target.checked);setPage(0);}}/>}/>
          </Stack>
          <Paper variant="outlined" sx={{p:2,mb:2,bgcolor:'action.hover'}}>
            <Stack direction={{xs:'column',sm:'row'}} alignItems={{sm:'center'}} gap={2}>
              <Box sx={{flex:1}}><Typography fontWeight={700}>Same rate for this group?</Typography><Typography variant="body2" color="text.secondary">Apply to all {filtered.length} matching products, including other pages.</Typography></Box>
              <TextField size="small" type="number" label="Commission %" value={bulk} disabled={busy} onChange={e=>setBulk(e.target.value)} inputProps={{min:0,max:100,step:.01}} sx={{width:{xs:'100%',sm:155}}}/>
              <Button variant="outlined" disabled={busy||bulk.trim()===''||filtered.length===0} onClick={applyBulk}>Apply to matching products</Button>
            </Stack>
          </Paper>
          <TableContainer component={Paper} variant="outlined" sx={{maxHeight:420}}><Table stickyHeader size="small"><TableHead><TableRow><TableCell padding="checkbox">{all?'Change':'Include'}</TableCell><TableCell>Product</TableCell><TableCell sx={{width:160}}>3. Commission %</TableCell></TableRow></TableHead><TableBody>
            {filtered.slice(currentPage*25,currentPage*25+25).map(row=><TableRow key={row.product_id} sx={{bgcolor:row.selected?'action.selected':undefined}}>
              <TableCell padding="checkbox"><Checkbox checked={row.selected} disabled={busy} onChange={e=>include(row.product_id,e.target.checked)} inputProps={{'aria-label':`Include ${row.name}`}}/></TableCell>
              <TableCell><Typography variant="body2" fontWeight={600}>{row.name}</Typography><Typography variant="caption" color="text.secondary">{row.category}{row.active?'':' · Inactive / setup required'}</Typography>{all&&row.mixed&&!row.selected&&<Typography variant="caption" color="warning.main" display="block">Existing rates differ between cashiers</Typography>}</TableCell>
              <TableCell><TextField size="small" fullWidth required={row.selected} error={row.selected&&row.percentage.trim()===''} type="number" value={row.percentage} disabled={busy} placeholder="Enter %" onChange={e=>percentage(row.product_id,e.target.value)} inputProps={{min:0,max:100,step:.01,'aria-label':`${row.name} commission percentage`}}/></TableCell>
            </TableRow>)}
            {filtered.length===0&&<TableRow><TableCell colSpan={3} sx={{textAlign:'center',py:4}}>No products match these filters.</TableCell></TableRow>}
          </TableBody></Table></TableContainer>
          <TablePagination component="div" count={filtered.length} page={currentPage} rowsPerPage={25} rowsPerPageOptions={[25]} onPageChange={(_,value)=>setPage(value)}/>
          {missingRates>0&&<Alert severity="warning">Enter a percentage for {missingRates} included products, or uncheck them.</Alert>}
        </>}
        {error&&<Alert severity="error" sx={{mt:2}}>{error}{cashier&&<Button disabled={busy} onClick={()=>void reloadRates()}>Reload existing rates</Button>}</Alert>}
      </DialogContent>
      <DialogActions sx={{justifyContent:'space-between',px:3,py:2,flexWrap:'wrap',gap:1}}>
        <Box><Chip label={`${matches?selected.length:0} products ${all?'to update':'included'}`} color="primary" variant="outlined"/><Typography variant="caption" display="block" color="text.secondary" sx={{mt:.5}}>Rates apply from the selected date to unconfirmed days.</Typography></Box>
        <Stack direction="row" gap={1}><Button disabled={busy} onClick={()=>void close()}>Cancel</Button><Button type="submit" variant="contained" disabled={busy||loading||!matches||selected.length===0||missingRates>0}>{busy?'Saving...':all?`Apply to ${draft?.target_count||0} cashiers`:'Save commission rates'}</Button></Stack>
      </DialogActions>
    </Box>
  </Dialog>;
}
