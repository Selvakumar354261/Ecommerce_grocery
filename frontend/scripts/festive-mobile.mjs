/* Writes the festival and sign-in drawings of the website as data for the customer app, so both always look the same.
   Run after changing anything in src/festive or src/login/LoginScene.tsx, from the project folder:
   docker compose -f compose.yaml -f compose.dev.yaml run --rm --no-deps -v ./customer-mobile-flutter/assets/festive:/out -v ./frontend:/src:ro frontend node /src/scripts/festive-mobile.mjs /out
   With Node and the packages installed here, "node frontend/scripts/festive-mobile.mjs" does the same. */
import { mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), ".."), out = process.argv[2] ?? join(root, "../customer-mobile-flutter/assets/festive");
// The packages are in the folder the command runs in, or beside this script.
const packages = [process.cwd(), root].find((folder) => { try { createRequire(join(folder, "x.js")).resolve("esbuild"); return true; } catch { return false; } });
if (!packages) throw new Error("Install the website's packages first: npm ci");
const { build } = createRequire(join(packages, "x.js"))("esbuild");
const bundle = join(tmpdir(), `festive-mobile-${process.pid}.cjs`);
await build({
  stdin: {
    resolveDir: root, loader: "tsx", contents: `
      import { renderToStaticMarkup } from "react-dom/server";
      import { Backdrop, Stretch } from "./src/festive/Festive";
      import { Garland } from "./src/festive/Garland";
      import { FestivalArt } from "./src/festive/art";
      import { Auto, Flyer, Scooter, Truck } from "./src/festive/pictures";
      import { Balloon, Cloud, Far, land, Near } from "./src/login/LoginScene";
      export { festivals } from "./src/lib/festivals";
      const svg = (part) => renderToStaticMarkup(<svg>{part}</svg>), own = renderToStaticMarkup;
      export const backdrop = (scene, pictures) => own(<Backdrop scene={scene} pictures={pictures} />);
      export const stretch = (scene, pictures) => own(<Stretch scene={scene} pictures={pictures} />);
      export const garland = (scene) => own(<Garland scene={scene} />);
      export const art = (id) => own(<FestivalArt id={id} />);
      export const flyer = (kind) => own(<Flyer kind={kind} />);
      export const truck = (load) => svg(<Truck load={load} />);
      export const scooter = (santa) => svg(<Scooter santa={santa} />);
      export const auto = () => svg(<Auto />);
      export const login = { far: own(<Far color={land.day.far} />), near: own(<Near color={land.day.near} />), balloon: own(<Balloon colors={["#16a34a", "#fde047"]} name="CHINNU" />), cloud: own(<Cloud />), street: own(<Stretch scene={land.day.street} pictures />) };`,
  },
  jsx: "automatic", bundle: true, platform: "node", format: "cjs", outfile: bundle, logLevel: "error", define: { "process.env.NODE_ENV": '"production"' }, loader: { ".css": "empty" }, nodePaths: [join(packages, "node_modules")],
  // The drawings never ask for these, but the files they are in do while loading.
  banner: { js: "globalThis.window ??= { matchMedia: () => ({ matches: false }) };" },
});
const web = createRequire(import.meta.url)(bundle);
rmSync(bundle);

const round = value => +value.toFixed(2);

/** Any SVG path as absolute M, L, C and Z only, which is all the app has to read. */
function plain(d) {
  const tokens = d.match(/[a-zA-Z]|-?(?:\d*\.\d+|\d+\.?)(?:e-?\d+)?/g), sizes = { M: 2, L: 2, H: 1, V: 1, C: 6, S: 4, Q: 4, T: 2, A: 7, Z: 0 };
  let at = 0, x = 0, y = 0, startX = 0, startY = 0, controlX = 0, controlY = 0, before = "", result = "";
  const add = (letter, ...numbers) => { result += letter + numbers.map(round).join(" ").replace(/ -/g, "-"); };
  while (at < tokens.length) {
    let letter = tokens[at++];
    if (!/[a-zA-Z]/.test(letter)) throw new Error(`Unexpected number in path ${d}`);
    do {
      const upper = letter.toUpperCase(), relative = letter !== upper, a = tokens.slice(at, at + sizes[upper]).map(Number);
      if (a.length < sizes[upper] || a.some(Number.isNaN)) throw new Error(`Cannot read path ${d}`);
      at += sizes[upper];
      if (relative && upper !== "A") for (let i = 0; i < a.length; i++) a[i] += upper === "H" ? x : upper === "V" ? y : i % 2 ? y : x;
      if (relative && upper === "A") { a[5] += x; a[6] += y; }
      const mirrored = (/[CS]/.test(before) && /[CS]/.test(upper)) || (/[QT]/.test(before) && /[QT]/.test(upper));
      const mirrorX = mirrored ? 2 * x - controlX : x, mirrorY = mirrored ? 2 * y - controlY : y;
      const curve = (cx, cy, ex, ey) => { add("C", x + (cx - x) * 2 / 3, y + (cy - y) * 2 / 3, ex + (cx - ex) * 2 / 3, ey + (cy - ey) * 2 / 3, ex, ey); controlX = cx; controlY = cy; x = ex; y = ey; };
      if (upper === "M") { [x, y] = a; startX = x; startY = y; add("M", x, y); letter = relative ? "l" : "L"; }
      else if (upper === "L") { [x, y] = a; add("L", x, y); }
      else if (upper === "H") { x = a[0]; add("L", x, y); }
      else if (upper === "V") { y = a[0]; add("L", x, y); }
      else if (upper === "C") { add("C", ...a); [, , controlX, controlY, x, y] = a; }
      else if (upper === "S") { add("C", mirrorX, mirrorY, ...a); [controlX, controlY, x, y] = a; }
      else if (upper === "Q") curve(...a);
      else if (upper === "T") curve(mirrorX, mirrorY, ...a);
      else if (upper === "A") { arc(x, y, a).forEach(part => add("C", ...part)); x = a[5]; y = a[6]; }
      else { add("Z"); x = startX; y = startY; }
      before = upper;
    } while (at < tokens.length && !/[a-zA-Z]/.test(tokens[at]));
  }
  return result;
}
function arc(x1, y1, [rx, ry, turn, large, sweep, x2, y2]) {
  if (turn) throw new Error("Turned arcs are not used");
  if (x1 === x2 && y1 === y2) return [];
  const dx = (x1 - x2) / 2, dy = (y1 - y2) / 2, grow = Math.sqrt(Math.max(1, dx * dx / (rx * rx) + dy * dy / (ry * ry)));
  rx *= grow; ry *= grow;
  const below = rx * rx * dy * dy + ry * ry * dx * dx, k = (large === sweep ? -1 : 1) * Math.sqrt(Math.max(0, (rx * rx * ry * ry - below) / below));
  const cx = k * rx * dy / ry + (x1 + x2) / 2, cy = -k * ry * dx / rx + (y1 + y2) / 2;
  const from = Math.atan2((y1 - cy) / ry, (x1 - cx) / rx);
  let way = Math.atan2((y2 - cy) / ry, (x2 - cx) / rx) - from;
  if (sweep && way < 0) way += 2 * Math.PI;
  if (!sweep && way > 0) way -= 2 * Math.PI;
  const parts = Math.ceil(Math.abs(way) / (Math.PI / 2) - 1e-6), step = way / parts, handle = 4 / 3 * Math.tan(step / 4);
  return Array.from({ length: parts }, (_, i) => {
    const a = from + i * step, b = a + step, last = i === parts - 1;
    return [cx + rx * (Math.cos(a) - handle * Math.sin(a)), cy + ry * (Math.sin(a) + handle * Math.cos(a)), cx + rx * (Math.cos(b) + handle * Math.sin(b)), cy + ry * (Math.sin(b) - handle * Math.cos(b)), last ? x2 : cx + rx * Math.cos(b), last ? y2 : cy + ry * Math.sin(b)];
  });
}

/** Only what React writes: well-formed tags and plain text. */
function parse(markup) {
  const top = { tag: "", attrs: {}, children: [] }, open = [top];
  for (const [, close, tag, rest, single, text] of markup.matchAll(/<(\/?)([a-zA-Z]+)((?:\s+[\w:-]+(?:="[^"]*")?)*)\s*(\/?)>|([^<]+)/g)) {
    const parent = open.at(-1);
    if (text) parent.children.push(text.replace(/&amp;/g, "&"));
    else if (close) open.pop();
    else {
      const node = { tag, attrs: Object.fromEntries([...rest.matchAll(/([\w:-]+)(?:="([^"]*)")?/g)].map(([, name, value]) => [name, value ?? ""])), children: [] };
      parent.children.push(node);
      if (!single) open.push(node);
    }
  }
  if (open.length !== 1) throw new Error("The drawing was not read completely");
  return top;
}
const find = (node, test) => node.children?.flatMap(child => typeof child === "string" ? [] : [...(test(child) ? [child] : []), ...find(child, test)]) ?? [];

/** a b c d e f, as in SVG's matrix(). */
function matrix(transform) {
  let m = [1, 0, 0, 1, 0, 0];
  const add = (n) => { m = [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3], m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]]; };
  for (const [, name, list] of transform.matchAll(/(\w+)\(([^)]*)\)/g)) {
    const [a, b = name === "scale" ? a : 0, c = 0] = list.trim().split(/[\s,]+/).map(Number), r = a * Math.PI / 180;
    if (name === "translate") add([1, 0, 0, 1, a, b]);
    else if (name === "scale") add([a, 0, 0, b, 0, 0]);
    else if (name === "rotate") { add([1, 0, 0, 1, b, c]); add([Math.cos(r), Math.sin(r), -Math.sin(r), Math.cos(r), 0, 0]); add([1, 0, 0, 1, -b, -c]); }
    else throw new Error(`Unknown transform ${transform}`);
  }
  return m.map((value) => +value.toFixed(4));
}

const moving = /\b(?:fx-(?:bob|swing|glow|wave|wheel|ride|flap)|festive-(?:bob|swing|turn|flame|glow)|login-(?:blades|graze))\b/;
function color(value, opacity) {
  if (value === "none") return undefined;
  let hex = value.slice(1);
  if (!/^#[0-9a-f]+$/i.test(value)) throw new Error(`Unknown colour ${value}`);
  if (hex.length < 6) hex = [...hex].map((letter) => letter + letter).join("");
  const alpha = Math.round((hex.length === 8 ? parseInt(hex.slice(6), 16) : 255) * opacity);
  return alpha.toString(16).padStart(2, "0") + hex.slice(0, 6).toLowerCase();
}
function convert(node, inherited) {
  const { tag, attrs, children } = node, paint = { ...inherited };
  if (tag === "defs") return [];
  for (const name of ["fill", "stroke", "stroke-width", "stroke-linecap", "stroke-linejoin"]) if (attrs[name] !== undefined) paint[name] = attrs[name];
  const result = {}, number = (name) => Number(attrs[name] || 0);
  if (attrs.transform) { const m = matrix(attrs.transform); if (m.join() !== "1,0,0,1,0,0") result.m = m; }
  const name = (attrs.class || "").match(moving)?.[0];
  if (name) result.a = name.replace("festive-bob", "fx-bob").replace("festive-glow", "fx-glow");
  // Stars twinkle too, but nothing is ever drawn over them.
  if (tag === "circle" && name === "fx-glow" && number("r") <= 2) { result.a = "star"; result.y = round((number("cx") % 7) / 3); }
  if (/\blate\b/.test(attrs.class || "")) result.y = 1.5;
  if (/\bslow\b/.test(attrs.class || "")) result.y = 20;
  if (attrs.opacity) result.o = round(Number(attrs.opacity));
  if (tag === "g") {
    result.k = children.flatMap((child) => convert(child, paint));
    if (!result.k.length) return [];
    return Object.keys(result).length === 1 ? result.k : [result];
  }
  const shape = {
    path: () => attrs.d,
    circle: () => `M${number("cx") - number("r")} ${number("cy")}a${number("r")} ${number("r")} 0 1 0 ${2 * number("r")} 0a${number("r")} ${number("r")} 0 1 0 ${-2 * number("r")} 0z`,
    ellipse: () => `M${number("cx") - number("rx")} ${number("cy")}a${number("rx")} ${number("ry")} 0 1 0 ${2 * number("rx")} 0a${number("rx")} ${number("ry")} 0 1 0 ${-2 * number("rx")} 0z`,
    rect: () => { const x = number("x"), y = number("y"), w = number("width"), h = number("height"), r = number("rx"); return r ? `M${x + r} ${y}h${w - 2 * r}a${r} ${r} 0 0 1 ${r} ${r}v${h - 2 * r}a${r} ${r} 0 0 1 ${-r} ${r}h${2 * r - w}a${r} ${r} 0 0 1 ${-r} ${-r}v${2 * r - h}a${r} ${r} 0 0 1 ${r} ${-r}z` : `M${x} ${y}h${w}v${h}h${-w}z`; },
    text: () => null,
  }[tag];
  if (!shape) throw new Error(`Unknown element ${tag}`);
  const fill = color(paint.fill || "#000000", 1), stroke = paint.stroke && color(paint.stroke, 1), width = Number(paint["stroke-width"] || 1);
  if (fill) result.f = fill;
  if (stroke && width) { result.s = stroke; result.w = width; if (paint["stroke-linecap"] === "round") result.r = 1; if (paint["stroke-linejoin"] === "round") result.j = 1; }
  if (attrs["stroke-dasharray"]) result.h = attrs["stroke-dasharray"].split(/\s+/).map(Number);
  if (tag === "text") return [{ ...result, t: children.join(""), p: [number("x"), number("y")], z: number("font-size"), ...(attrs.textLength ? { l: number("textLength") } : {}) }];
  // An empty ring only widens the group it is in, so it turns around its middle.
  return [{ ...result, d: plain(shape()) }];
}
const drawing = (node) => convert({ tag: "g", attrs: {}, children: node.children }, {});
const only = (markup) => drawing(find(parse(markup), (node) => node.tag === "svg")[0]);
function garland(markup) {
  const svgs = find(parse(markup), (node) => node.tag === "svg");
  return { hang: svgs.slice(0, 8).map((svg) => ({ x: parseFloat(svg.attrs.style.match(/left:([\d.]+)%/)[1]), k: drawing(svg) })), row: drawing(find(svgs.at(-1), (node) => node.tag === "pattern")[0]) };
}

mkdirSync(out, { recursive: true });
// Only this script's own files: a festival that no longer exists must not stay behind.
for (const file of readdirSync(out)) if (file.endsWith(".json")) rmSync(join(out, file));
const save = (name, data) => { const text = JSON.stringify(data); writeFileSync(join(out, `${name}.json`), text + "\n"); console.log(name, Math.round(text.length / 1024), "KB"); };
save("common", { truck: only(web.truck()), scooter: only(web.scooter(false)), auto: only(web.auto()), tree: only(web.truck("tree")), santa: only(web.scooter(true)) });
save("login", Object.fromEntries(Object.entries(web.login).map(([name, markup]) => [name, only(markup)])));
for (const { id, scene } of web.festivals) save(id, {
  sky: scene.sky, hills: scene.hills, dark: !!scene.stars, float: scene.float, sparks: scene.sparks, flying: scene.flying,
  full: only(web.backdrop(scene, true)), plain: only(web.backdrop(scene, false)), ...garland(web.garland(scene)),
  street: only(web.stretch(scene, true)), road: only(web.stretch(scene, false)), flyer: only(web.flyer(scene.flying)), art: only(web.art(id)),
});
