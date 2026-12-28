import { addDays, showRange } from "./period.ts";

export const effects = [
  { id: "garland", name: "Garland" }, { id: "pictures", name: "Pictures" }, { id: "falling", name: "Falling from the top" }, { id: "floating", name: "Floating up" },
  { id: "fireworks", name: "Fireworks" }, { id: "opening", name: "Grand opening burst" }, { id: "tap", name: "Sparkles on tap" },
] as const;
export const pieces = [{ id: "petals", name: "Flower petals" }, { id: "leaves", name: "Leaves" }, { id: "sparkles", name: "Sparkles" }, { id: "snow", name: "Snow" }, { id: "confetti", name: "Confetti" }] as const;
export const amounts = [{ id: "few", name: "Few", count: 9 }, { id: "normal", name: "Normal", count: 18 }, { id: "many", name: "Many", count: 34 }] as const;
export const speeds = [{ id: "slow", name: "Slow", rate: 0.6 }, { id: "normal", name: "Normal", rate: 1 }, { id: "fast", name: "Fast", rate: 1.6 }] as const;
export const banners = [{ id: "big", name: "Big scene" }, { id: "small", name: "Small strip" }] as const;
export const places = [{ id: "home", name: "Home page only" }, { id: "browse", name: "Home, sign-in and My orders" }, { id: "shop", name: "All shop pages" }] as const;

type Id<T extends readonly { id: string }[]> = T[number]["id"];
export type Effect = Id<typeof effects>;
export type Piece = Id<typeof pieces>;
export type Look = { greeting: string; effects: Effect[]; piece: Piece; banner: Id<typeof banners>; street: boolean; amount: Id<typeof amounts>; speed: Id<typeof speeds>; where: Id<typeof places> };
export type Saved = Look & { enabled: boolean; start: string | null; end: string | null };
export type Current = Look & { id: string };

/** One picture in the scene: name, middle, ground line, size. The scene is 1440 x 384. */
export type Placed = [string, number, number, number];
export type Scene = {
  sky: [string, string, string]; hills: [string, string]; orb?: "moon" | "sun"; stars?: boolean; pictures: Placed[];
  hang: string; row: "leaves" | "bulbs" | "flags"; float: "lamps" | "lights" | "balloons"; sparks: string[]; flying: "sleigh" | "birds" | "balloons"; street: [string, string];
};
/** `days`: first day as MM-DD and length, only for festivals that keep the same date every year. */
type Festival = { id: string; name: string; art: string; piece: Piece; greeting: string; days?: [string, number][]; scene: Scene };

const GOLD = ["#fde68a", "#fbbf24", "#fff7d6"], PARTY = ["#f472b6", "#fde047", "#34d399", "#60a5fa"];
export const festivals: Festival[] = [
  { id: "pongal", name: "Pongal", art: "pongal", piece: "petals", greeting: "Happy Pongal! · இனிய பொங்கல் நல்வாழ்த்துகள்", days: [["01-14", 4]],
    scene: { sky: ["#6b2410", "#a8480e", "#fbbf24"], hills: ["#7a9a35", "#4d7c2a"], orb: "sun", hang: "marigold", row: "leaves", float: "lights", sparks: GOLD, flying: "birds", street: ["cane", "palm"],
      pictures: [["palm", 60, 330, 1.15], ["hut", 235, 345, 1.1], ["cane", 400, 350, 1], ["cane", 640, 368, 0.82], ["pongal", 720, 374, 1.25], ["cane", 800, 368, 0.82], ["kalasam", 1010, 362, 0.75], ["hut", 1180, 345, 1.2], ["palm", 1370, 335, 1.25]] } },
  { id: "tamil-new-year", name: "Tamil New Year", art: "kalasam", piece: "leaves", greeting: "Happy Tamil New Year! · இனிய தமிழ் புத்தாண்டு நல்வாழ்த்துகள்", days: [["04-14", 1]],
    scene: { sky: ["#0d3b2a", "#1d6b45", "#a7d98a"], hills: ["#4f9a4c", "#2f7a3a"], orb: "sun", hang: "marigold", row: "leaves", float: "lights", sparks: GOLD, flying: "birds", street: ["banana", "palm"],
      pictures: [["gopuram", 210, 345, 1.05], ["palm", 60, 330, 1.1], ["banana", 375, 355, 0.9], ["pookalam", 720, 372, 0.9], ["kalasam", 720, 362, 1.05], ["diya", 600, 374, 0.42], ["diya", 840, 374, 0.42], ["banana", 1060, 355, 0.9], ["hut", 1210, 345, 1.15], ["palm", 1375, 335, 1.2]] } },
  { id: "diwali", name: "Diwali", art: "diya", piece: "sparkles", greeting: "Happy Diwali! · இனிய தீபாவளி நல்வாழ்த்துகள்",
    scene: { sky: ["#1a0833", "#43126b", "#a63d7a"], hills: ["#3a1457", "#260b3d"], stars: true, hang: "lantern", row: "bulbs", float: "lamps", sparks: ["#fde68a", "#fb923c", "#f472b6", "#7dd3fc"], flying: "birds", street: ["diya", "palm"],
      pictures: [["gopuram", 1230, 345, 1.1], ["home", 210, 348, 1.05], ["palm", 50, 335, 1.05], ["diya", 330, 368, 0.42], ["diya", 440, 372, 0.5], ["diya", 570, 374, 0.42], ["pookalam", 720, 374, 1], ["diya", 720, 368, 1], ["diya", 870, 374, 0.42], ["diya", 1000, 372, 0.5], ["diya", 1110, 368, 0.42], ["palm", 1390, 335, 1.1]] } },
  { id: "christmas", name: "Christmas", art: "tree", piece: "snow", greeting: "Merry Christmas! · கிறிஸ்துமஸ் நல்வாழ்த்துகள்", days: [["12-24", 2]],
    scene: { sky: ["#071a3d", "#0f3468", "#3b6ea8"], hills: ["#c3d9f0", "#eef5fd"], orb: "moon", stars: true, hang: "star", row: "bulbs", float: "lights", sparks: GOLD, flying: "sleigh", street: ["tree", "cabin"],
      pictures: [["tree", 395, 318, 0.45], ["tree", 985, 318, 0.5], ["tree", 1125, 318, 0.58], ["tree", 70, 362, 1.1], ["cabin", 240, 348, 1], ["tree", 720, 376, 0.72], ["gift", 652, 377, 0.32], ["gift", 772, 379, 0.34], ["gift", 806, 378, 0.26], ["tree", 1210, 358, 1.15], ["tree", 1372, 366, 0.92]] } },
  { id: "new-year", name: "New Year", art: "balloon", piece: "confetti", greeting: "Happy New Year! · இனிய புத்தாண்டு நல்வாழ்த்துகள்", days: [["12-31", 2]],
    scene: { sky: ["#070d24", "#152a66", "#4b52b8"], hills: ["#111c46", "#0b1433"], orb: "moon", stars: true, hang: "star", row: "bulbs", float: "balloons", sparks: PARTY, flying: "balloons", street: ["balloon", "gift"],
      pictures: [["skyline", 720, 352, 1], ["balloon", 130, 372, 1.15], ["balloon", 1310, 372, 1.15], ["gift", 640, 378, 0.45], ["gift", 720, 380, 0.62], ["gift", 800, 378, 0.45]] } },
  { id: "ramzan", name: "Ramzan", art: "lantern", piece: "sparkles", greeting: "Ramzan Mubarak! · இனிய ரமலான் நல்வாழ்த்துகள்",
    scene: { sky: ["#052525", "#0b4a4a", "#2f9488"], hills: ["#0c4340", "#072e2d"], orb: "moon", stars: true, hang: "crescent", row: "bulbs", float: "lamps", sparks: GOLD, flying: "birds", street: ["palm", "lantern"],
      pictures: [["mosque", 720, 362, 0.72], ["mosque", 230, 352, 1.05], ["palm", 420, 350, 0.85], ["palm", 60, 340, 1.05], ["lantern", 560, 374, 0.6], ["lantern", 880, 374, 0.6], ["palm", 1040, 350, 0.9], ["mosque", 1210, 352, 1.1], ["palm", 1390, 340, 1.1]] } },
  { id: "onam", name: "Onam", art: "flower", piece: "petals", greeting: "Happy Onam! · இனிய ஓணம் நல்வாழ்த்துகள்",
    scene: { sky: ["#5e2a0c", "#94500c", "#f6c453"], hills: ["#5b9440", "#37702f"], orb: "sun", hang: "marigold", row: "leaves", float: "lights", sparks: GOLD, flying: "birds", street: ["palm", "banana"],
      pictures: [["palm", 70, 335, 1.2], ["palm", 165, 325, 0.9], ["boat", 330, 356, 1], ["pookalam", 720, 372, 1.7], ["diya", 575, 372, 0.4], ["diya", 865, 372, 0.4], ["hut", 1110, 345, 1.05], ["palm", 1260, 330, 1], ["palm", 1370, 338, 1.25]] } },
  { id: "ayudha-pooja", name: "Ayudha Pooja", art: "kalasam", piece: "petals", greeting: "Happy Ayudha Pooja! · இனிய ஆயுத பூஜை நல்வாழ்த்துகள்",
    scene: { sky: ["#4a0d0d", "#8f1d1d", "#f08c4a"], hills: ["#7a2a18", "#54190f"], hang: "marigold", row: "leaves", float: "lamps", sparks: GOLD, flying: "birds", street: ["banana", "kalasam"],
      pictures: [["gopuram", 90, 345, 0.95], ["truck", 280, 368, 1.05], ["banana", 445, 362, 0.95], ["books", 610, 374, 0.9], ["kalasam", 720, 374, 1.05], ["tools", 835, 374, 0.95], ["banana", 990, 362, 0.95], ["scooter", 1130, 370, 1.1], ["home", 1310, 350, 1.1]] } },
  { id: "vinayagar", name: "Vinayagar Chaturthi", art: "modak", piece: "petals", greeting: "Happy Vinayagar Chaturthi! · இனிய விநாயகர் சதுர்த்தி நல்வாழ்த்துகள்",
    scene: { sky: ["#5c1c0a", "#a03c0d", "#fbab4b"], hills: ["#8a9a3a", "#5b7a2c"], orb: "sun", hang: "marigold", row: "leaves", float: "lights", sparks: GOLD, flying: "birds", street: ["banana", "umbrella"],
      pictures: [["gopuram", 200, 345, 1.1], ["palm", 50, 332, 1.05], ["umbrella", 400, 368, 0.95], ["modak", 640, 376, 0.6], ["modak", 720, 378, 1], ["modak", 800, 376, 0.6], ["umbrella", 1040, 368, 0.95], ["gopuram", 1240, 345, 1.1], ["palm", 1390, 332, 1.05]] } },
  { id: "national", name: "Independence / Republic Day", art: "tricolour", piece: "confetti", greeting: "Proud to be Indian! · ஜெய் ஹிந்த்!", days: [["01-26", 1], ["08-15", 1]],
    scene: { sky: ["#12265c", "#2450a8", "#a9d2f5"], hills: ["#5fa35a", "#2f7d3d"], hang: "flag", row: "flags", float: "balloons", sparks: ["#ff9933", "#ffffff", "#4ade80"], flying: "birds", street: ["flag", "palm"],
      pictures: [["gate", 235, 348, 1.1], ["palm", 60, 335, 1], ["flag", 420, 362, 0.9], ["flag", 720, 378, 0.72], ["tricolour", 600, 376, 0.65], ["tricolour", 840, 376, 0.65], ["flag", 1020, 362, 0.9], ["gate", 1210, 348, 1.1], ["palm", 1385, 335, 1.1]] } },
  { id: "celebration", name: "Shop celebration", art: "gift", piece: "confetti", greeting: "Celebrate with us! · உங்கள் அன்புக்கு நன்றி",
    scene: { sky: ["#083320", "#12693a", "#8fd19a"], hills: ["#3f9a55", "#1f7a3d"], hang: "star", row: "flags", float: "balloons", sparks: PARTY, flying: "balloons", street: ["balloon", "gift"],
      pictures: [["shop:CHINNU", 260, 352, 1.15], ["balloon", 90, 368, 1], ["balloon", 420, 368, 0.85], ["gift", 640, 377, 0.5], ["gift", 720, 380, 0.85], ["gift", 800, 377, 0.5], ["balloon", 1020, 368, 0.85], ["shop:RICE", 1180, 352, 1.15], ["balloon", 1350, 368, 1]] } },
];
export const festivalOf = (id: string) => festivals.find((f) => f.id === id);
export const greetingLines = (greeting: string) => greeting.split("·").map((x) => x.trim()).filter(Boolean);

/** Next yearly dates that are not over yet; null when the date moves every year. */
export function usualDates(id: string, today: string): { start: string; end: string } | null {
  const days = festivalOf(id)?.days;
  if (!days) return null;
  const year = Number(today.slice(0, 4));
  return [year - 1, year, year + 1].flatMap((y) => days.map(([day, length]) => ({ start: `${y}-${day}`, end: addDays(`${y}-${day}`, length - 1) }))).find((r) => r.end >= today)!;
}

/** The ready-made look: everything on, with the festival's own greeting. */
export function readyLook(id: string): Look {
  const f = festivalOf(id)!;
  return { greeting: f.greeting, effects: effects.map((e) => e.id), piece: f.piece, banner: "big", street: true, amount: "normal", speed: "normal", where: "browse" };
}
/** What the form starts with before anything was saved. */
export function startingPoint(id: string, today: string): Saved {
  const dates = usualDates(id, today);
  return { enabled: false, start: dates?.start ?? null, end: dates?.end ?? null, ...readyLook(id) };
}

export type State = "off" | "on" | "soon" | "over";
export const stateOf = (s: Saved | undefined, today: string): State => (!s?.enabled || !s.start || !s.end ? "off" : s.end < today ? "over" : s.start > today ? "soon" : "on");
export const stateText = (s: Saved | undefined, today: string) =>
  ({ off: "Off", on: "Showing now", soon: s?.start ? "Starts " + showRange({ start: s.start, end: s.start }) : "", over: "Dates are over" })[stateOf(s, today)];

/** Why this cannot be saved yet, or nothing. The server checks the same rules. */
export function problem(s: Saved, today: string): string | undefined {
  if (!s.start !== !s.end) return "Choose both the first and the last day.";
  if (s.start && s.end && s.end < s.start) return "The last day cannot be before the first day.";
  if (s.start && s.end && addDays(s.start, 59) < s.end) return "Choose up to 60 days.";
  if (s.enabled && !s.start) return "Choose the first and the last day before turning it on.";
  if (s.enabled && s.end! < today) return "These dates are over. Choose new dates to show it again.";
}

/** Whether decorations belong on this shop page. Checkout and staff pages never have them. */
export function showsOn(where: Look["where"], path: string, search: string): boolean {
  if (path === "/checkout" || /^\/(workspace|portal)(\/|$)/.test(path)) return false;
  const params = new URLSearchParams(search), home = path === "/" && !["q", "category", "view"].some((x) => params.get(x)?.trim());
  return where === "shop" || home || (where === "browse" && (path === "/login" || path.startsWith("/orders")));
}
