import 'package:chinnu_customer/data/api.dart';
import 'package:chinnu_customer/screens/customer_pages.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

Map<String, dynamic> order(Map<String, dynamic> more) => {
  'id': 7,
  'number': 'ORD-000007',
  'status': 'placed',
  'display_status': 'placed',
  'branch_name': 'Mill',
  'items': [],
  'events': [],
  'total': '500.00',
  'delivery_fee': '0.00',
  ...more,
};

class OrdersApi extends Api {
  OrdersApi(this.orders);
  List orders;
  Map<String, dynamic>? sent;
  @override
  Future<dynamic> call(
    String path, {
    String method = 'GET',
    Map<String, dynamic>? body,
    String? key,
  }) async {
    if (path == '/orders') return orders;
    sent = {'path': path, ...?body};
    orders = [
      order({'status': 'cancelled', 'display_status': 'cancelled'}),
    ];
    return {};
  }
}

void main() {
  testWidgets('the delivery charge is shown as not yet known', (tester) async {
    final api = OrdersApi([
      order({'delivery_fee_pending': true, 'can_cancel': true}),
    ]);
    await tester.pumpWidget(MaterialApp(home: CustomerOrders(api: api)));
    await tester.pumpAndSettle();
    expect(find.text('Total before delivery: ₹500.00'), findsOneWidget);
    expect(find.textContaining('choose the vehicle'), findsOneWidget);
  });

  testWidgets('the customer sees the vehicle and can decline', (tester) async {
    final api = OrdersApi([
      order({
        'status': 'confirmed',
        'vehicle_name': '4 wheeler',
        'delivery_fee': '200.00',
        'total': '700.00',
        'can_cancel': true,
      }),
    ]);
    await tester.pumpWidget(MaterialApp(home: CustomerOrders(api: api)));
    await tester.pumpAndSettle();
    expect(find.text('Delivery by 4 wheeler: ₹200.00'), findsOneWidget);
    expect(find.text('Total including delivery: ₹700.00'), findsOneWidget);
    await tester.tap(find.text('Cancel order'));
    await tester.pumpAndSettle();
    await tester.tap(find.widgetWithText(FilledButton, 'Cancel order'));
    await tester.pumpAndSettle();
    expect(api.sent!['path'], '/orders/7/transition');
    expect(api.sent!['action'], 'cancel');
    expect(find.text('Cancel order'), findsNothing);
  });
}
