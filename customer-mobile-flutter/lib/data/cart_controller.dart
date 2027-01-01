import 'dart:convert';

import 'package:flutter/foundation.dart';

import 'api.dart';
import 'shop.dart';

class CustomerCartController extends ChangeNotifier {
  CustomerCartController(
    this.api, {
    Future<String?> Function(String)? read,
    Future<void> Function(String, String?)? write,
  }) : read = read ?? ((key) => Api.storage.read(key: key)),
       write =
           write ??
           ((key, value) => value == null
               ? Api.storage.delete(key: key)
               : Api.storage.write(key: key, value: value));
  final Api api;
  final Future<String?> Function(String) read;
  final Future<void> Function(String, String?) write;
  final Map<int, num> items = {};
  int? userId;
  int version = 0;
  bool ready = false, busy = false;
  String error = '';
  bool closed = false;
  Future<void> tail = Future.value();
  Future<void> run(Future<void> Function() action) {
    final result = tail.then((_) async {
      if (closed) return;
      busy = true;
      error = '';
      notifyListeners();
      try {
        await action();
      } catch (e) {
        error = e.toString();
        rethrow;
      } finally {
        busy = false;
        if (!closed) notifyListeners();
      }
    });
    tail = result.catchError((Object _) {});
    return result;
  }

  void apply(List lines) {
    items.clear();
    for (final line in lines) {
      items[line['variant_id'] as int] = num.parse('${line['quantity']}');
    }
  }

  List<Map<String, dynamic>> lines(Map<int, num> values) => [
    for (final e in values.entries)
      {'variant_id': e.key, 'quantity': e.value.toString()},
  ];
  Future<void> restore(int? account) => run(() async {
    ready = false;
    if (userId != account) {
      items.clear();
    }
    userId = account;
    final guest = jsonDecode(await read('guest-cart') ?? '[]') as List;
    if (account == null) {
      apply(guest);
      version = 0;
      ready = true;
      return;
    }
    if (guest.isNotEmpty) {
      var key = await read('guest-cart-merge-key');
      key ??= 'mobile-cart-${DateTime.now().microsecondsSinceEpoch}';
      await write('guest-cart-merge-key', key);
      try {
        await api.call(
          '/cart/merge',
          method: 'POST',
          body: {'items': guest},
          key: key,
        );
        await write('guest-cart', '[]');
        await write('guest-cart-merge-key', null);
      } catch (e) {
        error = 'Guest items could not be merged: $e';
      }
    }
    final saved = await api.call('/cart');
    apply(saved['items']);
    version = saved['version'];
    ready = true;
  });
  Future<void> update(Map<int, num> values) async {
    if (!ready) throw const ApiError('Load your saved basket before editing.');
    if (userId == null) {
      await write('guest-cart', jsonEncode(lines(values)));
      await write('guest-cart-merge-key', null);
      items
        ..clear()
        ..addAll(values);
      return;
    }
    try {
      final saved = await api.call(
        '/cart',
        method: 'PUT',
        body: {'items': lines(values), 'version': version},
      );
      apply(saved['items']);
      version = saved['version'];
    } catch (e) {
      try {
        final saved = await api.call('/cart');
        apply(saved['items']);
        version = saved['version'];
      } catch (_) {
        ready = false;
      }
      rethrow;
    }
  }

  Future<void> add(int id, num quantity) =>
      run(() => update({...items, id: (items[id] ?? 0) + quantity}));
  Future<void> quantity(int id, num quantity) =>
      run(() => update({...items, id: quantity}));

  /// One press on + or −. Counted from the saved basket, so quick presses all count.
  Future<void> step(Map variant, int direction) => run(() {
    final id = variant['id'] as int, now = items[id] ?? 0;
    final next = nextQuantity(variant, now, direction);
    return next == now
        ? Future.value()
        : update(
            next == null ? ({...items}..remove(id)) : {...items, id: next},
          );
  });

  /// Several products in one go, for ordering again. Never more than one customer may buy.
  Future<void> addAll(Map<Map, num> wanted) => run(() {
    final next = {...items};
    wanted.forEach((variant, quantity) {
      final id = variant['id'] as int, sum = round3((next[id] ?? 0) + quantity);
      next[id] = sum > maximum(variant) ? maximum(variant) : sum;
    });
    return update(next);
  });
  Future<void> remove(int id) => run(() {
    final next = {...items}..remove(id);
    return update(next);
  });
  Future<void> placed() {
    items.clear();
    ready = false;
    if (!closed) notifyListeners();
    return restore(userId);
  } // Backend clears the cart in the order transaction.

  @override
  void dispose() {
    closed = true;
    super.dispose();
  }
}
