import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { PageControls, usePagedList } from "../components/pagination";
import {
  Alert,
  Box,
  Button,
  Chip,
  Container,
  Divider,
  FormControlLabel,
  Paper,
  Radio,
  RadioGroup,
  Skeleton,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import NearMeOutlined from "@mui/icons-material/NearMeOutlined";
import SpaOutlined from "@mui/icons-material/SpaOutlined";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api, key, money, post, quantity, date, amount } from "../lib/api";
import { useApp } from "../lib/context";
import { useConfirmDialog } from "../components/ConfirmDialog";
import type { BranchOption, Order } from "../lib/types";
import { OrderPaymentSummary } from "../components/OrderPayment";
import SavedAddresses from "./SavedAddresses";
import { ProductArt } from "./ProductArt";
import { QuantityControl, sizeName } from "./ProductCard";

export function Checkout() {
  const { cart, setCart, add, catalogue, user, notify } = useApp(),
    navigate = useNavigate(),
    qc = useQueryClient();
  const [draft] = useState(() => {
    try {
      const saved = JSON.parse(sessionStorage.getItem("chinnu-checkout-draft") || "null");
      if (saved && Date.now() - saved.savedAt < 3600000
          && ["delivery", "pickup"].includes(saved.method)
          && [saved.address, saved.phone, saved.lat, saved.lon].every(x => typeof x === "string")) return saved;
    } catch { /* Storage unavailable or an invalid draft: start normally. */ }
    return null;
  });
  const [method, setMethod] = useState<string>(draft?.method || "delivery"),
    [address, setAddress] = useState<string>(draft?.address || ""),
    [phone, setPhone] = useState<string>(draft?.phone || ""),
    [lat, setLat] = useState<string>(draft?.lat || ""),
    [lon, setLon] = useState<string>(draft?.lon || "");
  const [options, setOptions] = useState<BranchOption[] | null>(null),
    [deviceLocation,setDeviceLocation]=useState(draft?.deviceLocation===true),
    [selected, setSelected] = useState(0),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const [voucherCode,setVoucherCode]=useState<string>(typeof draft?.voucherCode==='string'?draft.voucherCode:'');
  const defaults = useQuery({
    queryKey: ["checkout-defaults", user?.id],
    queryFn: () =>
      api<{ phone: string; address: string }>("/checkout/defaults"),
    enabled: !!user,
  });
  const requestKey = useRef(""), restored = useRef(false);
  const priceQuote=useQuery({queryKey:['retail-cart-price',JSON.stringify(cart)],queryFn:()=>post<{subtotal:string;items:{variant_id:number;price:string;line_total:string}[]}>('/catalogue/quote',{items:cart}),enabled:cart.length>0,retry:false,refetchInterval:15000});
  const quotedPrices=new Map(priceQuote.data?.items.map(line=>[line.variant_id,line.price]));
  const enriched = cart.map((line) => {
    const product = catalogue.find((p) =>
      p.variants.some((v) => v.id === line.variant_id),
    );
    return {
      ...line,
      product,
      variant: (()=>{const v=product?.variants.find((v)=>v.id===line.variant_id);return v?{...v,price:quotedPrices.get(v.id)||v.price}:undefined;})(),
    };
  });
  const subtotal = priceQuote.data?Number(priceQuote.data.subtotal):enriched.reduce(
      (s, x) => s + amount(x.variant?.price || 0, x.quantity),
      0,
    ),
    branch = options?.find((b) => b.id === selected),
    displayDelivery =
      method === "pickup" || branch?.requires_approval || branch?.delivery_fee_pending
        ? 0
        : Number(branch?.delivery_fee || 0);
  useEffect(() => {
    setOptions(null);
    setSelected(0);
    requestKey.current = "";
    // Back from signing in: the cart may still be loading or merging, so wait for it and its prices.
    if (draft && !restored.current && priceQuote.data && method === draft.method && lat === draft.lat && lon === draft.lon && lat && lon) {
      let active = true;
      // Never trust cached branch eligibility, prices or stock after sign-in.
      post<BranchOption[]>("/checkout/branches", {items: cart, method, latitude: Number(lat), longitude: Number(lon),voucher_code:voucherCode})
        .then(result => {
          if (!active) return;
          restored.current = true;
          setOptions(result);
          setSelected(result.some(b => b.id === draft.selected && b.eligible) ? draft.selected : 0);
        }).catch(err => { if (active) setError((err as Error).message); });
      return () => { active = false; };
    }
  }, [JSON.stringify(cart), method, lat, lon,voucherCode,user?.id,priceQuote.data?.subtotal]);
  useEffect(() => {
    requestKey.current = "";
  }, [address, phone]);
  useEffect(() => {
    if (defaults.data) {
      setPhone((current) => current || defaults.data.phone);
      setAddress((current) => current || defaults.data.address);
    }
  }, [defaults.data]);
  async function locate() {
    setError("");
    if (!navigator.geolocation) {
      setError("Location is unavailable. Use a device with location access enabled.");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (p) => {
        setLat(p.coords.latitude.toFixed(7));
        setLon(p.coords.longitude.toFixed(7));
        setDeviceLocation(true);
      },
      () =>
        setError(
          "Allow location access in your browser, then tap Use my location to continue.",
        ),
    );
  }
  function payload() {
    return {
      items: cart,
      method,
      latitude: Number(lat),
      longitude: Number(lon),
      voucher_code:voucherCode,
    };
  }
  async function find() {
    setBusy(true);
    setError("");
    try {
      if (!lat || !lon || (method==='delivery'&&!deviceLocation)) throw new Error("Tap Use my location and allow location access before continuing.");
      const result = await post<BranchOption[]>(
        "/checkout/branches",
        payload(),
      );
      setOptions(result);
      setSelected(result.some(x=>x.id===selected&&x.eligible)?selected:result.find((x) => x.recommended)?.id || 0);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function order() {
    if(priceQuote.isFetching||priceQuote.isError||!priceQuote.data){setError('Wait for the latest product prices or correct the quantities in your cart.');return;}
    if (!user) {
      try {
        sessionStorage.setItem("chinnu-checkout-draft", JSON.stringify({method,address,phone,lat,lon,deviceLocation,selected,voucherCode,savedAt:Date.now()}));
      } catch {
        setError("Unable to save checkout details. Please enable browser storage before signing in.");
        return;
      }
      navigate("/login", {state: {returnTo: "/checkout", phone}});
      return;
    }
    setBusy(true);
    setError("");
    try {
      if (!requestKey.current) requestKey.current = key();
      const placed = await post<{ id: number; requires_approval: boolean }>(
        "/orders",
        {
          ...payload(),
          branch_id: selected,
          address,
          phone,
          expected_subtotal: subtotal.toFixed(2),
          expected_discount:branch?.discount||'0',
          expected_delivery_fee:branch?.delivery_fee||'0',
        },
        requestKey.current,
      );
      setCart([]);
      sessionStorage.removeItem("chinnu-checkout-draft");
      await qc.invalidateQueries();
      notify(
        placed.requires_approval
          ? "Order placed. The branch manager will review delivery within 24 hours."
          : "Order placed. Your branch will confirm it shortly.",
      );
      navigate("/orders");
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }
  if (!cart.length)
    return (
      <Container sx={{ py: 8, textAlign: "center" }}>
        <ShoppingEmpty />
        <Typography variant="h4" gutterBottom>
          Your cart is empty
        </Typography>
        <Typography color="text.secondary" sx={{ mb: 3 }}>
          Add a few items to get started.
        </Typography>
        <Button component={Link} to="/" variant="contained">
          Start shopping
        </Button>
      </Container>
    );
  return (
    <Container className="customer-checkout" maxWidth="lg" sx={{ py: 5 }}>
      <Typography variant="h4" sx={{ mb: 1 }}>
        Your cart
      </Typography>
      <Typography color="text.secondary" sx={{ mb: 4 }}>
        Choose how you receive your groceries, then select a branch.
      </Typography>
      <div className="checkout-grid">
        <Stack spacing={3}>
          <Paper variant="outlined" sx={{ p: 3 }}>
            <Typography variant="h6" gutterBottom>
              1. Review your items
            </Typography>
            {enriched.map((x) => (
              <div className="cart-row" key={x.variant_id}>
                <div className="cart-thumb">{x.product && <ProductArt product={x.product} />}</div>
                <div className="cart-name">
                  {x.product ? <Link to={`/product/${x.product.id}?size=${x.variant_id}`}><strong>{x.product.name}</strong></Link> : <strong>Unavailable product</strong>}
                  <Typography variant="body2" color="text.secondary">
                    {x.variant && sizeName(x.variant) && `${sizeName(x.variant)} · `}{money(x.variant?.price || 0)}/
                    {x.variant?.unit}
                  </Typography>
                </div>
                {x.variant && x.product && <QuantityControl variant={x.variant} name={x.product.name} />}
                <strong className="cart-total">
                  {money(amount(x.variant?.price || 0, x.quantity))}
                </strong>
                <Button
                  size="small"
                  color="inherit"
                  onClick={() =>
                    setCart(cart.filter((c) => c.variant_id !== x.variant_id))
                  }
                >
                  Remove
                </Button>
              </div>
            ))}
          </Paper>
          <Paper variant="outlined" sx={{ p: 3 }}>
            <Typography variant="h6" gutterBottom>
              2. Delivery or pickup
            </Typography>
            <RadioGroup
              row
              value={method}
              onChange={(e) => setMethod(e.target.value)}
            >
              <FormControlLabel
                value="delivery"
                control={<Radio />}
                label="Home delivery"
              />
              <FormControlLabel
                value="pickup"
                control={<Radio />}
                label="Shop pickup"
              />
            </RadioGroup>
            <Stack spacing={2} sx={{ mt: 2 }}>
              {method === "delivery" && user?.role === "customer" && <SavedAddresses
                key={user.id} userId={user.id} address={address} phone={phone} lat={lat} lon={lon}
                onSelect={(savedAddress, savedPhone, latitude, longitude) => {
                  setAddress(savedAddress); setPhone(savedPhone); setLat(latitude); setLon(longitude);
                  setDeviceLocation(Number.isFinite(Number(latitude)) && Number.isFinite(Number(longitude)) && latitude!=='' && longitude!=='');
                  setOptions(null); setSelected(0);
                }}
              />}
              {method === "delivery" && (
                <TextField
                  label="Delivery address / landmark (optional)"
                  multiline
                  minRows={2}
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                />
              )}
              <TextField
                label="Contact mobile"
                value={phone}
                onChange={(e) =>
                  setPhone(e.target.value.replace(/\D/g, "").slice(0, 10))
                }
                inputProps={{
                  inputMode: "numeric",
                  pattern: "[6-9][0-9]{9}",
                  maxLength: 10,
                }}
                helperText={
                  user?.phone
                    ? "Fetched from your account. You can use another contact number for this order."
                    : "Enter a 10-digit contact number."
                }
              />
              <Typography variant="body2" color="text.secondary">
                Set a location to recommend your nearest branch. Distances are straight-line estimates.
              </Typography>
              <Stack direction="row" spacing={1} flexWrap="wrap">
                <Button
                  variant="outlined"
                  startIcon={<NearMeOutlined />}
                  onClick={() => void locate()}
                >
                  Use my location
                </Button>
              </Stack>
              {deviceLocation ? (
                <Alert severity="success" role="status" aria-live="polite">
                  <strong>Location captured successfully</strong><br />
                  Your selected location is ready for checkout. Tap “Use my location” if you want to use your current location instead.
                </Alert>
              ) : (
                <Typography variant="caption" color="text.secondary">
                  Select saved delivery details or tap Use my location. A location is required; the written address is optional.
                </Typography>
              )}
              <Button
                variant="contained"
                disabled={busy || !lat || !lon || (method==='delivery'&&!deviceLocation)}
                onClick={() => void find()}
              >
                Find available branches
              </Button>
            </Stack>
          </Paper>
          {options && (
            <Paper variant="outlined" sx={{ p: 3 }}>
              <Typography variant="h6" gutterBottom>
                3. Choose your branch
              </Typography>
              {!options.some((b) => b.eligible) && (
                <Alert severity="warning" sx={{ mb: 2 }}>
                  No branch currently has every item in this basket.
                </Alert>
              )}
              <RadioGroup
                value={selected}
                onChange={(e) => {
                  setSelected(Number(e.target.value));
                  requestKey.current = "";
                }}
              >
                {options.map((b) => (
                  <div
                    className={
                      "branch-option " + (selected === b.id ? "selected" : "")
                    }
                    key={b.id}
                  >
                    <FormControlLabel
                      disabled={!b.eligible}
                      value={b.id}
                      control={<Radio />}
                      label={
                        <Box>
                          <Stack direction="row" gap={1} alignItems="center">
                            <strong>{b.name}</strong>
                            {b.recommended && (
                              <Chip
                                size="small"
                                color="primary"
                                label="Recommended"
                              />
                            )}
                            {b.requires_approval && b.eligible && (
                              <Chip
                                size="small"
                                color="warning"
                                label="Manager approval"
                              />
                            )}
                          </Stack>
                          <Typography variant="body2" color="text.secondary">
                            {b.distance_km} km · {b.address}
                          </Typography>
                          <Typography variant="caption">
                            {b.hours} ·{" "}
                            {method === "delivery"
                              ? b.requires_approval ? "Delivery charge set by the manager" : b.delivery_fee_pending ? `Delivery ${money(b.delivery_fee_from!)} to ${money(b.delivery_fee_to!)}, depending on the vehicle` : Number(b.delivery_fee) ? `Delivery ${money(b.delivery_fee)}` : "Free delivery"
                              : "Pay at pickup"}
                          </Typography>
                        </Box>
                      }
                    />
                    {b.missing.length > 0 && (
                      <Typography color="error" variant="body2">
                        Unavailable: {b.missing.join(", ")}
                      </Typography>
                    )}
                    {b.requires_approval && b.eligible && (
                      <Alert severity="warning" sx={{ mt: 1 }}>
                        Outside the normal delivery radius. You may place the
                        order; the branch manager will approve or reject
                        delivery within 24 hours.
                      </Alert>
                    )}
                  </div>
                ))}
              </RadioGroup>
            </Paper>
          )}
        </Stack>
        <Paper variant="outlined" className="checkout-summary" sx={{ p: 3 }}>
          <Typography variant="h6" gutterBottom>
            Order summary
          </Typography>
          <TextField fullWidth label="Voucher code (optional)" value={voucherCode} onChange={e=>setVoucherCode(e.target.value.toUpperCase())} inputProps={{maxLength:40}} helperText="Leave blank for the best eligible automatic offer." sx={{mb:1}}/>
          <Button disabled={busy||!lat||!lon||(method==='delivery'&&!deviceLocation)} onClick={()=>void find()} sx={{mb:2}}>Apply / refresh offers</Button>
          {branch?.offer_hints?.map(h=><Alert key={h.offer_name} severity="info" sx={{mb:2}} action={h.variant_id?<Button color="inherit" size="small" onClick={()=>add(h.variant_id!,Number(h.quantity))}>Add</Button>:undefined}>{h.text}</Alert>)}
          {branch?.offer_message&&<Alert severity="warning" sx={{mb:2}}>{branch.offer_message}</Alert>}
          <div className="total-line">
            <span>Products</span>
            <strong>{money(subtotal)}</strong>
          </div>
          {Number(branch?.discount||0)>0&&<div className="total-line"><span>{branch?.offer_name||'Offer discount'}</span><strong>-{money(branch?.discount||0)}</strong></div>}
          <div className="total-line">
            <span>Delivery</span>
            <strong>
              {method === "pickup"
                ? "Free"
                : branch?.requires_approval
                  ? "Set by manager"
                  : branch?.delivery_fee_pending
                  ? `${money(branch.delivery_fee_from!)} to ${money(branch.delivery_fee_to!)}`
                  : branch
                    ? money(branch.delivery_fee)
                    : "Select branch"}
            </strong>
          </div>
          <Divider sx={{ my: 2 }} />
          <div className="total-line grand">
            <span>
              {branch?.requires_approval ? "Current subtotal" : branch?.delivery_fee_pending ? "Total before delivery" : "Total"}
            </span>
            <strong>{money(branch?.total??subtotal + displayDelivery)}</strong>
          </div>
          <Alert severity="info" sx={{ my: 3 }}>
            {method === "delivery" ? "Cash on delivery" : "Pay at the shop"}.
            Online payment will be added later.
          </Alert>
          {branch?.delivery_fee_pending && <Alert severity="info" sx={{ mb: 2 }}>The delivery charge depends on the vehicle your order needs. The branch confirms it after you order. You will see it under My orders and can cancel until packing starts.</Alert>}
          {branch?.requires_approval && (
            <Alert severity="warning" sx={{ mb: 2 }}>
              This address is outside normal coverage. The manager will set the
              delivery charge and estimated delivery days during review. Your
              final total will then be updated.
            </Alert>
          )}
          {error && (
            <Alert severity="error" sx={{ mb: 2 }}>
              {error}
            </Alert>
          )}
          {!user && (
            <Typography variant="body2" sx={{ mb: 2 }}>
              Sign in before placing your order. Your cart will stay here.
            </Typography>
          )}
          <Button
            fullWidth
            variant="contained"
            size="large"
            disabled={
              busy ||
              priceQuote.isFetching || priceQuote.isError || !priceQuote.data ||
              !branch?.eligible ||
              Boolean(user&&voucherCode&&branch?.offer_message) ||
              !/^[6-9][0-9]{9}$/.test(phone) ||
              (method === "delivery" && !deviceLocation)
            }
            onClick={() => void order()}
          >
            {busy
              ? "Please wait…"
              : user
                ? "Place order"
                : "Sign in to continue"}
          </Button>
          <Typography
            variant="caption"
            color="text.secondary"
            sx={{ display: "block", mt: 2 }}
          >
            {branch?.requires_approval
              ? "Stock is reserved while the manager reviews delivery for up to 24 hours."
              : "Stock is checked again when you place the order. The branch must confirm within its configured reservation period."}
          </Typography>
        </Paper>
      </div>
    </Container>
  );
}
function ShoppingEmpty() {
  return <SpaOutlined sx={{ fontSize: 70, color: "primary.main", mb: 2 }} />;
}

export function CustomerOrders() {
  const { user, notify } = useApp(),
    qc = useQueryClient();
  const confirmation = useConfirmDialog();
  const query = usePagedList<Order>({
    queryKey: ["orders", user?.id],
    url:"/orders",
    refetchInterval: 15000,
  });
  async function cancel(o: Order) {
    if (
      !(await confirmation.ask(
        "Cancel this order and release its reserved stock?",
        { title: "Cancel order", confirmLabel: "Cancel order", danger: true },
      ))
    )
      return;
    try {
      await post(
        `/orders/${o.id}/transition`,
        { action: "cancel", note: "Customer cancellation" },
        key(),
      );
      await qc.invalidateQueries();
      notify("Order cancelled");
    } catch (err) {
      notify((err as Error).message);
    }
  }
  return (
    <Container maxWidth="md" sx={{ py: 5 }}>
      <span className="eyebrow">FROM OUR SHELVES TO YOUR HOME</span>
      <Typography variant="h4" sx={{ mb: 3 }}>
        Your orders
      </Typography>
      {query.isError && <Alert severity="error">{query.error.message}</Alert>}
      {query.isPending && <Skeleton height={200} />}
      <Stack spacing={3}>
        {query.data?.map((o) => (
          <Paper variant="outlined" key={o.id} sx={{ p: 3 }}>
            <Stack
              direction="row"
              justifyContent="space-between"
              flexWrap="wrap"
              gap={1}
            >
              <div>
                <Typography variant="h6">{o.number}</Typography>
                <Typography variant="body2" color="text.secondary">
                  {date(o.created_at)} · {o.branch_name}
                </Typography>
              </div>
              <Stack direction="row" gap={1}>
                <Chip
                  label={o.status.replaceAll("_", " ")}
                  color={
                    o.status === "completed"
                      ? "success"
                      : o.status === "cancelled"
                        ? "default"
                        : "primary"
                  }
                />
                <Chip label={o.payment_status} variant="outlined" />
              </Stack>
            </Stack>
            {o.method === "delivery" &&
              ["ready", "dispatched"].includes(o.status) && (
                <Alert
                  severity={o.pickup_code ? "info" : "warning"}
                  sx={{ mt: 2 }}
                  action={!o.pickup_code ? (
                    <Button color="inherit" onClick={() => void query.refetch()}>
                      Refresh
                    </Button>
                  ) : undefined}
                >
                  <Typography variant="subtitle2">Delivery OTP</Typography>
                  {o.pickup_code ? (
                    <>
                      <Typography
                        component="div"
                        aria-label="Delivery OTP"
                        sx={{ fontSize: { xs: 28, sm: 34 }, fontWeight: 700, letterSpacing: ".2em", my: .5 }}
                      >
                        {o.pickup_code}
                      </Typography>
                      Share this code with the delivery person only after receiving your order.
                    </>
                  ) : (
                    "Your delivery OTP could not be loaded. Refresh your orders or contact the branch."
                  )}
                </Alert>
              )}
            {o.status === "approval_pending" && (
              <Alert severity="warning" sx={{ mt: 2 }}>
                Your order has been placed and is awaiting delivery approval
                from the branch manager. It will be reviewed within 24 hours.
                The manager will set the delivery charge and estimated delivery
                days.
              </Alert>
            )}
            {o.coverage_approval_required && o.coverage_approved_at && (
              <Alert severity="success" sx={{ mt: 2 }}>
                Delivery approved · Delivery charge:{" "}
                <strong>{money(o.delivery_fee)}</strong> · Estimated delivery:{" "}
                <strong>{o.estimated_delivery_days} day(s)</strong>.
              </Alert>
            )}
            <Divider sx={{ my: 2 }} />
            {o.items.map((x) => (
              <div className="total-line" key={x.id}>
                <span>
                  {x.name} × {quantity(x.quantity)} {x.unit}
                </span>
                <span>{money(x.line_total)}</span>
              </div>
            ))}
            {Number(o.discount||0)>0&&<div className="total-line"><span>{o.offer_name||'Offer discount'}</span><strong>-{money(o.discount||0)}</strong></div>}
            <div className="total-line">
              <span>Delivery charge{o.vehicle_name && ` (${o.vehicle_name})`}</span>
              <strong>
                {o.status === "approval_pending"
                  ? "Pending approval"
                  : o.delivery_fee_pending
                  ? ["cancelled", "rejected"].includes(o.status) ? "Not set" : "Branch will confirm"
                  : money(o.delivery_fee)}
              </strong>
            </div>
            <div className="total-line">
              <strong>
                {o.status === "approval_pending"
                  ? "Current subtotal"
                  : o.delivery_fee_pending ? "Total before delivery"
                  : "Total including delivery"}
              </strong>
              <strong>{money(o.total)}</strong>
            </div>
            {o.payment_collection && <Box sx={{ mt: 2 }}><OrderPaymentSummary collection={o.payment_collection} /></Box>}
            <Typography variant="body2" sx={{ mt: 2 }}>
              {o.method === "delivery"
                ? `Deliver to: ${o.address || "the location you shared"}`
                : `Pickup at: ${o.branch_address}`}
            </Typography>
            {o.method === "pickup" && o.status !== "cancelled" && (
              <Alert severity="info" sx={{ mt: 2 }}>
                Your pickup code: <strong>{o.pickup_code}</strong>. Share it at
                collection.
              </Alert>
            )}
            <div className="order-timeline">
              {o.events.map((e) => (
                <div key={e.id} data-tone={e.tone || "neutral"}>
                  <span className="timeline-dot" />
                  <strong>{(e.display_status || e.status).replaceAll("_", " ")}</strong>
                  <span>{date(e.created_at)}</span>
                  {e.note && <small>{e.note}</small>}
                </div>
              ))}
            </div>
            {(o.can_cancel ?? ["placed", "approval_pending"].includes(o.status)) && (
              <Button color="error" onClick={() => void cancel(o)}>
                Cancel order
              </Button>
            )}
          </Paper>
        ))}
      </Stack>
      {query.data?.length === 0 && (
        <Paper variant="outlined" sx={{ p: 5, textAlign: "center" }}>
          <Typography sx={{ mb: 2 }}>Your orders will appear here.</Typography>
          <Button component={Link} to="/" variant="contained">
            Start shopping
          </Button>
        </Paper>
      )}
      <PageControls pager={query.pager}/>
    </Container>
  );
}

type Tracking={number:string;status:string;display_status:string;branch_name:string;driver_name:string|null;destination_latitude:string|null;destination_longitude:string|null;driver_latitude:string|null;driver_longitude:string|null;location_updated_at:string|null;events:{id:number;status:string;note:string;created_at:string}[]};
export function CustomerOrderTracking(){
  const {id}=useParams();
  const query=useQuery({queryKey:['order-tracking',id],queryFn:()=>api<Tracking>(`/orders/${id}/tracking`),refetchInterval:10000});
  const tracking=query.data;
  const mapUrl=tracking?.driver_latitude&&tracking.driver_longitude?`https://www.google.com/maps/search/?api=1&query=${tracking.driver_latitude},${tracking.driver_longitude}`:'';
  return <Container maxWidth="md" sx={{py:5}}><Button component={Link} to="/orders">← My orders</Button><Typography variant="h4" sx={{my:2}}>Delivery tracking</Typography>
    {query.isPending&&<Skeleton height={300}/>} {query.isError&&<Alert severity="error">{query.error.message}</Alert>}
    {tracking&&<Stack spacing={2}><Paper variant="outlined" sx={{p:3}}><Stack direction="row" justifyContent="space-between" gap={2}><div><Typography variant="h5">{tracking.number}</Typography><Typography color="text.secondary">{tracking.branch_name}</Typography></div><Chip color="primary" label={tracking.display_status.replaceAll('_',' ')}/></Stack></Paper>
      <Paper variant="outlined" sx={{p:3}}><Typography variant="h6">Delivery person</Typography><Typography>{tracking.driver_name||'Not assigned yet'}</Typography>{tracking.driver_latitude?<><Alert severity="success" sx={{my:2}}>Live location received · Updated {date(tracking.location_updated_at!)}</Alert><Button variant="contained" href={mapUrl} target="_blank" startIcon={<NearMeOutlined/>}>View live location in Google Maps</Button></>:<Alert severity="info" sx={{mt:2}}>{tracking.status==='dispatched'?'Waiting for the delivery person’s GPS update.':'Live tracking begins when delivery starts.'}</Alert>}</Paper>
      <Paper variant="outlined" sx={{p:3}}><Typography variant="h6" sx={{mb:2}}>Delivery progress</Typography><div className="order-timeline">{tracking.events.map(e=><div key={e.id}><span className="timeline-dot"/><strong>{e.status.replaceAll('_',' ')}</strong><span>{date(e.created_at)}</span>{e.note&&<small>{e.note}</small>}</div>)}</div></Paper>
    </Stack>}
  </Container>
}
