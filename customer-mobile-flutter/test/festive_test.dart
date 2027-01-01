import 'dart:io';

import 'package:chinnu_customer/data/api.dart';
import 'package:chinnu_customer/festive/art.dart';
import 'package:chinnu_customer/festive/festive.dart';
import 'package:chinnu_customer/festive/scenes.dart';
import 'package:chinnu_customer/widgets/motion.dart';
import 'package:chinnu_customer/widgets/shop_launch.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

import 'account_test.dart' show open, press;

const effects = [
  'falling',
  'floating',
  'fireworks',
  'opening',
  'garland',
  'pictures',
  'tap',
];
Map today(
  String id, {
  String where = 'browse',
  String banner = 'big',
  List more = const [],
}) => {
  'id': id,
  'greeting': 'Happy days · from CHINNU',
  'effects': [...effects, ...more],
  'piece': 'confetti',
  'amount': 'many',
  'speed': 'normal',
  'where': where,
  'banner': banner,
  'street': true,
};

/// Files are read outside the test clock.
Future<void> art(WidgetTester tester, String id) => tester.runAsync(() async {
  await FestiveArt.load(id);
  await CountryArt.load();
});

/// Hands the drawings that were read to the page.
Future<void> shown(WidgetTester tester) async {
  await tester.runAsync(() => Future<void>.delayed(Duration.zero));
  await tester.pump();
}

void main() {
  final all = [
    for (final file in Directory('assets/festive').listSync())
      file.uri.pathSegments.last.replaceFirst('.json', ''),
  ]..removeWhere((name) => name == 'common' || name == 'login');

  test('only a festival that is understood is shown', () {
    for (final bad in [
      null,
      [],
      {'id': null},
      {'id': '../secret'},
    ]) {
      expect(FestiveLook.read(bad), isNull);
    }
    final look = FestiveLook.read(today('diwali', where: 'home'))!;
    expect(look.lines, ['Happy days', 'from CHINNU']);
    expect(look.showsOn(FestivePlace.home), true);
    expect(look.showsOn(FestivePlace.browse), false);
  });

  testWidgets('every festival has its own scene, moving and still', (
    tester,
  ) async {
    expect(all, hasLength(11));
    addTearDown(() => endlessMotion = false);
    for (final moving in [false, true]) {
      endlessMotion = moving;
      for (final id in all) {
        await art(tester, id);
        final look = FestiveLook.read(today(id))!;
        final controller = FestiveController(Api());
        await tester.pumpWidget(
          MaterialApp(
            key: ValueKey((id, moving)),
            home: Scaffold(
              body: ListView(
                children: [
                  FestiveHero(controller: controller, look: look),
                  FestiveBand(look: look, onClose: () {}),
                  ShopFooter(look: look),
                ],
              ),
            ),
          ),
        );
        await shown(tester);
        for (var i = 0; i < 12; i++) {
          await tester.pump(const Duration(milliseconds: 160));
        }
        expect(find.text('Happy days'), findsWidgets, reason: id);
        expect(tester.takeException(), isNull, reason: '$id $moving');
      }
    }
    await tester.pumpWidget(const SizedBox());
  });

  testWidgets('the scene is on the front page until it is closed', (
    tester,
  ) async {
    await art(tester, 'new-year');
    await open(tester, festival: today('new-year'));
    await shown(tester);
    expect(find.byType(FestiveHero), findsOneWidget);
    await press(tester, find.text('26kg Rice').first);
    expect(find.byType(FestiveBand), findsNothing, reason: 'not on lists');
    await tester.tap(find.text('Orders'));
    await tester.pumpAndSettle();
    await shown(tester);
    await tester.tap(find.byTooltip('Turn off festive animations'));
    await tester.pumpAndSettle();
    expect(find.byType(FestiveBand), findsNothing);
    await tester.tap(find.text('Shop'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Shop'));
    await tester.pumpAndSettle();
    expect(find.byTooltip('Back to shop home'), findsNothing);
    expect(find.byType(FestiveHero), findsNothing);
  });

  testWidgets('a festival shows only where the shop wants it', (tester) async {
    await art(tester, 'pongal');
    await open(
      tester,
      signedIn: false,
      festival: today('pongal', where: 'home', banner: 'small'),
    );
    await shown(tester);
    expect(find.byType(FestiveBand), findsOneWidget);
    await tester.tap(find.text('Account'));
    await tester.pumpAndSettle();
    expect(find.text('Continue with mobile'), findsOneWidget);
    expect(find.byType(FestiveBand), findsNothing);
  });

  testWidgets('the logo flies to its place in the top bar', (tester) async {
    addTearDown(() => endlessMotion = false);
    endlessMotion = true;
    await tester.pumpWidget(
      MaterialApp(
        home: ShopLaunch(buildShop: (mark) => Scaffold(body: mark)),
      ),
    );
    await tester.runAsync(
      () => precacheImage(
        const AssetImage('assets/chinnu-mark.png'),
        tester.element(find.byType(ShopLaunch)),
      ),
    );
    for (var i = 0; i < 20; i++) {
      await tester.pump(const Duration(milliseconds: 100));
    }
    expect(tester.takeException(), isNull);
    expect(
      find.byType(ShopMark),
      findsOneWidget,
      reason: 'the logo has reached its place',
    );
  });

  testWidgets('the app starts with the logo and no movement when asked', (
    tester,
  ) async {
    tester.platformDispatcher.accessibilityFeaturesTestValue =
        const FakeAccessibilityFeatures(disableAnimations: true);
    addTearDown(tester.platformDispatcher.clearAllTestValues);
    await tester.pumpWidget(
      MaterialApp(
        home: ShopLaunch(buildShop: (mark) => Scaffold(body: mark)),
      ),
    );
    await tester.pump();
    expect(find.byType(ShopMark), findsOneWidget);
  });
}
