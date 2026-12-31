import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate, useNavigationType, useSearchParams } from "react-router-dom";
import { AppBar, Badge, Button, Container, IconButton } from "@mui/material";
import SearchOutlined from "@mui/icons-material/SearchOutlined";
import CloseOutlined from "@mui/icons-material/CloseOutlined";
import ShoppingCartOutlined from "@mui/icons-material/ShoppingCartOutlined";
import PersonOutlined from "@mui/icons-material/PersonOutlined";
import HomeOutlined from "@mui/icons-material/HomeOutlined";
import GridViewOutlined from "@mui/icons-material/GridViewOutlined";
import ReceiptLongOutlined from "@mui/icons-material/ReceiptLongOutlined";
import StorefrontOutlined from "@mui/icons-material/StorefrontOutlined";
import { useApp } from "../lib/context";
import { useHeaderHeight } from "../lib/useHeaderHeight";

export const categoryLink = (name: string) => "/?" + new URLSearchParams({ category: name });
/** Largest categories first. */
export function categoriesOf(catalogue: { category: string }[]) {
  const counts = new Map<string, number>();
  catalogue.forEach((x) => counts.set(x.category, (counts.get(x.category) || 0) + 1));
  return [...counts.keys()].sort((a, b) => counts.get(b)! - counts.get(a)!);
}

function Search() {
  const [params] = useSearchParams();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const query = pathname === "/" ? params.get("q") || "" : "";
  const [text, setText] = useState(query);
  const input = useRef<HTMLInputElement>(null);
  const back = useNavigationType() === "POP";
  // Follow back/forward and category links, but never overwrite what is being typed.
  useEffect(() => { if (back || document.activeElement !== input.current) setText(query); }, [query, pathname, back]);
  const link = (value: string) => (value.trim() ? "/?" + new URLSearchParams({ q: value }) : "/");
  function type(value: string) {
    setText(value);
    // Results update while typing on the shop; other pages wait for Enter.
    // One history entry per search, so Back leaves the search. Read the live URL: a render may lag fast typing.
    if (pathname === "/") navigate(link(value), { replace: new URLSearchParams(window.location.search).has("q") });
  }
  return (
    <form className="store-search" role="search" onSubmit={(e) => { e.preventDefault(); if (text.trim()) navigate(link(text), { replace: pathname === "/" }); input.current?.blur(); }}>
      <SearchOutlined />
      <input ref={input} type="text" enterKeyHint="search" aria-label="Search products" placeholder="Search rice, oil, nuts…" value={text} onChange={(e) => type(e.target.value)} onBlur={() => { if (pathname === "/") setText(query); }} />
      {text && <IconButton size="small" aria-label="Clear search" onClick={() => { type(""); input.current?.focus(); }}><CloseOutlined fontSize="small" /></IconButton>}
    </form>
  );
}

export function StoreHeader() {
  const ref = useHeaderHeight();
  const { user, signOut, cart } = useApp();
  const { pathname, hash } = useLocation();
  const staff = !!user?.permissions.includes("workspace");
  const orders = !!user?.permissions.includes("orders.self");
  const tab = pathname === "/checkout" ? "cart" : pathname.startsWith("/orders") || pathname === "/login" ? "account" : hash === "#categories" ? "categories" : pathname === "/" ? "home" : "";
  const items = [
    { id: "home", to: "/", label: "Home", icon: <HomeOutlined /> },
    { id: "categories", to: "/#categories", label: "Categories", icon: <GridViewOutlined /> },
    orders ? { id: "account", to: "/orders", label: "Orders", icon: <ReceiptLongOutlined /> }
      : staff ? { id: "account", to: "/workspace", label: "Workspace", icon: <StorefrontOutlined /> }
      : { id: "account", to: "/login", label: "Sign in", icon: <PersonOutlined /> },
    { id: "cart", to: "/checkout", label: "Cart", icon: <Badge badgeContent={cart.length} color="warning"><ShoppingCartOutlined /></Badge> },
  ];
  return (
    <>
      <AppBar ref={ref} position="sticky" elevation={0} className="store-header">
        <Container maxWidth="xl" className="store-bar">
          <Link to="/" className="store-logo" aria-label="CHINNU home"><img src="/chinnu-logo-transparent.png" alt="CHINNU" /></Link>
          <Search />
          <nav className="store-actions" aria-label="Account">
            {orders && <Button color="inherit" component={Link} to="/orders" className="wide-only" startIcon={<ReceiptLongOutlined />}>My orders</Button>}
            {staff && <Button color="inherit" component={Link} to="/workspace" className="wide-only" startIcon={<StorefrontOutlined />}>Workspace</Button>}
            {user ? <Button color="inherit" onClick={() => void signOut()}>Sign out</Button> : <Button color="inherit" component={Link} to="/login" className="wide-only" startIcon={<PersonOutlined />}>Sign in</Button>}
            <Button color="inherit" component={Link} to="/checkout" className="wide-only" startIcon={<Badge badgeContent={cart.length} color="warning"><ShoppingCartOutlined /></Badge>} aria-label={`Cart, ${cart.length} items`}>Cart</Button>
          </nav>
        </Container>
      </AppBar>
      <nav className="bottom-nav" aria-label="Main">
        {items.map((x) => <Link key={x.id} to={x.to} aria-current={tab === x.id ? "page" : undefined}>{x.icon}{x.label}</Link>)}
      </nav>
    </>
  );
}
