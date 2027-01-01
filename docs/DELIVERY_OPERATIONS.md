# Delivery operations

Admins and managers can use **Deliveries** in the staff menu to assign ready delivery orders and inspect delivery-person performance. This page focuses on operational records rather than live GPS tracking.

- Admins can report across all branches or select a branch. Managers are restricted by the backend to their assigned branch.
- Branch and order-date filters apply to the team performance table. Dates are interpreted as whole days in India. These are cohorts of orders **placed** during the selected dates, not counts of completion events during those dates.
- Delivery-person, search and status filters apply to the delivery-jobs list. Status badges retain the counts for the current branch/date/person/search selection, independent of the selected status. Jobs are paginated; counts include the entire filtered set.
- Current workload includes all ready and dispatched assignments, even jobs placed outside the selected dates. Failed deliveries remain active until resolved.
- A failed attempt is a recorded `delivery_failed` event. Multiple attempts on one order are counted separately. An order completed after a failed attempt contributes to completed orders and historical failed attempts, but not to the current needs-attention count.
- Customer cancellations, store rejections and automatic reservation expirations are reported separately. Legacy cancellations performed by a manager or admin are classified as store rejections.
- Average trip time uses recorded dispatch and completion timestamps. Older completed orders without both timestamps do not contribute to the average.
- Assignment and reassignment are limited to ready orders and active delivery people in the order's branch. Once dispatch starts, reassignment is blocked. Repeating the same assignment does not duplicate its history event.
- Order detail includes items, totals, payment state, customer address/map pin, assignment and trip timestamps, unsuccessful-attempt reasons, cancellation/rejection reasons, and an actor-labelled event history including cash collection. Customer verification codes remain private to the customer.

## Working without the phone app

A branch can run the whole delivery from the staff portal. Open the order in **Online orders** or **Deliveries**, choose the delivery person, press **Send out now** when the goods leave (stock is deducted then), record the payment, and press **Delivered**. The delivery person's phone app does the same steps and asks for the customer's code; staff in the portal are trusted and are not asked for a code for home deliveries.

An admin can add a delivery person from **Deliveries** or while choosing one for an order. Each delivery person belongs to one branch and gets an email and password for the phone app.

## Vehicles and delivery charges

An admin sets the charges in **Vehicle management**. Each vehicle type has its own charges by distance, the same for every branch. A vehicle without charges uses the branch charge, which is one amount or a charge by distance.

1. **Checkout.** If every vehicle that goes that far costs the same, the customer sees the exact charge, and it never changes afterwards. Otherwise checkout shows the lowest and highest charge and a total before delivery. If the charge changed since the customer last saw it, the order is stopped and the customer is asked to review it.
2. **Accepting.** The branch picks the vehicle while accepting a home delivery. Only vehicles in use that go that far are offered, each with its charge and the customer's total. The vehicle and the charge are saved on the order, so later changes to the price list do not affect it.
3. **After accepting.** The customer sees the vehicle and the charge, and can cancel until packing starts if the charge was not known before ordering. Staff can change the vehicle until the goods leave or the payment is recorded. Once packing starts the charge can go down but not up.

If no vehicle goes that far, the branch charge applies. Farther than the branch delivers, the manager still approves the order and types the charge. A branch's delivery distance and its charges by distance are changed together under **Branch charge**. Distances are straight lines, rounded to 10 metres.

Endpoints: `GET /api/v1/orders/{id}/vehicles`, `PUT /api/v1/orders/{id}/vehicle`, and `vehicle_type_id` with the `confirm` action of `POST /api/v1/orders/{id}/transition`. Migration `0046` adds the vehicle to orders.

## Switching a branch's online shop on or off

The top of **Online orders** shows each branch, how many products it has in stock and whether it has a delivery person. An admin can stop or restart online orders for a branch there. Orders already placed are not affected. The endpoints are `GET /api/v1/online/branches` and `PUT /api/v1/online/branches/{id}`.

While the staff portal is open it checks for new online orders every 20 seconds, shows a message and rings a bell. The bell can be switched off on each device.

The backend endpoints are `GET /api/v1/delivery/operations` and `GET /api/v1/delivery/operations/{id}`. Assignment uses `POST /api/v1/orders/{id}/assign-delivery`.

## Payment collection

Delivery staff select cash, UPI, card or split, then review the server-calculated settlement before confirming. Cash requires the actual notes received. Split requires at least two distinct positive allocations totalling the full order amount. Cash received must cover the cash allocation, and change equals cash received minus that allocation. For example, a INR 750 bill split into INR 500 cash and INR 250 UPI, with INR 1,000 cash tendered, returns INR 500 change.

`POST /api/v1/orders/{id}/payment/preview` validates and calculates without recording collection. `POST /api/v1/orders/{id}/payment` records the same inputs and accepts `expected_total` to detect a changed order total. The backend stores the collector, timestamp, methods, allocations, cash tender and change atomically with the paid status and history event. Exact retries are safe; conflicting rewrites are rejected. Drivers can collect only assigned, dispatched deliveries; admins and branch managers can also record collection at handover. Completion always requires payment; delivery people must also enter the customer's OTP.

Migration `0020` adds `order_collections`. Old paid orders deliberately retain unknown settlement details, since actual cash tender and change cannot be reconstructed. New breakdowns appear in the Flutter app, management details, customer orders and online sales receipts. Card and UPI entries are manual collection records, not payment-gateway transactions.
