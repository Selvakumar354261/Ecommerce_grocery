import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { posDraftKey, readPOSDraft } from "../../lib/posDraft";
import type { POSCustomerDraft, POSDraft } from "../../lib/posDraft";
import { Alert, Button, Chip, Dialog, DialogActions, DialogContent, DialogTitle, Stack, TextField, Typography } from "@mui/material";
import CreditCardOutlined from "@mui/icons-material/CreditCardOutlined";
import CallSplitOutlined from "@mui/icons-material/CallSplitOutlined";
import ExpandMore from "@mui/icons-material/ExpandMore";
import PaymentsOutlined from "@mui/icons-material/PaymentsOutlined";
import QrCode2Outlined from "@mui/icons-material/QrCode2Outlined";
import QrCodeScannerOutlined from "@mui/icons-material/QrCodeScannerOutlined";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, key, money, post, quantity, amount } from "../../lib/api";
import { useApp } from "../../lib/context";
import type { OfferHint, Sale, Stock } from "../../lib/types";
import { useConfirmDialog } from "../../components/ConfirmDialog";
import { Heading } from "../shared";
import { Receipt } from "../sales/receipts";
import { asksQuantity, cashOptions, nextQuantity, startQuantity } from "../../store/quantity";
import { BillLine, BillOffer, Choice, lineProblem, ProductPicker, type PosVariant } from "./posParts";
import "./pos.css";

type HeldBill = { cart: { variant_id: number; quantity: number }[]; customer: POSCustomerDraft };
function readHeld(branch: number): HeldBill | null {
  try { return JSON.parse(localStorage.getItem("grove-held-" + branch) || "null"); } catch { return null; }
}




export function POS({ branch }: { branch: number }) {
  const { catalogue, notify, user } = useApp(), qc = useQueryClient();
  const storageKey = posDraftKey(user!.id, branch);
  const [savedDraft] = useState(() => {
    try { return readPOSDraft(localStorage.getItem(storageKey)); } catch { return null; }
  });
  const restoredCustomerInput = useRef(savedDraft?.customerMobile || null);
  type PreparedCustomer = POSCustomerDraft;
  const [customerType, setCustomerType] = useState<"retailer" | "wholesaler">(savedDraft?.customerType || savedDraft?.customer?.customer_type || "retailer");
  const [customerAddress, setCustomerAddress] = useState(savedDraft?.customerAddress || "");
  const [rationCardNumber, setRationCardNumber] = useState(savedDraft?.rationCardNumber || savedDraft?.customer?.ration_card_number || "");
  const [rewardDiscount, setRewardDiscount] = useState(savedDraft?.rewardDiscount || "0");
  const [voucherCode, setVoucherCode] = useState(savedDraft?.voucherCode || "");
  const [skipOffer, setSkipOffer] = useState(savedDraft?.skipOffer || false);
  function resetDiscounts() { setRewardDiscount("0"); setVoucherCode(""); setSkipOffer(false); }
  const [isReferred, setIsReferred] = useState(savedDraft?.isReferred ?? !!savedDraft?.customer?.referred_by_mobile);
  const [referredByMobile, setReferredByMobile] = useState(savedDraft?.referredByMobile || savedDraft?.customer?.referred_by_mobile || "");
  function setReferral(mobile?: string | null) { setIsReferred(!!mobile); setReferredByMobile(mobile || ""); }
  const [preparedCustomer, setPreparedCustomer] = useState<PreparedCustomer | null>(savedDraft?.customer || null);
  const [previousCustomer, setPreviousCustomer] = useState<PreparedCustomer | null>(savedDraft?.previousCustomer || null);
  const [preparing, setPreparing] = useState(false);
  const [paymentOpen, setPaymentOpen] = useState(false);
  const [held, setHeld] = useState(() => readHeld(branch));
  const [moreOpen, setMoreOpen] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);
  const [shiftAlert, setShiftAlert] = useState(false);
  const alertedShiftBranch = useRef<number | null>(null);
  type ScanResult = {
    variant_id: number;
    sku: string;
    name: string;
    label: string;
    unit: string;
    step: string;
    min_qty: string;
    max_qty: string;
    available: string;
    requires_quantity: boolean;
  };
  const confirmation = useConfirmDialog();
  const [barcode, setBarcode] = useState(""),
    [scanMessage, setScanMessage] = useState<{
      kind: "success" | "error";
      text: string;
    } | null>(null),
    [scanBusy, setScanBusy] = useState(false),
    [pendingLoose, setPendingLoose] = useState<ScanResult | null>(null),
    [looseQuantity, setLooseQuantity] = useState(""),
    [search, setSearch] = useState(""),
    [cart, setCart] = useState<{ variant_id: number; quantity: number }[]>(savedDraft?.cart || []),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [receipt, setReceipt] = useState<Sale | null>(null),
    [paymentMethod, setPaymentMethod] = useState<
      "cash" | "card" | "upi" | "split"
    >(savedDraft?.paymentMethod || "cash"),
    [amountTendered, setAmountTendered] = useState(savedDraft?.amountTendered || ""),
    [splitCash, setSplitCash] = useState(savedDraft?.splitCash || ""),
    [splitCard, setSplitCard] = useState(savedDraft?.splitCard || ""),
    [splitUpi, setSplitUpi] = useState(savedDraft?.splitUpi || ""),
    [customerMobile, setCustomerMobile] = useState(savedDraft?.customerMobile || ""),
    [customerName, setCustomerName] = useState(savedDraft?.customerName || "");
  const keyRef = useRef(savedDraft?.requestKey || ""),
    scanRef = useRef<HTMLInputElement>(null);
  const lastCart = useRef(JSON.stringify(cart));
  const storageWarning = useRef(false);
  function saveDraft(requestKey = keyRef.current) {
    const draft: POSDraft = { version: 1, customer: preparedCustomer, previousCustomer, customerMobile, customerName, customerAddress, customerType, rationCardNumber, isReferred, referredByMobile, rewardDiscount, voucherCode, skipOffer, cart, paymentMethod, amountTendered, splitCash, splitCard, splitUpi, requestKey };
    try {
      if (!preparedCustomer && !previousCustomer && !cart.length && !customerMobile && !customerName && !customerAddress) localStorage.removeItem(storageKey);
      else localStorage.setItem(storageKey, JSON.stringify(draft));
    } catch {
      if (!storageWarning.current) { storageWarning.current = true; notify("This browser could not save the draft. Keep this page open until billing is finished."); }
    }
  }
  useEffect(() => {
    if (lastCart.current !== JSON.stringify(cart)) { keyRef.current = ""; lastCart.current = JSON.stringify(cart); }
    saveDraft();
  }, [preparedCustomer, previousCustomer, customerMobile, customerName, customerAddress, customerType, rationCardNumber, isReferred, referredByMobile, rewardDiscount, voucherCode, skipOffer, cart, paymentMethod, amountTendered, splitCash, splitCard, splitUpi]);
  const stockQuery = useQuery({
    queryKey: ["inventory", branch],
    queryFn: () => api<Stock[]>(`/inventory?branch_id=${branch}`),
  });
  const stocks = {
    ...stockQuery,
    error: stockQuery.error ?? new Error("Inventory could not be loaded."),
  };
  const shifts = useQuery({
    queryKey: ["shift-open-state", branch],
    queryFn: () => api<{open:boolean;id:number|null}>(`/shifts/open-state?branch_id=${branch}`),
    refetchInterval: 5000,
  });
  useEffect(() => {
    const code = barcode.trim();
    if (scanBusy || code.length < 2) return;
    const timer = window.setTimeout(() => void scan(code), 300);
    return () => window.clearTimeout(timer);
  }, [barcode, scanBusy, branch]);
  useEffect(() => {
    if (!preparedCustomer || scanBusy || pendingLoose || paymentOpen) return;
    const frame = window.requestAnimationFrame(() => scanRef.current?.focus());
    return () => window.cancelAnimationFrame(frame);
  }, [scanBusy, pendingLoose, preparedCustomer, paymentOpen]);
  const customerLookup = useQuery({
    queryKey: ["pos-customer", customerMobile],
    queryFn: () =>
      api<{ found: boolean; name: string | null; address: string | null; customer_type: "retailer" | "wholesaler"; ration_card_number: string | null; referred_by_mobile: string | null }>(
        `/pos-customers/lookup?mobile=${customerMobile}`,
      ),
    enabled: /^[6-9][0-9]{9}$/.test(customerMobile),
    retry: false,
  });
  const referrerLookup = useQuery({
    queryKey: ["pos-referrer", referredByMobile],
    queryFn: () => api<{ found: boolean; name: string | null }>(`/pos-customers/referrer?mobile=${referredByMobile}`),
    enabled: isReferred && !preparedCustomer && /^[6-9][0-9]{9}$/.test(referredByMobile) && referredByMobile !== customerMobile,
    retry: false,
  });
  useEffect(() => {
    // Only an unfinished form is restored. Once a customer is confirmed, later lookups must fill the form again.
    if (preparedCustomer) { restoredCustomerInput.current = null; return; }
    if (customerLookup.data && restoredCustomerInput.current === customerMobile) {
      restoredCustomerInput.current = null;
      return; // Keep restored, unsaved form edits instead of overwriting them with lookup defaults.
    }
    if (customerLookup.data) setReferral(customerLookup.data.referred_by_mobile);
    if (customerLookup.data) setRationCardNumber(customerLookup.data.ration_card_number || "");
    if (customerLookup.data) setCustomerType(customerLookup.data.customer_type || "retailer");
    if (customerLookup.data) setCustomerAddress(customerLookup.data.address || "");
    if (customerLookup.data?.found)
      setCustomerName(customerLookup.data.name || "");
    else if (customerLookup.data && !customerLookup.data.found)
      setCustomerName("");
  }, [customerLookup.data, customerMobile, preparedCustomer]);
  const hasShift = shifts.data?.open;
  useEffect(() => {
    if (!shifts.isSuccess) return;
    if (hasShift) {
      alertedShiftBranch.current = null;
      setShiftAlert(false);
    } else if (alertedShiftBranch.current !== branch) {
      alertedShiftBranch.current = branch;
      setShiftAlert(true);
    }
  }, [branch, hasShift, shifts.isSuccess]);
  const posPrices = useQuery({
    queryKey: ["pos-prices", branch, preparedCustomer?.customer_id, preparedCustomer?.customer_type],
    queryFn: () => api<{ customer_type: "retailer" | "wholesaler"; prices: { variant_id: number; price: string | null }[] }>(`/pos/prices?branch_id=${branch}&customer_id=${preparedCustomer!.customer_id}`),
    enabled: !!preparedCustomer,
    staleTime: 0,
    refetchInterval: 15000,
  });
  const priceMap = new Map(posPrices.data?.prices.map(p => [p.variant_id, p.price]));
  const pricesReady = !!posPrices.data && !posPrices.isError && posPrices.data.customer_type === (preparedCustomer?.customer_type || "retailer");
  const variants: PosVariant[] = catalogue.flatMap((p) =>
    p.variants.map((v) => ({ ...v, price: priceMap.get(v.id) || "0", priceAvailable: pricesReady && priceMap.get(v.id) != null, name: p.name, category: p.category, product: p })),
  );
  const stockLeft = new Map(stocks.data?.map((x) => [x.variant_id, Number(x.available)]));
  const baseItems = cart
    .map((c) => ({ ...c, v: variants.find((v) => v.id === c.variant_id)! }))
    .filter((x) => x.v);
  const baseSubtotal = baseItems.reduce(
    (sum, x) => sum + amount(x.v.price, x.quantity),
    0,
  );
  const rewardWallet = useQuery({queryKey:["pos-reward-wallet",preparedCustomer?.mobile],queryFn:()=>api<{balance:string;available:string}>(`/pos/rewards/balance?mobile=${preparedCustomer!.mobile}`),enabled:!!preparedCustomer,refetchInterval:15000});
  const discountInputValid = /^(\d+)(\.\d{0,2})?$/.test(rewardDiscount || "0");
  const rewardQuote = useQuery({
    queryKey:["pos-reward-quote",branch,preparedCustomer?.customer_id,preparedCustomer?.customer_type,JSON.stringify(cart),rewardDiscount,baseSubtotal,voucherCode,skipOffer],
    queryFn:()=>post<{subtotal:string;offer_name:string|null;offer_discount:string;offer_message:string;offer_hints:OfferHint[];discount:string;total:string;balance:string;remaining_balance:string;items:{variant_id:number;price:string;line_total:string}[]}>("/pos/rewards/quote",{branch_id:branch,customer_id:preparedCustomer!.customer_id,customer_mobile:preparedCustomer!.mobile,customer_type:preparedCustomer!.customer_type || "retailer",items:cart,reward_discount:rewardDiscount || "0",voucher_code:voucherCode,skip_offer:skipOffer,payment_method:"upi"}),
    enabled:!!preparedCustomer&&!!cart.length&&discountInputValid&&pricesReady,
    retry:false,staleTime:0,refetchInterval:15000,
    // Keeps the offer and total steady while the next price is on its way. Payment still waits for the fresh one.
    placeholderData:keepPreviousData,
  });
  const quoted = preparedCustomer && cart.length && !rewardQuote.isError ? rewardQuote.data : undefined;
  const rewardReady = !!quoted && discountInputValid && !rewardQuote.isFetching && !rewardQuote.isPlaceholderData;
  const quotedPrices=new Map((rewardQuote.isPlaceholderData ? undefined : quoted)?.items.map(item=>[item.variant_id,item.price]));
  const items=baseItems.map(item=>({...item,v:{...item.v,price:quotedPrices.get(item.variant_id)||item.v.price}}));
  const subtotal = quoted ? Number(quoted.subtotal) : baseSubtotal;
  const total = quoted ? Number(quoted.total) : subtotal;
  const offerDiscount = Number(quoted?.offer_discount || 0), rewardUsed = Number(quoted?.discount || 0);
  function add(id: number) {
    if (!hasShift) { notify("Open your cashier shift before adding products to the bill."); return; }
    const v = variants.find((x) => x.id === id)!;
    void scan(v.sku);
  }
  async function scan(value = barcode) {
    if (!preparedCustomer) { notify("Confirm customer details before adding products."); return; }
    if (!hasShift) { notify("Open your cashier shift before adding products to the bill."); return; }
    const code = value.trim();
    if (!code || scanBusy) return;
    setScanBusy(true);
    setBarcode("");
    setScanMessage(null);
    try {
      const found = await api<ScanResult>(
        `/pos/scan?branch_id=${branch}&customer_id=${preparedCustomer.customer_id}&code=${encodeURIComponent(code)}`,
      );
      const limits = { ...found, available_somewhere: found.available };
      if (asksQuantity(found)) {
        setPendingLoose(found);
        setLooseQuantity(String(startQuantity(limits)));
        return;
      }
      const current =
        cart.find((x) => x.variant_id === found.variant_id)?.quantity || 0;
      const next = current
        ? nextQuantity(found, current, 1)
        : startQuantity(limits);
      if (next <= current || next > Math.min(Number(found.available), Number(found.max_qty)))
        throw new Error(
          `Cannot add more ${found.name}. The branch has ${quantity(found.available)} available.`,
        );
      setCart((lines) =>
        lines.some((x) => x.variant_id === found.variant_id)
          ? lines.map((x) =>
              x.variant_id === found.variant_id ? { ...x, quantity: next } : x,
            )
          : [...lines, { variant_id: found.variant_id, quantity: next }],
      );
      setSearch("");
      setScanMessage({
        kind: "success",
        text: `Added ${found.name} · ${found.label}`,
      });
    } catch (err) {
      setScanMessage({ kind: "error", text: (err as Error).message });
    } finally {
      setScanBusy(false);
    }
  }
  function looseValidation() {
    if (!pendingLoose) return "No loose item selected.";
    const entered = Number(looseQuantity),
      current =
        cart.find((x) => x.variant_id === pendingLoose.variant_id)?.quantity ||
        0,
      min = Number(pendingLoose.min_qty),
      step = Number(pendingLoose.step),
      limit = Math.min(
        Number(pendingLoose.available),
        Number(pendingLoose.max_qty),
      );
    if (!Number.isFinite(entered) || entered <= 0)
      return "Enter a valid quantity.";
    if (!current && entered < min)
      return `Minimum quantity is ${quantity(min)} ${pendingLoose.unit}.`;
    const base = current ? 0 : min;
    if (
      Math.abs((entered - base) / step - Math.round((entered - base) / step)) >
      0.000001
    )
      return `Use increments of ${quantity(step)} ${pendingLoose.unit}.`;
    if (current + entered > limit)
      return `Only ${quantity(limit - current)} ${pendingLoose.unit} more can be added.`;
    return "";
  }
  function addLoose() {
    if (!preparedCustomer) return;
    if (!hasShift) { notify("Open your cashier shift before adding products to the bill."); return; }
    if (!pendingLoose) return;
    const validation = looseValidation();
    if (validation) return;
    const entered = Number(looseQuantity);
    setCart((lines) =>
      lines.some((x) => x.variant_id === pendingLoose.variant_id)
        ? lines.map((x) =>
            x.variant_id === pendingLoose.variant_id
              ? { ...x, quantity: Number((x.quantity + entered).toFixed(3)) }
              : x,
          )
        : [
            ...lines,
            { variant_id: pendingLoose.variant_id, quantity: entered },
          ],
    );
    setSearch("");
    setScanMessage({
      kind: "success",
      text: `Added ${quantity(entered)} ${pendingLoose.unit} of ${pendingLoose.name}`,
    });
    setPendingLoose(null);
    setLooseQuantity("");
  }
  async function complete() {
    if (!preparedCustomer) return;
    setBusy(true);
    setError("");
    try {
      if (!keyRef.current) keyRef.current = key();
      saveDraft(keyRef.current);
      const r = await post<{ id: number }>(
        "/sales",
        {
          branch_id: branch,
          customer_id: preparedCustomer.customer_id,
          customer_type: preparedCustomer.customer_type || "retailer",
          reward_discount: rewardDiscount || "0",
          items: cart,
          customer_mobile: customerMobile,
          customer_name: customerLookup.data?.found ? undefined : customerName,
          payment_method: paymentMethod,
          payments:
            paymentMethod === "split" && total > 0
              ? [
                  { method: "cash", amount: splitCash },
                  { method: "card", amount: splitCard },
                  { method: "upi", amount: splitUpi },
                ].filter((payment) => Number(payment.amount) > 0)
              : undefined,
          amount_tendered:
            paymentMethod === "cash" && total > 0
              ? amountTendered
              : undefined,
          expected_subtotal: subtotal.toFixed(2),
          voucher_code: voucherCode,
          skip_offer: skipOffer,
          expected_offer_discount: offerDiscount.toFixed(2),
        },
        keyRef.current,
      );
      try { localStorage.removeItem(storageKey); } catch { /* State reset below also clears the draft when storage becomes available. */ }
      setCart([]);
      setAmountTendered("");
      setSplitCash("");
      setSplitCard("");
      setSplitUpi("");
      setCustomerMobile("");
      setCustomerName("");
      setPreparedCustomer(null);
      setCustomerAddress("");
      setRationCardNumber("");
      resetDiscounts();
      setReferral();
      setCustomerType("retailer");
      setPaymentOpen(false);
      keyRef.current = "";
      setReceipt(await api<Sale>(`/sales/${r.id}`));
      await qc.invalidateQueries();
      notify("Sale completed and customer saved.");
    } catch (err) {
      setError((err as Error).message);
      void rewardQuote.refetch(); // A price or offer may have changed; show the new total straight away.
    } finally {
      setBusy(false);
    }
  }
  function hold() {
    if (!cart.length || !preparedCustomer) return;
    if (localStorage.getItem("grove-held-" + branch)) { notify("Resume the existing held bill first."); return; }
    localStorage.setItem("grove-held-" + branch, JSON.stringify({ cart, customer: preparedCustomer }));
    setHeld(readHeld(branch));
    setCart([]);
    setPreparedCustomer(null);
    setCustomerMobile(""); setCustomerName("");
    setCustomerAddress("");
    setRationCardNumber("");
    resetDiscounts();
    setReferral();
    setCustomerType("retailer");
    setAmountTendered(""); setSplitCash(""); setSplitCard(""); setSplitUpi("");
    notify("Bill held on this device. Resume before holding another bill.");
  }
  async function resume() {
    if (!hasShift) { notify("Open your cashier shift before resuming a bill."); return; }
    if (cart.length) {
      notify("Clear or finish the current bill first.");
      return;
    }
    try {
      const held = JSON.parse(localStorage.getItem("grove-held-" + branch) || "null");
      if (!held) { notify("No held bill on this device."); return; }
      if (!held.customer || !Array.isArray(held.cart)) { notify("This older held bill has no customer details. Please recreate it for the correct customer."); return; }
      setPreparing(true);
      const customer = await post<PreparedCustomer>("/pos/customers/prepare", { branch_id: branch, customer_mobile: held.customer.mobile, customer_name: held.customer.name, customer_type: held.customer.customer_type });
      await qc.invalidateQueries({ queryKey: ["pos-prices"] });
      setCustomerMobile(customer.mobile); setCustomerName(customer.name); setPreparedCustomer(customer);
      setCart(held.cart);
      resetDiscounts();
      setAmountTendered(""); setSplitCash(""); setSplitCard(""); setSplitUpi("");
      localStorage.removeItem("grove-held-" + branch);
      setHeld(null);
    } catch (err) {
      notify((err as Error).message);
    } finally {
      setPreparing(false);
    }
  }
  async function clearWholeBill() {
    if (busy || scanBusy || preparing || pendingLoose || barcode.trim()) return;
    if (!await confirmation.ask("Clear all products, customer details and payment entries from this bill? Saved customer records will not be deleted.", { title: "Clear whole bill", confirmLabel: "Clear whole bill", danger: true })) return;
    setCart([]);
    resetDiscounts();
    setPreparedCustomer(null); setPreviousCustomer(null);
    setCustomerMobile(""); setCustomerName(""); setCustomerAddress(""); setRationCardNumber(""); setReferral(); setCustomerType("retailer");
    setPaymentMethod("cash"); setAmountTendered(""); setSplitCash(""); setSplitCard(""); setSplitUpi(""); setPaymentOpen(false);
    setBarcode(""); setSearch(""); setScanMessage(null); setPendingLoose(null); setLooseQuantity(""); setError("");
    keyRef.current = "";
    try { localStorage.removeItem(storageKey); } catch { /* The draft-saving effect will retry after the reset. */ }
    notify("Bill cleared. Enter customer details to start a new bill.");
  }
  async function prepareCustomer() {
    setPreparing(true); setError("");
    try {
      const customer = await post<PreparedCustomer>("/pos/customers/prepare", { branch_id: branch, customer_mobile: customerMobile, customer_name: customerName, customer_address: customerAddress, customer_type: customerType, ration_card_number: rationCardNumber, referred_by_mobile: isReferred ? referredByMobile : null });
      await qc.invalidateQueries({ queryKey: ["pos-prices"] });
      setCustomerMobile(customer.mobile); setCustomerName(customer.name); setPreparedCustomer(customer);
      setPreviousCustomer(null);
      keyRef.current = "";
    } catch (err) { setError((err as Error).message); }
    finally { setPreparing(false); }
  }
  const splitTotal =
    Number(splitCash || 0) + Number(splitCard || 0) + Number(splitUpi || 0);
  const splitMethods = [splitCash, splitCard, splitUpi].filter(
    (value) => Number(value) > 0,
  ).length;
  const paymentValid =
    total === 0 ? true : paymentMethod === "cash"
      ? amountTendered !== "" && Number(amountTendered) >= total
      : paymentMethod === "split"
        ? splitMethods >= 2 &&
          Math.abs(splitTotal - total) < 0.005
        : true;
  const customerValid =
    /^[6-9][0-9]{9}$/.test(customerMobile) &&
    customerName.trim().length >= 2 &&
    !customerLookup.isFetching && (!!preparedCustomer || !isReferred || (/^[6-9][0-9]{9}$/.test(referredByMobile) && referredByMobile !== customerMobile && referrerLookup.data?.found === true && !referrerLookup.isFetching && !referrerLookup.isError));
  const problems = items.some((x) => lineProblem(x.v, x.quantity, stocks.data ? stockLeft.get(x.variant_id) || 0 : undefined));
  const working = busy || scanBusy || preparing || !!pendingLoose;
  const canPay = !!items.length && !!hasShift && !working && pricesReady && !problems && !quoted?.offer_message;
  const canComplete = !!items.length && !busy && !!hasShift && paymentValid && customerValid && pricesReady && rewardReady && !problems && !quoted?.offer_message;
  const wholesale = (preparedCustomer?.customer_type || customerType) === "wholesaler";
  const referralIncomplete = isReferred && !preparedCustomer && referrerLookup.data?.found !== true;
  const showMore = moreOpen || referralIncomplete;
  const rewardsAvailable = Number(rewardWallet.data?.available || 0);
  function pay() { setError(""); setPaymentOpen(true); }
  function changePayment(method: typeof paymentMethod) {
    setPaymentMethod(method);
    setAmountTendered(""); setSplitCash(""); setSplitCard(""); setSplitUpi(""); setError("");
  }
  const shortcuts = useRef({ search: () => {}, pay: () => {} });
  shortcuts.current = {
    search: () => { if (preparedCustomer) searchRef.current?.focus(); },
    pay: () => { if (preparedCustomer && canPay) { (document.activeElement as HTMLElement | null)?.blur(); pay(); } },
  };
  useEffect(() => {
    function press(e: KeyboardEvent) {
      if ((e.key !== "F2" && e.key !== "F9") || document.querySelector(".MuiDialog-root")) return;
      e.preventDefault();
      if (e.key === "F2") shortcuts.current.search(); else shortcuts.current.pay();
    }
    window.addEventListener("keydown", press);
    return () => window.removeEventListener("keydown", press);
  }, []);
  const shiftWarning = shifts.isSuccess && !hasShift && (
    <Alert severity="warning" action={<Button color="inherit" size="small" component={Link} to="/workspace/shifts">Open shift</Button>}>
      Open your cashier shift before adding products or completing sales.
    </Alert>
  );
  return (
    <>
      <Dialog open={shiftAlert} onClose={() => setShiftAlert(false)} fullWidth maxWidth="xs">
        <DialogTitle>Open your cashier shift</DialogTitle>
        <DialogContent>
          <Alert severity="warning">
            Your cashier shift is not open. Open a shift before adding products, scanning barcodes, or completing a bill.
          </Alert>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setShiftAlert(false)}>Close</Button>
          <Button component={Link} to="/workspace/shifts" variant="contained">Go to cashier shifts</Button>
        </DialogActions>
      </Dialog>
      {!preparedCustomer ? <>
        <Heading
          title={previousCustomer ? "Change customer" : "New bill"}
          subtitle="Enter the customer's mobile number to begin."
          action={shifts.isSuccess && <Chip label={hasShift ? "Shift open" : "Shift not open"} color={hasShift ? "primary" : "warning"} variant="outlined" />}
        />
        {shiftWarning && <div style={{ marginBottom: 16 }}>{shiftWarning}</div>}
        <div className="till-start">
          <form className="till-card" onSubmit={(e) => { e.preventDefault(); if (hasShift && customerValid && !preparing) void prepareCustomer(); }}>
            <h2>Customer</h2>
            {previousCustomer && <Alert severity="info">Changing customer for this bill. All {cart.length} selected product lines and their quantities are kept.</Alert>}
            <TextField className="till-mobile" autoFocus required label="Mobile number" value={customerMobile} disabled={preparing} autoComplete="off" onChange={e => { restoredCustomerInput.current = null; setCustomerMobile(e.target.value.replace(/\D/g, "").slice(0, 10)); setCustomerName(""); setCustomerAddress(""); setRationCardNumber(""); setReferral(); setError(""); }} inputProps={{ inputMode: "numeric", maxLength: 10 }} error={customerLookup.isError} helperText={customerLookup.isError ? customerLookup.error.message : customerLookup.isFetching ? "Looking up customer…" : customerLookup.data?.found ? "Returning customer found" : customerLookup.data && customerMobile.length === 10 ? "New customer. Enter their name." : "10 digits"} />
            <TextField required label="Customer name" value={customerName} disabled={preparing || customerLookup.data?.found === true} autoComplete="off" onChange={e => setCustomerName(e.target.value.toUpperCase())} />
            <Choice label="Prices for this bill" name="customer-type" value={customerType} disabled={preparing || customerLookup.isFetching} onChange={setCustomerType} options={[{ value: "retailer", label: "Retail" }, { value: "wholesaler", label: "Wholesale" }]} />
            <Button className="till-more-button" aria-expanded={showMore} disabled={referralIncomplete} endIcon={<ExpandMore sx={{ transform: showMore ? "rotate(180deg)" : "none" }} />} onClick={() => setMoreOpen(!moreOpen)}>Address, ration card and referral (optional)</Button>
            {showMore && <div className="till-more">
              <TextField label="Customer address" multiline minRows={2} value={customerAddress} disabled={preparing || customerLookup.isFetching} onChange={e => setCustomerAddress(e.target.value)} inputProps={{ maxLength: 1000 }} />
              <TextField label="Ration card number" value={rationCardNumber} disabled={preparing || customerLookup.isFetching} onChange={e => setRationCardNumber(e.target.value)} inputProps={{ maxLength: 50 }} helperText="Needed only for referral rewards. Each family card can be registered once." />
              <Choice label="Referred by another customer?" name="referred" value={isReferred ? "yes" : "no"} disabled={preparing || customerLookup.isFetching} onChange={(value) => { setIsReferred(value === "yes"); if (value === "no") setReferredByMobile(""); else setMoreOpen(true); }} options={[{ value: "no", label: "No" }, { value: "yes", label: "Yes" }]} />
              {isReferred && <TextField required label="Referring customer's mobile number" value={referredByMobile} disabled={preparing || customerLookup.isFetching} onChange={e => setReferredByMobile(e.target.value.replace(/\D/g, "").slice(0, 10))} inputProps={{ inputMode: "numeric", maxLength: 10 }} error={!!referredByMobile && referredByMobile === customerMobile} helperText={referredByMobile && referredByMobile === customerMobile ? "A customer cannot refer themselves." : "They must already be a customer."} />}
              {isReferred && /^[6-9][0-9]{9}$/.test(referredByMobile) && referredByMobile !== customerMobile && (
                referrerLookup.isFetching ? <Typography variant="body2" color="text.secondary">Looking up referring customer…</Typography> : referrerLookup.isError ? <Alert severity="error" action={<Button onClick={() => void referrerLookup.refetch()}>Retry</Button>}>{referrerLookup.error.message}</Alert> : referrerLookup.data?.found ? <Alert severity="success">Referred by {referrerLookup.data.name}</Alert> : referrerLookup.data && <Alert severity="warning">No customer found with this mobile number. Check the number or add the referring customer first.</Alert>
              )}
            </div>}
            {error && <Alert severity="error">{error}</Alert>}
            <Stack direction="row" spacing={2} useFlexGap flexWrap="wrap">
              <Button type="submit" variant="contained" size="large" sx={{ minWidth: 180 }} disabled={!hasShift || !customerValid || preparing}>{preparing ? "Confirming…" : previousCustomer ? "Confirm and continue billing" : "Start billing"}</Button>
              {previousCustomer && <Button disabled={preparing} onClick={() => {
                setPreparedCustomer(previousCustomer); setCustomerMobile(previousCustomer.mobile); setCustomerName(previousCustomer.name); setCustomerAddress(previousCustomer.address || ""); setRationCardNumber(previousCustomer.ration_card_number || ""); setReferral(previousCustomer.referred_by_mobile); setCustomerType(previousCustomer.customer_type || "retailer"); setPreviousCustomer(null); setError(""); keyRef.current = "";
              }}>Keep original customer</Button>}
            </Stack>
          </form>
          <aside className="till-side">
            {held && !previousCustomer && <section className="till-card">
              <h2>Bill on hold</h2>
              <p><strong>{held.customer?.name || "Unknown customer"}</strong><br />{held.cart?.length || 0} {held.cart?.length === 1 ? "item" : "items"}</p>
              <Button variant="outlined" disabled={!hasShift || preparing} onClick={() => void resume()}>Resume held bill</Button>
            </section>}
            <section className="till-card">
              <h2>How to bill</h2>
              <ol><li>Enter the mobile number</li><li>Scan or tap products</li><li>Take the payment</li></ol>
              <p>Shortcuts while billing: <strong>F2</strong> search, <strong>F9</strong> payment.</p>
            </section>
          </aside>
        </div>
      </> : <div className="till">
        {shiftWarning}
        {preparedCustomer.referred_by_mobile&&preparedCustomer.referral_eligibility&&!preparedCustomer.referral_eligibility.eligible&&<Alert severity="warning">Referral reward not eligible: {preparedCustomer.referral_eligibility.reason} Purchasing can continue.</Alert>}
        {!pricesReady && <Alert severity={posPrices.isError || posPrices.data ? "warning" : "info"}>{posPrices.isError ? posPrices.error.message : posPrices.data ? "Customer type changed. Use Change to confirm the customer and refresh bill prices." : "Loading customer prices…"}</Alert>}
        {stocks.isError && <Alert severity="error">{stocks.error.message}</Alert>}
        <div className="till-grid-main">
          <div className="till-left">
            <TextField
              className="till-scan"
              inputRef={scanRef}
              autoFocus
              fullWidth
              label="Scan barcode or enter product code"
              value={barcode}
              autoComplete="off"
              onChange={(e) => setBarcode(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); void scan(barcode); } }}
              disabled={scanBusy || !hasShift}
              slotProps={{ input: { startAdornment: <QrCodeScannerOutlined sx={{ mr: 1.5, color: "var(--green)" }} /> } }}
            />
            <p className={"till-message " + (scanMessage?.kind || "")} role="status">{scanMessage?.text || "Scan a product, or tap one below."}</p>
            <ProductPicker variants={variants} stock={stockLeft} inBill={new Map(cart.map((x) => [x.variant_id, x.quantity]))} search={search} setSearch={setSearch} searchRef={searchRef} disabled={!hasShift || working || !pricesReady} onAdd={(v) => add(v.id)} />
          </div>
          <section className="till-bill" aria-label="Current bill">
            <div className="till-customer">
              <span className="avatar">{preparedCustomer.name.charAt(0)}</span>
              <div>
                <strong>{preparedCustomer.name}{wholesale && <span className="till-tag">Wholesale</span>}</strong>
                <small title={preparedCustomer.address || undefined}>{preparedCustomer.mobile} · {preparedCustomer.customer_code}{preparedCustomer.address ? ` · ${preparedCustomer.address}` : ""}</small>
              </div>
              <Button size="small" aria-label="Change customer" disabled={working} onClick={() => {
                setPreviousCustomer(preparedCustomer); setPreparedCustomer(null); resetDiscounts(); setCustomerMobile(""); setCustomerName(""); setCustomerAddress(""); setRationCardNumber(""); setReferral(); setBarcode(""); setScanMessage(null); setError("");
                setAmountTendered(""); setSplitCash(""); setSplitCard(""); setSplitUpi(""); keyRef.current = "";
              }}>Change</Button>
            </div>
            {items.length ? <ul className="till-lines">
              {items.map((x) => <BillLine key={x.variant_id} v={x.v} qty={x.quantity} disabled={busy} left={stocks.data ? stockLeft.get(x.variant_id) || 0 : undefined}
                onChange={(next) => setCart((lines) => next <= 0 ? lines.filter((c) => c.variant_id !== x.variant_id) : lines.map((c) => c.variant_id === x.variant_id ? { ...c, quantity: next } : c))} />)}
            </ul> : <div className="till-lines till-empty">No items yet</div>}
            <div className="till-foot">
              {!!items.length && <BillOffer name={quoted?.offer_name} saving={offerDiscount} message={quoted?.offer_message} hints={quoted?.offer_hints || []} code={voucherCode} skipped={skipOffer} disabled={working}
                onCode={(code) => { setVoucherCode(code); setSkipOffer(false); keyRef.current = ""; }} onSkip={(skip) => { setSkipOffer(skip); setVoucherCode(""); keyRef.current = ""; }}
                onAdd={(id) => add(id)} />}
              <div className="till-total"><span>{items.length} {items.length === 1 ? "item" : "items"}</span><strong>{money(total)}</strong></div>
              <Button className="till-pay" fullWidth variant="contained" disabled={!canPay} onClick={pay}>Take payment (F9)</Button>
              <div className="till-actions">
                {cart.length ? <Button size="small" onClick={hold} disabled={working || !!held} title={held ? "Resume the bill already on hold first" : undefined}>Hold bill</Button>
                  : held ? <Button size="small" onClick={() => void resume()} disabled={working}>Resume {held.customer?.name || "held bill"}</Button> : <span />}
                <Button size="small" color="error" disabled={working || !!barcode.trim()} onClick={() => void clearWholeBill()}>Clear bill</Button>
              </div>
            </div>
          </section>
        </div>
        <div className="till-bar">
          <div><small>{items.length} {items.length === 1 ? "item" : "items"}</small><strong>{money(total)}</strong></div>
          <Button variant="contained" disabled={!canPay} onClick={pay}>Take payment</Button>
        </div>
        <Dialog open={paymentOpen} onClose={() => { if (!busy) setPaymentOpen(false); }} fullWidth maxWidth="sm">
          <form onSubmit={(e) => { e.preventDefault(); if (canComplete) void complete(); }}>
            <DialogTitle>Payment · {preparedCustomer.name}</DialogTitle>
            <DialogContent dividers>
              <div className="till-payment">
                <div className="till-due">
                  {offerDiscount + rewardUsed > 0 && <div><span>Subtotal</span><span>{money(subtotal)}</span></div>}
                  {offerDiscount > 0 && <div><span>{quoted?.offer_name}</span><span>−{money(offerDiscount)}</span></div>}
                  {rewardUsed > 0 && <div><span>Reward discount</span><span>−{money(rewardUsed)}</span></div>}
                  <div className="big"><span>To pay</span><strong>{money(total)}</strong></div>
                </div>
                {(rewardsAvailable > 0 || Number(rewardDiscount) !== 0) && <div className="till-reward">
                  <span>Reward balance: <strong>{money(rewardsAvailable)}</strong>{quoted && rewardUsed > 0 && <> · {money(quoted.remaining_balance)} left after this bill</>}</span>
                  <div>
                    <TextField size="small" fullWidth type="number" label="Reward discount to use (₹)" value={rewardDiscount} disabled={busy} onKeyDown={(e) => { if (e.key === "Enter") e.preventDefault(); }} onChange={e=>{setRewardDiscount(e.target.value);setError("");keyRef.current="";}} inputProps={{min:0,step:0.01}}/>
                    <Button disabled={busy} sx={{ whiteSpace: "nowrap" }} onClick={() => { setRewardDiscount(String(Math.round(Math.min(rewardsAvailable, subtotal - offerDiscount) * 100) / 100)); setError(""); keyRef.current = ""; }}>Use all</Button>
                  </div>
                  {!discountInputValid&&<Alert severity="warning">Enter a non-negative amount with up to two decimal places.</Alert>}
                </div>}
                {rewardWallet.isError&&<Alert severity="error">{rewardWallet.error.message}</Alert>}
                {rewardQuote.isError&&<Alert severity="warning">{rewardQuote.error.message}</Alert>}
                {total > 0 && <Choice label="Payment method" name="payment-method" value={paymentMethod} disabled={busy} onChange={changePayment} options={[
                  { value: "cash", label: "Cash", icon: <PaymentsOutlined /> }, { value: "upi", label: "UPI", icon: <QrCode2Outlined /> },
                  { value: "card", label: "Card", icon: <CreditCardOutlined /> }, { value: "split", label: "Split", icon: <CallSplitOutlined /> },
                ]} />}
                {paymentMethod === "cash" && total > 0 && <div>
                  <TextField autoFocus fullWidth type="number" label="Cash received" value={amountTendered} disabled={busy} onChange={(e) => setAmountTendered(e.target.value)} inputProps={{ min: 0, step: 0.01 }} />
                  <div className="till-notes">{cashOptions(total).map((note, index) => <Button key={note} size="small" variant="outlined" disabled={busy} onClick={() => setAmountTendered(String(note))}>{index ? money(note) : "Exact amount"}</Button>)}</div>
                  {amountTendered !== "" && <div className={"till-change" + (paymentValid ? "" : " short")} role="status">
                    <span>{paymentValid ? "Change to return" : "Still short by"}</span><strong>{money(Math.abs(Number(amountTendered) - total))}</strong>
                  </div>}
                </div>}
                {(paymentMethod === "upi" || paymentMethod === "card") && total > 0 && <Alert severity="info">Collect {money(total)} by {paymentMethod === "upi" ? "UPI" : "card"}, then confirm below.</Alert>}
                {paymentMethod === "split" && total > 0 && <Stack spacing={1.5}>
                  <TextField size="small" type="number" label="Cash portion" value={splitCash} disabled={busy} onChange={(e) => setSplitCash(e.target.value)} inputProps={{ min: 0, step: 0.01 }} />
                  <TextField size="small" type="number" label="UPI portion" value={splitUpi} disabled={busy} onChange={(e) => setSplitUpi(e.target.value)} inputProps={{ min: 0, step: 0.01 }} />
                  <TextField size="small" type="number" label="Card portion" value={splitCard} disabled={busy} onChange={(e) => setSplitCard(e.target.value)} inputProps={{ min: 0, step: 0.01 }} />
                  <Alert severity={paymentValid ? "success" : "warning"}>
                    {paymentValid ? "The full amount is covered." : splitTotal > total ? `${money(splitTotal - total)} too much.` : splitTotal > 0 && Math.abs(splitTotal - total) < 0.005 ? "Use at least two payment methods." : `${money(total - splitTotal)} still to enter.`}
                  </Alert>
                </Stack>}
                {error && <Alert severity="error">{error}</Alert>}
              </div>
            </DialogContent>
            <DialogActions>
              <Button disabled={busy} onClick={() => setPaymentOpen(false)}>Back to bill</Button>
              <Button type="submit" variant="contained" size="large" disabled={!canComplete}>{busy ? "Completing…" : total === 0 ? "Complete with rewards" : "Complete sale"}</Button>
            </DialogActions>
          </form>
        </Dialog>
      </div>}
      <Dialog
        open={!!pendingLoose}
        onClose={() => {
          setPendingLoose(null);
          setLooseQuantity("");
          setTimeout(() => scanRef.current?.focus(), 0);
        }}
        fullWidth
        maxWidth="xs"
      >
        <DialogTitle>Enter quantity</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ pt: 1 }}>
            <Typography>
              <strong>{pendingLoose?.name}</strong>
              <br />
              {pendingLoose?.label}
            </Typography>
            <TextField
              autoFocus
              fullWidth
              type="number"
              label={`Quantity (${pendingLoose?.unit || ''})`}
              value={looseQuantity}
              onChange={(e) => setLooseQuantity(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !looseValidation()) {
                  e.preventDefault();
                  addLoose();
                }
              }}
              inputProps={{
                min: Number(pendingLoose?.min_qty || 0),
                step: Number(pendingLoose?.step || 0.001),
                max: Number(pendingLoose?.available || 0),
              }}
              error={looseQuantity !== "" && !!looseValidation()}
              helperText={
                (looseQuantity !== "" && looseValidation()) ||
                `Available: ${quantity(pendingLoose?.available || 0)} ${pendingLoose?.unit || ""} · increments of ${quantity(pendingLoose?.step || 0)}`
              }
            />
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button
            onClick={() => {
              setPendingLoose(null);
              setLooseQuantity("");
              setTimeout(() => scanRef.current?.focus(), 0);
            }}
          >
            Cancel
          </Button>
          <Button
            variant="contained"
            disabled={!!looseValidation()}
            onClick={addLoose}
          >
            Add to bill
          </Button>
        </DialogActions>
      </Dialog>
      <Receipt receipt={receipt} close={() => setReceipt(null)} />
      {confirmation.confirmationDialog}
    </>
  );
}
