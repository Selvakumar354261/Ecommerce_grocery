import 'dart:async';

import 'package:flutter/material.dart';

import '../data/api.dart';
import '../data/cart_controller.dart';
import '../data/offers.dart';
import '../data/orders.dart';
import '../data/shop.dart';
import '../festive/festive.dart';
import '../festive/scenes.dart';
import '../widgets/parts.dart';
import '../widgets/product_card.dart';
import '../widgets/shop_launch.dart';
import 'account_page.dart';
import 'checkout.dart';
import 'home_view.dart';
import 'listing_view.dart';
import 'login_page.dart';
import 'offers_ticker.dart';
import 'orders_page.dart';

/// The whole shop: its four tabs, the basket, the customer and today's festival.
class Store extends StatefulWidget {
  const Store({
    super.key,
    this.api,
    this.cartController,
    this.mark = const SizedBox.square(dimension: 42, child: ShopMark()),
  });
  final Api? api;
  final CustomerCartController? cartController;
  final Widget mark;
  @override
  State<Store> createState() => _StoreState();
}

class _StoreState extends State<Store> with WidgetsBindingObserver {
  late final Api api;
  late final CustomerCartController basket;
  late final FestiveController festive;
  final search = TextEditingController();
  List products = [], offers = [], branches = [];
  Map<String, dynamic>? user;
  String error = '';
  String? category;
  Map? offer;
  bool loading = true;
  int tab = 0;
  Future<void>? reload;

  /// The last known step of each order, to notice when one moves on.
  Map<Object?, String>? steps;
  Timer? watch;
  bool asking = false;

  Map<int, num> get cart => basket.items;
  bool get signedIn => user?['role'] == 'customer';
  bool get listing =>
      category != null || offer != null || search.text.trim().isNotEmpty;

  @override
  void initState() {
    super.initState();
    api = widget.api ?? Api();
    festive = FestiveController(api)..load();
    WidgetsBinding.instance.addObserver(this);
    basket = (widget.cartController ?? CustomerCartController(api))
      ..addListener(cartChanged);
    load();
    watch = Timer.periodic(const Duration(seconds: 30), (_) => lookAtOrders());
  }

  void cartChanged() {
    if (mounted) setState(() {});
  }

  @override
  void dispose() {
    watch?.cancel();
    WidgetsBinding.instance.removeObserver(this);
    basket.removeListener(cartChanged);
    basket.dispose();
    search.dispose();
    festive.dispose();
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state != AppLifecycleState.resumed) return;
    festive.refresh();
    if (loading) return;
    basket.restore(signedIn ? user!['id'] : null).catchError((Object _) {});
    lookAtOrders();
  }

  Future<void> load() =>
      reload ??= loadShop().whenComplete(() => reload = null);

  Future<void> loadShop() async {
    if (!loading) setState(() => loading = true);
    try {
      await api.restore();
      final data = await api.call('/catalogue');
      final session = await api.call('/auth/session');
      final customer = session['user']?['role'] == 'customer'
          ? session['user'] as Map<String, dynamic>
          : null;
      await basket.restore(customer?['id']);
      if (!mounted) return;
      setState(() {
        products = data;
        if (!products.any((p) => p['category'] == category)) category = null;
        user = customer;
        error = '';
      });
      unawaited(extras());
      unawaited(lookAtOrders());
    } catch (e) {
      if (mounted) setState(() => error = '$e');
    } finally {
      if (mounted) setState(() => loading = false);
    }
  }

  /// The shop works the same without these, so a problem here stays quiet.
  Future<void> extras() async {
    Future<List> read(String path) async {
      try {
        final data = await api.call(path);
        return data is List ? data : const [];
      } catch (_) {
        return const [];
      }
    }

    final (o, b) = await (read('/offers'), read('/branches')).wait;
    if (mounted) {
      setState(() {
        offers = o;
        branches = b;
      });
    }
  }

  /// Tells the customer when an order reaches its next step while the app is open.
  Future<void> lookAtOrders() async {
    final waiting = steps == null || steps!.values.any((s) => s != 'done');
    final resumed = WidgetsBinding.instance.lifecycleState;
    if (!signedIn ||
        !waiting ||
        asking ||
        (resumed != null && resumed != AppLifecycleState.resumed) ||
        ModalRoute.of(context)?.isCurrent == false) {
      return;
    }
    asking = true;
    try {
      final orders = (await api.call('/orders') as List).cast<Map>();
      if (!mounted || !signedIn) return;
      final before = steps;
      steps = {
        for (final o in orders) o['id']: isFinished(o) ? 'done' : statusOf(o),
      };
      if (before == null) return;
      final moved = orders.where((o) {
        final was = before[o['id']];
        final events = o['events'] as List? ?? const [];
        return was != null &&
            was != steps![o['id']] &&
            (events.isEmpty || events.last['note'] != 'Customer cancellation');
      }).firstOrNull;
      if (moved != null) {
        say(
          context,
          '${moved['number']}: ${statusName(moved)}',
          action: 'View',
          onAction: () => openOrder(moved),
        );
      }
    } catch (_) {
      // Looked at again in half a minute.
    } finally {
      asking = false;
    }
  }

  void openOrder(Map order) => Navigator.push(
    context,
    MaterialPageRoute<void>(
      builder: (_) => OrderPage(
        api: api,
        id: order['id'],
        order: order,
        products: products,
        onAgain: orderAgain,
      ),
    ),
  );

  Future<bool> signIn() async {
    final done = await Navigator.push<bool>(
      context,
      MaterialPageRoute(
        builder: (_) => CustomerLogin(api: api, festive: festive),
      ),
    );
    if (done != true) return false;
    final session = await api.call('/auth/session');
    final customer = session['user'];
    if (!mounted || customer?['role'] != 'customer') return false;
    await basket.restore(customer['id']);
    if (!mounted) return false;
    setState(() => user = customer);
    steps = null;
    unawaited(lookAtOrders());
    return true;
  }

  void signedOut() {
    steps = null;
    setState(() {
      user = null;
      tab = 0;
    });
    basket.restore(null).catchError((Object e) {
      if (mounted) say(context, '$e');
    });
  }

  Future<void> checkout() async {
    await Navigator.push(
      context,
      MaterialPageRoute<void>(
        builder: (_) => CustomerCheckout(
          api: api,
          basket: basket,
          products: products,
          signedIn: () => signedIn,
          signIn: signIn,
          onAgain: orderAgain,
        ),
      ),
    );
    if (!mounted) return;
    setState(() {});
    steps = null;
    unawaited(lookAtOrders());
  }

  /// Puts the products of an old order back in the basket, as far as they can still be bought.
  Future<void> orderAgain(List items) async {
    final wanted = <Map, num>{};
    for (final item in items) {
      final v = variantsOf(productOf(products, item['variant_id']) ?? const {})
          .cast<Map>()
          .where((v) => v['id'] == item['variant_id'] && inStock(v))
          .firstOrNull;
      if (v != null) wanted[v] = number(item['quantity']);
    }
    if (wanted.isEmpty) {
      throw const ApiError('These products are not in stock right now.');
    }
    await basket.addAll(wanted);
    if (!mounted) return;
    final missing = items.length - wanted.length;
    if (missing > 0) {
      say(
        context,
        '$missing ${missing == 1 ? 'product is' : 'products are'} not in stock and left out',
      );
    }
    Navigator.popUntil(context, (route) => route.isFirst);
    await checkout();
  }

  Future<String?> setBasket(Map variant, num quantity) async {
    final id = variant['id'] as int, first = !cart.containsKey(id);
    try {
      await (quantity > 0 ? basket.quantity(id, quantity) : basket.remove(id));
    } catch (e) {
      if (mounted) say(context, '$e');
      return '$e';
    }
    if (mounted && first) {
      say(context, 'Added to cart', action: 'View', onAction: checkout);
    }
    return null;
  }

  Future<void> selectTab(int value) async {
    if (value == 1) return checkout();
    if (value == 0 && tab == 0) return goHome();
    try {
      if (value > 1 && !signedIn && !await signIn()) return;
      if (mounted) setState(() => tab = value);
    } catch (e) {
      if (mounted) say(context, '$e');
    }
  }

  void browse({String? category, Map? offer}) {
    FocusManager.instance.primaryFocus?.unfocus();
    setState(() {
      search.clear();
      this.category = category;
      this.offer = offer;
    });
  }

  void goHome() => browse();

  @override
  Widget build(BuildContext context) => PopScope(
    // Back goes to the front page first, and only then out of the app.
    canPop: tab == 0 && !listing,
    onPopInvokedWithResult: (popped, _) {
      if (popped) return;
      if (tab != 0) {
        setState(() => tab = 0);
      } else {
        goHome();
      }
    },
    child: Scaffold(
      appBar: AppBar(
        toolbarHeight: 70,
        titleSpacing: 18,
        title: switch (tab) {
          2 => const Text('Your orders'),
          3 => const Text('Your account'),
          _ => ShopBrand(mark: widget.mark),
        },
        actions: [
          if (tab == 0)
            Padding(
              padding: const EdgeInsets.only(right: 14),
              child: IconButton(
                tooltip: 'Refresh shop',
                onPressed: loading ? null : load,
                style: IconButton.styleFrom(
                  foregroundColor: leaf,
                  backgroundColor: mint,
                  shape: RoundedRectangleBorder(
                    borderRadius: BorderRadius.circular(14),
                  ),
                ),
                icon: AnimatedSwitcher(
                  duration: motion(context),
                  child: loading
                      ? SizedBox.square(
                          dimension: 20,
                          child: CircularProgressIndicator(
                            strokeWidth: 2,
                            value: still(context) ? .65 : null,
                            semanticsLabel: 'Refreshing shop',
                          ),
                        )
                      : const Icon(Icons.refresh_rounded, size: 22),
                ),
              ),
            ),
        ],
      ),
      bottomNavigationBar: DecoratedBox(
        decoration: const BoxDecoration(
          boxShadow: [BoxShadow(color: Color(0x1614301f), blurRadius: 20)],
        ),
        child: NavigationBar(
          animationDuration: motion(context),
          selectedIndex: tab,
          onDestinationSelected: selectTab,
          destinations: [
            const NavigationDestination(
              icon: Icon(Icons.storefront_outlined),
              selectedIcon: Icon(Icons.storefront),
              label: 'Shop',
            ),
            NavigationDestination(
              icon: Badge(
                isLabelVisible: cart.isNotEmpty,
                backgroundColor: leaf,
                label: AnimatedSwitcher(
                  duration: motion(context),
                  child: Text('${cart.length}', key: ValueKey(cart.length)),
                ),
                child: const Icon(Icons.shopping_bag_outlined),
              ),
              label: 'Basket',
            ),
            const NavigationDestination(
              icon: Icon(Icons.receipt_long_outlined),
              selectedIcon: Icon(Icons.receipt_long),
              label: 'Orders',
            ),
            const NavigationDestination(
              icon: Icon(Icons.person_outline),
              selectedIcon: Icon(Icons.person),
              label: 'Account',
            ),
          ],
        ),
      ),
      body: AnimatedSwitcher(
        duration: motion(context),
        layoutBuilder: (current, previous) => Stack(
          fit: StackFit.expand,
          children: [
            // The same wrapping for both, so the leaving page is not built anew.
            for (final child in [...previous, ?current])
              IgnorePointer(
                key: child.key,
                ignoring: child != current,
                child: ExcludeSemantics(
                  excluding: child != current,
                  child: child,
                ),
              ),
          ],
        ),
        child: switch (tab) {
          2 => FestivePage(
            key: const ValueKey('orders'),
            controller: festive,
            place: FestivePlace.browse,
            child: CustomerOrders(
              api: api,
              products: products,
              onAgain: orderAgain,
            ),
          ),
          3 when user != null => FestivePage(
            key: const ValueKey('account'),
            controller: festive,
            place: FestivePlace.shop,
            child: CustomerProfile(
              user: user!,
              api: api,
              branches: branches,
              onSignedOut: signedOut,
            ),
          ),
          _ => shop(),
        },
      ),
    ),
  );

  List<Widget> notices() => [
    if (loading && products.isEmpty) const LoadingCards(label: 'Loading shop'),
    if (basket.error.isNotEmpty)
      Notice(
        basket.error,
        tone: Tone.bad,
        icon: Icons.shopping_bag_outlined,
        title: 'Your basket needs a look',
        action: 'Load basket again',
        onAction: load,
      ),
    if (error.isNotEmpty)
      Notice(
        error,
        tone: Tone.bad,
        icon: Icons.wifi_off_rounded,
        title: 'The shop did not load',
        action: 'Try again',
        onAction: load,
      ),
    if (!loading && error.isEmpty && products.isEmpty)
      const Notice(
        'Products will show here when the shop adds them.',
        icon: Icons.inventory_2_outlined,
        title: 'Coming soon',
      ),
  ];

  Widget shop() {
    final deals = [
      ...offers.cast<Map>(),
      if (products.any((p) => hasSaving(p))) bulkPrices,
    ];
    final shelf = Shelf(
      products: products,
      offers: offers,
      basket: basket,
      onSet: setBasket,
      onBasket: checkout,
    );
    final chosen = offer;
    return RefreshIndicator(
      key: const ValueKey('shop'),
      // The lists are inside the page, next to sideways rows.
      notificationPredicate: (notice) => notice.metrics.axis == Axis.vertical,
      onRefresh: () => Future.wait([load(), festive.load()]),
      child: LayoutBuilder(
        builder: (context, box) {
          final gutter =
              14 + ((box.maxWidth - 900).clamp(0, double.infinity) / 2);
          return Column(
            children: [
              if (products.isNotEmpty)
                Padding(
                  padding: EdgeInsets.fromLTRB(gutter, 10, gutter, 10),
                  child: _SearchField(
                    controller: search,
                    onChanged: () => setState(() {
                      if (search.text.trim().isEmpty) return;
                      category = null;
                      offer = null;
                    }),
                  ),
                ),
              if (deals.isNotEmpty)
                Padding(
                  padding: EdgeInsets.fromLTRB(gutter, 0, gutter, 10),
                  child: OffersTicker(
                    offers: deals,
                    products: products,
                    onOffer: (o) =>
                        browse(offer: offer?['id'] == o['id'] ? null : o),
                  ),
                ),
              Expanded(
                child: !listing
                    ? HomeView(
                        shelf: shelf,
                        gutter: gutter,
                        notices: notices(),
                        festive: festive,
                        onCategory: (c) => browse(category: c),
                      )
                    : FestivePage(
                        controller: festive,
                        place: FestivePlace.shop,
                        child: ListingView(
                          key: ValueKey((category, chosen?['id'])),
                          title: chosen != null
                              ? '${chosen['name']}'
                              : category ?? 'Search results',
                          about: chosen == null
                              ? ''
                              : dealText(chosen, products),
                          pool: [
                            for (final Map p in products)
                              if (chosen == null || inDeal(chosen, p)) p,
                          ],
                          category: category,
                          search: search.text,
                          shelf: shelf,
                          gutter: gutter,
                          width: box.maxWidth - gutter * 2,
                          notices: notices(),
                          onCategory: (c) => browse(category: c),
                          onHome: goHome,
                        ),
                      ),
              ),
            ],
          );
        },
      ),
    );
  }
}

class _SearchField extends StatelessWidget {
  const _SearchField({required this.controller, required this.onChanged});
  final TextEditingController controller;
  final VoidCallback onChanged;
  @override
  Widget build(BuildContext context) {
    OutlineInputBorder border(Color color) => OutlineInputBorder(
      borderRadius: BorderRadius.circular(26),
      borderSide: BorderSide(color: color),
    );
    return TextField(
      controller: controller,
      textInputAction: TextInputAction.search,
      onChanged: (_) => onChanged(),
      decoration: InputDecoration(
        hintText: 'Search rice, oil, cattle feed…',
        isDense: true,
        enabledBorder: border(line),
        focusedBorder: border(leaf),
        prefixIcon: const Icon(Icons.search_rounded, color: leaf),
        suffixIcon: controller.text.isEmpty
            ? null
            : IconButton(
                tooltip: 'Clear search',
                onPressed: () {
                  controller.clear();
                  onChanged();
                },
                icon: const Icon(Icons.close_rounded),
              ),
      ),
    );
  }
}
