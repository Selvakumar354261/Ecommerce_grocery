import 'dart:math' as math;

import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';

import '../widgets/motion.dart';
import 'art.dart';
import 'festive.dart';

/// Falling and floating pieces, fireworks and bursts: the same show as on the
/// website (frontend/src/festive/particles.ts).
const _pieceColors = {
  'petals': [Color(0xfffb923c), Color(0xfffacc15), Color(0xfff472b6)],
  'leaves': [Color(0xff4ab85c), Color(0xff84cc16), Color(0xffeab308)],
  'sparkles': [Color(0xfffbbf24), Color(0xfff59e0b), Color(0xfffb923c)],
  'snow': [Color(0xff86c5ee), Color(0xffa9d8f5)],
  'confetti': _party,
};
const _party = [
  Color(0xfff472b6),
  Color(0xfffacc15),
  Color(0xff34d399),
  Color(0xff60a5fa),
  Color(0xfffb923c),
];

class _Mover {
  _Mover(this.at, this.size, this.pace, this.phase, this.color);
  Offset at;
  final double size, pace;
  double phase;
  final Color color;
}

class _Dot {
  _Dot(this.at, this.speed, this.life, this.size, this.color, this.paper);
  Offset at, speed;
  final double life, size;
  final Color color;
  final bool paper;
  double age = 0;
}

class Pieces {
  Pieces(this.look, this.art, {required this.scene});
  final FestiveLook look;
  final FestiveArt art;

  /// The scene has the fireworks and the opening burst. The page around it has
  /// the falling and floating pieces and the sparkles under a finger.
  final bool scene;
  final _random = math.Random();
  List<_Mover> _falling = [], _floating = [];
  List<_Dot> _dots = [];
  final List<({double x, double top, List<double> y})> _rockets = [];
  double _wait = .6;
  Size _size = Size.zero;
  bool opening = false;

  double _from(double low, double high) =>
      low + _random.nextDouble() * (high - low);
  T _pick<T>(List<T> list) => list[_random.nextInt(list.length)];

  _Mover _fall(double y) => _Mover(
    Offset(_random.nextDouble() * _size.width, y),
    _from(6, 12),
    _from(28, 68),
    _random.nextDouble() * 7,
    _pick(_pieceColors[look.piece] ?? _party),
  );
  _Mover _rise(double y) => _Mover(
    Offset(_random.nextDouble() * _size.width, y),
    _from(7, 14),
    _from(18, 44),
    _random.nextDouble() * 7,
    _pick(art.sparks),
  );

  void resize(Size size) {
    if (size == _size || size.isEmpty) return;
    _size = size;
    if (scene) return;
    // Small screens get fewer pieces, so products stay easy to see.
    final share = (size.width / 1300).clamp(.45, 1.0);
    List<_Mover> fill(
      List<_Mover> now,
      int wanted,
      _Mover Function(double) make,
    ) => now.length == wanted
        ? now
        : List.generate(
            wanted,
            (_) => make(_random.nextDouble() * size.height),
          );
    if (look.has('falling')) {
      _falling = fill(_falling, (look.count * share).round(), _fall);
    }
    if (look.has('floating')) {
      _floating = fill(_floating, (look.count * share / 3).round(), _rise);
    }
  }

  void burst(Offset at, int amount, double force, {bool up = false}) {
    final own = [_pick(art.sparks), _pick(art.sparks)];
    for (var i = 0; i < amount; i++) {
      final angle = up
          ? -math.pi / 2 + (_random.nextDouble() - .5) * 1.3
          : _random.nextDouble() * math.pi * 2;
      final speed = (up ? _from(130, 360) : 90 * _from(.75, 1.1)) * force;
      _dots.add(
        _Dot(
          at,
          Offset.fromDirection(angle, speed),
          up ? 2.4 : _from(1.1, 1.7),
          up ? 4 : 2.6,
          up ? _pick(_party) : _pick(own),
          up,
        ),
      );
    }
  }

  void touch(Offset at) {
    if (look.has('tap') && _dots.length < 300) burst(at, 16, .75);
  }

  void step(double real) {
    if (_size.isEmpty) return;
    final Size(:width, :height) = _size;
    final step = real * look.rate;
    if (opening) {
      opening = false;
      burst(Offset(width * .25, height), 60, 1.3, up: true);
      burst(Offset(width * .75, height), 60, 1.3, up: true);
      burst(Offset(width / 2, height * .45), 80, 1.5);
    }
    for (final (i, m) in _falling.indexed) {
      m.phase += step;
      m.at += Offset(math.sin(m.phase * 1.3) * 12, m.pace) * step;
      if (m.at.dy > height + 14) _falling[i] = _fall(-14);
    }
    for (final (i, m) in _floating.indexed) {
      m.phase += step;
      m.at += Offset(math.sin(m.phase) * 9, -m.pace) * step;
      if (m.at.dy < -50) _floating[i] = _rise(height + 20);
    }
    if (scene && look.has('fireworks') && (_wait -= step) < 0) {
      _wait =
          const {'many': .7, 'few': 2.4}[look.amount] ?? 1.3 * _from(.7, 1.3);
      // Left and right of the greeting, not over it.
      _rockets.add((
        x: width * (_random.nextBool() ? _from(.05, .29) : _from(.71, .95)),
        top: height * _from(.12, .4),
        y: [height],
      ));
    }
    _rockets.removeWhere((rocket) {
      rocket.y[0] -= height * 1.1 * step;
      if (rocket.y[0] > rocket.top) return false;
      burst(Offset(rocket.x, rocket.y[0]), 54, math.min(1.3, height / 300));
      return true;
    });
    _dots = [
      for (final d in _dots)
        if ((d.age += step) < d.life) d,
    ];
    for (final d in _dots) {
      final drag = math.pow(d.paper ? .42 : .28, step).toDouble();
      d.speed = d.speed * drag + Offset(0, (d.paper ? 90 : 46) * step);
      d.at += d.speed * step;
    }
  }

  void paint(Canvas canvas) {
    for (final m in _falling) {
      _drawPiece(canvas, m, m.phase * .9);
    }
    for (final m in _floating) {
      _drawFloat(canvas, m);
    }
    final line = Paint()..strokeCap = StrokeCap.round;
    for (final rocket in _rockets) {
      final at = Offset(rocket.x, rocket.y[0]);
      line
        ..color = const Color(0xfffde68a)
        ..strokeWidth = 2;
      canvas.drawLine(at, at + const Offset(0, 14), line);
    }
    for (final d in _dots) {
      final alpha = math.min(1.0, (1 - d.age / d.life) * 1.8);
      line.color = d.color.withValues(alpha: alpha);
      if (d.paper) {
        canvas.save();
        canvas.translate(d.at.dx, d.at.dy);
        canvas.rotate(d.age * 6 + d.size);
        canvas.drawRect(
          Rect.fromCenter(
            center: Offset.zero,
            width: d.size * 2,
            height: d.size,
          ),
          line,
        );
        canvas.restore();
      } else {
        line.strokeWidth = d.size;
        canvas.drawLine(d.at, d.at - d.speed * .14, line);
      }
    }
  }

  void _drawPiece(Canvas canvas, _Mover m, double turn) {
    final s = m.size, paint = Paint()..color = m.color.withValues(alpha: .9);
    canvas.save();
    canvas.translate(m.at.dx, m.at.dy);
    canvas.rotate(turn);
    switch (look.piece) {
      case 'snow':
        paint
          ..style = PaintingStyle.stroke
          ..strokeWidth = s * .13;
        final arm = Path()
          ..moveTo(0, 0)
          ..lineTo(0, -s)
          ..moveTo(-s * .28, -s * .85)
          ..lineTo(0, -s * .58)
          ..lineTo(s * .28, -s * .85);
        for (var i = 0; i < 6; i++) {
          canvas.drawPath(arm, paint);
          canvas.rotate(math.pi / 3);
        }
      case 'sparkles':
        canvas.drawPath(
          Path()..addPolygon([
            for (var i = 0; i < 8; i++)
              Offset.fromDirection(
                i * math.pi / 4 - math.pi / 2,
                i.isOdd ? s * .3 : s,
              ),
          ], true),
          paint,
        );
      case 'confetti':
        canvas.scale(1, math.cos(turn * 2));
        canvas.drawRect(Rect.fromLTRB(-s * .4, -s * .7, s * .4, s * .7), paint);
      default:
        final wide = s * (look.piece == 'leaves' ? .62 : .95);
        canvas.drawPath(
          Path()
            ..moveTo(0, -s)
            ..quadraticBezierTo(wide, 0, 0, s)
            ..quadraticBezierTo(-wide, 0, 0, -s),
          paint,
        );
    }
    canvas.restore();
  }

  void _drawFloat(Canvas canvas, _Mover m) {
    final s = m.size;
    canvas.save();
    canvas.translate(m.at.dx, m.at.dy);
    if (art.float == 'balloons') {
      canvas.drawPath(
        Path()
          ..moveTo(0, s * 1.2)
          ..quadraticBezierTo(-4, s * 2, 2, s * 2.8),
        Paint()
          ..style = PaintingStyle.stroke
          ..color = const Color(0xff94a3b8),
      );
      canvas.drawOval(
        Rect.fromCenter(center: Offset.zero, width: s * 2, height: s * 2.5),
        Paint()..color = m.color.withValues(alpha: .85),
      );
      canvas.drawOval(
        Rect.fromCenter(
          center: Offset(-s * .38, -s * .5),
          width: s * .32,
          height: s * .64,
        ),
        Paint()..color = const Color(0x80ffffff),
      );
    } else {
      final lamp = art.float == 'lamps',
          glow = Rect.fromCircle(center: Offset.zero, radius: s * 2.4);
      canvas.drawRect(
        glow,
        Paint()
          ..shader = RadialGradient(
            colors: [
              lamp ? const Color(0x80fbbf24) : const Color(0xaafde68a),
              const Color(0x00fbbf24),
            ],
          ).createShader(glow),
      );
      if (lamp) {
        canvas.drawPath(
          Path()
            ..moveTo(-s * .7, -s)
            ..quadraticBezierTo(0, -s * 1.5, s * .7, -s)
            ..lineTo(s * .5, s * .8)
            ..lineTo(-s * .5, s * .8)
            ..close(),
          Paint()..color = const Color(0xddf97316),
        );
        canvas.drawOval(
          Rect.fromCenter(
            center: Offset(0, s * .4),
            width: s * .7,
            height: s * 1.1,
          ),
          Paint()..color = const Color(0xfffde68a),
        );
      } else {
        canvas.drawCircle(
          Offset.zero,
          s * .42,
          Paint()..color = const Color(0xfffcd34d),
        );
      }
    }
    canvas.restore();
  }
}

/// Pieces over a page. Touches go through to the page. [clear] is the height at
/// the top that stays free, so nothing covers the greeting.
class FestiveOverlay extends StatelessWidget {
  const FestiveOverlay({
    super.key,
    required this.look,
    required this.child,
    this.clear,
  });
  final FestiveLook look;
  final Widget child;
  final ValueListenable<double>? clear;
  @override
  Widget build(BuildContext context) => MotionBuilder(
    builder: (context, clock) =>
        _Overlay(look: look, clear: clear, clock: clock, child: child),
  );
}

class _Overlay extends StatefulWidget {
  const _Overlay({
    required this.look,
    required this.clear,
    required this.clock,
    required this.child,
  });
  final FestiveLook look;
  final ValueListenable<double>? clear;
  final MotionClock clock;
  final Widget child;
  @override
  State<_Overlay> createState() => _OverlayState();
}

class _OverlayState extends State<_Overlay> {
  Pieces? _pieces;

  @override
  void initState() {
    super.initState();
    widget.clock.addListener(_move);
    _load();
  }

  @override
  void didUpdateWidget(_Overlay old) {
    super.didUpdateWidget(old);
    if (old.look != widget.look) _load();
  }

  Future<void> _load() async {
    final look = widget.look;
    try {
      final art = await FestiveArt.load(look.id);
      if (!mounted || look != widget.look) return;
      setState(() => _pieces = Pieces(look, art, scene: false));
    } catch (_) {
      // Without its pictures the page simply stays calm.
    }
  }

  void _move() => _pieces?.step(widget.clock.step);

  @override
  void dispose() {
    widget.clock.removeListener(_move);
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => Listener(
    behavior: HitTestBehavior.translucent,
    onPointerDown: (event) {
      if (widget.clock.running) _pieces?.touch(event.localPosition);
    },
    child: Stack(
      fit: StackFit.expand,
      children: [
        // The page keeps its place here, so it is never rebuilt from nothing.
        widget.child,
        if (_pieces case final pieces? when widget.clock.running)
          IgnorePointer(
            child: RepaintBoundary(
              child: CustomPaint(
                painter: _PiecesPainter(pieces, widget.clock, widget.clear),
              ),
            ),
          ),
      ],
    ),
  );
}

class _PiecesPainter extends CustomPainter {
  _PiecesPainter(this.pieces, this.clock, this.clear) : super(repaint: clock);
  final Pieces pieces;
  final MotionClock clock;
  final ValueListenable<double>? clear;
  @override
  void paint(Canvas canvas, Size size) {
    pieces.resize(size);
    canvas.clipRect(
      Rect.fromLTRB(0, clear?.value ?? 0, size.width, size.height),
    );
    pieces.paint(canvas);
  }

  @override
  bool shouldRepaint(_PiecesPainter old) => old.pieces != pieces;
}
