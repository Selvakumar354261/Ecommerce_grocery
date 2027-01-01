import 'dart:convert';
import 'dart:math' as math;
import 'dart:ui' as ui;

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

/// The drawings are written by `frontend/scripts/festive-mobile.mjs` from the
/// website's own, so the shop looks the same in both. Do not edit them by hand.
final Map<String, Future<Map<String, dynamic>>> _files = {};
Future<Map<String, dynamic>> _read(String name) => _files[name] ??= () async {
  try {
    // As bytes, because a large text asset would be read on another isolate.
    final data = await rootBundle.load('assets/festive/$name.json');
    return jsonDecode(utf8.decode(Uint8List.sublistView(data)))
        as Map<String, dynamic>;
  } catch (_) {
    _files.remove(name);
    rethrow;
  }
}();

Color _hex(String value) => Color(
  int.parse(
    value.startsWith('#') ? 'ff${value.substring(1)}' : value,
    radix: 16,
  ),
);
List<Color> _colors(dynamic list) => [
  for (final color in list as List) _hex('$color'),
];

/// One festival's pictures: the big scene, the garland and the street.
class FestiveArt {
  FestiveArt._(Map data, this.cars)
    : sky = _colors(data['sky']),
      ground = _colors(data['hills'])[1],
      sparks = _colors(data['sparks']),
      dark = data['dark'] == true,
      float = '${data['float']}',
      flying = '${data['flying']}',
      full = Drawing(data['full']),
      plain = Drawing(data['plain']),
      hang = [
        for (final item in data['hang'] as List)
          ((item['x'] as num).toDouble(), Drawing(item['k'])),
      ],
      row = Drawing(data['row']),
      street = Drawing(data['street'], tile: 1700),
      road = Drawing(data['road'], tile: 1700),
      flyer = Drawing(data['flyer']),
      picture = Drawing(data['art']);

  final List<Color> sky, sparks;
  final Color ground;
  final bool dark;
  final String float, flying;
  final Drawing full, plain, row, street, road, flyer, picture;

  /// Left edge in percent, and the string with what hangs on it.
  final List<(double, Drawing)> hang;
  final Cars cars;

  static final Map<String, Future<FestiveArt>> _loading = {};
  static Future<FestiveArt> load(String id) => _loading[id] ??= () async {
    try {
      return FestiveArt._(await _read(id), await Cars.load(id == 'christmas'));
    } catch (_) {
      _loading.remove(id);
      rethrow;
    }
  }();
}

/// What drives along the street.
class Cars {
  Cars._(Map data, bool christmas)
    : truck = Drawing(data[christmas ? 'tree' : 'truck']),
      scooter = Drawing(data[christmas ? 'santa' : 'scooter']),
      auto = Drawing(data['auto']);
  final Drawing truck, scooter, auto;
  static Future<Cars> load([bool christmas = false]) async =>
      Cars._(await _read('common'), christmas);
}

/// The countryside behind the sign-in card.
class CountryArt {
  CountryArt._(Map data, this.cars)
    : far = Drawing(data['far'], tile: 1600),
      near = Drawing(data['near'], tile: 1600),
      street = Drawing(data['street'], tile: 1700),
      balloon = Drawing(data['balloon']),
      cloud = Drawing(data['cloud']);
  final Drawing far, near, street, balloon, cloud;
  final Cars cars;
  static Future<CountryArt> load() async =>
      CountryArt._(await _read('login'), await Cars.load());
}

/// One shape or one line of text, ready to paint.
class _Leaf {
  _Leaf.path(Map node) : _path = _parse('${node['d']}'), _text = null {
    box = _path!.getBounds();
    _fill = _paint(node['f']);
    final stroke = _stroke = _paint(node['s']);
    var reach = 0.0;
    if (stroke != null) {
      reach = (node['w'] as num).toDouble();
      stroke
        ..style = PaintingStyle.stroke
        ..strokeWidth = reach
        ..strokeCap = node['r'] == 1 ? StrokeCap.round : StrokeCap.butt
        ..strokeJoin = node['j'] == 1 ? StrokeJoin.round : StrokeJoin.miter;
    }
    if (node['h'] case final List dash) _path = _dashed(_path!, dash);
    bounds = box.inflate(reach);
  }

  _Leaf.text(Map node) : _path = null {
    final text = TextPainter(
      text: TextSpan(
        text: '${node['t']}',
        style: TextStyle(
          fontSize: (node['z'] as num).toDouble(),
          fontWeight: FontWeight.w800,
          color: _hex('${node['f'] ?? 'ffffffff'}'),
        ),
      ),
      textDirection: TextDirection.ltr,
    )..layout();
    final wanted = (node['l'] as num?)?.toDouble() ?? text.width;
    _squeeze = text.width == 0 ? 1 : wanted / text.width;
    bounds = box =
        Offset(
          (node['p'][0] as num) - wanted / 2,
          (node['p'][1] as num) -
              text.computeDistanceToActualBaseline(TextBaseline.alphabetic),
        ) &
        Size(wanted, text.height);
    _text = text;
  }

  Path? _path;
  Paint? _fill, _stroke;
  TextPainter? _text;
  double _squeeze = 1;

  /// The shape itself, and with the width of its line.
  late final Rect box, bounds;
  late final double _fillAlpha = _fill?.color.a ?? 1;
  late final double _strokeAlpha = _stroke?.color.a ?? 1;

  static Paint? _paint(dynamic value) =>
      value == null ? null : (Paint()..color = _hex('$value'));

  void paint(Canvas canvas, double alpha) {
    if (alpha <= 0) return;
    if (_path case final path?) {
      final fillAlpha = _fillAlpha, strokeAlpha = _strokeAlpha;
      if (_fill case final fill?) {
        fill.color = fill.color.withValues(alpha: fillAlpha * alpha);
        canvas.drawPath(path, fill);
      }
      if (_stroke case final stroke?) {
        stroke.color = stroke.color.withValues(alpha: strokeAlpha * alpha);
        canvas.drawPath(path, stroke);
      }
    }
    if (_text case final text?) {
      canvas.save();
      canvas.translate(box.left, box.top);
      canvas.scale(_squeeze, 1);
      text.paint(canvas, Offset.zero);
      canvas.restore();
    }
  }

  static final _part = RegExp(r'([MLCZ])([^MLCZ]*)');
  static final _number = RegExp(r'-?[\d.]+');
  static Path _parse(String data) {
    final path = Path();
    for (final part in _part.allMatches(data)) {
      final n = [
        for (final number in _number.allMatches(part[2]!))
          double.parse(number[0]!),
      ];
      switch (part[1]) {
        case 'M':
          path.moveTo(n[0], n[1]);
        case 'L':
          path.lineTo(n[0], n[1]);
        case 'C':
          path.cubicTo(n[0], n[1], n[2], n[3], n[4], n[5]);
        default:
          path.close();
      }
    }
    return path;
  }

  static Path _dashed(Path path, List dash) {
    final result = Path(), on = (dash[0] as num) + 0.0;
    final all = on + (dash.length > 1 ? dash[1] as num : on);
    for (final metric in path.computeMetrics()) {
      for (var at = 0.0; at < metric.length; at += all) {
        result.addPath(
          metric.extractPath(at, math.min(at + on, metric.length)),
          Offset.zero,
        );
      }
    }
    return result;
  }
}

/// Something with a place: a shape, or a group that moves.
class _Item {
  _Item(this.matrix, this.alpha, {this.leaf, this.motion, this.inside});

  final Matrix4 matrix;
  final double alpha;
  final _Leaf? leaf;
  final _Motion? motion;
  final Drawing? inside;

  Rect get box => MatrixUtils.transformRect(matrix, leaf?.box ?? inside!.box);

  void paint(Canvas canvas, Beat beat, double alpha) {
    canvas.save();
    canvas.transform(matrix.storage);
    if (motion case final motion?) {
      final shown = motion.apply(canvas, beat, inside!.box) ?? this.alpha;
      if (shown * alpha > 0) inside!._paintItems(canvas, beat, shown * alpha);
    } else {
      leaf!.paint(canvas, this.alpha * alpha);
    }
    canvas.restore();
  }
}

/// Still shapes that are painted once into a picture and then only copied.
class _Still {
  _Still(this.items)
    : bounds = items
          .map(
            (item) => MatrixUtils.transformRect(item.matrix, item.leaf!.bounds),
          )
          .reduce((a, b) => a.expandToInclude(b));

  final List<_Item> items;
  final Rect bounds;
  ui.Image? _image;
  Rect _place = Rect.zero;
  (double, Rect)? _made;

  void paint(Canvas canvas, Beat beat, Rect view, double scale) {
    final place = bounds.intersect(view);
    if (place.width <= 0 || place.height <= 0) return;
    final wanted = (scale, view);
    if (beat.running && _made != wanted) {
      _made = wanted;
      final width = (place.width * scale).ceil();
      final height = (place.height * scale).ceil();
      final recorder = ui.PictureRecorder(), copy = Canvas(recorder);
      copy.scale(scale);
      copy.translate(-place.left, -place.top);
      for (final item in items) {
        item.paint(copy, beat, 1);
      }
      final picture = recorder.endRecording();
      picture
          .toImage(width, height)
          .then((image) {
            if (_made != wanted) return image.dispose();
            _image?.dispose();
            _image = image;
            _place = place.topLeft & Size(width / scale, height / scale);
          }, onError: (_) {})
          .whenComplete(picture.dispose);
    }
    if (_image case final image? when _made == wanted) {
      canvas.drawImageRect(
        image,
        Offset.zero & Size(image.width + 0.0, image.height + 0.0),
        _place,
        Paint()
          ..filterQuality = FilterQuality.low
          // Soft edges would show as a thin line between two parts of the street.
          ..isAntiAlias = false,
      );
    } else {
      for (final item in items) {
        item.paint(canvas, beat, 1);
      }
    }
  }
}

/// A list of shapes and moving groups in drawing order.
class Drawing {
  /// A [tile] is one part of a rolling street, this wide. Nothing in it moves by
  /// itself, so all of it can be one picture.
  Drawing(dynamic nodes, {double? tile}) {
    _add(nodes as List? ?? const [], Matrix4.identity(), 1, tile != null);
    if (tile != null) _wrap(tile);
    _place();
  }

  /// More still shapes than this are worth a picture.
  static const _enough = 25;

  final List<_Item> _items = [];
  final List<Object> _parts = [];
  late final Rect box = _items.isEmpty
      ? Rect.zero
      : _items.map((item) => item.box).reduce((a, b) => a.expandToInclude(b));

  void _add(List nodes, Matrix4 matrix, double alpha, bool still) {
    for (final node in nodes.cast<Map>()) {
      final m = [for (final n in node['m'] as List? ?? const []) n + 0.0];
      final at = m.isEmpty
          ? matrix
          : matrix.multiplied(
              Matrix4(
                m[0],
                m[1],
                0,
                0, //
                m[2],
                m[3],
                0,
                0, //
                0,
                0,
                1,
                0, //
                m[4],
                m[5],
                0,
                1, //
              ),
            );
      final own = alpha * ((node['o'] as num?)?.toDouble() ?? 1);
      final name = node['a'] as String?;
      if (name != null && !still) {
        final rest = {...node}
          ..remove('a')
          ..remove('m')
          ..remove('o');
        _items.add(
          _Item(
            at,
            own,
            motion: _Motion(name, (node['y'] as num?)?.toDouble() ?? 0),
            inside: Drawing(node['k'] ?? [rest]),
          ),
        );
      } else if (node['k'] case final List kids) {
        _add(kids, at, own, still);
      } else {
        _items.add(
          _Item(
            at,
            own,
            leaf: node['t'] != null ? _Leaf.text(node) : _Leaf.path(node),
          ),
        );
      }
    }
  }

  /// What hangs over one end of a street part is also painted at the other,
  /// where the next part begins.
  void _wrap(double width) {
    for (final item in [..._items]) {
      final box = MatrixUtils.transformRect(item.matrix, item.leaf!.bounds);
      for (final (over, way) in [
        (box.right > width + 1, -width),
        (box.left < -1, width),
      ]) {
        if (!over) continue;
        final at = Matrix4.translationValues(way, 0, 0)..multiply(item.matrix);
        _items.add(_Item(at, item.alpha, leaf: item.leaf));
      }
    }
  }

  /// Joins neighbouring still shapes. Stars never have anything in front of
  /// them in the sky, so they may wait until the shapes around them are done.
  void _place() {
    var run = <_Item>[], stars = <_Item>[];
    void finish() {
      if (run.length > _enough) {
        _parts.add(_Still(run));
      } else {
        _parts.addAll(run);
      }
      _parts.addAll(stars);
      run = [];
      stars = [];
    }

    for (final item in _items) {
      if (item.motion == null) {
        run.add(item);
      } else if (item.motion!.name == 'star') {
        stars.add(item);
      } else {
        finish();
        _parts.add(item);
      }
    }
    finish();
  }

  void _paintItems(Canvas canvas, Beat beat, double alpha) {
    for (final item in _items) {
      item.paint(canvas, beat, alpha);
    }
  }

  /// A small picture, with its own motion.
  void paintSmall(Canvas canvas, Beat beat) => _paintItems(canvas, beat, 1);

  /// [view] is the visible part in the drawing's own units, [scale] the screen
  /// pixels for one of them.
  void paint(
    Canvas canvas,
    Beat beat, {
    required Rect view,
    required double scale,
  }) {
    for (final part in _parts) {
      if (part is _Still) {
        part.paint(canvas, beat, view, scale);
      } else {
        (part as _Item).paint(canvas, beat, 1);
      }
    }
  }
}

/// The moment a picture is painted at.
class Beat {
  const Beat(this.seconds, this.running);
  final double seconds;
  final bool running;
}

double mix(double from, double to, double at) => from + (to - from) * at;

/// There and back again, softly, [period] seconds each way.
double swing(double seconds, double period) {
  final at = seconds / period % 2;
  return Curves.easeInOut.transform(at > 1 ? 2 - at : at);
}

/// The website's CSS animations of the same name (festive.css and login.css).
class _Motion {
  const _Motion(this.name, this.late);

  final String name;
  final double late;

  /// Moves the canvas. Returns how visible the group is, or null for its own value.
  double? apply(Canvas canvas, Beat beat, Rect box) {
    if (!beat.running) return null;
    final now = beat.seconds + late;
    void around(Offset at, VoidCallback change) {
      canvas.translate(at.dx, at.dy);
      change();
      canvas.translate(-at.dx, -at.dy);
    }

    void turn(double degrees) => canvas.rotate(degrees * math.pi / 180);
    switch (name) {
      case 'star':
        return mix(.3, 1, swing(now, 1.8));
      case 'fx-glow':
        return mix(.5, 1, swing(now, 1.8));
      case 'fx-bob':
        canvas.translate(0, mix(2, -4, swing(now, 3)));
      case 'fx-swing':
        around(box.center, () => turn(mix(-2, 2.5, swing(now, 4))));
      case 'festive-swing':
        around(box.topCenter, () => turn(mix(-5, 5, swing(now, 3))));
      case 'festive-turn':
        around(box.center, () => turn(360 * (now / 40 % 1)));
      case 'festive-flame':
        final at = swing(now, 1.4);
        around(box.bottomCenter, () {
          canvas.scale(mix(.94, 1.03, at), mix(.92, 1.06, at));
          turn(mix(-3, 3, at));
        });
      case 'fx-wave':
        final at = swing(now, 1.6);
        around(box.centerLeft, () {
          canvas.skew(0, math.tan(mix(-2.5, 2.5, at) * math.pi / 180));
          canvas.scale(mix(.96, 1, at), 1);
        });
      case 'fx-wheel':
        around(box.center, () => turn(360 * (now / 1.2 % 1)));
      case 'fx-ride':
        canvas.translate(0, -1.5 * swing(now, .5));
      case 'fx-flap':
        around(
          box.bottomCenter,
          () => canvas.scale(1, mix(1, .35, swing(now, .7))),
        );
    }
    return null;
  }
}
