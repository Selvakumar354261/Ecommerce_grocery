import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { createPortal } from "react-dom";
import { Alert, Button, Chip, Drawer, IconButton, MenuItem, TextField, Tooltip } from "@mui/material";
import KeyboardDoubleArrowRight from "@mui/icons-material/KeyboardDoubleArrowRight";
import SearchOutlined from "@mui/icons-material/SearchOutlined";
import CloseOutlined from "@mui/icons-material/CloseOutlined";
import LogoutOutlined from "@mui/icons-material/LogoutOutlined";
import StorefrontOutlined from "@mui/icons-material/StorefrontOutlined";
import MenuOutlined from "@mui/icons-material/MenuOutlined";
import { useQuery } from "@tanstack/react-query";
import { api } from "./api";
import { useApp } from "./context";
import type { Branch, Dashboard } from "./types";
import DeliveryManagement from "./DeliveryManagement";
import Offers from "./Offers";
import VehicleManagement from "./VehicleManagement";
import CashierSalary from "./CashierSalary";
import { canOpen, menuFor } from "./workspace/navigation";
import { DashboardPage } from "./workspace/DashboardPage";
import { POS } from "./workspace/POS";
import { BranchOrders } from "./workspace/BranchOrders";
import { Inventory } from "./workspace/Inventory";
import { Sales } from "./workspace/Sales";
import { Transfers } from "./workspace/Transfers";
import { Expenses } from "./workspace/Expenses";
import { Purchases } from "./workspace/Purchases";
import { Products } from "./workspace/Products";
import { Branches } from "./workspace/Branches";
import { Users } from "./workspace/Users";
import { Customers } from "./workspace/Customers";
import { Settings } from "./workspace/Settings";
import { AuditPage } from "./workspace/AuditPage";
import { Shifts } from "./workspace/Shifts";
import { Festivals } from "./workspace/Festivals";
import { StockCounts } from "./workspace/StockCounts";

const NARROW_MENU = "chinnu-narrow-menu";
/** Full menu width minus icon width. Same number as --menu-shift in green-theme.css. */
const MENU_SHIFT = 164;

export function Operations() {
  const [headerSlot, setHeaderSlot] = useState<HTMLElement | null>(null);
  useEffect(() => { setHeaderSlot(document.getElementById("workspace-header-slot")); }, []);
  const { user, signOut } = useApp();
  const allowed = user?.workspace_pages || [];
  const path = useLocation().pathname.split("/")[2] || allowed[0] || "";
  const navigate = useNavigate();
  const branches = useQuery({
    queryKey: ["branches"],
    queryFn: () => api<Branch[]>("/branches"),
  });
  const [branch, setBranch] = useState(user?.branch_id || 0);
  const can = (permission: string) => !!user?.permissions.includes(permission);
  const admin = can("branch.switch");
  const menu = menuFor(user);
  const nav = menu.flatMap((group) => group.items);
  const [menuOpen, setMenuOpen] = useState(false);
  useEffect(() => { setMenuOpen(false); window.scrollTo(0, 0); }, [path]);
  const [narrow, setNarrow] = useState(() => { try { return localStorage.getItem(NARROW_MENU) !== "0"; } catch { return true; } });
  const [find, setFind] = useState("");
  const scroller = useRef<HTMLElement>(null);
  // Keep the current page visible when the list is longer than the screen.
  useEffect(() => {
    setFind("");
    const list = scroller.current, item = list?.querySelector<HTMLElement>(".active");
    if (list && item && (item.offsetTop < list.scrollTop || item.offsetTop + item.offsetHeight > list.scrollTop + list.clientHeight)) list.scrollTop = item.offsetTop - (list.clientHeight - item.offsetHeight) / 2;
  }, [path]);
  const frame = useRef<HTMLDivElement>(null), main = useRef<HTMLElement>(null);
  const shown = useRef(narrow), glide = useRef<Animation | null>(null), settle = useRef(0);
  /**
   * Slides the menu. The class changes at once and React catches up afterwards, so a slow computer starts
   * moving on the click. The page takes its new width once, then glides, instead of resizing on every frame.
   */
  function slideMenu(next: boolean) {
    if (shown.current === next || !frame.current || !main.current) return;
    shown.current = next;
    const box = frame.current;
    box.classList.toggle("menu-narrow", next);
    glide.current?.cancel();
    const pinnedBar = main.current.querySelector(".till-bar");
    if (window.matchMedia("(min-width: 901px) and (prefers-reduced-motion: no-preference)").matches && !(pinnedBar && getComputedStyle(pinnedBar).display !== "none")) {
      box.style.overflowX = "clip";
      const motion = main.current.animate([{ transform: `translateX(${next ? MENU_SHIFT : -MENU_SHIFT}px)` }, { transform: "none" }], { duration: 340, easing: "cubic-bezier(.3, 0, .1, 1)" });
      motion.onfinish = () => { box.style.overflowX = ""; };
      glide.current = motion;
    }
    window.clearTimeout(settle.current);
    settle.current = window.setTimeout(() => setNarrow(next), 380);
  }
  function toggleMenu() {
    const next = !shown.current;
    setFind("");
    slideMenu(next);
    try { localStorage.setItem(NARROW_MENU, next ? "1" : "0"); } catch { /* The choice then lasts until reload. */ }
  }
  // Same request as the dashboard's first view, so the two share one cached answer.
  const overview = useQuery({
    queryKey: ["dashboard", branch, 7],
    queryFn: () => api<Dashboard>("/dashboard?days=7" + (branch ? `&branch_id=${branch}` : "")),
    enabled: canOpen(user, "dashboard") && canOpen(user, "inventory"),
    refetchInterval: 60000,
  });
  const low = overview.data?.low_stock || 0;
  const here = branches.data?.find((b) => b.id === branch);
  // Kept between renders, so opening the menu does not redraw the whole page.
  const branchList = branches.data;
  const page = useMemo(() => !canOpen(user, path) ? (
          <Alert severity="warning">
            This screen is not available for your role.
          </Alert>
        ) : path === "dashboard" ? (
          <DashboardPage branch={branch} />
        ) : path === "vehicles" ? (
          <VehicleManagement branch={branch} />
        ) : path === "pos" ? (
          <POS key={branch} branch={branch} />
        ) : path === "shifts" ? (
          <Shifts branch={branch} />
        ) : path === "salaries" ? (
          <CashierSalary branch={branch} />
        ) : path === "counts" ? (
          <StockCounts branch={branch} />
        ) : path === "orders" ? (
          <BranchOrders branch={branch} />
        ) : path === "deliveries" ? (
          <DeliveryManagement branch={branch} />
        ) : path === "inventory" ? (
          <Inventory branch={branch} />
        ) : path === "transfers" ? (
          <Transfers branch={branch} branches={branchList || []} />
        ) : path === "purchases" ? (
          <Purchases branch={branch} />
        ) : path === "expenses" ? (
          <Expenses branch={branch} />
        ) : path === "sales" ? (
          <Sales branch={branch} />
        ) : path === "products" ? (
          <Products />
        ) : path === "offers" ? (
          <Offers branches={branchList||[]}/>
        ) : path === "branches" ? (
          <Branches branches={branchList || []} />
        ) : path === "users" ? (
          <Users branches={branchList || []} selectedBranch={branch} />
        ) : path === "customers" ? (
          <Customers />
        ) : path === "festivals" ? (
          <Festivals />
        ) : path === "settings" ? (
          <Settings />
        ) : (
          <AuditPage />
        ), [path, branch, branchList, user]);
  const words = find.trim().toLowerCase();
  const matches = menu.flatMap((group) => group.items.filter((n) => `${n.name} ${group.label}`.toLowerCase().includes(words)));
  const settings = nav.find((n) => n.id === "settings");
  const item = (n: (typeof nav)[number], iconsOnly: boolean) => {
    const name = n.name + (n.id === "inventory" && low ? `, ${low} to restock` : "");
    return (
      <Tooltip key={n.id} title={iconsOnly ? name : ""} placement="right">
        <Link
          to={"/workspace/" + n.id}
          className={"nav-item " + (path === n.id ? "active" : "")}
          aria-label={name}
          aria-current={path === n.id ? "page" : undefined}
          onClick={() => { setMenuOpen(false); setFind(""); }}
        >
          {n.icon}
          <span className="nav-name">{n.name}</span>
          {n.id === "inventory" && low > 0 && <><span className="nav-dot" /><span className="nav-badge">{low > 99 ? "99+" : low}</span></>}
        </Link>
      </Tooltip>
    );
  };
  /**
   * Icons only when narrow; each name then shows as a tooltip. The phone drawer is always full.
   * Both states keep the same elements in the same places, so CSS can slide between them.
   */
  const sidebar = (iconsOnly: boolean, drawer = false) => (
    <div className="sidebar-panel">
      <div className="sidebar-head">
        <span className="sidebar-tile"><StorefrontOutlined /></span>
        <div aria-hidden={iconsOnly}>
          <strong>{here?.name || (admin ? "All branches" : "Your branch")}</strong>
          <small>{user?.name} · <span>{user?.role}</span></small>
        </div>
        {drawer && <IconButton aria-label="Close menu" onClick={() => setMenuOpen(false)}><CloseOutlined /></IconButton>}
      </div>
      <form className="sidebar-find" role="search" onSubmit={(e) => { e.preventDefault(); if (words && matches[0]) { setMenuOpen(false); setFind(""); navigate("/workspace/" + matches[0].id); } }}>
        <Tooltip title={iconsOnly ? "Find a page" : ""} placement="right">
          <button type="button" aria-label="Find a page" onClick={(e) => { if (iconsOnly) slideMenu(false); e.currentTarget.form?.querySelector("input")?.focus({ preventScroll: true }); }}><SearchOutlined /></button>
        </Tooltip>
        <input tabIndex={iconsOnly ? -1 : 0} aria-hidden={iconsOnly} aria-label="Page name" placeholder="Find a page" value={find} onChange={(e) => setFind(e.target.value)} onKeyDown={(e) => { if (e.key === "Escape" && find) { e.stopPropagation(); setFind(""); } }} />
      </form>
      <nav aria-label="Workspace" className="sidebar-nav" ref={drawer ? undefined : scroller}>
        {words ? (matches.length ? matches.map((n) => item(n, iconsOnly)) : <p role="status">No page found</p>) : menu.map((group) => {
          const items = group.items.filter((n) => n !== settings);
          return items.length > 0 && (
            <div className="nav-group" key={group.label}>
              {group.label && <div className="sidebar-label">{group.label}</div>}
              {items.map((n) => item(n, iconsOnly))}
            </div>
          );
        })}
      </nav>
      <div className="sidebar-foot">
        {settings && item(settings, iconsOnly)}
        <Tooltip title={iconsOnly ? "Sign out" : ""} placement="right">
          <button type="button" className="nav-item" aria-label="Sign out of workspace" onClick={() => void signOut()}><LogoutOutlined /><span className="nav-name">Sign out</span></button>
        </Tooltip>
      </div>
    </div>
  );
  return (
    <div ref={frame} className={"workspace" + (narrow ? " menu-narrow" : "")}>
      <aside className="sidebar">
        {sidebar(narrow)}
        <Tooltip title={narrow ? "Show full menu" : "Show icons only"} placement="right">
          <IconButton className="sidebar-toggle" aria-label={narrow ? "Show full menu" : "Show icons only"} aria-expanded={!narrow} onClick={toggleMenu}><KeyboardDoubleArrowRight /></IconButton>
        </Tooltip>
      </aside>
      <Drawer open={menuOpen} onClose={() => { setMenuOpen(false); setFind(""); }} className="workspace workspace-drawer" transitionDuration={{ enter: 320, exit: 260 }} slotProps={{ paper: { className: "drawer-menu" } }}>
        {sidebar(false, true)}
      </Drawer>
      <main className="workspace-main" ref={main}>
        {headerSlot && createPortal(<div className="workspace-header-details">
          <div>
            <Button className="menu-button" variant="outlined" startIcon={<MenuOutlined />} onClick={() => setMenuOpen(true)}>Menu</Button>
            {!admin && <strong>
              {branches.data?.find((b) => b.id === branch)?.name || "Branch workspace"}
            </strong>}
          </div>
          {admin && (
            <TextField
              select
              size="small"
              label="Branch"
              value={branch}
              onChange={(e) => setBranch(Number(e.target.value))}
              sx={{ minWidth: 195 }}
            >
              <MenuItem value={0}>All branches</MenuItem>
              {branches.data?.map((b) => (
                <MenuItem key={b.id} value={b.id}>
                  {b.name}
                </MenuItem>
              ))}
            </TextField>
          )}
          <Chip
            className="header-date"
            label={new Date().toLocaleDateString("en-IN", {
              day: "numeric",
              month: "short",
              year: "numeric",
            })}
            variant="outlined"
          />
        </div>, headerSlot)}
        {branches.isError && (
          <Alert severity="error">{branches.error.message}</Alert>
        )}
        {page}
      </main>
    </div>
  );
}
