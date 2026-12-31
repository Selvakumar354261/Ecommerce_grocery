import test from "node:test";
import assert from "node:assert/strict";
import { codeDigits, mobileDigits, returnPath, showMobile, validMobile } from "../src/lib/auth.ts";

test("mobile numbers survive pasting and autofill", () => {
  for (const text of ["9876543210", "+91 98765 43210", "919876543210", "09876543210", "98765-43210"]) assert.equal(mobileDigits(text), "9876543210", text);
  assert.equal(mobileDigits("9198765432"), "9198765432");
  assert.equal(mobileDigits("98765x"), "98765");
  assert.equal(showMobile("9876543210"), "+91 98765 43210");
  assert.deepEqual(["9876543210", "5876543210", "987654321"].map(validMobile), [true, false, false]);
});

test("the code can be typed or pasted with its message", () => {
  assert.equal(codeDigits("12 3"), "123");
  assert.equal(codeDigits("Your CHINNU login OTP is 482913. It expires in 5 minutes."), "482913");
  assert.equal(codeDigits("1234567"), "123456");
});

test("signing in only returns to known pages", () => {
  assert.equal(returnPath({ returnTo: "/checkout" }), "/checkout");
  assert.equal(returnPath({ returnTo: "/orders" }), "/orders");
  for (const state of [null, undefined, {}, { returnTo: "https://example.com" }, { returnTo: "/workspace" }]) assert.equal(returnPath(state), "/");
});
