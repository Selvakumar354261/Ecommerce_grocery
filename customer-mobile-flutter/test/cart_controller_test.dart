import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:chinnu_customer/data/api.dart';
import 'package:chinnu_customer/data/cart_controller.dart';

class CartApi extends Api {
  List<Map<String, dynamic>> items = [];
  int version = 0, merges = 0;
  @override
  Future<dynamic> call(
    String path, {
    String method = 'GET',
    Map<String, dynamic>? body,
    String? key,
  }) async {
    if (path == '/cart/merge') {
      merges++;
      final merged = {
        for (final item in items)
          item['variant_id']: num.parse(item['quantity'].toString()),
      };
      for (final item in body!['items']) {
        final qty = num.parse(item['quantity'].toString());
        if (qty > (merged[item['variant_id']] ?? 0)) {
          merged[item['variant_id']] = qty;
        }
      }
      items = [
        for (final e in merged.entries)
          {'variant_id': e.key, 'quantity': e.value.toString()},
      ];
      version++;
    } else if (method == 'PUT') {
      if (body!['version'] != version) {
        throw const ApiError('Basket changed on another device');
      }
      items = List<Map<String, dynamic>>.from(body['items']);
      version++;
    }
    return {'items': jsonDecode(jsonEncode(items)), 'version': version};
  }
}

void main() {
  late Map<String, String> storage;
  late CartApi api;
  CustomerCartController controller() => CustomerCartController(
    api,
    read: (k) async => storage[k],
    write: (k, v) async {
      if (v == null) {
        storage.remove(k);
      } else {
        storage[k] = v;
      }
    },
  );
  setUp(() {
    storage = {};
    api = CartApi();
  });
  test(
    'guest basket survives controller restart and merges once on sign in',
    () async {
      final first = controller();
      await first.restore(null);
      await first.add(1, 2);
      first.dispose();
      final second = controller();
      await second.restore(null);
      expect(second.items, {1: 2});
      api.items = [
        {'variant_id': 1, 'quantity': '1'},
      ];
      await second.restore(7);
      expect(second.items, {1: 2});
      expect(api.merges, 1);
      await second.restore(7);
      expect(api.merges, 1);
      second.dispose();
    },
  );
  test(
    'signed basket loads from backend and mutations are serialized',
    () async {
      api.items = [
        {'variant_id': 2, 'quantity': '0.25'},
      ];
      final cart = controller();
      await cart.restore(7);
      await Future.wait([cart.add(2, .25), cart.add(2, .25)]);
      expect(cart.items[2], .75);
      await cart.quantity(2, 1);
      expect(cart.items[2], 1);
      await cart.remove(2);
      expect(api.items, isEmpty);
      cart.dispose();
    },
  );
  test(
    'stale version restores server basket rather than overwriting it',
    () async {
      final cart = controller();
      await cart.restore(7);
      api.items = [
        {'variant_id': 3, 'quantity': '5'},
      ];
      api.version++;
      await expectLater(cart.add(1, 1), throwsA(isA<ApiError>()));
      expect(cart.items, {3: 5});
      expect(api.items.length, 1);
      cart.dispose();
    },
  );
  test('sign out does not expose account basket to guests; checkout follows backend clear', () async {
    api.items = [
      {'variant_id': 1, 'quantity': '2'},
    ];
    final cart = controller();
    await cart.restore(7);
    api.items = [];
    api.version++;
    await cart.placed();
    expect(cart.items, isEmpty);
    await cart.add(1, 1);
    await cart.restore(null);
    expect(cart.items, isEmpty);
    cart.dispose();
  });
}
