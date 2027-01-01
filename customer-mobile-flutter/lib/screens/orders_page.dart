import 'dart:async';

import 'package:flutter/material.dart';

import '../data/api.dart';
import '../data/orders.dart';
import '../data/shop.dart';
import '../widgets/parts.dart';
import '../widgets/product_card.dart';

typedef OrderAgain = Future<void> Function(List items);

Tone toneOf(Map order) => switch (statusOf(order)) {
  'completed' => Tone.good,
  'cancelled' || 'rejected' => Tone.bad,
  'approval_pending' || 'placed' => Tone.wait,
  _ => Tone.info,
};

String totalLabel(Map o) =>
    statusOf(o) == 'approval_pending' || o['delivery_fee_pending'] == true
    ? 'Total before delivery'
    : isPickup(o)
    ? 'Total'
    : 'Total including delivery';

class CustomerOrders extends StatefulWidget {
  const CustomerOrders({
    super.key,
    required this.api,
    this.products = const [],
    this.onAgain,
  });
  final Api api;
  final List products;
  final OrderAgain? onAgain;
  @override
  State<CustomerOrders> createState() => _CustomerOrdersState();
}

class _CustomerOrdersState extends State<CustomerOrders> {
  List orders = [];
  String error = '';
  bool busy = true;
  Object? adding;
  @override
  void initState() {
    super.initState();
    load();
  }

  Future<void> load() async {
    try {
      final data = await widget.api.call('/orders');
      if (!mounted) return;
      setState(() {
        orders = data;
        error = '';
      });
    } catch (e) {
      if (mounted) setState(() => error = '$e');
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  Future<void> open(Map order) async {
    await Navigator.push(
      context,
      MaterialPageRoute<void>(
        builder: (_) => OrderPage(
          api: widget.api,
          id: order['id'],
          order: order,
          products: widget.products,
          onAgain: widget.onAgain,
        ),
      ),
    );
    if (mounted) await load();
  }

  Future<void> again(Map order) async {
    setState(() => adding = order['id']);
    try {
      await widget.onAgain!(order['items']);
    } catch (e) {
      if (mounted) say(context, '$e');
    } finally {
      if (mounted) setState(() => adding = null);
    }
  }

  Widget card(Map o) {
    final theme = Theme.of(context).textTheme;
    final strong = theme.titleSmall;
    final hint = isFinished(o) ? '' : statusHint(o);
    return Card(
      clipBehavior: Clip.antiAlias,
      child: InkWell(
        onTap: () => open(o),
        child: Padding(
          padding: const EdgeInsets.all(20),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Wrap(
                spacing: 12,
                runSpacing: 6,
                crossAxisAlignment: WrapCrossAlignment.center,
                children: [
                  Text(
                    '${o['number']}',
                    style: const TextStyle(
                      fontSize: 20,
                      fontWeight: FontWeight.w800,
                      color: ink,
                    ),
                  ),
                  StatusTag(statusName(o), toneOf(o)),
                ],
              ),
              const SizedBox(height: 4),
              Text(
                [
                  '${o['branch_name']}',
                  shortDate(o['created_at']),
                ].where((s) => s.isNotEmpty).join(' · '),
                style: theme.bodySmall,
              ),
              const Divider(height: 28, color: line),
              for (final item in o['items'] as List)
                Padding(
                  padding: const EdgeInsets.symmetric(vertical: 4),
                  child: Text(
                    '${item['name']} × ${amount(number(item['quantity']))} ${item['unit'] ?? ''}',
                  ),
                ),
              const SizedBox(height: 12),
              if (number(o['discount']) > 0)
                Text(
                  '${o['offer_name'] ?? 'Offer discount'}: ${rupees(-number(o['discount']))}',
                  style: const TextStyle(color: leaf),
                ),
              Text(
                '${totalLabel(o)}: ${rupees(number(o['total']))}',
                style: strong,
              ),
              if (hint.isNotEmpty)
                Padding(
                  padding: const EdgeInsets.only(top: 6),
                  child: Text(hint, style: theme.bodySmall),
                ),
              if (showsCode(o))
                Container(
                  width: double.infinity,
                  margin: const EdgeInsets.only(top: 16),
                  padding: const EdgeInsets.all(16),
                  decoration: BoxDecoration(
                    color: mint,
                    borderRadius: BorderRadius.circular(14),
                  ),
                  child: Text(
                    '${isPickup(o) ? 'Pickup' : 'Delivery'} code: ${o['pickup_code']}',
                    style: const TextStyle(
                      fontSize: 21,
                      fontWeight: FontWeight.w800,
                      color: forest,
                    ),
                  ),
                ),
              const SizedBox(height: 16),
              for (final event in o['events'] as List)
                Padding(
                  padding: const EdgeInsets.only(bottom: 10),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        eventName(event),
                        style: const TextStyle(fontWeight: FontWeight.w600),
                      ),
                      for (final text in [
                        shortDate(event['created_at']),
                        eventNote(event),
                      ])
                        if (text.isNotEmpty) Text(text, style: theme.bodySmall),
                    ],
                  ),
                ),
              Wrap(
                spacing: 10,
                runSpacing: 8,
                children: [
                  OutlinedButton(
                    onPressed: () => open(o),
                    child: Text(isFinished(o) ? 'See details' : 'Track order'),
                  ),
                  if (isFinished(o) && widget.onAgain != null)
                    FilledButton.icon(
                      onPressed: adding == null ? () => again(o) : null,
                      icon: const Icon(Icons.replay_rounded, size: 18),
                      label: const Text('Order again'),
                    ),
                ],
              ),
            ],
          ),
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) => RefreshIndicator(
    onRefresh: load,
    child: ListView.builder(
      physics: const AlwaysScrollableScrollPhysics(),
      padding: const EdgeInsets.fromLTRB(16, 14, 16, 24),
      itemCount: orders.length + 1,
      itemBuilder: (context, i) => i > 0
          ? Rise(
              key: ValueKey(orders[i - 1]['id']),
              order: i - 1,
              child: card(orders[i - 1]),
            )
          : Column(
              children: [
                if (busy) const LoadingCards(label: 'Loading your orders'),
                if (error.isNotEmpty)
                  Notice(
                    error,
                    tone: Tone.bad,
                    icon: Icons.wifi_off_rounded,
                    title: 'Your orders did not load',
                    action: 'Try again',
                    onAction: load,
                  ),
                if (!busy && error.isEmpty && orders.isEmpty)
                  const Notice(
                    'Your orders will show here, with every step until they reach you.',
                    icon: Icons.receipt_long_outlined,
                    title: 'No orders yet',
                  ),
              ],
            ),
    ),
  );
}

/// The code is needed for a pickup from the start, and for a delivery once it is packed.
bool showsCode(Map o) =>
    '${o['pickup_code'] ?? ''}'.isNotEmpty &&
    !isFinished(o) &&
    (isPickup(o) || const ['ready', 'dispatched'].contains(o['status']));

/// One order: where it is, its code, the items, the bill and its history.
class OrderPage extends StatefulWidget {
  const OrderPage({
    super.key,
    required this.api,
    required this.id,
    this.order,
    this.products = const [],
    this.onAgain,
    this.justPlaced = false,
  });
  final Api api;
  final int id;
  final Map? order;
  final List products;
  final OrderAgain? onAgain;
  final bool justPlaced;
  @override
  State<OrderPage> createState() => _OrderPageState();
}

class _OrderPageState extends State<OrderPage> {
  late Map? order = widget.order;
  String error = '';
  bool busy = false;
  Timer? timer;

  @override
  void initState() {
    super.initState();
    if (order == null) load();
    // Keeps the steps and the code up to date while the customer waits.
    timer = Timer.periodic(const Duration(seconds: 20), (_) {
      if (!busy && (order == null || !isFinished(order!))) load(quiet: true);
    });
  }

  @override
  void dispose() {
    timer?.cancel();
    super.dispose();
  }

  Future<void> load({bool quiet = false}) async {
    try {
      final data = await widget.api.call('/orders/${widget.id}');
      if (mounted) {
        setState(() {
          order = data;
          error = '';
        });
      }
    } catch (e) {
      if (mounted && !quiet) setState(() => error = '$e');
    }
  }

  Future<void> cancel() async {
    final o = order!;
    final yes = await sure(
      context,
      title: 'Cancel ${o['number']}?',
      text: 'The items go back to the shop.',
      yes: 'Cancel order',
      no: 'Keep order',
    );
    if (!yes || !mounted) return;
    setState(() => busy = true);
    var problem = '';
    try {
      await widget.api.call(
        '/orders/${widget.id}/transition',
        method: 'POST',
        key: 'cancel-${widget.id}',
        body: {'action': 'cancel', 'note': 'Customer cancellation'},
      );
    } catch (e) {
      problem = '$e';
    }
    await load();
    if (mounted) {
      setState(() {
        busy = false;
        if (problem.isNotEmpty) error = problem;
      });
    }
  }

  Future<void> again() async {
    setState(() => busy = true);
    try {
      await widget.onAgain!(order!['items']);
    } catch (e) {
      if (mounted) say(context, '$e');
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  Widget top(Map o) {
    final stopped = isStopped(o), name = statusName(o);
    return Container(
      margin: const EdgeInsets.only(bottom: 12),
      padding: const EdgeInsets.all(18),
      decoration: BoxDecoration(
        gradient: LinearGradient(
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
          colors: stopped
              ? const [Color(0xff5b6660), Color(0xff3c4540)]
              : const [Color(0xff1c9a4b), forest],
        ),
        borderRadius: BorderRadius.circular(20),
      ),
      child: Row(
        children: [
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  widget.justPlaced && !isFinished(o)
                      ? 'Thank you! Order placed'
                      : name,
                  style: const TextStyle(
                    fontSize: 22,
                    height: 1.2,
                    fontWeight: FontWeight.w800,
                    color: Colors.white,
                  ),
                ),
                const SizedBox(height: 6),
                Text(
                  statusHint(o),
                  style: const TextStyle(height: 1.4, color: Colors.white),
                ),
                if (o['estimated_delivery_days'] != null && !isFinished(o))
                  Text(
                    'Expected in ${o['estimated_delivery_days']} ${o['estimated_delivery_days'] == 1 ? 'day' : 'days'}.',
                    style: const TextStyle(
                      height: 1.5,
                      color: Colors.white,
                      fontWeight: FontWeight.w700,
                    ),
                  ),
              ],
            ),
          ),
          const SizedBox(width: 12),
          _Pop(
            child: Container(
              width: 58,
              height: 58,
              decoration: const BoxDecoration(
                color: Colors.white24,
                shape: BoxShape.circle,
              ),
              child: Icon(
                switch (statusOf(o)) {
                  'cancelled' || 'rejected' => Icons.close,
                  'approval_pending' => Icons.schedule,
                  'preparing' => Icons.inventory_2_outlined,
                  'ready' => isPickup(o) ? Icons.storefront : Icons.inventory,
                  'dispatched' => Icons.local_shipping_outlined,
                  'completed' => Icons.home_outlined,
                  _ => Icons.check,
                },
                size: 32,
                color: Colors.white,
              ),
            ),
          ),
        ],
      ),
    );
  }

  Widget code(Map o) => Panel(
    selected: true,
    child: Column(
      children: [
        Text(
          isPickup(o) ? 'Your pickup code' : 'Your delivery code',
          style: const TextStyle(fontWeight: FontWeight.w800, color: forest),
        ),
        const SizedBox(height: 10),
        Semantics(
          label: '${o['pickup_code']}'.split('').join(' '),
          excludeSemantics: true,
          child: FittedBox(
            child: Row(
              children: [
                for (final digit in '${o['pickup_code']}'.split(''))
                  Container(
                    width: 42,
                    height: 52,
                    margin: const EdgeInsets.symmetric(horizontal: 3),
                    alignment: Alignment.center,
                    decoration: BoxDecoration(
                      color: Colors.white,
                      borderRadius: BorderRadius.circular(10),
                      border: Border.all(color: leaf),
                    ),
                    child: Text(
                      digit,
                      style: const TextStyle(
                        fontSize: 26,
                        fontWeight: FontWeight.w800,
                        color: ink,
                      ),
                    ),
                  ),
              ],
            ),
          ),
        ),
        const SizedBox(height: 10),
        Text(
          isPickup(o) ? 'Show this at the shop when you collect.' : 'Give this to the delivery person only after you receive your order.',
          textAlign: TextAlign.center,
          style: const TextStyle(color: forest, height: 1.4),
        ),
      ],
    ),
  );

  /// What happened, with times, then what is still to come.
  Widget history(Map o) {
    final events = o['events'] as List, now = stepIndex(o);
    final rows = <(String, String, String, Tone?)>[
      for (final e in events)
        (
          eventName(e),
          shortDate(e['created_at']),
          eventNote(e),
          const [
                'cancelled',
                'rejected',
                'delivery_failed',
              ].contains(e['status'])
              ? Tone.bad
              : Tone.good,
        ),
      if (now >= 0)
        for (final s in stepsFor(o).skip(now + 1)) (s.name, '', '', null),
    ];
    return Panel(
      child: Column(
        children: [
          for (final (i, (name, at, note, tone)) in rows.indexed)
            IntrinsicHeight(
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Column(
                    children: [
                      Icon(
                        tone == null
                            ? Icons.circle_outlined
                            : tone == Tone.bad
                            ? Icons.cancel
                            : Icons.check_circle,
                        size: 21,
                        color: tone == null
                            ? const Color(0xffa9bdb0)
                            : tone == Tone.bad
                            ? danger
                            : leaf,
                      ),
                      if (i < rows.length - 1)
                        Expanded(
                          child: Container(
                            width: 2,
                            color: tone == null || rows[i + 1].$4 == null
                                ? const Color(0xffdbe9df)
                                : leaf,
                          ),
                        ),
                    ],
                  ),
                  const SizedBox(width: 12),
                  Expanded(
                    child: Padding(
                      padding: EdgeInsets.only(
                        bottom: i < rows.length - 1 ? 18 : 0,
                      ),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            name,
                            style: TextStyle(
                              fontWeight: tone == null
                                  ? FontWeight.w500
                                  : FontWeight.w700,
                              color: tone == null ? softInk : ink,
                            ),
                          ),
                          if (at.isNotEmpty)
                            Text(
                              at,
                              style: const TextStyle(
                                fontSize: 12.5,
                                color: softInk,
                              ),
                            ),
                          if (note.isNotEmpty)
                            Text(
                              note,
                              style: const TextStyle(
                                fontSize: 13,
                                height: 1.4,
                                color: softInk,
                              ),
                            ),
                        ],
                      ),
                    ),
                  ),
                ],
              ),
            ),
        ],
      ),
    );
  }

  Widget bill(Map o) {
    final pending = o['delivery_fee_pending'] == true,
        waiting = statusOf(o) == 'approval_pending';
    final paid = o['payment_collection'] as Map?;
    return Panel(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          if (o['subtotal'] != null)
            BillLine('Products', rupees(number(o['subtotal']))),
          if (number(o['discount']) > 0)
            BillLine(
              '${o['offer_name'] ?? 'Offer discount'}',
              rupees(-number(o['discount'])),
              saving: true,
            ),
          if (!isPickup(o))
            BillLine(
              o['vehicle_name'] == null
                  ? 'Delivery'
                  : 'Delivery by ${o['vehicle_name']}',
              waiting || pending
                  ? isStopped(o)
                        ? 'Not set'
                        : 'Shop will confirm'
                  : number(o['delivery_fee']) == 0
                  ? 'Free'
                  : rupees(number(o['delivery_fee'])),
            ),
          const Divider(height: 18, color: line),
          BillLine(totalLabel(o), rupees(number(o['total'])), strong: true),
          const SizedBox(height: 6),
          if (o['payment_status'] == 'paid')
            Notice(
              paid == null
                  ? 'Payment received.'
                  : '${[for (final part in paid['payments'] as List? ?? const []) '${part['method'] == 'upi'
                          ? 'UPI'
                          : part['method'] == 'card'
                          ? 'Card'
                          : 'Cash'} ${rupees(number(part['amount']))}'].join(', ')}${paid['collected_at'] == null ? '' : ' · ${shortDate(paid['collected_at'])}'}',
              title: 'Paid',
              tone: Tone.good,
            )
          else if (!isStopped(o))
            Text(
              isPickup(o)
                  ? 'Pay at the shop when you collect.'
                  : 'Pay when your order arrives.',
              style: const TextStyle(color: softInk),
            ),
        ],
      ),
    );
  }

  List<Widget> body(Map o) {
    final sections = <Widget>[
      top(o),
      if (error.isNotEmpty) Notice(error, tone: Tone.bad),
      if (showsCode(o)) code(o),
      if (o['delivery_fee_pending'] == true && o['status'] == 'placed')
        const Notice(
          'The shop will choose the vehicle and confirm the delivery charge. You can cancel until packing starts.',
          icon: Icons.local_shipping_outlined,
        ),
      const Heading('Progress'),
      history(o),
      Heading(
        (o['items'] as List).length == 1
            ? '1 product'
            : '${(o['items'] as List).length} products',
      ),
      if ((o['items'] as List).isNotEmpty)
        Panel(
          padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 4),
          child: Column(
            children: [
              for (final (i, item) in (o['items'] as List).indexed) ...[
                if (i > 0) const Divider(height: 1, color: line),
                Padding(
                  padding: const EdgeInsets.symmetric(vertical: 11),
                  child: Row(
                    children: [
                      Picture(
                        size: 50,
                        product: productOf(widget.products, item['variant_id']),
                        name: '${item['name']}',
                        unit: '${item['unit'] ?? ''}',
                      ),
                      const SizedBox(width: 12),
                      Expanded(
                        flex: 3,
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              '${item['name']}',
                              style: const TextStyle(
                                fontWeight: FontWeight.w700,
                                color: ink,
                              ),
                            ),
                            Text(
                              '${amount(number(item['quantity']))} ${item['unit'] ?? ''}'
                              '${item['price'] == null ? '' : ' × ${rupees(number(item['price']))}'}',
                              style: const TextStyle(
                                fontSize: 13,
                                color: softInk,
                              ),
                            ),
                          ],
                        ),
                      ),
                      if (item['line_total'] != null)
                        Expanded(
                          child: FittedBox(
                            fit: BoxFit.scaleDown,
                            alignment: Alignment.centerRight,
                            child: Text(
                              rupees(number(item['line_total'])),
                              style: const TextStyle(
                                fontWeight: FontWeight.w800,
                                color: ink,
                              ),
                            ),
                          ),
                        ),
                    ],
                  ),
                ),
              ],
            ],
          ),
        ),
      const Heading('Bill'),
      bill(o),
      Heading(isPickup(o) ? 'Collect from' : 'Deliver to'),
      Panel(
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Icon(
              isPickup(o)
                  ? Icons.storefront_outlined
                  : Icons.location_on_outlined,
              color: leaf,
            ),
            const SizedBox(width: 12),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  if (isPickup(o))
                    Text(
                      '${o['branch_name']}',
                      style: const TextStyle(fontWeight: FontWeight.w700),
                    ),
                  Text(
                    isPickup(o)
                        ? '${o['branch_address'] ?? ''}'
                        : '${o['address'] ?? ''}'.isEmpty
                        ? 'The location you shared'
                        : '${o['address']}',
                    style: const TextStyle(height: 1.4, color: ink),
                  ),
                  if (!isPickup(o))
                    Text(
                      'From ${o['branch_name']}',
                      style: const TextStyle(height: 1.6, color: softInk),
                    ),
                  if (o['phone'] != null)
                    Text(
                      'Contact ${o['phone']}',
                      style: const TextStyle(color: softInk),
                    ),
                ],
              ),
            ),
          ],
        ),
      ),
      if (o['can_cancel'] == true)
        Center(
          child: TextButton.icon(
            style: TextButton.styleFrom(foregroundColor: danger),
            onPressed: busy ? null : cancel,
            icon: const Icon(Icons.close, size: 19),
            label: const Text('Cancel order'),
          ),
        ),
    ];
    return [
      for (final (i, s) in sections.indexed)
        Rise(key: ValueKey(i), order: i, child: s),
    ];
  }

  @override
  Widget build(BuildContext context) {
    final o = order;
    return Scaffold(
      appBar: AppBar(title: Text(o == null ? 'Your order' : '${o['number']}')),
      bottomNavigationBar: o != null && isFinished(o) && widget.onAgain != null
          ? ActionBar(
              busy: busy,
              child: FilledButton.icon(
                onPressed: busy ? null : again,
                icon: const Icon(Icons.replay),
                label: const Text('Order these again'),
              ),
            )
          : null,
      body: o == null
          ? Padding(
              padding: const EdgeInsets.all(16),
              child: error.isEmpty
                  ? const Center(child: CircularProgressIndicator())
                  : Notice(
                      error,
                      tone: Tone.bad,
                      title: 'This order did not load',
                      action: 'Try again',
                      onAction: load,
                    ),
            )
          : RefreshIndicator(
              onRefresh: load,
              child: SingleChildScrollView(
                physics: const AlwaysScrollableScrollPhysics(),
                padding: const EdgeInsets.fromLTRB(16, 14, 16, 28),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: body(o),
                ),
              ),
            ),
    );
  }
}

class _Pop extends StatelessWidget {
  const _Pop({required this.child});
  final Widget child;
  @override
  Widget build(BuildContext context) => still(context)
      ? child
      : TweenAnimationBuilder<double>(
          tween: Tween(begin: .3, end: 1),
          duration: const Duration(milliseconds: 620),
          curve: Curves.elasticOut,
          builder: (_, t, child) => Transform.scale(scale: t, child: child),
          child: child,
        );
}
