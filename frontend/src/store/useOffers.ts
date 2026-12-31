import { useQuery } from "@tanstack/react-query";
import { api } from "../lib/api";
import { includes, wholeShop, type PublicOffer } from "../lib/offerText";
import type { Product } from "../lib/types";

const none: PublicOffer[] = [];
/** Running offers anyone may see. The shop works the same without them. */
export const useOffers = () => useQuery({ queryKey: ["offers"], queryFn: () => api<PublicOffer[]>("/offers"), staleTime: 60000 }).data ?? none;
/** Offers about this product. Whole-shop offers are shown once at the top instead of on every product. */
export const offersFor = (offers: PublicOffer[], product: Product, size?: number) => offers.filter((o) => !wholeShop(o) && includes(o, product, size));
