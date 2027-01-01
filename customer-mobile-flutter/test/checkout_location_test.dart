import 'package:chinnu_customer/data/api.dart';
import 'package:chinnu_customer/data/cart_controller.dart';
import 'package:chinnu_customer/screens/checkout.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

class LocationApi extends Api {
  int calls = 0;
  @override
  Future<dynamic> call(
    String path, {
    String method = 'GET',
    Map<String, dynamic>? body,
    String? key,
  }) async {
    if (path == '/checkout/branches') calls++;
    return path == '/checkout/defaults' ? {'phone': '', 'address': ''} : [];
  }
}

void main() {
  testWidgets(
    'delivery needs device location and address is labelled optional',
    (tester) async {
      final api = LocationApi();
      final basket = CustomerCartController(
        api,
        read: (_) async => '[{"variant_id":1,"quantity":1}]',
        write: (_, _) async {},
      );
      await basket.restore(null);
      await tester.pumpWidget(
        MaterialApp(
          home: CustomerCheckout(
            api: api,
            basket: basket,
            products: const [
              {
                'name': 'Rice',
                'variants': [
                  {'id': 1, 'label': '1 kg', 'unit': 'pack'},
                ],
              },
            ],
            signedIn: () => true,
            signIn: () async => true,
          ),
        ),
      );
      await tester.pumpAndSettle();
      await tester.tap(find.text('Continue to delivery'));
      await tester.pumpAndSettle();
      expect(find.text('Address / landmark (optional)'), findsOneWidget);
      await tester.tap(find.text('Review order'));
      await tester.pumpAndSettle();
      expect(
        find.text('Tap Use my location and allow location access first.'),
        findsOneWidget,
      );
      expect(api.calls, 0);
    },
  );
}
