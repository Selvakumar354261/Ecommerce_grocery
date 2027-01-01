/// Running offers in plain words, the same as on the website (frontend/src/lib/offerText.ts).
/// The server alone decides what an offer saves.
library;

import 'shop.dart';

List _ids(Map o, String key) => o[key] as List? ?? const [];
Map _rules(Map o) => o['rules'] as Map? ?? const {};
String _list(List<String> names, [int most = 3]) {
  final shown = names.length > most + 1
      ? [...names.take(most), '${names.length - most} more']
      : names;
  return shown.length < 2
      ? shown.join()
      : '${shown.take(shown.length - 1).join(', ')} and ${shown.last}';
}

bool wholeShop(Map o) =>
    o['discount_type'] != 'combo' &&
    _ids(o, 'categories').isEmpty &&
    _ids(o, 'product_ids').isEmpty &&
    _ids(o, 'variant_ids').isEmpty;

/// Does this product, or this one size of it, belong to the offer?
bool includes(Map o, Map product, [Object? size]) {
  final sizes = size == null
          ? [for (final v in variantsOf(product)) v['id']]
          : [size],
      rules = _rules(o);
  if (o['discount_type'] == 'combo') {
    return _ids(rules, 'combo').any(
      (x) =>
          x['product_id'] == product['id'] || sizes.contains(x['variant_id']),
    );
  }
  return wholeShop(o) ||
      _ids(o, 'categories').contains(product['category']) ||
      _ids(o, 'product_ids').contains(product['id']) ||
      _ids(rules, 'get_product_ids').contains(product['id']) ||
      sizes.any(
        (id) =>
            _ids(o, 'variant_ids').contains(id) ||
            _ids(rules, 'get_variant_ids').contains(id),
      );
}

String _off(Object? kind, Object? value) =>
    kind == 'percent' ? '${amount(number(value))}%' : rupees(number(value));

/// A few words for a ticket or a product card.
String headline(Map o) {
  final value = number(o['value']), rules = _rules(o);
  switch (o['discount_type']) {
    case 'percent':
      return '${amount(value)}% off';
    case 'fixed':
      return '${rupees(value)} off${rules['per_item'] == true ? ' each' : ''}';
    case 'buy_get':
      return 'Buy ${amount(number(rules['buy_quantity']))}, get ${amount(number(rules['get_quantity']))} '
          '${value == 100 ? 'free' : 'at ${amount(value)}% off'}';
    case 'combo':
      return 'Combo for ${rupees(value)}';
  }
  final tiers = _ids(rules, 'tiers');
  if (tiers.isEmpty) return 'Spend more, save more';
  return 'Save ${tiers.length > 1 ? 'up to ' : ''}${_off(tiers.last['kind'], tiers.last['value'])}';
}

/// The deal as one sentence.
String sentence(Map o, List products) {
  String product(Object? id) =>
      '${products.cast<Map>().where((p) => p['id'] == id).firstOrNull?['name'] ?? 'a product no longer sold'}';
  String size(Object? id) =>
      '${products.cast<Map>().where((p) => variantsOf(p).any((v) => v['id'] == id)).firstOrNull?['name'] ?? 'a product no longer sold'}';
  final value = number(o['value']),
      rules = _rules(o),
      kind = o['discount_type'];
  final scope = wholeShop(o)
      ? ''
      : _list([
          for (final c in _ids(o, 'categories')) 'all $c',
          for (final id in _ids(o, 'product_ids')) product(id),
          for (final id in _ids(o, 'variant_ids')) size(id),
        ]);
  final cap = o['max_discount'] == null
      ? ''
      : ', up to ${rupees(number(o['max_discount']))}';
  final spend = number(o['min_spend']) > 0
      ? ' when you spend ${rupees(number(o['min_spend']))} or more${scope.isEmpty ? '' : ' on them'}'
      : '';
  final most = rules['max_per_bill'];
  final often = most == null
      ? ''
      : ', up to ${most == 1 ? 'once' : '$most times'} on a bill';
  String or(String other) => scope.isEmpty ? other : scope;
  switch (kind) {
    case 'percent':
      return '${amount(value)}% off ${or('everything')}$spend$cap.';
    case 'fixed':
      return rules['per_item'] == true
          ? '${rupees(value)} off every item of ${or('the shop')}$spend$cap.'
          : '${rupees(value)} off ${or('the whole bill')}$spend.';
    case 'buy_get':
      final reward = value == 100 ? 'free' : 'at ${amount(value)}% off';
      final buy = amount(number(rules['buy_quantity'])),
          get = amount(number(rules['get_quantity']));
      final gifts = [
        for (final id in _ids(rules, 'get_product_ids')) product(id),
        for (final id in _ids(rules, 'get_variant_ids')) size(id),
      ];
      if (gifts.isNotEmpty) {
        return 'Buy $buy of ${or('any product')} and get $get ${gifts.length > 1 ? 'of' : '×'} ${_list(gifts)} $reward$often$cap.';
      }
      return rules['mix'] == true
          ? 'Buy any $buy from ${or('the shop')} and get $get more $reward; the cheapest counts$often$cap.'
          : 'Buy $buy of the same item from ${or('the shop')} and get $get more $reward$often$cap.';
    case 'combo':
      final items = [
        for (final x in _ids(rules, 'combo'))
          '${amount(number(x['quantity']))} × ${x['variant_id'] == null ? product(x['product_id']) : size(x['variant_id'])}',
      ];
      return '${items.join(' + ')} together for ${rupees(value)}$often.';
  }
  final steps = [
    for (final t in _ids(rules, 'tiers'))
      '${rupees(number(t['spend']))} to save ${_off(t['kind'], t['value'])}',
  ];
  return 'Spend ${_list(steps, 9)}${scope.isEmpty ? '' : ', on $scope'}$cap.';
}

/// The next cheaper price for buying more, if there is one.
Map? nextSaving(Map v, [num quantity = 0]) =>
    (v['retail_price_slabs'] as List? ?? const [])
        .cast<Map>()
        .where(
          (s) =>
              number(s['from_qty']) > quantity &&
              number(s['price']) < unitPrice(v, quantity),
        )
        .firstOrNull;
bool hasSaving(Map p) =>
    variantsOf(p).any((v) => inStock(v) && nextSaving(v) != null);

/// The few words on a product picture. Whole-shop offers are shown once on the home page instead.
String? tagFor(List offers, Map product, Map variant) {
  final offer = offers
      .cast<Map>()
      .where((o) => !wholeShop(o) && includes(o, product, variant['id']))
      .firstOrNull;
  if (offer != null) return headline(offer);
  final saving = inStock(variant) ? nextSaving(variant) : null;
  return saving == null
      ? null
      : '${rupees(number(saving['price']))} on ${amount(number(saving['from_qty']))}+';
}

/// Lower prices for larger quantities, shown between the offers like one of them.
const bulkPrices = {'id': 'bulk', 'name': 'Buy more, pay less'};
bool inDeal(Map deal, Map product) =>
    deal['id'] == 'bulk' ? hasSaving(product) : includes(deal, product);
String dealText(Map deal, List products) => deal['id'] == 'bulk'
    ? 'Lower prices on larger quantities.'
    : sentence(deal, products);
