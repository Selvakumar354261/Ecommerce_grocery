import { amounts, festivalOf, speeds, type Current, type Piece } from "../lib/festivals";

type Dot = { x: number; y: number; vx: number; vy: number; age: number; life: number; size: number; color: string; paper: boolean };
type Mover = { x: number; y: number; size: number; pace: number; phase: number; color: string };
type Rocket = { x: number; y: number; top: number };
const colors: Record<Piece, string[]> = { petals: ["#fb923c", "#facc15", "#f472b6"], leaves: ["#4ab85c", "#84cc16", "#eab308"], sparkles: ["#fbbf24", "#f59e0b", "#fb923c"], snow: ["#86c5ee", "#a9d8f5"], confetti: ["#f472b6", "#facc15", "#34d399", "#60a5fa"] };
const pick = <T,>(list: readonly T[]) => list[Math.floor(Math.random() * list.length)];

function drawPiece(c: CanvasRenderingContext2D, piece: Piece, m: Mover, turn: number) {
  const s = m.size;
  c.save(); c.translate(m.x, m.y); c.rotate(turn); c.fillStyle = c.strokeStyle = m.color; c.beginPath();
  if (piece === "snow") {
    c.lineWidth = s * 0.13;
    for (let i = 0; i < 6; i++) { c.moveTo(0, 0); c.lineTo(0, -s); c.moveTo(-s * 0.28, -s * 0.85); c.lineTo(0, -s * 0.58); c.lineTo(s * 0.28, -s * 0.85); c.rotate(Math.PI / 3); }
    c.stroke();
  } else if (piece === "sparkles") {
    for (let i = 0; i < 8; i++) { const r = i % 2 ? s * 0.3 : s, a = (i * Math.PI) / 4; c.lineTo(Math.sin(a) * r, -Math.cos(a) * r); }
    c.fill();
  } else if (piece === "confetti") { c.scale(1, Math.cos(turn * 2)); c.fillRect(-s * 0.4, -s * 0.7, s * 0.8, s * 1.4); }
  else { const wide = piece === "leaves" ? 0.62 : 0.95; c.moveTo(0, -s); c.quadraticCurveTo(s * wide, 0, 0, s); c.quadraticCurveTo(-s * wide, 0, 0, -s); c.fill(); }
  c.restore();
}

function drawFloat(c: CanvasRenderingContext2D, kind: string, m: Mover) {
  const s = m.size;
  c.save(); c.translate(m.x, m.y);
  if (kind === "balloons") {
    c.strokeStyle = "#94a3b8"; c.lineWidth = 1; c.beginPath(); c.moveTo(0, s * 1.2); c.quadraticCurveTo(-4, s * 2, 2, s * 2.8); c.stroke();
    c.fillStyle = m.color; c.beginPath(); c.ellipse(0, 0, s, s * 1.25, 0, 0, 7); c.fill(); c.fillStyle = "#ffffff80"; c.beginPath(); c.ellipse(-s * 0.38, -s * 0.5, s * 0.16, s * 0.32, 0.5, 0, 7); c.fill();
  } else {
    const glow = c.createRadialGradient(0, 0, 0, 0, 0, s * 2.4); glow.addColorStop(0, kind === "lamps" ? "#fbbf2499" : "#fde68acc"); glow.addColorStop(1, "#fbbf2400");
    c.fillStyle = glow; c.fillRect(-s * 2.4, -s * 2.4, s * 4.8, s * 4.8);
    if (kind === "lamps") { c.fillStyle = "#f97316"; c.beginPath(); c.moveTo(-s * 0.7, -s); c.quadraticCurveTo(0, -s * 1.5, s * 0.7, -s); c.lineTo(s * 0.5, s * 0.8); c.lineTo(-s * 0.5, s * 0.8); c.fill(); c.fillStyle = "#fde68a"; c.beginPath(); c.ellipse(0, s * 0.4, s * 0.35, s * 0.55, 0, 0, 7); c.fill(); }
    else { c.fillStyle = "#fcd34d"; c.beginPath(); c.arc(0, 0, s * 0.42, 0, 7); c.fill(); }
  }
  c.restore();
}

const opened = new Set<string>();
/**
 * Runs the moving pieces on one canvas and returns a function that stops them.
 * "scene" is the banner: fireworks and the opening burst. "page" is everything around it: falling, floating and taps.
 */
export function startParticles(canvas: HTMLCanvasElement, look: Current, area: "scene" | "page", paused: () => boolean, touch: Window | HTMLElement, replay: boolean) {
  const c = canvas.getContext("2d")!, scene = festivalOf(look.id)!.scene, on = (x: Current["effects"][number]) => look.effects.includes(x);
  const rate = speeds.find((x) => x.id === look.speed)!.rate, count = amounts.find((x) => x.id === look.amount)!.count;
  let w = 0, h = 0, falling: Mover[] = [], floating: Mover[] = [], dots: Dot[] = [], rockets: Rocket[] = [], wait = 600, last = 0, frame = 0, seen = true;
  const fall = (y: number): Mover => ({ x: Math.random() * w, y, size: 6 + Math.random() * 6, pace: 28 + Math.random() * 40, phase: Math.random() * 7, color: pick(colors[look.piece]) });
  const rise = (y: number): Mover => ({ x: Math.random() * w, y, size: 7 + Math.random() * 7, pace: 18 + Math.random() * 26, phase: Math.random() * 7, color: pick(scene.sparks) });
  function resize() {
    const box = canvas.getBoundingClientRect(), sharp = Math.min(window.devicePixelRatio || 1, 1.5), first = !w;
    if (!box.width || !box.height) return;
    w = box.width; h = box.height; canvas.width = Math.round(w * sharp); canvas.height = Math.round(h * sharp); c.setTransform(sharp, 0, 0, sharp, 0, 0);
    if (area === "page") {
      // Narrow screens get fewer pieces, so products stay easy to see.
      const share = Math.min(1, Math.max(0.45, w / 1300)), falls = Math.round(count * share), rises = Math.round((count * share) / 3);
      if (on("falling") && falling.length !== falls) falling = Array.from({ length: falls }, () => fall(Math.random() * h));
      if (on("floating") && floating.length !== rises) floating = Array.from({ length: rises }, () => rise(Math.random() * h));
    } else if (first && on("opening") && (replay || !opened.has(look.id))) { opened.add(look.id); burst(w * 0.25, h, 70, 1.5, true); burst(w * 0.75, h, 70, 1.5, true); burst(w / 2, h * 0.45, 90, 1.5); }
  }
  function burst(x: number, y: number, amount: number, force: number, up = false) {
    const own = [pick(scene.sparks), pick(scene.sparks)];
    for (let i = 0; i < amount; i++) {
      const a = up ? -Math.PI / 2 + (Math.random() - 0.5) * 1.3 : Math.random() * Math.PI * 2, v = (up ? 130 + Math.random() * 230 : 90 * (0.75 + Math.random() * 0.35)) * force;
      dots.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, age: 0, life: up ? 2.4 : 1.1 + Math.random() * 0.6, size: up ? 4 : 2.6, color: up ? pick(["#f472b6", "#fde047", "#34d399", "#60a5fa", "#fb923c"]) : pick(own), paper: up });
    }
  }
  function draw(now: number) {
    frame = requestAnimationFrame(draw);
    const step = Math.min(0.05, (now - last) / 1000) * rate; last = now;
    if (paused() || !seen || !w) return;
    c.clearRect(0, 0, w, h);
    for (const m of falling) { m.y += m.pace * step; m.phase += step; m.x += Math.sin(m.phase * 1.3) * 12 * step; if (m.y > h + 14) Object.assign(m, fall(-14)); c.globalAlpha = 0.9; drawPiece(c, look.piece, m, m.phase * 0.9); }
    for (const m of floating) { m.y -= m.pace * step; m.phase += step; m.x += Math.sin(m.phase) * 9 * step; if (m.y < -50) Object.assign(m, rise(h + 20)); c.globalAlpha = 0.85; drawFloat(c, scene.float, m); }
    if (area === "scene" && on("fireworks") && (wait -= step * 1000) < 0) {
      wait = (look.amount === "many" ? 700 : look.amount === "few" ? 2400 : 1300) * (0.7 + Math.random() * 0.6);
      // Left and right of the greeting, not over it.
      rockets.push({ x: w * (Math.random() < 0.5 ? 0.05 + Math.random() * 0.24 : 0.71 + Math.random() * 0.24), y: h, top: h * (0.16 + Math.random() * 0.28) });
    }
    rockets = rockets.filter((r) => {
      r.y -= h * 1.1 * step; c.globalAlpha = 1; c.strokeStyle = "#fde68a"; c.lineWidth = 2; c.beginPath(); c.moveTo(r.x, r.y); c.lineTo(r.x, r.y + 14); c.stroke();
      if (r.y <= r.top) { burst(r.x, r.y, 54, Math.min(1.3, h / 300)); return false; }
      return true;
    });
    dots = dots.filter((d) => {
      d.age += step; if (d.age > d.life) return false;
      const drag = Math.pow(d.paper ? 0.42 : 0.28, step); d.vx *= drag; d.vy = d.vy * drag + (d.paper ? 90 : 46) * step; d.x += d.vx * step; d.y += d.vy * step;
      c.globalAlpha = Math.min(1, (1 - d.age / d.life) * 1.8);
      if (d.paper) { c.save(); c.translate(d.x, d.y); c.rotate(d.age * 6 + d.vx); c.fillStyle = d.color; c.fillRect(-d.size, -d.size / 2, d.size * 2, d.size); c.restore(); }
      else { c.strokeStyle = d.color; c.lineWidth = d.size; c.lineCap = "round"; c.beginPath(); c.moveTo(d.x, d.y); c.lineTo(d.x - d.vx * 0.14, d.y - d.vy * 0.14); c.stroke(); }
      return true;
    });
    c.globalAlpha = 1;
  }
  const tap = (e: Event) => { const p = e as PointerEvent, box = canvas.getBoundingClientRect(); if (!paused() && dots.length < 300) burst(p.clientX - box.left, p.clientY - box.top, 16, 0.75); };
  const size = new ResizeObserver(resize), view = new IntersectionObserver(([e]) => { seen = e.isIntersecting; });
  size.observe(canvas); view.observe(canvas); resize();
  if (area === "page" && on("tap")) touch.addEventListener("pointerdown", tap, { passive: true });
  frame = requestAnimationFrame((now) => { last = now; draw(now); });
  return () => { cancelAnimationFrame(frame); size.disconnect(); view.disconnect(); touch.removeEventListener("pointerdown", tap); };
}
