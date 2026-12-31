import { useEffect, useRef, useState } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import { Alert, Button, IconButton, InputAdornment, TextField } from "@mui/material";
import ArrowBack from "@mui/icons-material/ArrowBack";
import ArrowForward from "@mui/icons-material/ArrowForward";
import LocalShippingOutlined from "@mui/icons-material/LocalShippingOutlined";
import Inventory2Outlined from "@mui/icons-material/Inventory2Outlined";
import InsightsOutlined from "@mui/icons-material/InsightsOutlined";
import PointOfSaleOutlined from "@mui/icons-material/PointOfSaleOutlined";
import ReceiptLongOutlined from "@mui/icons-material/ReceiptLongOutlined";
import ShoppingBasketOutlined from "@mui/icons-material/ShoppingBasketOutlined";
import VisibilityOutlined from "@mui/icons-material/VisibilityOutlined";
import VisibilityOffOutlined from "@mui/icons-material/VisibilityOffOutlined";
import { ApiError, api, post, setCsrf } from "../lib/api";
import { Loading } from "../App";
import { codeDigits, mobileDigits, returnPath, showMobile, validMobile } from "../lib/auth";
import { useApp } from "../lib/context";
import { sweep } from "../lib/curtain";
import { PauseButton } from "../festive/Festive";
import { LoginStory, type Slide, type Tile } from "./LoginStory";
import { CategoryArt } from "../store/ProductArt";
import { LoginScene, Shopkeeper, useDepth, type Mood } from "./LoginScene";
import type { User } from "../lib/types";
import "./login.css";

type ShellProps = { slides: Slide[]; tiles: Tile[]; night?: boolean; mood: Mood; look: number | null; stage?: number; stages?: string[]; children: React.ReactNode };
/** `stage` counts the steps: at each one the sheet glides to the other side of the screen. */
function Shell({ slides, tiles, night, mood, look, stage = 0, stages, children }: ShellProps) {
  const page = useDepth(), sheet = useRef<HTMLElement>(null), glow = useRef<HTMLSpanElement>(null), flip = stage % 2 === 1;
  // One soft ring glides from field to field. Offsets are used because the form may still be sliding in.
  useEffect(() => {
    const card = sheet.current!, ring = glow.current!;
    const place = () => {
      const box = document.activeElement?.closest<HTMLElement>(".MuiOutlinedInput-root");
      if (!box || !card.contains(box)) { ring.classList.remove("on"); return; }
      let top = 0, left = 0;
      for (let el: HTMLElement | null = box; el && el !== card; el = el.offsetParent as HTMLElement | null) { top += el.offsetTop; left += el.offsetLeft; }
      Object.assign(ring.style, { transform: `translate(${left}px, ${top}px)`, width: box.offsetWidth + "px", height: box.offsetHeight + "px" });
      ring.classList.add("on");
    };
    const later = () => requestAnimationFrame(place), size = new ResizeObserver(place), form = card.querySelector("form");
    if (form) size.observe(form);
    size.observe(card); card.addEventListener("focusin", place); card.addEventListener("focusout", later); place();
    return () => { size.disconnect(); card.removeEventListener("focusin", place); card.removeEventListener("focusout", later); };
  }, [stage]);
  return (
    <main ref={page} className={"login-page" + (night ? " staff" : "") + (flip ? " flip" : "")}>
      <LoginScene night={night} />
      <LoginStory slides={slides} tiles={tiles} />
      <div className="login-sheets">
        <i /><i />
        <section ref={sheet} className="login-card" style={{ "--from": flip || !stage ? "70px" : "-70px" } as React.CSSProperties}>
          <span ref={glow} className="focus-glide" aria-hidden="true" />
          <div className="login-avatar"><Shopkeeper mood={mood} look={look} /></div>
          {stages && <ol className="login-stages" aria-label="Steps">{stages.map((name, n) => <li key={name} className={n < stage ? "done" : n === stage ? "on" : ""} aria-current={n === stage ? "step" : undefined}>{name}</li>)}</ol>}
          {children}
        </section>
      </div>
      <PauseButton />
      <div className="login-intro" aria-hidden="true"><i /><i /><i /></div>
    </main>
  );
}

const customerSlides: Slide[] = [
  { lines: ["Good food", "starts here"], text: "Rice, oils, nuts, cattle feed and everyday essentials from CHINNU." },
  { lines: ["Your cart", "waits for you"], text: "Sign in and carry on where you left off." },
  { lines: ["To your door,", "or shop pickup"], text: "Choose home delivery or collect it yourself." },
  { lines: ["Every order", "in one place"], text: "Follow your orders from the shop to your home." },
];
const customerTiles: Tile[] = [["Rice", "Rice"], ["Oil", "Oil"], ["Nuts", "Nuts"], ["Cattle feed", "Cattle feed"], ["Pulses", "Dal"], ["Flour", "Flour"]].map(([name, kind]) => ({ name, art: <CategoryArt category={kind} /> }));
const staffSlides: Slide[] = [
  { lines: ["CHINNU", "staff portal"], text: "Everything for running the shops, in one place." },
  { lines: ["Bill faster", "at the counter"], text: "Billing, receipts, returns and cashier shifts." },
  { lines: ["Stock you", "can count on"], text: "Purchases, transfers and stock counts for every branch." },
  { lines: ["See how every", "branch is doing"], text: "Sales and low stock, day by day." },
];
const staffTiles: Tile[] = ([["Billing", PointOfSaleOutlined], ["Stock", Inventory2Outlined], ["Sales", InsightsOutlined], ["Orders", ReceiptLongOutlined], ["Deliveries", LocalShippingOutlined], ["Purchases", ShoppingBasketOutlined]] as const).map(([name, Icon]) => ({ name, art: <Icon /> }));

/** Six boxes drawn over one real field, so typing, pasting and the phone's SMS suggestion all work. */
function CodeField({ value, onChange, disabled, wrong }: { value: string; onChange: (code: string) => void; disabled: boolean; wrong: boolean }) {
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => { if (!disabled) input.current?.focus(); }, [disabled]);
  return (
    <div className={"code-field" + (wrong ? " wrong" : "") + (disabled ? " checking" : "")}>
      <input ref={input} aria-label="Six-digit OTP" aria-invalid={wrong} inputMode="numeric" autoComplete="one-time-code" value={value} disabled={disabled}
        onChange={(e) => onChange(codeDigits(e.target.value))} onSelect={(e) => { const end = e.currentTarget.value.length; if (e.currentTarget.selectionStart !== end) e.currentTarget.setSelectionRange(end, end); }} />
      <i className="code-glide" aria-hidden="true" style={{ transform: `translateX(calc(${Math.min(value.length, 5)} * (100% + var(--gap))))` }} />
      {Array.from({ length: 6 }, (_, i) => <span key={i} aria-hidden="true" style={{ animationDelay: `${i * 0.09}s` }}>{value[i] && <b>{value[i]}</b>}</span>)}
    </div>
  );
}

const RESEND_AFTER = 60;
type Step = "phone" | "code" | "name";

export function Login() {
  const { user, authLoading, refreshAuth } = useApp(), navigate = useNavigate(), location = useLocation(), target = returnPath(location.state);
  const [step, setStep] = useState<Step>("phone"), [phone, setPhone] = useState(() => mobileDigits(String(location.state?.phone ?? ""))), [code, setCode] = useState(""), [name, setName] = useState(""), [email, setEmail] = useState("");
  const [sent, setSent] = useState<{ phone: string; at: number; code: string } | null>(null), [clock, setClock] = useState(Date.now());
  const [error, setError] = useState(""), [note, setNote] = useState(""), [busy, setBusy] = useState(false);
  const wait = sent ? Math.max(0, Math.ceil(RESEND_AFTER - (clock - sent.at) / 1000)) : 0;
  useEffect(() => {
    if (step !== "code" || !wait) return;
    const timer = setInterval(() => setClock(Date.now()), 500);
    return () => clearInterval(timer);
  }, [step, !wait]);

  function openCode(at: { phone: string; at: number; code: string }) { setSent(at); setClock(Date.now()); setCode(""); setStep("code"); }
  async function send() {
    setError(""); setNote(""); setBusy(true);
    try {
      const result = await post<{ development_otp?: string }>("/auth/otp/request", { phone });
      openCode({ phone, at: Date.now(), code: result.development_otp || "" });
      if (step === "code") setNote("A new OTP is on its way. The old one no longer works.");
    } catch (err) {
      // An OTP went to this number less than a minute ago, so let the customer enter that one.
      if (err instanceof ApiError && err.status === 429) { openCode({ phone, at: Date.now(), code: "" }); setNote("We sent an OTP to this number a moment ago. Please enter that one."); }
      else setError((err as Error).message);
    } finally { setBusy(false); }
  }
  function next(e: React.FormEvent) {
    e.preventDefault();
    // Back from "Change number" without changing it: the OTP already sent still works.
    if (sent?.phone === phone && Date.now() - sent.at < RESEND_AFTER * 1000) { setError(""); openCode(sent); }
    else void send();
  }
  async function verify(otp: string, profile?: { name: string; email: string | null }) {
    setError(""); setNote(""); setBusy(true);
    try {
      const result = await post<{ user?: User; csrf?: string; profile_required?: boolean }>("/auth/otp/verify", { phone, otp, name: profile?.name ?? null, email: profile?.email ?? null });
      if (result.profile_required) { setStep("name"); return; }
      await sweep(async () => { setCsrf(result.csrf!); await refreshAuth(); navigate(target, { replace: true }); });
    } catch (err) {
      setError((err as Error).message);
      // Wrong or expired OTP: type it again. Other problems, such as a used email, keep what was entered.
      if (err instanceof ApiError && [401, 429].includes(err.status)) { setCode(""); setStep("code"); }
    } finally { setBusy(false); }
  }

  if (authLoading) return <Loading />;
  if (user?.role === "customer") return <Navigate to={target} replace />;
  return (
    <Shell mood={busy ? "busy" : error ? "sad" : step === "name" || step === "code" && !code ? "happy" : "calm"} look={step === "phone" ? phone ? phone.length / 10 : null : step === "code" ? code ? code.length / 6 : null : name ? name.length / 24 : null}
      slides={customerSlides} tiles={customerTiles} stage={["phone", "code", "name"].indexOf(step)} stages={step === "name" ? ["Mobile", "OTP", "Name"] : ["Mobile", "OTP"]}>
      {step === "phone" && (
        <form onSubmit={next}>
          <h1>Sign in or join</h1>
          <p>{target === "/checkout" ? "One quick step before you place your order." : target === "/orders" ? "Sign in to see your orders." : "Enter your mobile number. No password needed."}</p>
          {error && <Alert severity="error">{error}</Alert>}
          <TextField label="Mobile number" type="tel" required autoFocus autoComplete="tel" value={phone} onChange={(e) => { setPhone(mobileDigits(e.target.value)); setError(""); }}
            error={phone.length === 10 && !validMobile(phone)} helperText={phone.length === 10 && !validMobile(phone) ? "Indian mobile numbers start with 6, 7, 8 or 9." : "We will send you a six-digit OTP."}
            slotProps={{ htmlInput: { inputMode: "numeric" }, input: { className: "phone-field", startAdornment: <InputAdornment position="start">+91</InputAdornment> } }} />
          <Button type="submit" variant="contained" size="large" endIcon={busy ? undefined : <ArrowForward />} disabled={busy || !validMobile(phone)}>{busy ? "Sending…" : "Get OTP"}</Button>
          <Link to="/" className="login-link">Continue shopping without signing in</Link>
        </form>
      )}
      {step === "code" && (
        <form onSubmit={(e) => { e.preventDefault(); void verify(code); }}>
          <h1>Enter the OTP</h1>
          <p>Sent to <b>{showMobile(phone)}</b> <button type="button" className="login-link" onClick={() => { setStep("phone"); setError(""); setNote(""); }}>Change number</button></p>
          {error && <Alert severity="error">{error}</Alert>}
          {note && <Alert severity="info">{note}</Alert>}
          <CodeField value={code} disabled={busy} wrong={!!error && !code} onChange={(value) => { setCode(value); if (value.length === 6 && value !== code) void verify(value); }} />
          {sent?.code && <Alert severity="info">Test mode, no SMS is sent. Your OTP is <b>{sent.code}</b>.</Alert>}
          <Button type="submit" variant="contained" size="large" endIcon={busy ? undefined : <ArrowForward />} disabled={busy || code.length < 6}>{busy ? "Checking…" : "Sign in"}</Button>
          <p className="login-resend">Didn't get it? {wait ? <span>Send again in {wait} s</span> : <button type="button" className="login-link" disabled={busy} onClick={() => void send()}>Send a new OTP</button>}</p>
        </form>
      )}
      {step === "name" && (
        <form onSubmit={(e) => { e.preventDefault(); void verify(code, { name: name.trim(), email: email.trim() || null }); }}>
          <button type="button" className="login-link login-back" onClick={() => { setStep("phone"); setError(""); }}><ArrowBack fontSize="small" />Use another number</button>
          <h1>Welcome! What's your name?</h1>
          <p>You are new here, so we ask this only once.</p>
          {error && <Alert severity="error">{error}</Alert>}
          <TextField label="Full name" required autoFocus autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} slotProps={{ htmlInput: { maxLength: 100 } }} />
          <TextField label="Email address (optional)" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
          <Button type="submit" variant="contained" size="large" endIcon={busy ? undefined : <ArrowForward />} disabled={busy || name.trim().length < 2}>{busy ? "Please wait…" : "Start shopping"}</Button>
        </form>
      )}
    </Shell>
  );
}

export function StaffLogin() {
  const { user, authLoading, refreshAuth } = useApp(), navigate = useNavigate();
  const [email, setEmail] = useState(""), [password, setPassword] = useState(""), [shown, setShown] = useState(false), [caps, setCaps] = useState(false), [typing, setTyping] = useState(false), [error, setError] = useState(""), [busy, setBusy] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  async function submit(e: React.FormEvent) {
    e.preventDefault(); setError(""); setBusy(true);
    try {
      const result = await post<{ user: User; csrf: string }>("/auth/login", { email: email.trim(), password });
      setCsrf(result.csrf);
      if (!result.user.permissions.includes("workspace")) {
        await api("/auth/logout", { method: "POST" }); await refreshAuth();
        setError("This account is for the delivery app. Please sign in there."); return;
      }
      await sweep(async () => { await refreshAuth(); navigate("/workspace", { replace: true }); });
    } catch (err) {
      setError((err as Error).message);
      if (err instanceof ApiError && err.status === 401) { setPassword(""); field.current?.focus(); }
    } finally { setBusy(false); }
  }
  if (authLoading) return <Loading />;
  if (user?.permissions.includes("workspace")) return <Navigate to="/workspace" replace />;
  return (
    <Shell night mood={busy ? "busy" : error && !password ? "sad" : typing ? shown ? "peek" : "hide" : "calm"} look={email && !typing ? email.length / 28 : null}
      slides={staffSlides} tiles={staffTiles}>
      <form onSubmit={submit}>
        <h1>Staff sign in</h1>
        <p>For admins, managers, cashiers and stock staff.</p>
        {error && <Alert severity="error">{error}</Alert>}
        <TextField label="Email address" type="email" required autoFocus autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} />
        <TextField label="Password" type={shown ? "text" : "password"} required autoComplete="current-password" inputRef={field} value={password} onChange={(e) => setPassword(e.target.value)}
          onKeyUp={(e) => setCaps(e.getModifierState?.("CapsLock") ?? false)} onFocus={() => setTyping(true)} onBlur={() => { setCaps(false); setTyping(false); }} helperText={caps ? "Caps Lock is on." : undefined}
          slotProps={{ htmlInput: { maxLength: 128 }, input: { endAdornment: <InputAdornment position="end"><IconButton edge="end" aria-label={shown ? "Hide password" : "Show password"} onClick={() => setShown(!shown)}>{shown ? <VisibilityOffOutlined /> : <VisibilityOutlined />}</IconButton></InputAdornment> } }} />
        <Button type="submit" variant="contained" size="large" endIcon={busy ? undefined : <ArrowForward />} disabled={busy || !email.trim() || !password}>{busy ? "Signing in…" : "Sign in"}</Button>
        <p className="login-resend">Forgot your password? Ask an admin to set a new one.</p>
        <p className="login-resend">Shopping with us? <Link to="/login" className="login-link" onClick={(e) => { if (e.ctrlKey || e.metaKey || e.shiftKey) return; e.preventDefault(); void sweep(() => navigate("/login")); }}>Go to customer sign in</Link></p>
      </form>
    </Shell>
  );
}
