export type POSCustomerDraft = { customer_id: number; mobile: string; name: string; customer_code: string; address?: string | null; customer_type?: "retailer" | "wholesaler"; ration_card_number?: string | null; referred_by_mobile?: string | null; referral_eligibility?: {eligible:boolean;reason:string} };
export type POSDraft = {
  version: 1;
  customer: POSCustomerDraft | null;
  previousCustomer: POSCustomerDraft | null;
  customerMobile: string;
  customerName: string;
  customerAddress: string;
  customerType?: "retailer" | "wholesaler";
  rationCardNumber?: string;
  isReferred?: boolean;
  referredByMobile?: string;
  rewardDiscount?: string;
  voucherCode?: string;
  skipOffer?: boolean;
  cart: { variant_id: number; quantity: number }[];
  paymentMethod: "cash" | "card" | "upi" | "split";
  amountTendered: string;
  splitCash: string;
  splitCard: string;
  splitUpi: string;
  requestKey: string;
};
export function posDraftKey(userId: number, branch: number) {
  return `chinnu-pos-draft-v1:${userId}:${branch}`;
}
export function readPOSDraft(value: string | null): POSDraft | null {
  if (!value) return null;
  try {
    const d = JSON.parse(value);
    const validCustomer = (c: POSCustomerDraft | null) => c === null || (
      c && Number.isInteger(c.customer_id) && c.customer_id > 0 &&
      typeof c.mobile === "string" && /^[6-9][0-9]{9}$/.test(c.mobile) &&
      typeof c.name === "string" && typeof c.customer_code === "string" &&
      (c.address == null || typeof c.address === "string") &&
      (c.customer_type === undefined || ["retailer", "wholesaler"].includes(c.customer_type)) &&
      (c.ration_card_number == null || typeof c.ration_card_number === "string") &&
      (c.referred_by_mobile == null || typeof c.referred_by_mobile === "string")
    );
    if (d.version !== 1 || (d.voucherCode !== undefined && typeof d.voucherCode !== "string") || (d.skipOffer !== undefined && typeof d.skipOffer !== "boolean") || (d.rewardDiscount !== undefined && typeof d.rewardDiscount !== "string") || (d.isReferred !== undefined && typeof d.isReferred !== "boolean") || (d.referredByMobile !== undefined && typeof d.referredByMobile !== "string") || (d.rationCardNumber !== undefined && typeof d.rationCardNumber !== "string") || (d.customerType !== undefined && !["retailer", "wholesaler"].includes(d.customerType)) || !validCustomer(d.customer) || !validCustomer(d.previousCustomer) ||
        !Array.isArray(d.cart) || !d.cart.every((line: { variant_id: number; quantity: number }) =>
          line && Number.isInteger(line.variant_id) && line.variant_id > 0 && typeof line.quantity === "number" && Number.isFinite(line.quantity) && line.quantity >= 0) ||
        !["cash", "card", "upi", "split"].includes(d.paymentMethod) ||
        !["customerMobile", "customerName", "customerAddress", "amountTendered", "splitCash", "splitCard", "splitUpi", "requestKey"].every(field => typeof d[field] === "string")) return null;
    return d as POSDraft;
  } catch { return null; }
}
