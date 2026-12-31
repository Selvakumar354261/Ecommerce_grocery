import test from "node:test";
import assert from "node:assert/strict";
import { photoMatcher, photoOrder, plainName } from "../src/lib/photoMatch.ts";

const product = (id: number, name: string, ...skus: string[]) => ({ id, code: `PRD-${String(id).padStart(6, "0")}`, name, category: "Rice", skus, photos: 0 });
const find = photoMatcher([product(1, "26kg LG Brand", "TLY-7"), product(2, "26kg LG Gold Brand"), product(3, "Loose Rice 79"), product(4, "Loose Rice"), product(5, "Salt"), product(6, "salt")]);

test("a photo finds its product by name, SKU or product number", () => {
  assert.equal(plainName("26 KG_LG-Brand"), "26kg lg brand");
  for (const file of ["26kg LG Brand.jpg", "26 KG lg-brand.JPEG", "C:\\photos\\26kg_LG_Brand (2).png", "26kg LG Brand-3.webp", "TLY-7.jpg", "PRD-000001.jpg", "prd-000001_2.jpg"]) assert.equal(find(file).id, 1, file);
  assert.equal(find("Loose Rice 79.jpg").id, 3);
  assert.equal(find("Loose Rice-2.jpg").id, 4);
});
test("the first photo of a product stays first", () => {
  assert.deepEqual(["LG Oil-10.jpg", "LG Oil-2.jpg", "LG_OIL.jpg", "Dal.jpg"].sort(photoOrder), ["Dal.jpg", "LG_OIL.jpg", "LG Oil-2.jpg", "LG Oil-10.jpg"]);
});
test("anything uncertain is left for a person", () => {
  assert.deepEqual(find("26kg LG Gold.jpg"), { id: null, suggestion: 2 });
  assert.equal(find("salt.jpg").id, null);
  assert.deepEqual(find("IMG_20261231_101500.jpg"), { id: null, suggestion: null });
});
