import 'package:chinnu_customer/data/api.dart';
import 'package:chinnu_customer/data/cart_controller.dart';
import 'package:chinnu_customer/data/orders.dart';
import 'package:chinnu_customer/screens/store.dart';
import 'package:chinnu_customer/widgets/theme.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

Map<String, dynamic> product(
  int id,
  String name,
  String category,
  String price, {
  num stock = 40,
  List slabs = const [],
}) => {
  'id': id,
  'name': name,
  'category': category,
  'images': [],
  'description': '',
  'variants': [
    {
      'id': id * 10,
      'label': 'bag',
      'unit': 'bag',
      'price': price,
      'min_qty': '0.010',
      'step': '0.010',
      'max_qty': '100',
      'available_somewhere': stock,
      'retail_price_slabs': slabs,
    },
  ],
};

/// A small shop that remembers what it was asked.
class TownApi extends Api {
  TownApi({this.signedIn = true, this.festival});
  bool signedIn;
  Map? festival;
  final sent = <(String, String, Map?, String?)>[];
  List basket = [];
  List offers = [
    {
      'id': 1,
      'name': 'Oil week',
      'discount_type': 'percent',
      'value': '10',
      'rules': {},
      'min_spend': '0',
      'max_discount': null,
      'categories': ['Oil'],
      'product_ids': [],
      'variant_ids': [],
      'customer_group': 'all',
      'ends_at': null,
    },
  ];
  int version = 0;
  List places = [
    {
      'id': 5,
      'label': 'Home',
      'address': '12 Mill Street',
      'phone': '9876543210',
      'latitude': '11.0',
      'longitude': '77.0',
    },
  ];
  Map<String, dynamic> order(
    int id,
    String status, {
    Map<String, dynamic> more = const {},
  }) => {
    'id': id,
    'number': 'ORD-00000$id',
    'method': 'delivery',
    'status': status,
    'branch_name': 'Main Mill',
    'created_at': '2026-12-31T05:00:00+00:00',
    'phone': '9876543210',
    'address': '12 Mill Street',
    'pickup_code': '482913',
    'subtotal': '2900.00',
    'discount': '100.00',
    'offer_name': 'New year offer',
    'delivery_fee': '30.00',
    'total': '2830.00',
    'payment_status': 'unpaid',
    'items': [
      {
        'id': 1,
        'variant_id': 10,
        'name': '26kg Gold Brand',
        'unit': 'bag',
        'quantity': '2.000',
        'price': '1450.00',
        'line_total': '2900.00',
      },
      {
        'id': 2,
        'variant_id': 999,
        'name': 'Old Rava 1 kg',
        'unit': 'pkt',
        'quantity': '1.000',
        'price': '50.00',
        'line_total': '50.00',
      },
    ],
    'events': [
      {
        'id': 1,
        'status': 'placed',
        'note': '',
        'created_at': '2026-12-31T05:00:00+00:00',
      },
    ],
    ...more,
  };
  late List orders = [
    order(3, 'dispatched'),
    order(
      2,
      'completed',
      more: {
        'payment_status': 'paid',
        'payment_collection': {
          'payments': [
            {'method': 'upi', 'amount': '2830.00'},
          ],
          'collected_at': '2026-12-31T08:00:00+00:00',
        },
      },
    ),
  ];
  @override
  Future<void> restore() async {}
  @override
  Future<void> logout() async => signedIn = false;
  Map<String, dynamic> get user => {
    'id': 1,
    'role': 'customer',
    'name': 'Asha Rani',
    'phone': '9876543210',
    'email': null,
  };
  @override
  Future<dynamic> call(
    String path, {
    String method = 'GET',
    Map<String, dynamic>? body,
    String? key,
  }) async {
    sent.add((method, path, body, key));
    if (path == '/catalogue') {
      return [
        product(
          1,
          '26kg Gold Brand',
          '26kg Rice',
          '1450',
          slabs: [
            {'from_qty': '5', 'price': '1400'},
          ],
        ),
        product(2, 'Groundnut Oil 1 Lit', 'Oil', '186', stock: 1),
      ];
    }
    if (path == '/offers') return offers;
    if (path == '/festival') return festival;
    if (path == '/branches') {
      return [
        {
          'id': 2,
          'name': 'Main Mill',
          'address': 'Main road',
          'hours': '09:00–21:00',
          'radius_km': '12.00',
          'accepting_orders': true,
        },
      ];
    }
    if (path == '/auth/session') return {'user': signedIn ? user : null};
    if (path == '/auth/otp/request') return {'development_otp': '123456'};
    if (path == '/auth/otp/verify') {
      if (body!['name'] == null) return {'profile_required': true};
      signedIn = true;
      return {'user': user};
    }
    if (path == '/cart/merge') {
      basket = body!['items'];
      return {};
    }
    if (path == '/cart') {
      if (method == 'PUT') {
        basket = body!['items'];
        version++;
      }
      return {'items': basket, 'version': version};
    }
    if (path == '/checkout/defaults') {
      return {'phone': '9876543210', 'address': ''};
    }
    if (path == '/customer/addresses') {
      if (method == 'GET') return places;
      final place = {'id': 6, ...body!};
      places = [...places, place];
      return place;
    }
    if (path == '/customer/addresses/5') {
      places = method == 'DELETE'
          ? []
          : [
              {'id': 5, ...body!},
            ];
      return places.isEmpty ? {'ok': true} : places.first;
    }
    if (path == '/checkout/branches') {
      Map<String, dynamic> shop(int id, String name, bool open) => {
        'id': id,
        'name': name,
        'address': 'Main road',
        'hours': '8 am to 9 pm',
        'distance_km': 2.5,
        'eligible': open,
        'missing': open ? [] : ['26kg Gold Brand'],
        'recommended': id == 2,
        'requires_approval': false,
        'delivery_fee': '30.00',
        'delivery_fee_pending': false,
        'delivery_fee_from': '30.00',
        'delivery_fee_to': '30.00',
        'subtotal': '2900.00',
        'discount': '100.00',
        'offer_name': 'New year offer',
        'offer_message': '',
        'offer_hints': [],
        'total': '2830.00',
      };
      return [shop(2, 'Main Mill', true), shop(4, 'Market Shop', false)];
    }
    if (path == '/orders' && method == 'POST') {
      basket = [];
      orders = [
        order(4, 'placed', more: {'can_cancel': true}),
        ...orders,
      ];
      return {'id': 4, 'number': 'ORD-000004'};
    }
    if (path == '/orders') return orders;
    return orders.firstWhere((o) => path == '/orders/${o['id']}');
  }
}

Future<(TownApi, CustomerCartController)> open(
  WidgetTester tester, {
  bool signedIn = true,
  Size size = const Size(390, 844),
  double text = 1,
  Map? festival,
}) async {
  tester.view.physicalSize = size;
  tester.view.devicePixelRatio = 1;
  tester.platformDispatcher.textScaleFactorTestValue = text;
  addTearDown(tester.view.reset);
  addTearDown(tester.platformDispatcher.clearAllTestValues);
  final api = TownApi(signedIn: signedIn, festival: festival);
  final kept = <String, String?>{};
  final cart = CustomerCartController(
    api,
    read: (k) async => kept[k],
    write: (k, v) async => kept[k] = v,
  );
  await tester.pumpWidget(
    MaterialApp(
      theme: customerTheme(),
      home: Store(api: api, cartController: cart),
    ),
  );
  await tester.pumpAndSettle();
  return (api, cart);
}

Future<void> press(WidgetTester tester, Finder what) async {
  await tester.ensureVisible(what);
  await tester.pumpAndSettle();
  await tester.tap(what);
  await tester.pumpAndSettle();
}

void main() {
  test('order words', () {
    expect(statusName({'method': 'pickup', 'status': 'ready'}), 'Ready');
    expect(statusName({'method': 'delivery', 'status': 'ready'}), 'Packed');
    expect(
      statusName({'status': 'cancelled', 'display_status': 'rejected'}),
      'Not accepted',
    );
    expect(
      stepsFor({'method': 'pickup'}).map((s) => s.status),
      isNot(contains('dispatched')),
    );
    expect(stepIndex({'method': 'pickup', 'status': 'completed'}), 4);
    expect(
      shortDate(DateTime(2026, 12, 31, 0, 5).toIso8601String(), DateTime(2027)),
      '31 Dec 2026, 12:05 am',
    );
    expect(shortDate(null), '');
    expect(
      eventNote({
        'status': 'placed',
        'note': 'Stock reserved; awaiting branch confirmation.',
      }),
      '',
    );
    expect(
      eventNote({'status': 'cancelled', 'note': 'Customer cancellation'}),
      'You cancelled this order.',
    );
    expect(
      eventNote({'status': 'cancelled', 'note': 'Shop closed today'}),
      'Shop closed today',
    );
  });

  testWidgets('basket to placed order', (tester) async {
    final (api, cart) = await open(tester);
    await press(tester, find.text('Add to cart').first);
    expect(cart.items, {10: 1});
    await tester.tap(find.text('Basket'));
    await tester.pumpAndSettle();
    expect(find.text('Buy 5 or more at ₹1,400 each'), findsOneWidget);
    // Quick presses must all count.
    for (var i = 0; i < 3; i++) {
      await tester.tap(find.byIcon(Icons.add_rounded));
    }
    await tester.pumpAndSettle();
    expect(cart.items, {10: 4});
    await press(tester, find.byTooltip('Remove 26kg Gold Brand'));
    expect(find.text('Your basket is empty'), findsOneWidget);
    await tester.tap(find.text('Undo'));
    await tester.pumpAndSettle();
    expect(cart.items, {10: 4});
    await press(tester, find.text('Continue to delivery'));
    await press(tester, find.text('Choose a saved place'));
    await tester.tap(find.text('Home').last);
    await tester.pumpAndSettle();
    await press(tester, find.text('Review order'));
    expect(find.text('Best for you'), findsOneWidget);
    expect(
      find.textContaining('Not available here: 26kg Gold Brand'),
      findsOneWidget,
    );
    expect(find.text('−₹100'), findsOneWidget);
    // Back goes to the step before, and everything is still there.
    await tester.binding.handlePopRoute();
    await tester.pumpAndSettle();
    expect(find.text('Delivery method'), findsOneWidget);
    await press(tester, find.text('Review order'));
    await press(tester, find.text('Place order'));
    final (_, _, body, key) = api.sent.lastWhere(
      (s) => s.$1 == 'POST' && s.$2 == '/orders',
    );
    expect(key, isNotNull);
    expect(body, containsPair('branch_id', 2));
    expect(body, containsPair('address', '12 Mill Street'));
    expect(body, containsPair('expected_delivery_fee', '30.00'));
    expect(find.text('Thank you! Order placed'), findsOneWidget);
    expect(cart.items, isEmpty);
    expect(find.text('Cancel order'), findsOneWidget);
  });

  testWidgets('a guest signs in from the basket and goes on to delivery', (
    tester,
  ) async {
    final (api, cart) = await open(tester, signedIn: false);
    await press(tester, find.text('Add to cart').first);
    await tester.tap(find.text('Basket'));
    await tester.pumpAndSettle();
    await press(tester, find.text('Sign in to continue'));
    // The button wakes up only for a real number.
    await tester.enterText(find.byType(TextField), '12345');
    await press(tester, find.text('Send code'));
    expect(find.text('Continue with mobile'), findsOneWidget);
    await tester.enterText(find.byType(TextField), '9876543210');
    await press(tester, find.text('Send code'));
    await press(tester, find.text('Change'));
    expect(
      find.text('Send code'),
      findsOneWidget,
      reason: 'a wrong number can be corrected',
    );
    await press(tester, find.text('Send code'));
    await press(tester, find.text('Use demo code'));
    await press(tester, find.text('Verify and continue'));
    await tester.enterText(find.byType(TextField).first, 'Asha Rani');
    await press(tester, find.text('Create account'));
    expect(find.text('Delivery details'), findsOneWidget);
    expect(api.signedIn, true);
    expect(cart.items, {10: 1}, reason: 'the basket comes along');
  });

  testWidgets('a guest can leave the sign-in page and keep shopping', (
    tester,
  ) async {
    await open(tester, signedIn: false);
    await tester.tap(find.text('Orders'));
    await tester.pumpAndSettle();
    await press(tester, find.text('Continue shopping'));
    expect(find.text('Shop by category'), findsOneWidget);
  });

  testWidgets('orders: code, details and ordering again', (tester) async {
    final (_, cart) = await open(tester);
    await tester.tap(find.text('Orders'));
    await tester.pumpAndSettle();
    expect(find.text('Delivery code: 482913'), findsOneWidget);
    await tester.scrollUntilVisible(
      find.text('ORD-000002'),
      200,
      scrollable: find.byType(Scrollable).first,
    );
    await press(tester, find.text('ORD-000002'));
    expect(find.text('Your delivery code'), findsNothing);
    expect(find.textContaining('UPI ₹2,830'), findsOneWidget);
    await tester.pageBack();
    await tester.pumpAndSettle();
    await press(tester, find.text('Order again'));
    expect(cart.items, {10: 2});
    expect(find.text('Your basket'), findsOneWidget);
    expect(find.text('1 product is not in stock and left out'), findsOneWidget);
  });

  testWidgets('the shop says when an order moves on', (tester) async {
    final (api, _) = await open(tester);
    api.orders = [api.order(3, 'completed'), ...api.orders.skip(1)];
    await tester.pump(const Duration(seconds: 31));
    await tester.pumpAndSettle();
    expect(find.text('ORD-000003: Delivered'), findsOneWidget);
    await tester.tap(find.text('View'));
    await tester.pumpAndSettle();
    expect(find.text('Your order was delivered.'), findsOneWidget);
    await tester.pageBack();
    await tester.pumpAndSettle();
    // With nothing on its way, the shop is not asked again.
    final asked = api.sent.length;
    await tester.pump(const Duration(seconds: 61));
    expect(api.sent.length, asked);
  });

  testWidgets(
    'account: places can be changed and removed, and sign out asks first',
    (tester) async {
      final (api, _) = await open(tester);
      await tester.tap(find.text('Account'));
      await tester.pumpAndSettle();
      expect(find.text('Asha Rani'), findsOneWidget);
      await press(tester, find.text('12 Mill Street · 9876543210'));
      await tester.tap(find.text('Farm'));
      await tester.pumpAndSettle();
      await press(tester, find.text('Save'));
      expect(api.places.first['label'], 'Farm');
      await press(tester, find.byTooltip('Remove Farm'));
      await press(tester, find.text('Remove'));
      expect(api.places, isEmpty);
      await press(tester, find.text('Our shops'));
      expect(find.text('Taking online orders'), findsOneWidget);
      await tester.tapAt(const Offset(200, 20));
      // The "saved" message goes away.
      await tester.pump(const Duration(seconds: 5));
      await tester.pumpAndSettle();
      await press(tester, find.text('Sign out'));
      await press(tester, find.text('Stay'));
      expect(api.signedIn, true);
      await press(tester, find.text('Sign out'));
      final asked = api.sent.length;
      await press(tester, find.widgetWithText(FilledButton, 'Sign out'));
      expect(api.signedIn, false);
      expect(
        api.sent.length,
        asked,
        reason: 'the page that leaves does not load again',
      );
      expect(find.text('Shop by category'), findsOneWidget);
    },
  );

  for (final (width, text) in [
    (320.0, 1.0),
    (320.0, 1.6),
    (390.0, 1.3),
    (900.0, 1.0),
  ]) {
    testWidgets('all pages fit $width wide with text x$text', (tester) async {
      final (api, cart) = await open(
        tester,
        size: Size(width, 800),
        text: text,
      );
      await cart.addAll({
        (await api.call('/catalogue'))[0]['variants'][0]: 2,
        (await api.call('/catalogue'))[1]['variants'][0]: 3,
      });
      await tester.pumpAndSettle();
      void fits(String page) =>
          expect(tester.takeException(), isNull, reason: page);
      Future<void> tab(IconData icon) async {
        await tester.tap(
          find.descendant(
            of: find.byType(NavigationBar),
            matching: find.byIcon(icon),
          ),
        );
        await tester.pumpAndSettle();
      }

      await tab(Icons.shopping_bag_outlined);
      expect(find.text('Only 1 bag left'), findsOneWidget);
      fits('basket');
      await press(tester, find.text('Continue to delivery'));
      fits('delivery');
      await press(tester, find.text('Choose a saved place'));
      fits('saved places');
      await tester.tap(find.text('Home').last);
      await tester.pumpAndSettle();
      await press(tester, find.text('Review order'));
      fits('review');
      await press(tester, find.text('Place order'));
      fits('placed');
      await tester.pageBack();
      await tester.pumpAndSettle();
      await tab(Icons.receipt_long_outlined);
      fits('orders');
      await tester.scrollUntilVisible(
        find.text('ORD-000003'),
        200,
        scrollable: find.byType(Scrollable).first,
      );
      await press(tester, find.text('ORD-000003'));
      fits('order');
      await tester.pageBack();
      await tester.pumpAndSettle();
      await tab(Icons.person_outline);
      fits('account');
      await press(tester, find.text('Add'));
      fits('place');
    });
    testWidgets('sign-in fits $width wide with text x$text', (tester) async {
      await open(tester, signedIn: false, size: Size(width, 800), text: text);
      await tester.tap(find.byIcon(Icons.person_outline));
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);
      await tester.enterText(find.byType(TextField), '9876543210');
      await press(tester, find.text('Send code'));
      expect(tester.takeException(), isNull);
      await press(tester, find.text('Use demo code'));
      await press(tester, find.text('Verify and continue'));
      expect(find.text('Create your account'), findsOneWidget);
      expect(tester.takeException(), isNull);
    });
  }
}
