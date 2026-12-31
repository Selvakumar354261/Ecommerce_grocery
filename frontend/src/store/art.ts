/** Chooses a drawing for a product from its name, category and unit. Shown until the product has a photo. */
export type Pack = "sack" | "packet" | "bottle" | "can" | "tin" | "bowl" | "gift" | "box";
export type Look = { pack: Pack; word: string; size: string; amount: number; tint: string; color: string };

const COLORS = {
  rice: ["#dff5e5", "#15803d"], idly: ["#d9f1f2", "#0f6e78"], broken: ["#edf5d3", "#5b7012"], feed: ["#f5e8d5", "#8a5a20"],
  oil: ["#fdf1c7", "#a86400"], pulse: ["#fde6d6", "#ad4a16"], millet: ["#efe3ea", "#7c3a5a"], flour: ["#f1ede0", "#75622f"],
  offer: ["#fde2e2", "#b3261e"], other: ["#e3ebe6", "#40604e"],
} as const;
type Family = keyof typeof COLORS;

/** First match wins, so the specific words come before the general ones. */
const CONTENTS: [RegExp, Family, string][] = [
  [/noodle/, "flour", "NOODLES"], [/sambar thool|masala/, "pulse", "MASALA"], [/sugar|sar?kk?arai|jaggery/, "flour", "SUGAR"],
  [/thavi?du|thavdu/, "feed", "BRAN"], [/punn?akk?u|punnakku|katalapunnaku/, "feed", "OIL CAKE"], [/paruthi/, "feed", "COTTON SEED"],
  [/rava/, "flour", "RAVA"], [/mavu|flour/, "flour", "FLOUR"], [/idly/, "idly", "IDLY RICE"], [/broken/, "broken", "BROKEN RICE"],
  [/kambu|ragi|cholam|thinai|samai|varagu|kuthirai/, "millet", "MILLET"], [/nuts|almond|cashew|peanut|muthu/, "pulse", "NUTS"],
  [/parr?upp?u|kadala|sundal|kollu|ulunth|udwat|paer|\bdal\b/, "pulse", "PULSES"],
  [/rice|basmat|\bsamba\b|seeragasamba|pacharisi/, "rice", "RICE"],
];
const OILS: [RegExp, string][] = [
  [/kad[ae]l|groundnut/, "GROUNDNUT"], [/nalla/, "SESAME"], [/thenkai|coconut/, "COCONUT"], [/velak/, "CASTOR"],
  [/lamp/, "LAMP OIL"], [/pal[ae]?m/, "PALM"], [/kaduku/, "MUSTARD"], [/\bsf\b|sunflower/, "SUNFLOWER"],
];

function contents(name: string, category: string): [Family, string] {
  if (/\boil\b|ennai/.test(name + " " + category)) return ["oil", OILS.find(([match]) => match.test(name))?.[1] || "OIL"];
  if (/the+vanam|cattle feed/.test(category)) {
    const found = CONTENTS.find(([match, family]) => family === "feed" && match.test(name));
    return ["feed", found?.[2] || (/the+vanam|cattle/.test(name) ? "CATTLE FEED" : "FEED")];
  }
  const found = CONTENTS.find(([match]) => match.test(name)) || CONTENTS.find(([match]) => match.test(category));
  return found ? [found[1], found[2]] : ["other", ""];
}

/** "1/2kg …" → ½ kg, "05 Kg …" → 5 kg, "15 Lit …" → 15 L. `amount` is in kg or litres. */
export function packSize(text: string): { size: string; amount: number } {
  const found = /(1\/2|\d+(?:\.\d+)?)\s*(kg|lit(?:re|er)?|ltr|ml|gram|grm|gm|g|l)\b/i.exec(text);
  if (!found) return { size: "", amount: 0 };
  const number = found[1] === "1/2" ? 0.5 : Number(found[1]), unit = found[2].toLowerCase();
  const shown = found[1] === "1/2" ? "½" : String(number);
  if (unit === "ml") return { size: shown + " ml", amount: number / 1000 };
  if (unit.startsWith("g")) return { size: shown + " g", amount: number / 1000 };
  return { size: shown + (unit === "kg" ? " kg" : " L"), amount: number };
}

export function look(item: { name: string; category: string; unit?: string; label?: string }): Look {
  const name = item.name.toLowerCase(), category = item.category.toLowerCase(), unit = (item.unit || "").toLowerCase();
  const { size, amount } = packSize(`${item.name} ${item.label || ""}`);
  let [family, word] = contents(name, category);
  let pack: Pack;
  if (/offer/.test(category) && /offer|discount/.test(name)) { pack = "gift"; family = "offer"; word = "OFFER"; }
  else if (/\b(pkt|pouch|packets?)\b/.test(name) || unit === "pkt") pack = "packet";
  else if (family === "oil") pack = /\bbot\b/.test(name) ? "bottle" : /\btin\b/.test(name) || unit === "tin" || amount >= 15 ? "tin" : /\b(can|bucket|jar)\b/.test(name) || amount >= 3 ? "can" : "bottle";
  else if (unit === "bot") pack = "bottle";
  else if (/^lo+s+e+\b/.test(name)) pack = "bowl";
  else if (amount >= 3 || unit === "bag" || /\bmootai\b/.test(name)) pack = "sack";
  else if (amount > 0) pack = "packet";
  else if (family === "feed") pack = "sack";
  else if (unit === "kg" || family !== "other") pack = "bowl";
  else pack = "box";
  const [tint, color] = COLORS[family];
  return { pack, word, size, amount, tint, color };
}

export const categoryLook = (category: string) => look({ name: category, category });
