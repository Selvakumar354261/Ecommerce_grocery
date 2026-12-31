import { useEffect, useState } from "react";
import { PageControls, usePagedList } from "../../components/pagination";
import { Alert, Box, Button, Chip, Dialog, DialogActions, DialogContent, DialogTitle, MenuItem, Paper, Stack, TextField, Typography } from "@mui/material";
import { useQuery } from "@tanstack/react-query";
import { api, money, date } from "../../lib/api";
import type { Order, Sale } from "../../lib/types";
import { Loading } from "../../App";
import { CustomerAdditionalFields } from "../AdditionalFields";
import { DataTable, Status, Heading } from "../shared";
import { Receipt, ExchangeReceipt } from "../sales/receipts";
import type { ReturnExchangeResult } from "../sales/receipts";



type CustomerRecord = {
  id: string;
  name: string;
  mobile: string;
  email: string | null;
  public_code: string;
  source: "online" | "store" | "linked";
  customer_type:"retailer" | "wholesaler";
  visits: number;
  pos_purchases: number;
  online_orders: number;
  lifetime_value: string;
  returned_value: string;
  exchange_count: number;
  last_visit: string | null;
  preferred_payment: string | null;
  reward_balance: string;
  reward_available: string;
  referred_by:{mobile:string;name:string}|null;
  referring_count:number;
};

type CustomerDetail = CustomerRecord & {
  referring_customers:{mobile:string;name:string;customer_type:"retailer"|"wholesaler";created_at:string}[];
  customer_type:"retailer" | "wholesaler";
  rewards_earned:string;
  purchase_rewards_earned?:string;
  referral_rewards_earned?:string;
  rewards_used:string;
  rewards_restored:string;
  rewards_reversed:string;
  rewards_history:{id:number;kind:string;label:string;amount:string;receipt:string;customer_name:string;branch_name:string;created_at:string}[];
  sales: Sale[];
  orders: Order[];
  returns_exchanges: ReturnExchangeResult[];
};

export function Customers() {
  const [page,setPage]=useState(1);
  const [pageSize,setPageSize]=useState(50);
  const emptyFilters={customer_type:"all",source:"all",referral:"all",rewards:"all"};
  const [filters,setFilters]=useState(emptyFilters);
  function filterCustomers(field:keyof typeof filters,value:string){setFilters(current=>({...current,[field]:value}));setPage(1);}
  const [draft, setDraft] = useState(""),
    [search, setSearch] = useState(""),
    [selected, setSelected] = useState<string | null>(null),
    [saleBill, setSaleBill] = useState<Sale | null>(null),
    [exchangeBill, setExchangeBill] = useState<ReturnExchangeResult | null>(
      null,
    );
  const query = useQuery({
    queryKey: ["admin-customers", search, page, pageSize, filters],
    queryFn: () =>
      api<{items:CustomerRecord[];total:number;page:number;page_size:number}>(
        `/admin/customer-directory?${new URLSearchParams({page:String(page),page_size:String(pageSize),q:search,...filters})}`,
      ),
    refetchInterval:15000,
  });
  const detail = useQuery({
    queryKey: ["admin-customer", selected],
    queryFn: () => api<CustomerDetail>(`/admin/customers/${selected}?include_history=false`),
    enabled: selected !== null,
    refetchInterval:15000,
  });
  const customer = detail.data;
  const historySales=usePagedList<Sale>({queryKey:["admin-customer-sales",selected],url:`/admin/customers/${selected}/history/sales`,enabled:!!selected});
  const historyOrders=usePagedList<Order>({queryKey:["admin-customer-orders",selected],url:`/admin/customers/${selected}/history/online`,enabled:!!selected});
  const historyReturns=usePagedList<ReturnExchangeResult>({queryKey:["admin-customer-returns",selected],url:`/admin/customers/${selected}/history/returns`,enabled:!!selected});
  const historyReferrals=usePagedList<CustomerDetail['referring_customers'][number]>({queryKey:["admin-customer-referrals",selected],url:`/admin/customers/${selected}/history/referrals`,enabled:!!selected});
  const historyRewards=usePagedList<CustomerDetail['rewards_history'][number]>({queryKey:["admin-customer-rewards",selected],url:`/admin/customers/${selected}/history/rewards`,enabled:!!selected});
  useEffect(()=>{if(query.data&&page>Math.max(1,Math.ceil(query.data.total/pageSize)))setPage(Math.max(1,Math.ceil(query.data.total/pageSize)));},[query.data,page,pageSize]);
  return (
    <>
      <Heading
        title="Customer directory"
        subtitle="Online accounts and store customers are securely linked when their mobile numbers match."
      />
      <Paper variant="outlined" sx={{ p: 2, mb: 3 }}>
        <Stack direction={{ xs: "column", sm: "row" }} spacing={1}>
          <TextField
            fullWidth
            label="Search name, mobile number, email, or customer code"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
                if (e.key === "Enter") {setSearch(draft.trim());setPage(1);}
            }}
          />
          <Button variant="contained" onClick={() => {setSearch(draft.trim());setPage(1);}}>
            Search
          </Button>
          {search && (
            <Button
              color="inherit"
              onClick={() => {
                setDraft("");
                setSearch("");
                setPage(1);
              }}
            >
              Clear
            </Button>
          )}
        </Stack>
        <Box sx={{display:"grid",gridTemplateColumns:{xs:"minmax(0,1fr)",sm:"repeat(2,minmax(0,1fr))",xl:"repeat(4,minmax(0,1fr))"},gap:2,mt:2}}>
          <TextField select size="small" label="Customer type" value={filters.customer_type} onChange={e=>filterCustomers("customer_type",e.target.value)}><MenuItem value="all">All types</MenuItem><MenuItem value="retailer">Retailer</MenuItem><MenuItem value="wholesaler">Wholesaler</MenuItem></TextField>
          <TextField select size="small" label="Customer source" value={filters.source} onChange={e=>filterCustomers("source",e.target.value)}><MenuItem value="all">All sources</MenuItem><MenuItem value="store">Store only</MenuItem><MenuItem value="online">Online only</MenuItem><MenuItem value="linked">Online + store</MenuItem></TextField>
          <TextField select size="small" label="Referral status" value={filters.referral} onChange={e=>filterCustomers("referral",e.target.value)}><MenuItem value="all">All customers</MenuItem><MenuItem value="referred">Referred by someone</MenuItem><MenuItem value="not_referred">No referrer</MenuItem><MenuItem value="referring">Has referred customers</MenuItem><MenuItem value="not_referring">Has not referred anyone</MenuItem></TextField>
          <TextField select size="small" label="Reward balance" value={filters.rewards} onChange={e=>filterCustomers("rewards",e.target.value)}><MenuItem value="all">All balances</MenuItem><MenuItem value="available">Rewards available</MenuItem><MenuItem value="none">Zero balance</MenuItem><MenuItem value="adjustment">Adjustment pending</MenuItem></TextField>
        </Box>
        {(search||Object.values(filters).some(value=>value!=="all"))&&<Button sx={{mt:1}} onClick={()=>{setFilters(emptyFilters);setSearch("");setDraft("");setPage(1);}}>Clear all filters</Button>}
      </Paper>
      {query.isError && <Alert severity="error">{query.error.message}</Alert>}
      <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{mb:2}}>
        <Typography color="text.secondary">{query.data ? `${query.data.total} ${query.data.total === 1 ? 'customer' : 'customers'} · Recently updated first` : "Loading customers…"}</Typography>
        <Button disabled={query.isFetching} onClick={()=>void query.refetch()}>Refresh</Button>
      </Stack>
      {query.isPending ? <Loading /> : <>
      <DataTable
        rows={query.data?.items || []}
        responsive
        paginate={false}
        columns={[
          {
            label: "Customer",
            value: (c) => (
              <>
                <strong>{c.name}</strong>
                <Typography variant="caption" display="block">
                  {c.public_code} ·{" "}
                  {c.source === "linked"
                    ? "Online + store"
                    : c.source === "online"
                      ? "Online"
                      : "Store"}
                </Typography>
              </>
            ),
          },
          {
            label: "Mobile",
            value: (c) => (
              <>
                {c.mobile}
                <Typography variant="caption" display="block">
                  {c.email || "No email"}
                </Typography>
              </>
            ),
          },
          { label: "Customer type", value: (c) => <Chip size="small" label={c.customer_type === "wholesaler" ? "Wholesaler" : "Retailer"} color={c.customer_type === "wholesaler" ? "primary" : "default"} variant="outlined" /> },
          {label:"Referrals",value:c=><>
            <Typography variant="caption" color="text.secondary" display="block">Referred by</Typography>
            {c.referred_by?<><Button sx={{p:0,minWidth:0,textAlign:"left"}} onClick={()=>setSelected(c.referred_by!.mobile)}>{c.referred_by.name}</Button><Typography variant="caption" display="block">{c.referred_by.mobile}</Typography></>:<Typography variant="body2">—</Typography>}
            <Typography variant="caption" color="text.secondary" display="block" sx={{mt:0.5}}>Referring</Typography><Button sx={{p:0,minWidth:0}} onClick={()=>setSelected(c.id)}>{c.referring_count} customers</Button>
          </>},
          {label:"Purchases",value:c=><><Typography variant="body2">Store: {c.pos_purchases} · Online: {c.online_orders}</Typography><Typography variant="body2" fontWeight={700}>{money(c.lifetime_value)}</Typography><Typography variant="caption" color="text.secondary">{c.last_visit ? date(c.last_visit) : "No purchases yet"}</Typography></>},
          { label: "Available rewards", value: (c) => <><Typography fontWeight={700} color="primary">{money(c.reward_available)}</Typography>{Number(c.reward_balance)<0&&<Typography variant="caption" color="warning.main">Adjustment pending: {money(-Number(c.reward_balance))}</Typography>}</> },
          {
            label: "Action",
            value: (c) => (
              <Button onClick={() => setSelected(c.id)}>View data</Button>
            ),
          },
        ]}
      />
      </>}
      <PageControls pager={{page,size:pageSize,total:query.data?.total||0,loading:query.isFetching,setPage,setSize:size=>{setPageSize(size);setPage(1);}}}/>
      <Dialog
        open={selected !== null}
        onClose={() => setSelected(null)}
        fullWidth
        maxWidth="lg"
      >
        <DialogTitle>Customer data</DialogTitle>
        <DialogContent>
          {detail.isError && (
            <Alert severity="error">{detail.error.message}</Alert>
          )}
          {!customer ? (
            <Loading />
          ) : (
            <Stack spacing={3} sx={{ pt: 1 }}>
              <div>
                <Typography variant="h5">{customer.name}</Typography>
                <Typography color="text.secondary">
                  {customer.public_code} · {customer.mobile}
                  {customer.email && ` · ${customer.email}`}
                </Typography>
                <Chip
                  size="small"
                  sx={{ mt: 1 }}
                  label={
                    customer.source === "linked"
                      ? "Linked online and store customer"
                      : customer.source === "online"
                        ? "Online customer"
                        : "Store customer"
                  }
                />
              </div>
              <Typography><strong>Customer type:</strong> {customer.customer_type === "wholesaler" ? "Wholesaler" : "Retailer"}</Typography>
              <Paper variant="outlined" sx={{p:2}}>
                <Typography variant="h6" sx={{mb:1}}>Customer referrals</Typography>
                <Typography component="div"><strong>Referred by: </strong>{customer.referred_by?<Button onClick={()=>setSelected(customer.referred_by!.mobile)}>{customer.referred_by.name} · {customer.referred_by.mobile}</Button>:"No referral recorded"}</Typography>
                <Typography sx={{my:1}}><strong>Referring:</strong> {customer.referring_count} customers</Typography>
                {historyReferrals.isError&&<Alert severity="error">{historyReferrals.error.message}</Alert>}
                <DataTable rows={historyReferrals.data} columns={[
                  {label:"Referred customer",value:r=><strong>{r.name}</strong>},
                  {label:"Mobile",value:r=>r.mobile},
                  {label:"Customer type",value:r=>r.customer_type==="wholesaler"?"Wholesaler":"Retailer"},
                  {label:"Action",value:r=><Button onClick={()=>setSelected(r.mobile)}>View data</Button>},
                ]}/>
              </Paper>
              <CustomerAdditionalFields key={customer.mobile} mobile={customer.mobile}/>
              <Paper variant="outlined" sx={{p:2}}>
                <Typography variant="h6" sx={{mb:2}}>Customer rewards</Typography>
                <Stack direction="row" useFlexGap flexWrap="wrap" spacing={2}>
                  {[
                    {label:"Available balance",value:customer.reward_available},
                    {label:"Total earned",value:customer.rewards_earned},
                    {label:"Purchase rewards earned",value:customer.purchase_rewards_earned||"0"},
                    {label:"Referral rewards earned",value:customer.referral_rewards_earned||"0"},
                    {label:"Used as discount",value:customer.rewards_used},
                    {label:"Restored on returns",value:customer.rewards_restored},
                    {label:"Reversed rewards",value:customer.rewards_reversed},
                  ].map(metric=><Box key={metric.label} sx={{flex:"1 1 140px"}}><Typography variant="caption" color="text.secondary">{metric.label}</Typography><Typography variant="h6" color="primary">{money(metric.value)}</Typography></Box>)}
                </Stack>
                {Number(customer.reward_balance)<0&&<Alert severity="warning" sx={{mt:2}}>Returned purchases caused a reward adjustment of {money(-Number(customer.reward_balance))}. Future earnings offset it before rewards become available again.</Alert>}
              </Paper>
              <div>
                <Typography variant="h6" sx={{mb:1}}>Reward activity</Typography>
                <Typography variant="caption" color="text.secondary">Purchases, discounts and return adjustments, newest first.</Typography>
                {historyRewards.isError&&<Alert severity="error">{historyRewards.error.message}</Alert>}
                <DataTable rows={historyRewards.data} columns={[
                  {label:"Date",value:r=>date(r.created_at)},
                  {label:"Activity",value:r=>r.label},
                  {label:"Receipt / branch",value:r=><>{r.receipt}<Typography variant="caption" display="block">{r.branch_name}</Typography></>},
                  {label:"Purchasing customer",value:r=>r.customer_name},
                  {label:"Reward amount",value:r=><Typography fontWeight={700} color={Number(r.amount)<0?"warning.main":"primary"}>{Number(r.amount)>0?"+":""}{money(r.amount)}</Typography>},
                ]}/>
              </div>
              <Stack direction={{ xs: "column", sm: "row" }} spacing={1}>
                {[
                  {
                    label: "Lifetime value",
                    value: money(customer.lifetime_value),
                  },
                  { label: "Store purchases", value: customer.pos_purchases },
                  { label: "Online orders", value: customer.online_orders },
                  {
                    label: "Returned value",
                    value: money(customer.returned_value),
                  },
                  { label: "Exchanges", value: customer.exchange_count },
                ].map((x) => (
                  <Paper
                    key={x.label}
                    variant="outlined"
                    sx={{ p: 2, flex: 1 }}
                  >
                    <Typography variant="caption" color="text.secondary">
                      {x.label}
                    </Typography>
                    <Typography variant="h6">{x.value}</Typography>
                  </Paper>
                ))}
              </Stack>
              <div>
                <Typography variant="h6" sx={{ mb: 1 }}>
                  Store sales history
                </Typography>
                <DataTable
                  rows={historySales.data}
                  columns={[
                    {
                      label: "Receipt",
                      value: (s) => <strong>{s.number}</strong>,
                    },
                    { label: "Branch", value: (s) => s.branch_name },
                    { label: "Date", value: (s) => date(s.created_at) },
                    {
                      label: "Payment",
                      value: (s) => s.payment_method.toUpperCase(),
                    },
                    { label: "Total", value: (s) => money(s.total) },
                    { label: "Returned", value: (s) => money(s.refunded) },
                    {
                      label: "Bill",
                      value: (s) => (
                        <Button onClick={() => setSaleBill(s)}>
                          View bill
                        </Button>
                      ),
                    },
                  ]}
                />
              </div>
              <div>
                <Typography variant="h6" sx={{ mb: 1 }}>
                  Online order history
                </Typography>
                <DataTable
                  rows={historyOrders.data}
                  columns={[
                    {
                      label: "Order",
                      value: (o) => <strong>{o.number}</strong>,
                    },
                    { label: "Branch", value: (o) => o.branch_name },
                    { label: "Date", value: (o) => date(o.created_at) },
                    { label: "Method", value: (o) => o.method },
                    {
                      label: "Status",
                      value: (o) => (
                        <Status value={o.display_status || o.status} />
                      ),
                    },
                    {
                      label: "Payment",
                      value: (o) => <Status value={o.payment_status} />,
                    },
                    { label: "Total", value: (o) => money(o.total) },
                  ]}
                />
              </div>
              <div>
                <Typography variant="h6" sx={{ mb: 1 }}>
                  Return & exchange history
                </Typography>
                <DataTable
                  rows={historyReturns.data}
                  columns={[
                    {
                      label: "Receipt",
                      value: (x) => <strong>{x.number}</strong>,
                    },
                    { label: "Original", value: (x) => x.original_receipt },
                    { label: "Type", value: (x) => <Status value={x.kind} /> },
                    { label: "Date", value: (x) => date(x.created_at) },
                    {
                      label: "Return credit",
                      value: (x) => money(x.return_total),
                    },
                    {
                      label: "New items",
                      value: (x) => money(x.replacement_total),
                    },
                    {
                      label: "Bill",
                      value: (x) => (
                        <Button onClick={() => setExchangeBill(x)}>
                          View bill
                        </Button>
                      ),
                    },
                  ]}
                />
              </div>
            </Stack>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setSelected(null)}>Close</Button>
        </DialogActions>
      </Dialog>
      <Receipt receipt={saleBill} close={() => setSaleBill(null)} />
      <ExchangeReceipt
        receipt={exchangeBill}
        close={() => setExchangeBill(null)}
      />
    </>
  );
}
