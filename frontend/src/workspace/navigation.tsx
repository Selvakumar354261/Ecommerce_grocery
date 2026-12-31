import DashboardOutlined from "@mui/icons-material/DashboardOutlined";
import AssessmentOutlined from "@mui/icons-material/AssessmentOutlined";
import PointOfSaleOutlined from "@mui/icons-material/PointOfSaleOutlined";
import ScheduleOutlined from "@mui/icons-material/ScheduleOutlined";
import PaymentsOutlined from "@mui/icons-material/PaymentsOutlined";
import ShoppingBagOutlined from "@mui/icons-material/ShoppingBagOutlined";
import DeliveryDiningOutlined from "@mui/icons-material/DeliveryDiningOutlined";
import Inventory2Outlined from "@mui/icons-material/Inventory2Outlined";
import FactCheckOutlined from "@mui/icons-material/FactCheckOutlined";
import SwapHorizOutlined from "@mui/icons-material/SwapHorizOutlined";
import AddShoppingCartOutlined from "@mui/icons-material/AddShoppingCartOutlined";
import ReceiptLongOutlined from "@mui/icons-material/ReceiptLongOutlined";
import CategoryOutlined from "@mui/icons-material/CategoryOutlined";
import LocalOfferOutlined from "@mui/icons-material/LocalOfferOutlined";
import StorefrontOutlined from "@mui/icons-material/StorefrontOutlined";
import BadgeOutlined from "@mui/icons-material/BadgeOutlined";
import PeopleOutline from "@mui/icons-material/PeopleOutline";
import SettingsOutlined from "@mui/icons-material/SettingsOutlined";
import HistoryOutlined from "@mui/icons-material/HistoryOutlined";
import LocalShippingOutlined from "@mui/icons-material/LocalShippingOutlined";
import AccountBalanceWalletOutlined from "@mui/icons-material/AccountBalanceWalletOutlined";
import CelebrationOutlined from "@mui/icons-material/CelebrationOutlined";
import type { User } from "../lib/types";

type NavItem = { id: string; name: string; icon: React.ReactNode };

const groups: { label: string; items: NavItem[] }[] = [
  {
    label: "",
    items: [
      { id: "dashboard", name: "Overview", icon: <DashboardOutlined /> },
      { id: "vehicles", name: "Vehicle management", icon: <LocalShippingOutlined /> },
      { id: "pos", name: "Point of sale", icon: <PointOfSaleOutlined /> },
    ],
  },
  {
    label: "Sales",
    items: [
      { id: "reports", name: "Sales & reports", icon: <AssessmentOutlined /> },
      { id: "sales", name: "Sales & receipts", icon: <ReceiptLongOutlined /> },
      { id: "orders", name: "Online orders", icon: <ShoppingBagOutlined /> },
      { id: "deliveries", name: "Delivery management", icon: <DeliveryDiningOutlined /> },
      { id: "customers", name: "Customers", icon: <PeopleOutline /> },
      { id: "offers", name: "Offers", icon: <LocalOfferOutlined /> },
    ],
  },
  {
    label: "Stock",
    items: [
      { id: "products", name: "Products", icon: <CategoryOutlined /> },
      { id: "inventory", name: "Inventory", icon: <Inventory2Outlined /> },
      { id: "purchases", name: "Purchases", icon: <AddShoppingCartOutlined /> },
      { id: "transfers", name: "Stock transfers", icon: <SwapHorizOutlined /> },
      { id: "counts", name: "Stock counts", icon: <FactCheckOutlined /> },
    ],
  },
  {
    label: "Team",
    items: [
      { id: "shifts", name: "Cashier shifts", icon: <ScheduleOutlined /> },
      { id: "salaries", name: "Cashier salary", icon: <PaymentsOutlined /> },
      { id: "users", name: "People & access", icon: <BadgeOutlined /> },
    ],
  },
  {
    label: "Business",
    items: [
      { id: "expenses", name: "Expenses", icon: <AccountBalanceWalletOutlined /> },
      { id: "branches", name: "Branches", icon: <StorefrontOutlined /> },
      { id: "festivals", name: "Festive animations", icon: <CelebrationOutlined /> },
      { id: "settings", name: "Settings", icon: <SettingsOutlined /> },
      { id: "audit", name: "Audit history", icon: <HistoryOutlined /> },
    ],
  },
];

// Temporary navigation visibility only; feature code, backend permissions and data are retained.
const hiddenTabs = new Set(["audit"]);

/** Menu groups this user can open. Use canOpen before linking to a screen. */
export function menuFor(user: User | null) {
  const allowed = user?.workspace_pages || [];
  return groups
    .map((group) => ({
      ...group,
      items: group.items.filter((x) => allowed.includes(x.id) && !hiddenTabs.has(x.id)),
    }))
    .filter((group) => group.items.length);
}

export const canOpen = (user: User | null, page: string) =>
  menuFor(user).some((group) => group.items.some((x) => x.id === page));
