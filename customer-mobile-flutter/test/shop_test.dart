import 'package:chinnu_customer/data/api.dart';
import 'package:chinnu_customer/data/cart_controller.dart';
import 'package:chinnu_customer/data/shop.dart';
import 'package:chinnu_customer/screens/store.dart';
import 'package:chinnu_customer/widgets/theme.dart';
import 'package:chinnu_customer/widgets/product_art.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

Map<String, dynamic> item(
  int id,
  String name,
  String category,
  num price, {
  num stock = 50,
  List? variants,
}) => {
  'id': id,
  'name': name,
  'category': category,
  'images': [],
  'description': '',
  'variants':
      variants ??
      [
        {
          'id': id * 10,
          'label': name,
          'unit': 'bag',
          'price': '$price',
          'min_qty': '1',
          'step': '1',
          'max_qty': '5',
          'available_somewhere': '$stock',
          'retail_price_slabs': [],
        },
      ],
};

final goods = [
  item(1, '26kg LG Brand', '26kg Rice', 1450, stock: 0),
  item(2, '26kg Gold Brand', '26kg Rice', 1300),
  item(3, 'Groundnut Oil 1 Lit', 'Oil', 186),
  item(
    4,
    'Loose Ragi',
    'Loose Products',
    0,
    variants: [
      {
        'id': 41,
        'label': 'Loose',
        'unit': 'kg',
        'price': '48.50',
        'min_qty': '0.25',
        'step': '0.25',
        'max_qty': '50',
        'available_somewhere': '9',
        'retail_price_slabs': [
          {'from_qty': '10', 'price': '45'},
        ],
      },
      {
        'id': 42,
        'label': '5 kg bag',
        'unit': 'bag',
        'price': '230',
        'min_qty': '1',
        'step': '1',
        'max_qty': '9',
        'available_somewhere': '9',
        'retail_price_slabs': [],
      },
    ],
  ),
];

class ShopApi extends Api {
  @override
  Future<void> restore() async {}
  @override
  Future<dynamic> call(
    String path, {
    String method = 'GET',
    Map<String, dynamic>? body,
    String? key,
  }) async => path == '/catalogue' ? goods : {'user': null};
}

/// Opens a group from the front page.
Future<void> group(WidgetTester tester, String name) async {
  await tester.ensureVisible(find.text(name).first);
  await tester.tap(find.text(name).first);
  await tester.pumpAndSettle();
}

Future<CustomerCartController> open(
  WidgetTester tester, {
  Size size = const Size(390, 844),
  double text = 1,
}) async {
  tester.view.physicalSize = size;
  tester.view.devicePixelRatio = 1;
  tester.platformDispatcher.textScaleFactorTestValue = text;
  addTearDown(tester.view.reset);
  addTearDown(tester.platformDispatcher.clearAllTestValues);
  final api = ShopApi(),
      cart = CustomerCartController(
        api,
        read: (_) async => null,
        write: (_, _) async {},
      );
  await tester.pumpWidget(
    MaterialApp(
      theme: customerTheme(),
      home: Store(api: api, cartController: cart),
    ),
  );
  await tester.pumpAndSettle();
  return cart;
}

void main() {
  test('prices, quantities and order follow the store rules', () {
    expect(
      [rupees(125000), rupees(78.5), rupees(999), rupees(12345678)],
      ['₹1,25,000', '₹78.50', '₹999', '₹1,23,45,678'],
    );
    expect(
      [amount(2), amount(.25), amount(10.0), amount(1.5)],
      ['2', '0.25', '10', '1.5'],
    );
    final loose = variantsOf(goods[3]).first as Map;
    expect([unitPrice(loose, 9.75), unitPrice(loose, 10)], [48.5, 45]);
    expect(nextQuantity(loose, 0, 1), .25);
    expect(nextQuantity(loose, .25, -1), null);
    expect(
      nextQuantity({'min_qty': '0.1', 'step': '0.1', 'max_qty': '9'}, .2, 1),
      .3,
    );
    expect(
      nextQuantity({'min_qty': '1', 'step': '1', 'max_qty': '5'}, 5, 1),
      5,
    );
    const bag = {
      'min_qty': '0.010',
      'step': '0.010',
      'max_qty': '100.000',
      'available_somewhere': 4.0,
    };
    expect(
      [
        nextQuantity(bag, 0, 1),
        nextQuantity(bag, 1, 1),
        nextQuantity(bag, 2.5, 1),
        nextQuantity(bag, 100, 1),
      ],
      [1, 2, 3, 100],
    );
    expect(
      [
        nextQuantity(bag, 2, -1),
        nextQuantity(bag, 2.5, -1),
        nextQuantity(bag, 1, -1),
        nextQuantity(bag, .5, -1),
      ],
      [1, 2, null, null],
    );
    expect(nextQuantity({...bag, 'available_somewhere': .5}, 0, 1), .01);
    List ids({
      String? category,
      String search = '',
      Sort sort = Sort.relevance,
      Set<Band> bands = const {},
      bool available = false,
    }) => findProducts(
      goods,
      category: category,
      search: search,
      sort: sort,
      bands: bands,
      available: available,
    ).map((p) => p['id']).toList();
    expect(ids(), [2, 3, 4, 1], reason: 'out of stock goes last');
    expect(ids(sort: Sort.low), [4, 3, 2, 1]);
    expect(ids(category: '26kg Rice', available: true), [2]);
    expect(ids(search: 'brand gold'), [2]);
    expect(ids(bands: {Band.under100, Band.to500}), [3, 4]);
    expect(categoriesOf(goods), ['26kg Rice', 'Loose Products', 'Oil']);
  });
  test('drawings match the product', () {
    String pack(String n, String c, [String u = '']) =>
        lookOf(n, c, unit: u).pack;
    expect(pack('26kg LG Brand', '26kg Rice', 'bag'), 'sack');
    expect(pack('Groundnut Oil 1 Lit Bot', 'Oil', 'bot'), 'bottle');
    expect(pack('Palm Oil 15 Lit Tin', 'Oil', 'Tin'), 'tin');
    expect(pack('Loose Ragi', 'Loose Products', 'kg'), 'bowl');
    expect(lookOf('1/2kg Rava', 'Packets').size, '½ kg');
  });
  testWidgets('choose a quantity, then add, change and remove', (tester) async {
    final cart = await open(tester);
    await group(tester, 'Oil');
    expect(find.text('Groundnut Oil 1 Lit'), findsOneWidget);
    expect(find.text('26kg Gold Brand'), findsNothing);
    await tester.tap(find.byIcon(Icons.add_rounded));
    await tester.tap(find.byIcon(Icons.add_rounded));
    await tester.pumpAndSettle();
    expect(cart.items, isEmpty, reason: 'choosing changes nothing yet');
    await tester.tap(find.text('Add to cart'));
    await tester.pumpAndSettle();
    expect(cart.items, {30: 2});
    expect(find.text('Added to cart'), findsOneWidget);
    expect(find.text('In cart'), findsOneWidget);
    await tester.tap(find.byIcon(Icons.add_rounded));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Update cart'));
    await tester.pumpAndSettle();
    expect(cart.items, {30: 3});
    for (var i = 0; i < 3; i++) {
      await tester.tap(find.byIcon(Icons.remove_rounded));
      await tester.pumpAndSettle();
    }
    await tester.tap(find.text('Remove'));
    await tester.pumpAndSettle();
    expect(cart.items, isEmpty);
  });
  testWidgets('search, sort and filter', (tester) async {
    await open(tester);
    await tester.enterText(find.byType(TextField), 'nothing like this');
    await tester.pumpAndSettle();
    await tester.tap(find.text('Browse all products'));
    await tester.pumpAndSettle();
    await group(tester, '26kg Rice');
    expect(find.text('2 items'), findsOneWidget);
    await tester.tap(find.text('Sort'));
    await tester.pumpAndSettle();
    await tester.tap(find.text(Sort.low.label));
    await tester.pumpAndSettle();
    expect(find.text(Sort.low.label), findsOneWidget);
    await tester.tap(find.text('Filters'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('In stock only'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Show 1 item'));
    await tester.pumpAndSettle();
    expect(find.text('Filters (1)'), findsOneWidget);
    expect(find.text('26kg LG Brand'), findsNothing);
    await tester.tap(find.text('Filters (1)'));
    await tester.pumpAndSettle();
    await tester.tap(find.text(Band.under100.label));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Show 0 items'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Clear filters'));
    await tester.pumpAndSettle();
    expect(find.text('2 items'), findsOneWidget);
  });
  testWidgets('sizes, the details sheet and the basket go together', (
    tester,
  ) async {
    final cart = await open(tester);
    await group(tester, 'Loose Products');
    // The size chosen in the sheet stays chosen on the card.
    await tester.tap(find.text('Loose Ragi'));
    await tester.pumpAndSettle();
    expect(find.text('10 kg or more: ₹45 per kg'), findsOneWidget);
    await tester.tap(find.text('5 kg bag').last);
    await tester.pumpAndSettle();
    expect(find.text('Buy more, save more'), findsNothing);
    await tester.tap(find.text('Loose').last);
    await tester.pumpAndSettle();
    await tester.ensureVisible(find.text('Add to cart').last);
    await tester.tap(find.text('Add to cart').last);
    await tester.pumpAndSettle();
    expect(cart.items, {41: .25});
    await tester.ensureVisible(find.text('View basket'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('View basket'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('0.25 kg'));
    await tester.pumpAndSettle();
    await tester.enterText(find.byType(TextField), '10.1');
    await tester.tap(find.text('Save'));
    await tester.pumpAndSettle();
    expect(find.textContaining('in steps of 0.25'), findsOneWidget);
    await tester.enterText(find.byType(TextField), '10');
    await tester.tap(find.text('Save'));
    await tester.pumpAndSettle();
    expect(cart.items, {41: 10});
    expect(find.text('₹450'), findsWidgets);
  });
  for (final (width, text) in [
    (320.0, 1.0),
    (320.0, 1.6),
    (390.0, 1.3),
    (900.0, 1.0),
  ]) {
    testWidgets('fits $width wide with text x$text', (tester) async {
      final cart = await open(tester, size: Size(width, 800), text: text);
      await cart.step(variantsOf(goods[1]).first, 1);
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);
      await group(tester, '26kg Rice');
      expect(tester.takeException(), isNull);
      await tester.ensureVisible(find.text('26kg Gold Brand'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('26kg Gold Brand'));
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);
      await tester.ensureVisible(find.text('View basket'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('View basket'));
      await tester.pumpAndSettle();
      expect(find.text('Your basket'), findsOneWidget);
      expect(tester.takeException(), isNull);
    });
  }
}
