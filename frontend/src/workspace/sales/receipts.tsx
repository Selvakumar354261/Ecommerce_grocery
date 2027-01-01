import { Button, Dialog, DialogActions, DialogContent, DialogTitle, Divider, Typography } from "@mui/material";
import { money, quantity, date } from "../../lib/api";
import type { Order, Sale } from "../../lib/types";
import { OrderPaymentSummary } from "../../components/OrderPayment";

export function Receipt({
  receipt,
  close,
}: {
  receipt: Sale | null;
  close: () => void;
}) {
  return (
    <Dialog open={!!receipt} onClose={close} maxWidth="xs" fullWidth>
      <DialogTitle>Sale receipt</DialogTitle>
      <DialogContent>
        {receipt && (
          <div className="print-receipt">
            <h2>CHINNU</h2>
            <p>
              {receipt.branch_name}
              <br />
              {receipt.branch_gstin && <>GSTIN {receipt.branch_gstin}<br /></>}
              {receipt.number}
              <br />
              {date(receipt.created_at)}
              <br />
              {receipt.customer_name} · {receipt.customer_code}
            </p>
            <Divider sx={{ my: 2 }} />
            {receipt.items.map((i) => (
              <div key={i.id} className="total-line">
                <span>
                  {i.name}
                  <br />
                  <small>
                    {quantity(i.quantity)} {i.unit} × {money(i.price)}
                  </small>
                </span>
                {/* Saved item amounts are after discounts; the bill shows the shelf amount and takes discounts off below. */}
                <strong>{money(Number(i.line_total) + Number(i.offer_discount || 0) + Number(i.reward_discount || 0))}</strong>
              </div>
            ))}
            <Divider sx={{ my: 2 }} />
            {Number(receipt.offer_discount || 0) + Number(receipt.reward_discount || 0) > 0 && <div className="total-line"><span>Subtotal</span><strong>{money(receipt.subtotal || receipt.total)}</strong></div>}
            {Number(receipt.offer_discount || 0) > 0 && <div className="total-line"><span>Offer: {receipt.offer_name}{receipt.voucher_code && ` (${receipt.voucher_code})`}</span><strong>−{money(receipt.offer_discount || 0)}</strong></div>}
            {Number(receipt.reward_discount || 0) > 0 && <div className="total-line"><span>Reward discount</span><strong>−{money(receipt.reward_discount || 0)}</strong></div>}
            <div className="total-line">
              <strong>
                Amount paid · {Number(receipt.total)===0 ? "REWARDS" : receipt.payment_method.toUpperCase()}
              </strong>
              <strong>{money(receipt.total)}</strong>
            </div>
            {receipt.payments.map((payment) => (
              <div className="total-line" key={payment.method}>
                <span>{payment.method.toUpperCase()}</span>
                <strong>{money(payment.amount)}</strong>
              </div>
            ))}
            {receipt.payments.some((payment) => payment.method === "cash") && (
              <>
                <div className="total-line">
                  <span>Cash received</span>
                  <strong>
                    {money(receipt.amount_tendered || receipt.total)}
                  </strong>
                </div>
                <div className="total-line">
                  <span>Balance returned</span>
                  <strong>{money(receipt.change_due)}</strong>
                </div>
              </>
            )}
            <p>Thank you for shopping with CHINNU.</p>
          </div>
        )}
      </DialogContent>
      <DialogActions>
        <Button onClick={close}>Close</Button>
        <Button onClick={() => window.print()} variant="contained">
          Print receipt
        </Button>
      </DialogActions>
    </Dialog>
  );
}

export function OnlineReceipt({
  order,
  close,
}: {
  order: Order | null;
  close: () => void;
}) {
  return (
    <Dialog open={!!order} onClose={close} maxWidth="xs" fullWidth>
      <DialogTitle>Online sales receipt</DialogTitle>
      <DialogContent>
        {order && (
          <div className="print-receipt">
            <h2>CHINNU</h2>
            <p>
              {order.branch_name}
              <br />
              {order.branch_gstin && <>GSTIN {order.branch_gstin}<br /></>}
              {order.number}
              <br />
              {date(order.created_at)}
              <br />
              {order.customer_name}
            </p>
            <Divider sx={{ my: 2 }} />
            {order.items.map((i) => (
              <div key={i.id} className="total-line">
                <span>
                  {i.name}
                  <br />
                  <small>
                    {quantity(i.quantity)} {i.unit} × {money(i.price)}
                  </small>
                </span>
                <strong>{money(i.line_total)}</strong>
              </div>
            ))}
            <Divider sx={{ my: 2 }} />
            {Number(order.discount||0)>0&&<div className="total-line"><span>{order.offer_name||'Offer discount'}</span><strong>-{money(order.discount||0)}</strong></div>}
            <div className="total-line">
              <span>Delivery charge</span>
              <strong>{money(order.delivery_fee)}</strong>
            </div>
            <div className="total-line">
              <strong>Total paid · ONLINE</strong>
              <strong>{money(order.total)}</strong>
            </div>
            {order.payment_collection && <OrderPaymentSummary collection={order.payment_collection} />}
            <p>
              {order.method === "delivery"
                ? `Delivered to: ${order.address}`
                : "Shop pickup"}
              <br />
              Thank you for shopping with CHINNU.
            </p>
          </div>
        )}
      </DialogContent>
      <DialogActions>
        <Button onClick={close}>Close</Button>
        <Button onClick={() => window.print()} variant="contained">
          Print receipt
        </Button>
      </DialogActions>
    </Dialog>
  );
}

export type ReturnExchangeResult = {
  id: number;
  number: string;
  original_receipt: string;
  branch_name: string;
  branch_gstin?: string;
  customer_name: string;
  customer_code: string;
  kind: string;
  returned_items: {
    name: string;
    quantity: string;
    unit: string;
    line_total: string;
    condition: string;
  }[];
  replacement_items: {
    name: string;
    quantity: string;
    unit: string;
    line_total: string;
  }[];
  return_total: string;
  replacement_total: string;
  amount_due: string;
  refund_due: string;
  settlement_method: string;
  amount_tendered: string | null;
  change_due: string;
  reason: string;
  created_at: string;
};

export type ExchangeQuote = {
  return_total: string;
  reward_restored?: string;
  replacement_total: string;
  amount_due: string;
  refund_due: string;
  fingerprint: string;
};

export function ExchangeReceipt({
  receipt,
  close,
}: {
  receipt: ReturnExchangeResult | null;
  close: () => void;
}) {
  return (
    <Dialog open={!!receipt} onClose={close} fullWidth maxWidth="sm">
      <DialogTitle>
        {receipt?.kind === "exchange" ? "Exchange receipt" : "Return receipt"}
      </DialogTitle>
      <DialogContent>
        {receipt && (
          <div className="print-receipt">
            <h2>CHINNU</h2>
            <p>
              {receipt.number}
              <br />
              {receipt.branch_gstin && <>{receipt.branch_name}<br />GSTIN {receipt.branch_gstin}<br /></>}
              Original: {receipt.original_receipt}
              <br />
              {receipt.customer_name} · {receipt.customer_code}
              <br />
              {date(receipt.created_at)}
            </p>
            <Divider />
            <Typography variant="subtitle2">RETURNED</Typography>
            {receipt.returned_items.map((x, i) => (
              <div className="total-line" key={i}>
                <span>
                  {x.name} × {quantity(x.quantity)} {x.unit}
                  <br />
                  <small>{x.condition}</small>
                </span>
                <strong>{money(x.line_total)}</strong>
              </div>
            ))}
            {receipt.replacement_items.length > 0 && (
              <>
                <Divider />
                <Typography variant="subtitle2">NEW ITEMS</Typography>
                {receipt.replacement_items.map((x, i) => (
                  <div className="total-line" key={i}>
                    <span>
                      {x.name} × {quantity(x.quantity)} {x.unit}
                    </span>
                    <strong>{money(x.line_total)}</strong>
                  </div>
                ))}
              </>
            )}
            <Divider />
            <div className="total-line">
              <span>Return credit</span>
              <strong>{money(receipt.return_total)}</strong>
            </div>
            <div className="total-line">
              <span>New items total</span>
              <strong>{money(receipt.replacement_total)}</strong>
            </div>
            <div className="total-line">
              <strong>
                {Number(receipt.amount_due) > 0
                  ? "Customer paid"
                  : Number(receipt.refund_due) > 0
                    ? "Refunded"
                    : "Even exchange"}
              </strong>
              <strong>
                {money(
                  Number(receipt.amount_due) > 0
                    ? receipt.amount_due
                    : receipt.refund_due,
                )}
              </strong>
            </div>
            {receipt.settlement_method === "cash" &&
              receipt.amount_tendered && (
                <>
                  <div className="total-line">
                    <span>Cash received</span>
                    <strong>{money(receipt.amount_tendered)}</strong>
                  </div>
                  <div className="total-line">
                    <span>Balance returned</span>
                    <strong>{money(receipt.change_due)}</strong>
                  </div>
                </>
              )}
            <p>
              Settlement: {receipt.settlement_method.toUpperCase()}
              <br />
              {receipt.reason}
            </p>
          </div>
        )}
      </DialogContent>
      <DialogActions>
        <Button onClick={close}>Close</Button>
        <Button variant="contained" onClick={() => window.print()}>
          Print receipt
        </Button>
      </DialogActions>
    </Dialog>
  );
}
