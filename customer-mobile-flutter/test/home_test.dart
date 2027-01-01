import 'package:chinnu_customer/data/offers.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

import 'account_test.dart' show open, press, product;

Map<String, dynamic> offer(
  String kind,
  String? value, {
  Map rules = const {},
  Map<String, dynamic> more = const {},
}) => {
  'discount_type': kind,
  'value': value,
  'rules': rules,
  'min_spend': '0',
  'max_discount': null,
  'categories': [],
  'product_ids': [],
  'variant_ids': [],
  ...more,
};

void main() {
  test('offers say the same as the website', () {
    final goods = [
      product(1, 'Gold Rice', 'Rice', '1450'),
      product(2, 'Oil', 'Oil', '186'),
    ];
    final free = offer(
      'buy_get',
      '100',
      rules: {
        'buy_quantity': '2',
        'get_quantity': '1',
        'get_product_ids': [2],
        'max_per_bill': 1,
      },
      more: {
        'product_ids': [1],
      },
    );
    expect(headline(free), 'Buy 2, get 1 free');
    expect(
      sentence(free, goods),
      'Buy 2 of Gold Rice and get 1 × Oil free, up to once on a bill.',
    );
    expect(
      includes(free, goods[1]),
      true,
      reason: 'the gift belongs to the offer',
    );
    final combo = offer(
      'combo',
      '1600',
      rules: {
        'combo': [
          {'product_id': 1, 'variant_id': null, 'quantity': '1'},
          {'product_id': null, 'variant_id': 20, 'quantity': '2'},
        ],
      },
    );
    expect(wholeShop(combo), false);
    expect(
      sentence(combo, goods),
      '1 × Gold Rice + 2 × Oil together for ₹1,600.',
    );
    final tiers = offer(
      'tiers',
      null,
      rules: {
        'tiers': [
          {'spend': '1000', 'kind': 'fixed', 'value': '50'},
          {'spend': '2000', 'kind': 'percent', 'value': '5'},
        ],
      },
    );
    expect(headline(tiers), 'Save up to 5%');
    expect(
      sentence(tiers, goods),
      'Spend ₹1,000 to save ₹50 and ₹2,000 to save 5%.',
    );
    final percent = offer(
      'percent',
      '10',
      more: {
        'categories': ['Oil'],
        'min_spend': '500',
        'max_discount': '80',
      },
    );
    expect(
      sentence(percent, goods),
      '10% off all Oil when you spend ₹500 or more on them, up to ₹80.',
    );
    expect(sentence(offer('fixed', '50'), goods), '₹50 off the whole bill.');
    expect(
      [
        tagFor([percent], goods[1], goods[1]['variants'][0]),
        tagFor([percent], goods[0], goods[0]['variants'][0]),
      ],
      ['10% off', null],
    );
  });

  testWidgets('front page: groups, offers, search and back', (tester) async {
    final (_, cart) = await open(tester);
    expect(find.text('Shop by category'), findsOneWidget);
    // Typing keeps the cursor in the box while the page under it changes.
    await tester.enterText(find.byType(TextField), 'oil');
    await tester.pumpAndSettle();
    expect(find.text('Search results'), findsOneWidget);
    expect(find.text('Groundnut Oil 1 Lit'), findsOneWidget);
    expect(
      tester.widget<EditableText>(find.byType(EditableText)).focusNode.hasFocus,
      true,
    );
    await tester.binding.handlePopRoute();
    await tester.pumpAndSettle();
    expect(find.text('Shop by category'), findsOneWidget);
    // An offer opens its own products. Choosing it again shows the whole shop.
    final ticker = find.textContaining('Oil week · 10% off all Oil.');
    for (final open in [true, false]) {
      await press(tester, ticker);
      expect(find.text('Active offers'), findsOneWidget);
      await press(tester, find.text('10% off all Oil.').last);
      expect(
        find.text('Shop by category'),
        open ? findsNothing : findsOneWidget,
      );
      if (open) expect(find.text('1 item'), findsOneWidget);
    }
    await press(tester, ticker);
    await press(tester, find.text('Buy more, pay less'));
    expect(find.text('26kg Gold Brand'), findsOneWidget);
    expect(find.text('Groundnut Oil 1 Lit'), findsNothing);
    await tester.tap(find.byTooltip('Back to shop home'));
    await tester.pumpAndSettle();
    await press(tester, find.text('26kg Rice').first);
    expect(find.text('Groundnut Oil 1 Lit'), findsNothing);
    await press(tester, find.text('Add to cart'));
    expect(cart.items, {10: 1});
    // Shop goes home from a list.
    await tester.tap(find.text('Shop'));
    await tester.pumpAndSettle();
    expect(find.text('Shop by category'), findsOneWidget);
  });

  for (final (width, text) in [
    (320.0, 1.0),
    (320.0, 1.6),
    (390.0, 1.3),
    (900.0, 1.0),
  ]) {
    testWidgets('front page fits $width wide with text x$text', (tester) async {
      await open(tester, size: Size(width, 2600), text: text);
      expect(tester.takeException(), isNull);
      await press(tester, find.text('26kg Rice').first);
      expect(find.byTooltip('Back to shop home'), findsOneWidget);
      expect(tester.takeException(), isNull);
    });
  }
}
