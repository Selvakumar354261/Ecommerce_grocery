import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useSearchParams } from "react-router-dom";
import { Button, Checkbox, Chip, Container, FormControlLabel, IconButton, MenuItem, Skeleton, TextField, Alert } from "@mui/material";
import ChevronLeft from "@mui/icons-material/ChevronLeft";
import ChevronRight from "@mui/icons-material/ChevronRight";
import NearMeOutlined from "@mui/icons-material/NearMeOutlined";
import LocalShippingOutlined from "@mui/icons-material/LocalShippingOutlined";
import StorefrontOutlined from "@mui/icons-material/StorefrontOutlined";
import { useQuery } from "@tanstack/react-query";
import { api } from "../lib/api";
import { useApp } from "../lib/context";
import type { Branch, Product } from "../lib/types";
import { FestivalBanner } from "../festive/Festive";
import { useFestival } from "../festive/motion";
import { CategoryArt, ProductArt } from "./ProductArt";
import { availableFirst, firstVariant, inStock, ProductCard } from "./ProductCard";
import { categoriesOf, categoryLink } from "./StoreHeader";
import { nextSaving } from "./quantity";
import { useScroller } from "./useScroller";
import { headline, includes, namer, sentence, wholeShop } from "../lib/offerText";
import { Ticket } from "../workspace/offers/OfferTicket";
import { useOffers } from "./useOffers";

const ALL = "/?view=all";
const hasSaving = (p: Product) => p.variants.some((v) => inStock(v) && nextSaving(v, 0));

/** Horizontal row that scrolls by touch, wheel or the arrow buttons. */
export function Rail({ title, to, products }: { title: string; to?: string; products: Product[] }) {
  const { track, edges, measure, slide } = useScroller(products.length);
  if (!products.length) return null;
  return (
    <section className="rail" aria-label={title}>
      <div className="rail-head"><h2>{title}</h2>{to && <Link to={to}>View all</Link>}</div>
      <div className="rail-body">
        {!edges.start && <IconButton className="rail-arrow left" aria-label={`Scroll ${title} back`} onClick={() => slide(-1)}><ChevronLeft /></IconButton>}
        <div className="rail-track" ref={track} onScroll={measure}>{products.map((p) => <ProductCard key={p.id} product={p} />)}</div>
        {!edges.end && <IconButton className="rail-arrow right" aria-label={`Scroll ${title} forward`} onClick={() => slide(1)}><ChevronRight /></IconButton>}
      </div>
    </section>
  );
}

function Banners({ savings, samples }: { savings: boolean; samples: Product[] }) {
  const track = useRef<HTMLDivElement>(null);
  const [current, setCurrent] = useState(0);
  const slides = [
    { key: "grains", title: "Quality grains from CHINNU", text: "Rice, oils, nuts, cattle feed and everyday essentials.", action: "Shop all products", to: ALL, art: <img src="/chinnu-logo-transparent.png" alt="" /> },
    ...(savings ? [{ key: "savings", title: "Buy more, pay less", text: "Lower prices on larger quantities, applied in your cart.", action: "See savings", to: "/?view=savings", art: <div className="banner-packs">{samples.map((p) => <ProductArt key={p.id} product={p} />)}</div> }] : []),
    { key: "delivery", title: "Home delivery or shop pickup", text: "Choose what suits you, then pick a branch at checkout.", action: "Find your branch", to: "/#branches", art: <LocalShippingOutlined /> },
  ];
  const show = (index: number) => track.current?.scrollTo({ left: index * track.current.clientWidth, behavior: "smooth" });
  return (
    <section className="banners" aria-label="Highlights">
      <div className="banner-track" ref={track} onScroll={(e) => setCurrent(Math.round(e.currentTarget.scrollLeft / e.currentTarget.clientWidth))}>
        {slides.map((s, i) => (
          <div className={"banner banner-" + s.key} key={s.key} inert={i !== current}>
            <div><h2>{s.title}</h2><p>{s.text}</p><Button component={Link} to={s.to} variant="contained">{s.action}</Button></div>
            <div className="banner-art">{s.art}</div>
          </div>
        ))}
      </div>
      <div className="banner-dots">{slides.map((s, i) => <button key={s.key} aria-label={`Show: ${s.title}`} aria-current={i === current} onClick={() => show(i)} />)}</div>
    </section>
  );
}

/** Running offers as tickets. Each one opens its own products. */
function OfferRow() {
  const { catalogue } = useApp(), offers = useOffers();
  const { track, edges, measure, slide } = useScroller(offers.length);
  if (!offers.length) return null;
  const names = namer(catalogue);
  return (
    <section className="rail shop-offers" aria-label="Offers">
      <div className="rail-head"><h2>Offers for you</h2></div>
      <div className="rail-body">
        {!edges.start && <IconButton className="rail-arrow left" aria-label="Scroll offers back" onClick={() => slide(-1)}><ChevronLeft /></IconButton>}
        <div className="rail-track" ref={track} onScroll={measure}>
          {offers.map((o) => <Link key={o.id} to={wholeShop(o) ? ALL : `/?offer=${o.id}`}><Ticket kind={o.discount_type} big={headline(o)} name={o.name}><p>{sentence(o, names)}</p>{o.customer_group === "new" && <small>For your first purchase</small>}{o.ends_at && <small>Until {new Date(o.ends_at).toLocaleDateString("en-IN", { day: "numeric", month: "long" })}</small>}</Ticket></Link>)}
        </div>
        {!edges.end && <IconButton className="rail-arrow right" aria-label="Scroll offers forward" onClick={() => slide(1)}><ChevronRight /></IconButton>}
      </div>
    </section>
  );
}

function Branches() {
  const branches = useQuery({ queryKey: ["public-branches"], queryFn: () => api<Branch[]>("/branches") });
  const { hash } = useLocation();
  // Branch cards load late, so scroll again once they have a height.
  useEffect(() => { if (hash === "#branches") document.getElementById("branches")?.scrollIntoView({ behavior: "smooth" }); }, [hash, branches.isPending]);
  return (
    <section id="branches" className="store-branches">
      <div className="rail-head"><h2>Our branches</h2></div>
      {branches.isError && <Alert severity="error">Branch locations could not be loaded.</Alert>}
      <div className="branch-list">
        {branches.isPending ? [1, 2, 3, 4].map((x) => <Skeleton key={x} variant="rounded" height={190} />) : branches.data?.map((b) => (
          <article key={b.id}>
            <h3><StorefrontOutlined />{b.name}</h3>
            <p>{b.address}</p>
            <p>Open {b.hours} · Delivers within {Number(b.radius_km)} km</p>
            <Chip size="small" label={b.accepting_orders ? "Accepting online orders" : "Online orders paused"} className={b.accepting_orders ? "open" : ""} />
            <Button size="small" startIcon={<NearMeOutlined />} href={`https://www.google.com/maps/search/?api=1&query=${b.latitude},${b.longitude}`} target="_blank" rel="noopener noreferrer">Directions</Button>
          </article>
        ))}
      </div>
    </section>
  );
}

/** With a big festival scene on top, the usual banners move below the categories so products stay close. */
function Home({ scene }: { scene: boolean }) {
  const { catalogue } = useApp();
  const { hash } = useLocation();
  useEffect(() => { if (hash === "#categories") document.getElementById("categories")?.scrollIntoView({ behavior: "smooth" }); }, [hash]);
  const categories = categoriesOf(catalogue);
  const savings = catalogue.filter(hasSaving);
  const buyable = (c: string) => catalogue.filter((p) => p.category === c && p.variants.some(inStock));
  // Rows show what can be bought now. Categories too small to fill a row share the last one.
  const large = categories.filter((c) => buyable(c).length >= 5);
  const rest = availableFirst(catalogue.filter((p) => !large.includes(p.category)));
  const banners = <Banners savings={savings.length > 0} samples={savings.slice(0, 2)} />;
  return (
    <>
      <h1 className="visually-hidden">CHINNU online shop</h1>
      {!scene && banners}
      <section id="categories" className="category-section">
        <div className="rail-head"><h2>Shop by category</h2><Link to={ALL}>All products</Link></div>
        <div className="category-tiles">
          {categories.map((c) => <Link key={c} to={categoryLink(c)}><CategoryArt category={c} /><span>{c}</span></Link>)}
        </div>
      </section>
      {scene && banners}
      <OfferRow />
      {savings.length >= 4 && <Rail title="Buy more, pay less" to="/?view=savings" products={savings.slice(0, 15)} />}
      {large.map((c) => <Rail key={c} title={c} to={categoryLink(c)} products={buyable(c).slice(0, 15)} />)}
      <Rail title={large.length ? "More to explore" : "Our products"} to={ALL} products={rest.slice(0, 20)} />
      <Branches />
    </>
  );
}

const PAGE = 40;
function Listing({ q, category, view, offer }: { q: string; category: string; view: string; offer: number }) {
  const { catalogue } = useApp(), deal = useOffers().find((o) => o.id === offer);
  const [sort, setSort] = useState("relevance"), [available, setAvailable] = useState(false), [shown, setShown] = useState(PAGE);
  useEffect(() => setShown(PAGE), [q, category, view, offer, sort, available]);
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const price = (p: Product) => Number(firstVariant(p)?.price || 0);
  const matches = catalogue.filter((p) => {
    if (!p.variants.length || (category && p.category !== category) || (deal && !includes(deal, p)) || (view === "savings" && !hasSaving(p)) || (available && !p.variants.some(inStock))) return false;
    const text = [p.code, p.name, p.category, p.description, ...p.variants.map((v) => v.sku)].join(" ").toLowerCase();
    return words.every((w) => text.includes(w));
  });
  const found = sort === "relevance" ? availableFirst(matches) : matches;
  if (sort === "relevance" && words.length) found.sort((a, b) => Number(b.name.toLowerCase().includes(words[0])) - Number(a.name.toLowerCase().includes(words[0])));
  if (sort === "low") found.sort((a, b) => price(a) - price(b));
  if (sort === "high") found.sort((a, b) => price(b) - price(a));
  if (sort === "name") found.sort((a, b) => a.name.localeCompare(b.name));
  const title = deal ? deal.name : q ? `Results for “${q.trim()}”` : view === "savings" ? "Buy more, pay less" : category || "All products";
  return (
    <div className="listing">
      <aside aria-label="Categories">
        <h2>Categories</h2>
        <Link to={ALL} aria-current={!category && !q && view === "all" ? "page" : undefined}>All products</Link>
        {categoriesOf(catalogue).map((c) => <Link key={c} to={categoryLink(c)} aria-current={c === category ? "page" : undefined}>{c}</Link>)}
      </aside>
      <div>
        <nav className="crumbs" aria-label="Breadcrumb"><Link to="/">Home</Link><span>/</span><span>{title}</span></nav>
        <div className="listing-head">
          <div><h1>{title}</h1><p role="status">{found.length} {found.length === 1 ? "product" : "products"}</p>{deal && <p className="listing-deal">{sentence(deal, namer(catalogue))} It is taken off at checkout.</p>}</div>
          <div className="listing-tools">
            <FormControlLabel control={<Checkbox size="small" checked={available} onChange={(e) => setAvailable(e.target.checked)} />} label="In stock only" />
            <TextField select size="small" label="Sort by" value={sort} onChange={(e) => setSort(e.target.value)}>
              <MenuItem value="relevance">Relevance</MenuItem><MenuItem value="low">Price: low to high</MenuItem><MenuItem value="high">Price: high to low</MenuItem><MenuItem value="name">Name: A to Z</MenuItem>
            </TextField>
          </div>
        </div>
        {found.length ? <div className="item-grid">{found.slice(0, shown).map((p) => <ProductCard key={p.id} product={p} />)}</div>
          : <div className="nothing"><h2>No products found</h2><p>Check the spelling, or try a shorter word.</p><Button component={Link} to={ALL} variant="contained">See all products</Button></div>}
        {found.length > shown && <div className="more"><Button variant="outlined" onClick={() => setShown(shown + PAGE)}>Show more products</Button></div>}
      </div>
    </div>
  );
}

export function StoreFooter() {
  return (
    <footer className="store-foot">
      <Container maxWidth="xl">
        <div><h2>CHINNU</h2><p>Modern rice mill, cattle feed and everyday essentials.</p></div>
        <small>Copyright © {new Date().getFullYear()} Chinnu Modern Rice Mills. All rights reserved.</small>
      </Container>
    </footer>
  );
}

export function Shop({ loading }: { loading: boolean }) {
  const [params] = useSearchParams();
  const { hash } = useLocation();
  const q = params.get("q") || "", category = params.get("category") || "", view = params.get("view") || "", offer = Number(params.get("offer")) || 0;
  const listing = !!(q.trim() || category || view || offer);
  const { festival, pending } = useFestival();
  useEffect(() => { if (!hash) window.scrollTo(0, 0); }, [listing, category, view, offer, hash]);
  return (
    <>
      {festival && !listing && <FestivalBanner festival={festival} />}
      <Container className="store" component="main" maxWidth="xl">
        {loading || pending ? <><Skeleton variant="rounded" height={260} /><div className="item-grid" style={{ marginTop: 24 }}>{[1, 2, 3, 4, 5, 6].map((x) => <Skeleton key={x} variant="rounded" height={330} />)}</div></>
          : listing ? <Listing q={q} category={category} view={view} offer={offer} /> : <Home scene={festival?.banner === "big"} />}
      </Container>
      <StoreFooter />
    </>
  );
}
