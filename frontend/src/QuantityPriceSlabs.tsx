import { Button, Paper, Stack, TextField, Typography } from '@mui/material';
export type PriceSlab={from_qty:string;price:string};
export default function QuantityPriceSlabs({title,unit,value,onChange}:{title:string;unit:string;value:PriceSlab[];onChange:(rows:PriceSlab[])=>void}){
  function edit(index:number,field:keyof PriceSlab,text:string){onChange(value.map((row,i)=>i===index?{...row,[field]:text}:row));}
  return <Paper variant="outlined" sx={{p:2}}><Stack spacing={1.5}>
    <Typography fontWeight={600}>{title}</Typography>
    <Typography variant="body2" color="text.secondary">Default price applies below the first threshold. At each threshold, this price applies to every unit in the line. Enter thresholds in ascending order.</Typography>
    {value.map((row,index)=><Stack key={index} direction={{xs:'column',sm:'row'}} spacing={1} alignItems="center">
      <TextField fullWidth required type="number" label={`From quantity (${unit})`} value={row.from_qty} onChange={e=>edit(index,'from_qty',e.target.value)} inputProps={{min:0.001,step:0.001}}/>
      <TextField fullWidth required type="number" label="Price per unit" value={row.price} onChange={e=>edit(index,'price',e.target.value)} inputProps={{min:0.01,step:0.01}}/>
      <Button color="error" onClick={()=>onChange(value.filter((_,i)=>i!==index))}>Remove</Button>
    </Stack>)}
    <Button disabled={value.length>=50} onClick={()=>onChange([...value,{from_qty:'',price:''}])}>Add price slab</Button>
  </Stack></Paper>;
}
