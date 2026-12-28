/** Digits of an Indian mobile number. A pasted or autofilled +91 or leading 0 is dropped. */
export function mobileDigits(text: string): string {
  const digits = text.replace(/\D/g, "");
  if (digits.length >= 12 && digits.startsWith("91")) return digits.slice(2, 12);
  if (digits.length === 11 && digits.startsWith("0")) return digits.slice(1);
  return digits.slice(0, 10);
}
export const validMobile = (digits: string) => /^[6-9]\d{9}$/.test(digits);
export const showMobile = (digits: string) => `+91 ${digits.slice(0, 5)} ${digits.slice(5)}`;
/** Digits of the code, also from a pasted "Your OTP is 123456". */
export const codeDigits = (text: string) => (text.match(/\d{6}/)?.[0] ?? text.replace(/\D/g, "")).slice(0, 6);
/** Pages the customer may be sent back to after signing in. */
export const returnPath = (state: unknown) => {
  const to = (state as { returnTo?: unknown } | null)?.returnTo;
  return to === "/checkout" || to === "/orders" ? to : "/";
};
