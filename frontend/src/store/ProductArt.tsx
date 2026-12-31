import { useState } from "react";
import type { Product } from "../lib/types";
import { categoryLook, look, type Look } from "./art";

const CREAM = "#fffaf0", INK = "#14301f";

function Label({ x = 60, y, art, width, color = INK }: { x?: number; y: number; art: Look; width: number; color?: string }) {
  const fit = Math.min(11, (width / Math.max(art.word.length, 1)) * 1.45);
  return (
    <g textAnchor="middle" fontWeight="800" fill={color}>
      {art.size && <text x={x} y={y} fontSize={Math.min(20, (width / art.size.length) * 1.7)}>{art.size}</text>}
      {art.word && <text x={x} y={y + (art.size ? 13 : 0)} fontSize={fit}>{art.word}</text>}
    </g>
  );
}

function Drawing({ art }: { art: Look }) {
  const { color, pack } = art;
  if (pack === "sack") {
    // Heavier bags are drawn larger, so 5 kg and 75 kg look different at a glance.
    const scale = art.amount && art.amount < 26 ? (art.amount <= 5 ? 0.72 : 0.84) : art.amount >= 50 ? 1 : 0.92;
    return (
      <g transform={`translate(${60 * (1 - scale)} ${112 * (1 - scale)}) scale(${scale})`}>
        <path d="M27 12Q60 19 93 12Q89 24 94 38Q101 76 94 108Q60 115 26 108Q19 76 26 38Q31 24 27 12Z" fill={CREAM} stroke={color} strokeWidth="2" />
        <path d="M30 23Q60 29 90 23" fill="none" stroke={color} strokeWidth="2" strokeDasharray="4 3" />
        <path d="M23.5 46Q60 52 96.5 46Q99 70 96.5 90Q60 96 23.5 90Q21 70 23.5 46Z" fill={color} />
        <Label art={art} y={art.size ? 70 : 74} width={64} color="#fff" />
      </g>
    );
  }
  if (pack === "packet")
    return (
      <>
        <path d="M30 14H90L87 24Q93 62 87 100L90 110H30L33 100Q27 62 33 24Z" fill={color} />
        <path d="M33 24H87M33 100H87" stroke="#fff" strokeWidth="1.5" strokeDasharray="3 2" />
        <rect x="35" y="42" width="50" height="40" rx="6" fill={CREAM} />
        <Label art={art} y={art.size ? 62 : 66} width={44} />
      </>
    );
  if (pack === "bottle")
    return (
      <>
        <rect x="49" y="6" width="22" height="13" rx="3" fill={color} />
        <path d="M51 19H69V29Q88 36 88 52V104Q88 112 80 112H40Q32 112 32 104V52Q32 36 51 29Z" fill="#f6c445" stroke={color} strokeWidth="2" />
        <rect x="33" y="56" width="54" height="38" fill={CREAM} />
        <Label art={art} y={art.size ? 75 : 79} width={46} />
      </>
    );
  if (pack === "can")
    return (
      <>
        <rect x="74" y="6" width="17" height="11" rx="3" fill={color} />
        <path d="M30 32L44 16H94Q100 16 100 24V104Q100 112 92 112H28Q20 112 20 104V42Q20 36 30 32Z" fill="#f6c445" stroke={color} strokeWidth="2" />
        <path d="M46 26H68V34H39Z" fill="#fdf1c7" stroke={color} strokeWidth="2" />
        <rect x="28" y="52" width="64" height="44" rx="5" fill={CREAM} />
        <Label art={art} y={art.size ? 73 : 78} width={54} />
      </>
    );
  if (pack === "tin")
    return (
      <>
        <path d="M46 14Q60 2 74 14" fill="none" stroke={color} strokeWidth="4" />
        <path d="M24 24L34 13H86L96 24Z" fill="#e8d9a8" stroke={color} strokeWidth="2" />
        <rect x="24" y="24" width="72" height="88" rx="3" fill="#f6c445" stroke={color} strokeWidth="2" />
        <path d="M24 36H96M24 100H96" stroke={color} strokeWidth="1.5" />
        <rect x="31" y="46" width="58" height="44" rx="4" fill={CREAM} />
        <Label art={art} y={art.size ? 67 : 72} width={52} />
      </>
    );
  if (pack === "bowl")
    return (
      <>
        <path d="M18 60Q34 26 60 22Q86 26 102 60Z" fill={CREAM} stroke={color} strokeWidth="2" />
        <path d="M44 44l5-3M58 33l5 3M72 45l5-3M34 54l5-2M54 53l5 2M84 54l4 2M66 56l4-3" stroke={color} strokeWidth="2.5" strokeLinecap="round" />
        <path d="M12 60H108Q106 90 84 104H36Q14 90 12 60Z" fill={color} />
        <Label art={{ ...art, size: "", word: art.word || art.size }} y={83} width={64} color="#fff" />
      </>
    );
  return (
    <>
      <path d="M22 50H98V108H22Z" fill={pack === "gift" ? "#fff" : "#e9d3ae"} stroke={color} strokeWidth="2" />
      <path d="M17 34H103V52H17Z" fill={color} />
      {pack === "gift" ? <path d="M54 34H66V108H54ZM60 34Q36 30 40 18Q50 10 60 34Q70 10 80 18Q84 30 60 34Z" fill={color} stroke="#fff" strokeWidth="1.5" />
        : <path d="M52 34H68V66H52Z" fill="#f7ead0" />}
    </>
  );
}

function Art({ art }: { art: Look }) {
  return <div className="product-art" style={{ background: art.tint }} aria-hidden="true"><svg viewBox="0 0 120 120"><Drawing art={art} /></svg></div>;
}

export const photoUrl = (id: number, size: "small" | "large" = "small") => `/api/v1/product-images/${id}/${size}`;

/** The product's photo, or a drawing while it has none or the photo cannot be loaded. */
export function ProductArt({ product, photo = product.images?.[0], large = false }: { product: Product; photo?: number; large?: boolean }) {
  const [broken, setBroken] = useState<number | null>(null), v = product.variants[0];
  if (photo && photo !== broken) return <div className="product-art photo"><img src={photoUrl(photo, large ? "large" : "small")} alt={large ? product.name : ""} loading={large ? "eager" : "lazy"} decoding="async" onError={() => setBroken(photo)} /></div>;
  return <Art art={look({ name: product.name, category: product.category, unit: v?.unit, label: v?.label })} />;
}
export const CategoryArt = ({ category }: { category: string }) => <Art art={categoryLook(category)} />;
