/** Finds the product a photo belongs to from its file name. */
export type PhotoProduct = { id: number; code: string; name: string; category: string; skus: string[]; photos: number };

/** "26 KG_LG-Brand" and "26kg LG Brand" read the same. */
export const plainName = (text: string) => text.normalize("NFKC").toLowerCase().replace(/['’`´]/g, "").replace(/[^\p{L}\p{M}\p{N}.]+|(?<!\d)\.|\.(?!\d)/gu, " ").replace(/(\d)\s+(kgs?|gms?|g|ml|ltrs?|l)\b/g, "$1$2").replace(/\s+/g, " ").trim();

const withoutType = (file: string) => file.replace(/^.*[\\/]/, "").replace(/\.[a-z0-9]{2,5}$/i, "");
/** "LG Brand (2)", "LG Brand-2" and "LG Brand copy" are more photos of LG Brand. */
const withoutCount = (name: string) => name.replace(/\s*(\(\d{1,2}\)|[-_]\d{1,2}|\bcopy)\s*$/i, "");

/** First photo first: "LG Brand" comes before "LG Brand-2", however they are written. */
export function photoOrder(a: string, b: string) {
  const [x, y] = [a, b].map((file) => { const name = withoutType(file), base = withoutCount(name); return { base: plainName(base), count: Number(name.slice(base.length).match(/\d+/)?.[0] || 0) }; });
  return x.base.localeCompare(y.base, "en", { numeric: true }) || x.count - y.count;
}

export function photoMatcher(products: PhotoProduct[]) {
  const known = new Map<string, number | null>(), words = products.map((p) => ({ id: p.id, set: new Set(plainName(p.name).split(" ")) }));
  // A name that two products share fits neither for certain.
  const learn = (text: string, id: number) => { const key = plainName(text); if (key) known.set(key, known.has(key) && known.get(key) !== id ? null : id); };
  for (const p of products) learn(p.name, p.id);
  const codes = new Map(products.flatMap((p) => [p.code, ...p.skus].map((c) => [plainName(c), p.id] as const)));
  return (file: string): { id: number | null; suggestion: number | null } => {
    const full = withoutType(file);
    for (const name of [full, withoutCount(full)]) {
      const key = plainName(name), id = codes.get(key) ?? known.get(key);
      if (id) return { id, suggestion: null };
    }
    const wanted = new Set(plainName(withoutCount(full)).split(" "));
    let best = 0, suggestion: number | null = null;
    for (const w of words) {
      const score = (2 * [...wanted].filter((x) => w.set.has(x)).length) / (wanted.size + w.set.size);
      if (score > best) { best = score; suggestion = w.id; } else if (score === best) suggestion = null;
    }
    return { id: null, suggestion: best >= 0.6 ? suggestion : null };
  };
}
