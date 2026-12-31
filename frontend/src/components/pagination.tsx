import { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Alert, Button, TablePagination } from '@mui/material';
import { api } from '../lib/api';
import { pageBounds } from '../lib/pageBounds';

export type Page<T>={items:T[];page:number;page_size:number;total:number;pages?:number;counts?:Record<string,number>};
export type Pager={page:number;size:number;total:number;loading?:boolean;error?:string;retry?:()=>void;setPage:(page:number)=>void;setSize:(size:number)=>void};
const rowPagers=new WeakMap<object,Pager>();
export function pagerFor(rows:unknown[]){return rowPagers.get(rows);}

export function usePagedList<T>({queryKey,url,enabled=true,refetchInterval}: {queryKey:readonly unknown[];url:string;enabled?:boolean;refetchInterval?:number}){
  const scope=JSON.stringify([queryKey,url]);
  const [position,setPosition]=useState({scope,page:1,size:25});
  const page=position.scope===scope?position.page:1;
  const size=position.size;
  const lastTotal=useRef({scope,total:0});
  const query=useQuery({queryKey:[...queryKey,'page',page,size,url],queryFn:()=>api<Page<T>>(`${url}${url.includes('?')?'&':'?'}page=${page}&page_size=${size}`),enabled,refetchInterval,placeholderData:(previous,previousQuery)=>previousQuery?.queryKey.at(-1)===url?previous:undefined});
  const rows=useMemo(()=>[...(query.data?.items||[])],[query.data,scope]);
  if(query.data)lastTotal.current={scope,total:query.data.total};
  const pager:Pager={page:query.isPlaceholderData?query.data.page:page,size:query.isPlaceholderData?query.data.page_size:size,total:query.data?.total??(lastTotal.current.scope===scope?lastTotal.current.total:0),loading:query.isFetching,error:query.isError?query.error.message:undefined,retry:()=>{void query.refetch();},setPage:p=>setPosition({scope,page:p,size}),setSize:s=>setPosition({scope,page:1,size:s})};
  rowPagers.set(rows,pager);
  useEffect(()=>{if(query.data&&page>Math.max(1,Math.ceil(query.data.total/size)))setPosition({scope,page:Math.max(1,Math.ceil(query.data.total/size)),size});},[query.data,page,size,scope]);
  return {...query,data:rows,pager,counts:query.data?.counts};
}

export function useLocalPage<T>(items:T[],scope=''){
  const [position,setPosition]=useState({scope,page:1,size:25});
  const size=position.size;
  const page=pageBounds(position.scope===scope?position.page:1,size,items.length).page;
  return {rows:items.slice((page-1)*size,page*size),pager:{page,size,total:items.length,setPage:(value:number)=>setPosition({scope,page:value,size}),setSize:(value:number)=>setPosition({scope,page:1,size:value})}};
}

export function PageControls({pager}:{pager:Pager}){
  const current=pageBounds(pager.page,pager.size,pager.total).page-1;
  return <>{pager.error&&<Alert severity="error" action={<Button onClick={pager.retry}>Retry</Button>}>{pager.error}</Alert>}<TablePagination component="div" count={pager.total} page={current} rowsPerPage={pager.size} rowsPerPageOptions={[10,25,50,100]} onPageChange={(_,page)=>pager.setPage(page+1)} onRowsPerPageChange={e=>pager.setSize(Number(e.target.value))} showFirstButton showLastButton disabled={pager.loading} labelRowsPerPage="Rows per page" sx={{overflow:'visible','& .MuiTablePagination-toolbar':{flexWrap:'wrap',justifyContent:'flex-end',px:1},'& .MuiTablePagination-spacer':{flex:'1 1 0'},'& .MuiTablePagination-displayedRows':{m:1},'& .MuiTablePagination-selectLabel':{m:1}}}/></>;
}
