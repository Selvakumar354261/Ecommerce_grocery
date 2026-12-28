import { useEffect, useRef, useState } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import { Alert, Button, IconButton, InputAdornment, TextField } from "@mui/material";
import ArrowBack from "@mui/icons-material/ArrowBack";
import LocalShippingOutlined from "@mui/icons-material/LocalShippingOutlined";
import Inventory2Outlined from "@mui/icons-material/Inventory2Outlined";
import InsightsOutlined from "@mui/icons-material/InsightsOutlined";
import PointOfSaleOutlined from "@mui/icons-material/PointOfSaleOutlined";
import ReceiptLongOutlined from "@mui/icons-material/ReceiptLongOutlined";
import ShoppingBasketOutlined from "@mui/icons-material/ShoppingBasketOutlined";
import VisibilityOutlined from "@mui/icons-material/VisibilityOutlined";
import VisibilityOffOutlined from "@mui/icons-material/VisibilityOffOutlined";
import { ApiError, api, post, setCsrf } from "./api";
import { Loading } from "./App";
import { codeDigits, mobileDigits, returnPath, showMobile, validMobile } from "./auth";
import { useApp } from "./context";
import { PauseButton } from "./festive/Festive";
import { LoginScene, Shopkeeper, useDepth, type Mood } from "./LoginScene";
import type { User } from "./types";
import "./login.css";

function Shell({ title, text, points, night, mood, look, children }: { title: string; text: string; points: [React.ReactNode, string][]; night?: boolean; mood: Mood; look: number | null; children: React.ReactNode }) {
  const page = useDepth();
  return (
    <main ref={page} className={"login-page" + (night ? " staff" : "")}>
      <LoginScene night={night} />
      <div className="login-content">
        <aside><h2>{title.split(" ").map((word, n) => <span key={n} style={{ animationDelay: `${0.1 + n * 0.09}s` }}>{word} </span>)}</h2><p>{text}</p><ul>{points.map(([icon, point], n) => <li key={point} style={{ animationDelay: `${0.45 + n * 0.14}s` }}>{icon}{point}</li>)}</ul></aside>
        <div className="login-place"><Shopkeeper mood={mood} look={look} /><section className="login-card">{children}</section></div>
      </div>
      <PauseButton />
    </main>
  );
}

/** Six boxes drawn over one real field, so typing, pasting and the phone's SMS suggestion all work. */
function CodeField({ value, onChange, disabled, wrong }: { value: string; onChange: (code: string) => void; disabled: boolean; wrong: boolean }) {
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => { if (!disabled) input.current?.focus(); }, [disabled]);
  return (
    <div className={"code-field" + (wrong ? " wrong" : "") + (disabled ? " checking" : "")}>
      <input ref={input} aria-label="Six-digit OTP" aria-invalid={wrong} inputMode="numeric" autoComplete="one-time-code" value={value} disabled={disabled}
        onChange={(e) => onChange(codeDigits(e.target.value))} onSelect={(e) => { const end = e.currentTarget.value.length; if (e.currentTarget.selectionStart !== end) e.currentTarget.setSelectionRange(end, end); }} />
      {Array.from({ length: 6 }, (_, i) => <span key={i} aria-hidden="true" className={i === Math.min(value.length, 5) ? "next" : ""} style={{ animationDelay: `${i * 0.09}s` }}>{value[i] && <b>{value[i]}</b>}</span>)}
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
      setCsrf(result.csrf!); await refreshAuth(); navigate(target, { replace: true });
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
      title="Good food starts here" text="Rice, oils, nuts, cattle feed and everyday essentials from CHINNU." points={[[<ShoppingBasketOutlined key="a" />, "Your cart is kept for you"], [<LocalShippingOutlined key="b" />, "Home delivery or shop pickup"], [<ReceiptLongOutlined key="c" />, "See all your orders in one place"]]}>
      {step === "phone" && (
        <form onSubmit={next}>
          <h1>Sign in or join</h1>
          <p>{target === "/checkout" ? "One quick step before you place your order." : target === "/orders" ? "Sign in to see your orders." : "Enter your mobile number. No password needed."}</p>
          {error && <Alert severity="error">{error}</Alert>}
          <TextField label="Mobile number" type="tel" required autoFocus autoComplete="tel" value={phone} onChange={(e) => { setPhone(mobileDigits(e.target.value)); setError(""); }}
            error={phone.length === 10 && !validMobile(phone)} helperText={phone.length === 10 && !validMobile(phone) ? "Indian mobile numbers start with 6, 7, 8 or 9." : "We will send you a six-digit OTP."}
            slotProps={{ htmlInput: { inputMode: "numeric" }, input: { className: "phone-field", startAdornment: <InputAdornment position="start">+91</InputAdornment> } }} />
          <Button type="submit" variant="contained" size="large" disabled={busy || !validMobile(phone)}>{busy ? "Sending…" : "Get OTP"}</Button>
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
          <Button type="submit" variant="contained" size="large" disabled={busy || code.length < 6}>{busy ? "Checking…" : "Sign in"}</Button>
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
          <Button type="submit" variant="contained" size="large" disabled={busy || name.trim().length < 2}>{busy ? "Please wait…" : "Start shopping"}</Button>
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
      await refreshAuth(); navigate("/workspace", { replace: true });
    } catch (err) {
      setError((err as Error).message);
      if (err instanceof ApiError && err.status === 401) { setPassword(""); field.current?.focus(); }
    } finally { setBusy(false); }
  }
  if (authLoading) return <Loading />;
  if (user?.permissions.includes("workspace")) return <Navigate to="/workspace" replace />;
  return (
    <Shell night mood={busy ? "busy" : error && !password ? "sad" : typing ? shown ? "peek" : "hide" : "calm"} look={email && !typing ? email.length / 28 : null}
      title="CHINNU staff portal" text="Everything for running the shops, in one place." points={[[<PointOfSaleOutlined key="a" />, "Billing and cashier shifts"], [<Inventory2Outlined key="b" />, "Stock, purchases and transfers"], [<InsightsOutlined key="c" />, "Sales for every branch"]]}>
      <form onSubmit={submit}>
        <h1>Staff sign in</h1>
        <p>For admins, managers, cashiers and stock staff.</p>
        {error && <Alert severity="error">{error}</Alert>}
        <TextField label="Email address" type="email" required autoFocus autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} />
        <TextField label="Password" type={shown ? "text" : "password"} required autoComplete="current-password" inputRef={field} value={password} onChange={(e) => setPassword(e.target.value)}
          onKeyUp={(e) => setCaps(e.getModifierState?.("CapsLock") ?? false)} onFocus={() => setTyping(true)} onBlur={() => { setCaps(false); setTyping(false); }} helperText={caps ? "Caps Lock is on." : undefined}
          slotProps={{ htmlInput: { maxLength: 128 }, input: { endAdornment: <InputAdornment position="end"><IconButton edge="end" aria-label={shown ? "Hide password" : "Show password"} onClick={() => setShown(!shown)}>{shown ? <VisibilityOffOutlined /> : <VisibilityOutlined />}</IconButton></InputAdornment> } }} />
        <Button type="submit" variant="contained" size="large" disabled={busy || !email.trim() || !password}>{busy ? "Signing in…" : "Sign in"}</Button>
        <p className="login-resend">Forgot your password? Ask an admin to set a new one.</p>
        <p className="login-resend">Shopping with us? <Link to="/login" className="login-link">Go to customer sign in</Link></p>
      </form>
    </Shell>
  );
}
