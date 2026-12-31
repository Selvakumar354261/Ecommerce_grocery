import { useEffect, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { Button, Container, Skeleton } from "@mui/material";
import LocalShippingOutlined from "@mui/icons-material/LocalShippingOutlined";
import StorefrontOutlined from "@mui/icons-material/StorefrontOutlined";
import { money, quantity } from "../lib/api";
import { useApp } from "../lib/context";
import type { Product } from "../lib/types";
import { photoUrl, ProductArt } from "./ProductArt";
import { availableFirst, firstVariant, inStock, QuantityControl, sizeName } from "./ProductCard";
import { Rail, StoreFooter } from "./Shop";
import { categoryLink } from "./StoreHeader";
import { unitPrice } from "./quantity";
import { namer, sentence } from "../lib/offerText";
import { offersFor, useOffers } from "./useOffers";

function Gallery({ product }: { product: Product }) {
  const photos = product.images || [], [picked, setPicked] = useState(photos[0]), shown = photos.includes(picked) ? picked : photos[0];
  return (
    <div className="product-gallery">
      <ProductArt key={shown} product={product} photo={shown} large />
      {photos.length > 1 && <div className="gallery-picks" role="group" aria-label="Photos">{photos.map((id, i) => <button type="button" key={id} aria-pressed={id === shown} aria-label={`Photo ${i + 1} of ${photos.length}`} onClick={() => setPicked(id)}><img src={photoUrl(id)} alt="" /></button>)}</div>}
    </div>
  );
}

export function ProductPage({ loading }: { loading: boolean }) {
  const { catalogue, cart } = useApp(), offers = useOffers();
  const id = Number(useParams().id);
  const [params, setParams] = useSearchParams();
  // Braces matter: newer browsers return a promise from scrollTo, which React rejects as a cleanup.
  useEffect(() => { window.scrollTo(0, 0); }, [id]);
  const product = catalogue.find((p) => p.id === id);
  const v = product?.variants.find((x) => x.id === Number(params.get("size"))) || (product && firstVariant(product));
  if (!product || !v)
    return (
      <Container className="store" component="main" maxWidth="xl">
        {loading ? <Skeleton variant="rounded" height={420} /> : <div className="nothing"><h1>This product is not available</h1><p>It may have been removed from the shop.</p><Button component={Link} to="/" variant="contained">Back to the shop</Button></div>}
      </Container>
    );
  const qty = cart.find((x) => x.variant_id === v.id)?.quantity || 0;
  const slabs = v.retail_price_slabs || [], deals = offersFor(offers, product, v.id), names = namer(catalogue);
  return (
    <>
      <Container className="store" component="main" maxWidth="xl">
        <nav className="crumbs" aria-label="Breadcrumb"><Link to="/">Home</Link><span>/</span><Link to={categoryLink(product.category)}>{product.category}</Link><span>/</span><span>{product.name}</span></nav>
        <div className="product-page">
          <Gallery key={product.id} product={product} />
          <div>
            <h1>{product.name}</h1>
            <div className="item-price"><strong>{money(unitPrice(v, qty))}</strong><span>/{v.unit}</span></div>
            <p className={inStock(v) ? "stock-yes" : "stock-no"}>{inStock(v) ? "In stock" : "Out of stock"}</p>
            {product.variants.length > 1 && <fieldset className="size-options"><legend>Choose a size</legend>
              {product.variants.map((x) => <label key={x.id} className={(x.id === v.id ? "chosen" : "") + (inStock(x) ? "" : " none")}><input type="radio" name="size" checked={x.id === v.id} onChange={() => setParams({ size: String(x.id) }, { replace: true })} /><b>{x.label}</b><span>{money(x.price)}/{x.unit}{!inStock(x) && " · Out of stock"}</span></label>)}
            </fieldset>}
            {product.variants.length === 1 && sizeName(v) && <p>{v.label}</p>}
            {deals.length > 0 && <ul className="page-offers" aria-label="Offers">{deals.map((o) => <li key={o.id}><strong>{o.name}</strong>{sentence(o, names)}</li>)}</ul>}
            {slabs.length > 0 && <table className="price-breaks"><caption>Buy more, pay less</caption><tbody>
              {slabs.map((s) => <tr key={s.from_qty}><th scope="row">{quantity(s.from_qty)} {v.unit} or more</th><td>{money(s.price)}/{v.unit}</td></tr>)}
            </tbody></table>}
            <div className="buy-row"><QuantityControl key={v.id} variant={v} name={product.name} large />{qty > 0 && <Button component={Link} to="/checkout" variant="contained">Go to cart</Button>}</div>
            <ul className="promises"><li><LocalShippingOutlined />Home delivery, cash on delivery</li><li><StorefrontOutlined />Or collect from a branch</li></ul>
            {product.description && <section><h2>About this product</h2><p>{product.description}</p></section>}
          </div>
        </div>
        <Rail title="You may also like" to={categoryLink(product.category)} products={availableFirst(catalogue.filter((p) => p.category === product.category && p.id !== product.id)).slice(0, 15)} />
      </Container>
      <StoreFooter />
    </>
  );
}
