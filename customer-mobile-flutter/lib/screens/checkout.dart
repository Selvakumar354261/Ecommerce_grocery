import 'package:flutter/material.dart';

import '../data/api.dart';
import '../data/cart_controller.dart';
import '../data/offers.dart';
import '../data/places.dart';
import '../data/shop.dart';
import '../widgets/parts.dart';
import '../widgets/product_card.dart';
import '../widgets/quantity_stepper.dart';
import 'orders_page.dart';
import 'place_sheet.dart';

/// Basket, then where it goes, then which shop and the final bill.
class CustomerCheckout extends StatefulWidget {
  const CustomerCheckout({
    super.key,
    required this.api,
    required this.basket,
    required this.products,
    required this.signedIn,
    required this.signIn,
    this.onAgain,
  });
  final Api api;
  final CustomerCartController basket;
  final List products;
  final bool Function() signedIn;
  final Future<bool> Function() signIn;
  final OrderAgain? onAgain;
  @override
  State<CustomerCheckout> createState() => _CustomerCheckoutState();
}

class _CustomerCheckoutState extends State<CustomerCheckout> {
  final address = TextEditingController(),
      phone = TextEditingController(),
      voucher = TextEditingController(),
      label = TextEditingController();
  final scroll = ScrollController();
  String latitude = '', longitude = '';
  List branches = [], saved = [];
  int? selected, place;
  String method = 'delivery', error = '';
  bool busy = false;
  String working = '';
  int stage = 0;
  String? orderKey;

  Map<int, num> get cart => widget.basket.items;
  bool get located => latitude.isNotEmpty && longitude.isNotEmpty;
  bool get pickup => method == 'pickup';
  Map? get branch =>
      branches.cast<Map>().where((b) => b['id'] == selected).firstOrNull;

  @override
  void initState() {
    super.initState();
    defaults();
    voucher.addListener(voucherChanged);
    for (final c in [address, phone]) {
      c.addListener(() => orderKey = null);
    }
  }

  @override
  void dispose() {
    for (final c in [address, phone, voucher, label]) {
      c.dispose();
    }
    scroll.dispose();
    super.dispose();
  }

  String lastVoucher = '';
  void voucherChanged() {
    if (voucher.text == lastVoucher) return;
    lastVoucher = voucher.text;
    invalidate();
  }

  /// Prices and shops belong to one basket, place and voucher. Any change needs a new look.
  void invalidate() {
    if (!mounted) return;
    setState(() {
      branches = [];
      selected = null;
      orderKey = null;
    });
  }

  void go(int step) {
    setState(() {
      stage = step;
      error = '';
    });
    if (scroll.hasClients) scroll.jumpTo(0);
  }

  Future<void> defaults() async {
    if (!widget.signedIn()) return;
    try {
      final d = await widget.api.call('/checkout/defaults');
      final s = await widget.api.call('/customer/addresses');
      if (!mounted) return;
      setState(() {
        saved = s;
        if (phone.text.isEmpty) phone.text = d['phone'];
        if (address.text.isEmpty) address.text = d['address'];
      });
    } catch (e) {
      if (mounted) setState(() => error = '$e');
    }
  }

  Map<String, dynamic> payload() => {
    'items': [
      for (final e in cart.entries)
        {'variant_id': e.key, 'quantity': '${e.value}'},
    ],
    'method': method,
    'latitude': latitude,
    'longitude': longitude,
    'voucher_code': voucher.text.trim(),
  };

  Future<void> act(
    Future<void> Function() work, [
    String doing = 'Please wait',
  ]) async {
    if (busy) return;
    FocusManager.instance.primaryFocus?.unfocus();
    setState(() {
      busy = true;
      working = doing;
      error = '';
    });
    try {
      await work();
    } catch (e) {
      if (mounted) setState(() => error = '$e');
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  /// Basket presses wait in a line, so quick presses all count.
  Future<void> edit(Future<void> Function() work) async {
    setState(() => error = '');
    invalidate();
    try {
      await work();
    } catch (e) {
      if (mounted) setState(() => error = '$e');
    }
  }

  Future<void> remove(int id, String name) async {
    final before = cart[id];
    await edit(() => widget.basket.remove(id));
    if (!mounted || before == null || cart.containsKey(id)) return;
    say(
      context,
      '$name removed',
      action: 'Undo',
      onAction: () {
        if (mounted) edit(() => widget.basket.quantity(id, before));
      },
    );
  }

  Future<void> locate() async {
    final at = await phoneLocation();
    if (!mounted) return;
    invalidate();
    setState(() {
      latitude = at.latitude;
      longitude = at.longitude;
      place = null;
    });
  }

  void choose(Map p) {
    invalidate();
    setState(() {
      place = p['id'];
      latitude = '${p['latitude']}';
      longitude = '${p['longitude']}';
      address.text = '${p['address'] ?? ''}';
      if ('${p['phone'] ?? ''}'.isNotEmpty) phone.text = '${p['phone']}';
    });
  }

  Future<void> savePlaceHere() async {
    if (label.text.trim().isEmpty) {
      throw const ApiError('Give this place a name, like Home.');
    }
    checkPlace();
    final Map done = await widget.api.call(
      '/customer/addresses',
      method: 'POST',
      body: {
        'label': label.text.trim(),
        'address': address.text.trim(),
        'phone': phone.text.trim(),
        'latitude': latitude,
        'longitude': longitude,
      },
    );
    if (!mounted) return;
    setState(() => saved = [...saved, done]);
    label.clear();
    choose(done);
    say(context, '${done['label']} saved');
  }

  void checkPlace() {
    if (!located) {
      throw const ApiError(
        'Tap Use my location and allow location access first.',
      );
    }
    if (!isMobile(phone.text)) {
      throw const ApiError('Enter a 10-digit mobile number.');
    }
  }

  Future<void> toDelivery() async {
    if (!widget.signedIn()) {
      if (!await widget.signIn()) return;
      await defaults();
      if (!mounted || cart.isEmpty) return;
    }
    go(1);
  }

  Future<void> find() async {
    checkPlace();
    final before = selected;
    final List found = await widget.api.call(
      '/checkout/branches',
      method: 'POST',
      body: payload(),
    );
    if (!mounted) return;
    final open = found.cast<Map>().where((b) => b['eligible'] == true);
    setState(() {
      branches = found;
      selected =
          (open.where((b) => b['id'] == before).firstOrNull ??
          open.where((b) => b['recommended'] == true).firstOrNull ??
          open.firstOrNull)?['id'];
      orderKey = null;
    });
    if (stage != 2) go(2);
  }

  Future<void> placeOrder() async {
    final quote = branch;
    if (quote == null) throw const ApiError('Choose a shop first.');
    if ('${quote['offer_message'] ?? ''}'.isNotEmpty) {
      throw ApiError('${quote['offer_message']}');
    }
    orderKey ??= 'customer-${DateTime.now().microsecondsSinceEpoch}';
    final placed = await widget.api.call(
      '/orders',
      method: 'POST',
      key: orderKey,
      body: {
        ...payload(),
        'branch_id': selected,
        'address': pickup ? '' : address.text.trim(),
        'phone': phone.text.trim(),
        'expected_subtotal': quote['subtotal'],
        'expected_discount': quote['discount'] ?? '0',
        'expected_delivery_fee': quote['delivery_fee'] ?? '0',
      },
    );
    try {
      await widget.basket.placed();
    } catch (_) {
      /* The order is in. The basket is read again on return. */
    }
    if (!mounted) return;
    Navigator.pushReplacement(
      context,
      MaterialPageRoute<void>(
        builder: (_) => OrderPage(
          api: widget.api,
          id: placed['id'],
          products: widget.products,
          onAgain: widget.onAgain,
          justPlaced: true,
        ),
      ),
    );
  }

  Map? variant(int id) =>
      variantsOf(productOf(widget.products, id) ?? const {})
          .cast<Map>()
          .where((v) => v['id'] == id)
          .firstOrNull;

  num get total => cart.entries.fold<num>(0, (sum, e) {
    final v = variant(e.key);
    return v == null ? sum : sum + unitPrice(v, e.value) * e.value;
  });
  String get count =>
      cart.length == 1 ? '1 product' : '${cart.length} products';

  String sizeOf(Map? v) =>
      v == null || v['label'] == v['unit'] ? '' : '${v['label']}';

  Widget product(int id, {required List<Widget> under, Widget? end}) {
    final p = productOf(widget.products, id), v = variant(id);
    final theme = Theme.of(context).textTheme;
    return Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Picture(product: p, name: '${p?['name'] ?? ''}', size: 52),
        const SizedBox(width: 12),
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                '${p?['name'] ?? 'No longer sold'}',
                style: theme.titleMedium,
              ),
              if (sizeOf(v).isNotEmpty) Text(sizeOf(v), style: theme.bodySmall),
              ...under,
            ],
          ),
        ),
        if (end != null) ...[const SizedBox(width: 10), end],
      ],
    );
  }

  // ---- 1. Basket ----

  Widget basketRow(int id, num quantity) {
    final v = variant(id);
    final name = '${productOf(widget.products, id)?['name'] ?? 'this item'}';
    final theme = Theme.of(context).textTheme;
    final next = v == null ? null : nextSaving(v, quantity);
    final left = v == null || v['available_somewhere'] == null
        ? null
        : number(v['available_somewhere']);
    Widget line(String text, Color color) => Padding(
      padding: const EdgeInsets.only(top: 4),
      child: Text(
        text,
        style: TextStyle(
          fontSize: 13,
          fontWeight: FontWeight.w700,
          color: color,
        ),
      ),
    );
    return Card(
      key: ValueKey(id),
      child: Padding(
        padding: const EdgeInsets.all(14),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            product(
              id,
              under: [
                if (v == null)
                  line('Remove this to continue.', danger)
                else ...[
                  Text(
                    '${rupees(unitPrice(v, quantity))} / ${v['unit']}',
                    style: theme.bodySmall,
                  ),
                  if (left != null && left < quantity)
                    line(
                      left <= 0
                          ? 'Out of stock now'
                          : 'Only ${amount(left)} ${v['unit']} left',
                      danger,
                    )
                  else if (next != null)
                    line(
                      'Buy ${amount(number(next['from_qty']))} or more at ${rupees(number(next['price']))} each',
                      leaf,
                    ),
                ],
              ],
              end: v == null
                  ? null
                  : Text(
                      rupees(unitPrice(v, quantity) * quantity),
                      style: theme.titleMedium?.copyWith(
                        fontWeight: FontWeight.w800,
                      ),
                    ),
            ),
            const SizedBox(height: 12),
            Row(
              children: [
                Expanded(
                  child: v == null
                      ? const SizedBox.shrink()
                      : QuantityStepper(
                          variant: v,
                          name: name,
                          quantity: quantity,
                          onStep: (d) => edit(() => widget.basket.step(v, d)),
                          onType: (q) =>
                              edit(() => widget.basket.quantity(id, q)),
                        ),
                ),
                const SizedBox(width: 8),
                IconButton(
                  tooltip: 'Remove $name',
                  onPressed: () => remove(id, name),
                  icon: const Icon(Icons.delete_outline_rounded),
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }

  List<Widget> basketStep() => cart.isEmpty
      ? const [
          Notice(
            'Add products from the shop to start your order.',
            icon: Icons.shopping_bag_outlined,
            title: 'Your basket is empty',
          ),
        ]
      : [for (final e in cart.entries) basketRow(e.key, e.value)];

  // ---- 2. Delivery ----

  List<Widget> deliveryStep() {
    final theme = Theme.of(context).textTheme;
    const gap = SizedBox(height: 14);
    return [
      Text('Delivery method', style: theme.titleMedium),
      const SizedBox(height: 6),
      Wrap(
        spacing: 8,
        runSpacing: 4,
        children: [
          for (final (value, title, icon) in const [
            ('delivery', 'Home delivery', Icons.local_shipping_outlined),
            ('pickup', 'Shop pickup', Icons.storefront_outlined),
          ])
            ChoiceChip(
              avatar: Icon(icon, size: 19, color: leaf),
              label: Text(title),
              selected: method == value,
              showCheckmark: false,
              selectedColor: mint,
              side: BorderSide(color: method == value ? leaf : line),
              backgroundColor: Colors.white,
              onSelected: busy
                  ? null
                  : (_) {
                      method = value;
                      invalidate();
                    },
            ),
        ],
      ),
      const SizedBox(height: 16),
      if (saved.isNotEmpty) ...[
        ButtonTheme(
          alignedDropdown: true,
          child: DropdownButtonFormField<int>(
            key: ValueKey((place, saved.length)),
            initialValue: place,
            isExpanded: true,
            borderRadius: BorderRadius.circular(16),
            dropdownColor: Colors.white,
            itemHeight: null,
            decoration: const InputDecoration(
              labelText: 'Saved delivery details',
              hintText: 'Choose a saved place',
              floatingLabelBehavior: FloatingLabelBehavior.always,
            ),
            selectedItemBuilder: (context) => [
              for (final p in saved)
                Text(
                  '${p['label']}',
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                ),
            ],
            items: [
              for (final p in saved)
                DropdownMenuItem(
                  value: p['id'],
                  child: Padding(
                    padding: const EdgeInsets.symmetric(vertical: 6),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        Text(
                          '${p['label']}',
                          style: const TextStyle(fontWeight: FontWeight.w700),
                        ),
                        Text(
                          placeText(p),
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: theme.bodySmall,
                        ),
                      ],
                    ),
                  ),
                ),
            ],
            onChanged: busy
                ? null
                : (id) => choose(saved.firstWhere((p) => p['id'] == id)),
          ),
        ),
        gap,
      ],
      if (!pickup) ...[
        TextField(
          controller: address,
          enabled: !busy,
          maxLines: 3,
          minLines: 2,
          maxLength: 500,
          decoration: box('Address / landmark (optional)')
              .copyWith(counterText: ''),
        ),
        gap,
      ],
      MobileField(phone, enabled: !busy),
      gap,
      LocationButton(
        found: located,
        onPressed: busy ? null : () => act(locate, 'Finding your location'),
      ),
      if (widget.signedIn() && place == null) ...[
        gap,
        TextField(
          controller: label,
          enabled: !busy,
          maxLength: 80,
          textCapitalization: TextCapitalization.words,
          decoration: box('Save location as (Home, Work, Farm)')
              .copyWith(counterText: ''),
        ),
        TextButton(
          onPressed: busy ? null : () => act(savePlaceHere, 'Saving'),
          child: const Text('Save these delivery details'),
        ),
      ],
      gap,
      TextField(
        controller: voucher,
        enabled: !busy,
        maxLength: 40,
        textCapitalization: TextCapitalization.characters,
        decoration: box('Voucher code (optional)').copyWith(
          counterText: '',
          helperText: 'Without a code, your best offer is added for you.',
          helperMaxLines: 2,
        ),
      ),
    ];
  }

  // ---- 3. Review ----

  String fee(Map b) => pickup
      ? 'Pay at the shop'
      : b['requires_approval'] == true
      ? 'Delivery charge set by the shop'
      : b['delivery_fee_pending'] == true
      ? 'Delivery ${feeRange(b)}, by vehicle'
      : number(b['delivery_fee']) == 0
      ? 'Free delivery'
      : 'Delivery ${rupees(number(b['delivery_fee']))}';
  String feeRange(Map b) =>
      '${rupees(number(b['delivery_fee_from']))} to ${rupees(number(b['delivery_fee_to']))}';

  Widget branchCard(Map b) {
    final open = b['eligible'] == true;
    final missing = b['missing'] as List? ?? const [];
    return Card(
      color: selected == b['id'] ? mint : Colors.white,
      clipBehavior: Clip.antiAlias,
      child: RadioListTile<int>(
        value: b['id'],
        enabled: !busy && open,
        title: Wrap(
          spacing: 8,
          runSpacing: 4,
          crossAxisAlignment: WrapCrossAlignment.center,
          children: [
            Text(
              '${b['name']}',
              style: TextStyle(
                fontWeight: FontWeight.w700,
                color: open ? ink : softInk,
              ),
            ),
            if (b['recommended'] == true)
              const StatusTag('Best for you', Tone.good),
          ],
        ),
        subtitle: Text(
          [
            [
              if (b['distance_km'] != null)
                '${amount(number(b['distance_km']))} km',
              if (open) fee(b),
            ].join(' · '),
            if ('${b['hours'] ?? ''}'.isNotEmpty) 'Open ${b['hours']}',
            if (!open)
              missing.isEmpty
                  ? 'Some items are not available here'
                  : 'Not available here: ${missing.join(', ')}',
          ].where((s) => s.isNotEmpty).join('\n'),
          style: const TextStyle(height: 1.45, color: softInk),
        ),
      ),
    );
  }

  List<Widget> reviewStep() {
    final b = branch, theme = Theme.of(context).textTheme;
    final pending = b?['delivery_fee_pending'] == true,
        approval = b?['requires_approval'] == true;
    return [
      Text('Items in your order', style: theme.titleLarge),
      const SizedBox(height: 6),
      for (final e in cart.entries)
        Card(
          child: Padding(
            padding: const EdgeInsets.all(14),
            child: product(
              e.key,
              under: [
                const SizedBox(height: 5),
                if (variant(e.key) case final v?)
                  Text(
                    '${quantityText(v, e.value)} × ${rupees(unitPrice(v, e.value))}',
                  ),
              ],
              end: variant(e.key) == null
                  ? null
                  : Text(
                      rupees(unitPrice(variant(e.key)!, e.value) * e.value),
                      style: theme.titleMedium,
                    ),
            ),
          ),
        ),
      const SizedBox(height: 12),
      if (branches.isEmpty && !busy)
        Notice(
          'Shops or prices need another look.',
          tone: Tone.wait,
          action: 'Look again',
          onAction: () => act(find),
        )
      else if (branches.isNotEmpty) ...[
        Text('Choose your shop', style: theme.titleLarge),
        const SizedBox(height: 8),
        if (!branches.any((b) => b['eligible'] == true))
          const Notice(
            'No shop has every item in this basket right now. Try fewer, or remove an item.',
            tone: Tone.wait,
          ),
        RadioGroup<int>(
          groupValue: selected,
          onChanged: (id) {
            if (busy) return;
            setState(() {
              selected = id;
              orderKey = null;
            });
          },
          child: Column(
            children: [for (final b in branches.cast<Map>()) branchCard(b)],
          ),
        ),
      ],
      if (b != null) ...[
        for (final hint in b['offer_hints'] as List? ?? const [])
          Notice(
            '${hint['text']}',
            tone: Tone.good,
            icon: Icons.local_offer_outlined,
            action: hint['variant_id'] == null ? null : 'Add it',
            onAction: () => act(() async {
              await widget.basket.add(
                hint['variant_id'],
                number(hint['quantity']),
              );
              await find();
            }),
          ),
        if ('${b['offer_message'] ?? ''}'.isNotEmpty)
          Notice(
            '${b['offer_message']}',
            tone: Tone.wait,
            action: 'Remove the code',
            onAction: () {
              voucher.clear();
              act(find);
            },
          ),
        Card(
          child: Padding(
            padding: const EdgeInsets.all(16),
            child: Column(
              children: [
                BillLine('Items subtotal', rupees(number(b['subtotal']))),
                if (!pickup)
                  BillLine(
                    'Delivery charge',
                    approval
                        ? 'Set by the shop'
                        : pending
                        ? feeRange(b)
                        : number(b['delivery_fee']) == 0
                        ? 'Free'
                        : rupees(number(b['delivery_fee'])),
                  ),
                if (number(b['discount']) > 0)
                  BillLine(
                    '${b['offer_name'] ?? 'Offer discount'}',
                    rupees(-number(b['discount'])),
                    saving: true,
                  ),
                const Divider(height: 22, color: line),
                BillLine(
                  pending || approval ? 'Total before delivery' : 'Order total',
                  rupees(number(b['total'])),
                  strong: true,
                ),
              ],
            ),
          ),
        ),
        if (approval)
          const Notice(
            'You are outside the usual delivery area. You can still order. The shop will decide within 24 hours and set the delivery charge.',
            tone: Tone.wait,
          )
        else if (pending)
          const Notice(
            'The charge depends on the vehicle your order needs. The shop confirms it after you order, and you can cancel until packing starts.',
            icon: Icons.local_shipping_outlined,
          ),
        Notice(
          pickup
              ? 'Pay at the shop when you collect.'
              : 'Pay when your order arrives. Nothing to pay now.',
          tone: Tone.good,
          icon: Icons.payments_outlined,
        ),
      ],
    ];
  }

  Widget bottom() {
    final ready = cart.isNotEmpty;
    final (text, action, icon) = switch (stage) {
      0 when !ready => (
        'Back to shop',
        () => Navigator.pop(context),
        Icons.storefront_outlined,
      ),
      0 => (
        widget.signedIn() ? 'Continue to delivery' : 'Sign in to continue',
        widget.basket.busy || cart.keys.any((id) => variant(id) == null)
            ? null
            : () => act(toDelivery),
        widget.signedIn() ? Icons.arrow_forward_rounded : Icons.login_rounded,
      ),
      1 => (
        'Review order',
        ready ? () => act(find, 'Checking shops and prices') : null,
        Icons.arrow_forward_rounded,
      ),
      _ => (
        'Place order',
        ready && branch != null
            ? () => act(placeOrder, 'Placing your order')
            : null,
        Icons.arrow_forward_rounded,
      ),
    };
    final small = Theme.of(context).textTheme.bodySmall;
    return ActionBar(
      busy: widget.basket.busy,
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          AnimatedSize(
            duration: motion(context),
            child: error.isEmpty
                ? const SizedBox(width: double.infinity)
                : Notice(error, tone: Tone.bad),
          ),
          if (stage == 0 && ready)
            Padding(
              padding: const EdgeInsets.only(bottom: 9),
              child: Row(
                children: [
                  Expanded(
                    child: Text(
                      '$count, before offers and delivery',
                      style: small,
                    ),
                  ),
                  const SizedBox(width: 10),
                  Text(
                    rupees(total),
                    style: const TextStyle(
                      fontSize: 19,
                      fontWeight: FontWeight.w800,
                      color: ink,
                    ),
                  ),
                ],
              ),
            ),
          BusyButton(
            label: text,
            busy: busy,
            busyLabel: working,
            onPressed: action,
            icon: icon,
          ),
        ],
      ),
    );
  }

  Widget steps() => Semantics(
    label: 'Step ${stage + 1} of 3',
    child: Wrap(
      spacing: 6,
      runSpacing: 6,
      children: [
        for (final (i, name) in const ['Basket', 'Delivery', 'Review'].indexed)
          AnimatedContainer(
            duration: motion(context),
            padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
            decoration: BoxDecoration(
              color: i == stage
                  ? leaf
                  : i < stage
                  ? const Color(0xffcfecd8)
                  : Colors.white,
              borderRadius: BorderRadius.circular(24),
            ),
            child: Text(
              '${i + 1}. $name',
              style: TextStyle(
                fontSize: 12.5,
                fontWeight: FontWeight.w700,
                color: i == stage ? Colors.white : ink,
              ),
            ),
          ),
      ],
    ),
  );

  @override
  Widget build(BuildContext context) => PopScope(
    // Back goes one step back, not out of the basket.
    canPop: stage == 0,
    onPopInvokedWithResult: (popped, _) {
      if (!popped && !busy) go(stage - 1);
    },
    child: ListenableBuilder(
      listenable: widget.basket,
      builder: (context, _) => Scaffold(
        appBar: AppBar(
          title: Text(
            const [
              'Your basket',
              'Delivery details',
              'Review your order',
            ][stage],
          ),
        ),
        bottomNavigationBar: bottom(),
        body: SingleChildScrollView(
          controller: scroll,
          keyboardDismissBehavior: ScrollViewKeyboardDismissBehavior.onDrag,
          padding: const EdgeInsets.fromLTRB(16, 12, 16, 20),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              steps(),
              const SizedBox(height: 14),
              if (stage > 0)
                Align(
                  alignment: Alignment.centerLeft,
                  child: TextButton.icon(
                    onPressed: busy ? null : () => go(stage - 1),
                    icon: const Icon(Icons.arrow_back_rounded, size: 18),
                    label: const Text('Previous step'),
                  ),
                ),
              AnimatedSwitcher(
                duration: motion(context),
                child: Column(
                  key: ValueKey(stage),
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: switch (stage) {
                    0 => basketStep(),
                    1 => deliveryStep(),
                    _ => reviewStep(),
                  },
                ),
              ),
            ],
          ),
        ),
      ),
    ),
  );
}
