import 'package:flutter/material.dart';

import '../data/api.dart';
import '../data/shop.dart';

/// Drawings of packs, the same as on the website (frontend/src/store/art.ts).
/// Shown until the product has a photo.
const _colors = {
  'rice': (Color(0xffdff5e5), Color(0xff15803d)),
  'idly': (Color(0xffd9f1f2), Color(0xff0f6e78)),
  'broken': (Color(0xffedf5d3), Color(0xff5b7012)),
  'feed': (Color(0xfff5e8d5), Color(0xff8a5a20)),
  'oil': (Color(0xfffdf1c7), Color(0xffa86400)),
  'pulse': (Color(0xfffde6d6), Color(0xffad4a16)),
  'millet': (Color(0xffefe3ea), Color(0xff7c3a5a)),
  'flour': (Color(0xfff1ede0), Color(0xff75622f)),
  'offer': (Color(0xfffde2e2), Color(0xffb3261e)),
  'other': (Color(0xffe3ebe6), Color(0xff40604e)),
};

/// First match wins, so the specific words come before the general ones.
final _contents = [
  (RegExp(r'noodle'), 'flour', 'NOODLES'),
  (RegExp(r'sambar thool|masala'), 'pulse', 'MASALA'),
  (RegExp(r'sugar|sar?kk?arai|jaggery'), 'flour', 'SUGAR'),
  (RegExp(r'thavi?du|thavdu'), 'feed', 'BRAN'),
  (RegExp(r'punn?akk?u|punnakku|katalapunnaku'), 'feed', 'OIL CAKE'),
  (RegExp(r'paruthi'), 'feed', 'COTTON SEED'),
  (RegExp(r'rava'), 'flour', 'RAVA'),
  (RegExp(r'mavu|flour'), 'flour', 'FLOUR'),
  (RegExp(r'idly'), 'idly', 'IDLY RICE'),
  (RegExp(r'broken'), 'broken', 'BROKEN RICE'),
  (
    RegExp(r'kambu|ragi|cholam|thinai|samai|varagu|kuthirai'),
    'millet',
    'MILLET',
  ),
  (RegExp(r'nuts|almond|cashew|peanut|muthu'), 'pulse', 'NUTS'),
  (
    RegExp(r'parr?upp?u|kadala|sundal|kollu|ulunth|udwat|paer|\bdal\b'),
    'pulse',
    'PULSES',
  ),
  (RegExp(r'rice|basmat|\bsamba\b|seeragasamba|pacharisi'), 'rice', 'RICE'),
];
final _oils = [
  (RegExp(r'kad[ae]l|groundnut'), 'GROUNDNUT'),
  (RegExp(r'nalla'), 'SESAME'),
  (RegExp(r'thenkai|coconut'), 'COCONUT'),
  (RegExp(r'velak'), 'CASTOR'),
  (RegExp(r'lamp'), 'LAMP OIL'),
  (RegExp(r'pal[ae]?m'), 'PALM'),
  (RegExp(r'kaduku'), 'MUSTARD'),
  (RegExp(r'\bsf\b|sunflower'), 'SUNFLOWER'),
];

class Look {
  const Look(this.pack, this.word, this.size, this.weight, this.family);
  final String pack, word, size, family;
  final double weight;
  Color get tint => _colors[family]!.$1;
  Color get color => _colors[family]!.$2;
}

(String, double) packSize(String text) {
  final found = RegExp(
    r'(1/2|\d+(?:\.\d+)?)\s*(kg|lit(?:re|er)?|ltr|ml|gram|grm|gm|g|l)\b',
    caseSensitive: false,
  ).firstMatch(text);
  if (found == null) return ('', 0);
  final half = found[1] == '1/2', unit = found[2]!.toLowerCase();
  final value = half ? 0.5 : double.parse(found[1]!);
  final shown = half ? '½' : amount(value);
  if (unit == 'ml') return ('$shown ml', value / 1000);
  if (unit.startsWith('g')) return ('$shown g', value / 1000);
  return ('$shown ${unit == 'kg' ? 'kg' : 'L'}', value);
}

Look lookOf(
  String productName,
  String group, {
  String unit = '',
  String label = '',
}) {
  final name = productName.toLowerCase(), category = group.toLowerCase();
  unit = unit.toLowerCase();
  final (size, weight) = packSize('$productName $label');
  bool has(String pattern, [String? text]) =>
      RegExp(pattern).hasMatch(text ?? name);
  (RegExp, String, String)? match(String text) =>
      _contents.where((c) => c.$1.hasMatch(text)).firstOrNull;
  String family, word;
  if (has(r'\boil\b|ennai', '$name $category')) {
    family = 'oil';
    word = _oils.where((o) => o.$1.hasMatch(name)).firstOrNull?.$2 ?? 'OIL';
  } else if (has('the+vanam|cattle feed', category)) {
    family = 'feed';
    word =
        _contents
            .where((c) => c.$2 == 'feed' && c.$1.hasMatch(name))
            .firstOrNull
            ?.$3 ??
        (has('the+vanam|cattle') ? 'CATTLE FEED' : 'FEED');
  } else {
    final found = match(name) ?? match(category);
    family = found?.$2 ?? 'other';
    word = found?.$3 ?? '';
  }
  String pack;
  if (has('offer', category) && has('offer|discount')) {
    return Look('gift', 'OFFER', size, weight, 'offer');
  } else if (has(r'\b(pkt|pouch|packets?)\b') || unit == 'pkt') {
    pack = 'packet';
  } else if (family == 'oil') {
    pack = has(r'\bbot\b')
        ? 'bottle'
        : has(r'\btin\b') || unit == 'tin' || weight >= 15
        ? 'tin'
        : has(r'\b(can|bucket|jar)\b') || weight >= 3
        ? 'can'
        : 'bottle';
  } else if (unit == 'bot') {
    pack = 'bottle';
  } else if (has(r'^lo+s+e+\b')) {
    pack = 'bowl';
  } else if (weight >= 3 || unit == 'bag' || has(r'\bmootai\b')) {
    pack = 'sack';
  } else if (weight > 0) {
    pack = 'packet';
  } else if (family == 'feed') {
    pack = 'sack';
  } else {
    pack = unit == 'kg' || family != 'other' ? 'bowl' : 'box';
  }
  return Look(pack, word, size, weight, family);
}

/// The few SVG path commands the drawings use.
Path svgPath(String data) {
  final path = Path();
  var x = 0.0, y = 0.0, startX = 0.0, startY = 0.0;
  for (final part in RegExp(r'([A-Za-z])([^A-Za-z]*)').allMatches(data)) {
    final n = [
      for (final m in RegExp(r'-?\d*\.?\d+').allMatches(part[2]!))
        double.parse(m[0]!),
    ];
    switch (part[1]!) {
      case 'M':
        path.moveTo(x = startX = n[0], y = startY = n[1]);
      case 'L':
        for (var i = 0; i + 1 < n.length; i += 2) {
          path.lineTo(x = n[i], y = n[i + 1]);
        }
      case 'l':
        path.lineTo(x += n[0], y += n[1]);
      case 'H':
        path.lineTo(x = n[0], y);
      case 'V':
        path.lineTo(x, y = n[0]);
      case 'Q':
        for (var i = 0; i + 3 < n.length; i += 4) {
          path.quadraticBezierTo(n[i], n[i + 1], x = n[i + 2], y = n[i + 3]);
        }
      case 'Z':
        path.close();
        x = startX;
        y = startY;
    }
  }
  return path;
}

const _cream = Color(0xfffffaf0), _gold = Color(0xfff6c445);

class _PackPainter extends CustomPainter {
  const _PackPainter(this.look);
  final Look look;

  @override
  void paint(Canvas canvas, Size size) {
    final color = look.color;
    canvas.scale(size.shortestSide / 120);
    void shape(String d, {Color? fill, Color? line, double width = 2}) {
      final path = svgPath(d);
      if (fill != null) canvas.drawPath(path, Paint()..color = fill);
      if (line != null) {
        canvas.drawPath(
          path,
          Paint()
            ..color = line
            ..style = PaintingStyle.stroke
            ..strokeCap = StrokeCap.round
            ..strokeWidth = width,
        );
      }
    }

    void box(
      double x,
      double y,
      double w,
      double h,
      double r,
      Color fill, [
      Color? line,
    ]) {
      final rect = RRect.fromRectAndRadius(
        Rect.fromLTWH(x, y, w, h),
        Radius.circular(r),
      );
      canvas.drawRRect(rect, Paint()..color = fill);
      if (line != null) {
        canvas.drawRRect(
          rect,
          Paint()
            ..color = line
            ..style = PaintingStyle.stroke
            ..strokeWidth = 2,
        );
      }
    }

    void text(String value, double y, double fontSize, Color ink) {
      final painter = TextPainter(
        text: TextSpan(
          text: value,
          style: TextStyle(
            fontSize: fontSize,
            height: 1,
            fontWeight: FontWeight.w800,
            color: ink,
          ),
        ),
        textDirection: TextDirection.ltr,
      )..layout();
      painter.paint(canvas, Offset(60 - painter.width / 2, y - fontSize * .86));
    }

    void label(
      double y,
      double width, [
      Color ink = const Color(0xff14301f),
      bool one = false,
    ]) {
      final size = one ? '' : look.size;
      final word = one && look.word.isEmpty ? look.size : look.word;
      if (size.isNotEmpty) {
        final fit = width / size.length * 1.7;
        text(size, y, fit < 20 ? fit : 20, ink);
      }
      if (word.isNotEmpty) {
        final fit = width / word.length * 1.45;
        text(word, size.isEmpty ? y + 4 : y + 13, fit < 11 ? fit : 11, ink);
      }
    }

    switch (look.pack) {
      case 'sack':
        // Heavier bags are drawn larger, so 5 kg and 75 kg look different at a glance.
        final scale = look.weight > 0 && look.weight < 26
            ? (look.weight <= 5 ? .72 : .84)
            : look.weight >= 50
            ? 1.0
            : .92;
        canvas.translate(60 * (1 - scale), 112 * (1 - scale));
        canvas.scale(scale);
        shape(
          'M27 12Q60 19 93 12Q89 24 94 38Q101 76 94 108Q60 115 26 108Q19 76 26 38Q31 24 27 12Z',
          fill: _cream,
          line: color,
        );
        shape('M30 23Q60 29 90 23', line: color);
        shape(
          'M23.5 46Q60 52 96.5 46Q99 70 96.5 90Q60 96 23.5 90Q21 70 23.5 46Z',
          fill: color,
        );
        label(70, 64, Colors.white);
      case 'packet':
        shape(
          'M30 14H90L87 24Q93 62 87 100L90 110H30L33 100Q27 62 33 24Z',
          fill: color,
        );
        shape('M33 24H87M33 100H87', line: Colors.white, width: 1.5);
        box(35, 42, 50, 40, 6, _cream);
        label(62, 44);
      case 'bottle':
        box(49, 6, 22, 13, 3, color);
        shape(
          'M51 19H69V29Q88 36 88 52V104Q88 112 80 112H40Q32 112 32 104V52Q32 36 51 29Z',
          fill: _gold,
          line: color,
        );
        box(33, 56, 54, 38, 0, _cream);
        label(75, 46);
      case 'can':
        box(74, 6, 17, 11, 3, color);
        shape(
          'M30 32L44 16H94Q100 16 100 24V104Q100 112 92 112H28Q20 112 20 104V42Q20 36 30 32Z',
          fill: _gold,
          line: color,
        );
        shape('M46 26H68V34H39Z', fill: const Color(0xfffdf1c7), line: color);
        box(28, 52, 64, 44, 5, _cream);
        label(73, 54);
      case 'tin':
        shape('M46 14Q60 2 74 14', line: color, width: 4);
        shape(
          'M24 24L34 13H86L96 24Z',
          fill: const Color(0xffe8d9a8),
          line: color,
        );
        box(24, 24, 72, 88, 3, _gold, color);
        shape('M24 36H96M24 100H96', line: color, width: 1.5);
        box(31, 46, 58, 44, 4, _cream);
        label(67, 52);
      case 'bowl':
        shape('M18 60Q34 26 60 22Q86 26 102 60Z', fill: _cream, line: color);
        shape(
          'M44 44l5 -3M58 33l5 3M72 45l5 -3M34 54l5 -2M54 53l5 2M84 54l4 2M66 56l4 -3',
          line: color,
          width: 2.5,
        );
        shape('M12 60H108Q106 90 84 104H36Q14 90 12 60Z', fill: color);
        label(81, 64, Colors.white, true);
      default:
        final gift = look.pack == 'gift';
        shape(
          'M22 50H98V108H22Z',
          fill: gift ? Colors.white : const Color(0xffe9d3ae),
          line: color,
        );
        shape('M17 34H103V52H17Z', fill: color);
        if (gift) {
          shape('M54 34H66V108H54Z', fill: color);
          shape(
            'M60 34Q36 30 40 18Q50 10 60 34Q70 10 80 18Q84 30 60 34Z',
            fill: color,
            line: Colors.white,
            width: 1.5,
          );
        } else {
          shape('M52 34H68V66H52Z', fill: const Color(0xfff7ead0));
        }
    }
  }

  @override
  bool shouldRepaint(_PackPainter old) =>
      old.look.word != look.word ||
      old.look.pack != look.pack ||
      old.look.size != look.size ||
      old.look.family != look.family;
}

class PackArt extends StatelessWidget {
  const PackArt(this.look, {super.key});
  final Look look;
  @override
  Widget build(BuildContext context) => ColoredBox(
    color: look.tint,
    child: Center(
      child: FractionallySizedBox(
        widthFactor: .82,
        heightFactor: .82,
        child: FittedBox(
          child: CustomPaint(
            size: const Size(120, 120),
            painter: _PackPainter(look),
          ),
        ),
      ),
    ),
  );
}

/// The product's photo. The drawing stays until the photo is here, and when it cannot be loaded.
class ProductArt extends StatelessWidget {
  const ProductArt(this.product, {super.key, this.photo, this.large = false});
  final Map product;
  final int? photo;
  final bool large;
  @override
  Widget build(BuildContext context) {
    final v = variantsOf(product).isEmpty ? const {} : firstVariant(product);
    final drawing = PackArt(
      lookOf(
        '${product['name']}',
        '${product['category'] ?? ''}',
        unit: '${v['unit'] ?? ''}',
        label: '${v['label'] ?? ''}',
      ),
    );
    final photos = product['images'] as List? ?? const [];
    final id = photo ?? photos.firstOrNull;
    if (id == null) return drawing;
    return ColoredBox(
      color: Colors.white,
      child: Image.network(
        '$server/product-images/$id/${large ? 'large' : 'small'}',
        fit: BoxFit.contain,
        loadingBuilder: (_, child, progress) =>
            progress == null ? child : drawing,
        errorBuilder: (_, _, _) => drawing,
      ),
    );
  }
}
