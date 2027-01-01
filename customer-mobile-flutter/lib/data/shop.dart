/// Prices, quantities, sorting and filtering. No screens here, so it is easy to test.
library;

num number(Object? value, [num fallback = 0]) =>
    num.tryParse('${value ?? ''}') ?? fallback;

/// 125000 → ₹1,25,000 and 78.5 → ₹78.50
String rupees(num value) {
  final fixed = value.abs().toStringAsFixed(2).split('.');
  var whole = fixed[0], tail = '';
  if (whole.length > 3) {
    tail = ',${whole.substring(whole.length - 3)}';
    whole = whole.substring(0, whole.length - 3);
    while (whole.length > 2) {
      tail = ',${whole.substring(whole.length - 2)}$tail';
      whole = whole.substring(0, whole.length - 2);
    }
  }
  final paise = fixed[1] == '00' ? '' : '.${fixed[1]}';
  return '${value < 0 ? '−' : ''}₹$whole$tail$paise';
}

/// 2.0 → 2 and 0.250 → 0.25
String amount(num value) => value == value.roundToDouble()
    ? value.toInt().toString()
    : value
          .toStringAsFixed(3)
          .replaceFirst(RegExp(r'0+$'), '')
          .replaceFirst(RegExp(r'\.$'), '');

num minimum(Map v) => number(v['min_qty'], 1);
num stepOf(Map v) => number(v['step'], 1) > 0 ? number(v['step'], 1) : 1;
num maximum(Map v) => number(v['max_qty'], 9999);
bool inStock(Map v) =>
    v['available_somewhere'] == null ||
    number(v['available_somewhere']) >= minimum(v);

/// The price for one unit at this quantity, the way the store works it out.
num unitPrice(Map v, [num quantity = 0]) {
  var price = number(v['price']);
  for (final slab in v['retail_price_slabs'] as List? ?? const []) {
    if (quantity >= number(slab['from_qty'])) price = number(slab['price']);
  }
  return price;
}

num round3(num value) => (value * 1000).round() / 1000;

/// Units such as bag or kg are stored with a 0.01 or 0.001 step, meaning "any amount".
/// The buttons then count in ones, and a fraction can still be typed. Same rule as the website.
bool anyAmount(Map v) {
  if (stepOf(v) > .01 || minimum(v) >= 1 || maximum(v) < 1) return false;
  final steps = (1 - minimum(v)) / stepOf(v);
  return (steps - steps.round()).abs() < .0001;
}

/// The next quantity after pressing + or −. Null means the item leaves the basket.
num? nextQuantity(Map v, num now, int direction) {
  final ones = anyAmount(v);
  if (now <= 0) {
    if (direction < 0) return null;
    return ones && number(v['available_somewhere'], 1) >= 1 ? 1 : minimum(v);
  }
  if (ones) {
    final next = direction > 0 ? now.floor() + 1 : now.ceil() - 1;
    if (next <= 0) return null;
    return next > maximum(v) ? now : next;
  }
  final next = round3(now + stepOf(v) * direction);
  if (next < minimum(v)) return null;
  return next > maximum(v) ? now : next;
}

List variantsOf(Map product) => product['variants'] as List? ?? const [];

/// The first size that can be bought, otherwise the first size.
Map firstVariant(Map product) =>
    variantsOf(product)
        .cast<Map>()
        .firstWhere(inStock, orElse: () => variantsOf(product).first);
bool buyable(Map product) => variantsOf(product).any((v) => inStock(v));

enum Sort {
  relevance('Recommended'),
  low('Price: low to high'),
  high('Price: high to low'),
  offers('Offers first'),
  name('Name: A to Z');

  const Sort(this.label);
  final String label;
}

enum Band {
  under100('Under ₹100', 0, 100),
  to500('₹100 to ₹500', 100, 500),
  to2000('₹500 to ₹2,000', 500, 2000),
  over('Above ₹2,000', 2000, double.infinity);

  const Band(this.label, this.from, this.to);
  final String label;
  final num from, to;
}

/// Categories with the most products first.
List<String> categoriesOf(List products) {
  final counts = <String, int>{};
  for (final p in products) {
    if (variantsOf(p).isEmpty) continue;
    counts.update('${p['category']}', (n) => n + 1, ifAbsent: () => 1);
  }
  return counts.keys.toList()..sort((a, b) {
    final byCount = counts[b]! - counts[a]!;
    return byCount != 0 ? byCount : a.compareTo(b);
  });
}

List<Map> findProducts(
  List products, {
  String? category,
  String search = '',
  Sort sort = Sort.relevance,
  Set<Band> bands = const {},
  bool available = false,
  bool Function(Map product)? onOffer,
  bool offersOnly = false,
}) {
  final words = search.toLowerCase().split(RegExp(r'\s+'))
    ..removeWhere((w) => w.isEmpty);
  final found = <Map>[
    for (final Map p in products)
      if (variantsOf(p).isNotEmpty &&
          (category == null || p['category'] == category) &&
          (!available || buyable(p)) &&
          (!offersOnly || onOffer!(p)) &&
          (bands.isEmpty ||
              bands.any((b) {
                final price = unitPrice(firstVariant(p));
                return price >= b.from && price < b.to;
              })) &&
          words.every(
            '${p['name']} ${p['category']} ${p['description'] ?? ''}'
                .toLowerCase()
                .contains,
          ))
        p,
  ];
  final place = {for (var i = 0; i < found.length; i++) found[i]: i};
  num price(Map p) => unitPrice(firstVariant(p));
  int offer(Map p) => onOffer?.call(p) == true && buyable(p) ? 0 : 1;
  found.sort((a, b) {
    final by = switch (sort) {
      Sort.relevance => (buyable(a) ? 0 : 1) - (buyable(b) ? 0 : 1),
      Sort.offers => offer(a) - offer(b),
      Sort.low => price(a).compareTo(price(b)),
      Sort.high => price(b).compareTo(price(a)),
      Sort.name => '${a['name']}'.toLowerCase().compareTo(
        '${b['name']}'.toLowerCase(),
      ),
    };
    return by != 0 ? by : place[a]!.compareTo(place[b]!);
  });
  return found;
}
