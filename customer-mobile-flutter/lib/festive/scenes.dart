import 'dart:math' as math;

import 'package:flutter/material.dart';

import '../widgets/motion.dart';
import '../widgets/parts.dart';
import 'art.dart';
import 'festive.dart';
import 'pieces.dart';

/// Loads drawings. Until then, and when that fails, shows [waiting].
class WithArt<T> extends StatefulWidget {
  const WithArt({
    super.key,
    required this.load,
    required this.builder,
    this.waiting = const SizedBox.shrink(),
  });
  final Future<T> Function() load;
  final Widget waiting;
  final Widget Function(T art) builder;
  @override
  State<WithArt<T>> createState() => _WithArtState<T>();
}

class _WithArtState<T> extends State<WithArt<T>> {
  late final Future<T> _art = widget.load();
  @override
  Widget build(BuildContext context) => FutureBuilder(
    future: _art,
    builder: (context, loaded) =>
        loaded.hasData ? widget.builder(loaded.data as T) : widget.waiting,
  );
}

double heroHeight(double width) => (width * .27).clamp(235, 430);

/// Two of the three colours down to the ground.
Paint _sky(Size size, List<Color> colors, List<double> stops) =>
    Paint()
      ..shader = LinearGradient(
        begin: Alignment.topCenter,
        end: Alignment.bottomCenter,
        colors: colors,
        stops: stops,
      ).createShader(Offset.zero & size);

class CloseFestive extends StatelessWidget {
  const CloseFestive({super.key, required this.onPressed});
  final VoidCallback onPressed;
  @override
  Widget build(BuildContext context) => IconButton(
    tooltip: 'Turn off festive animations',
    onPressed: onPressed,
    icon: const Icon(Icons.close_rounded, size: 18),
    style: IconButton.styleFrom(
      foregroundColor: Colors.white,
      backgroundColor: const Color(0x66000000),
      minimumSize: const Size.square(36),
      padding: EdgeInsets.zero,
    ),
  );
}

/// The big festival scene at the top of the shop.
class FestiveHero extends StatelessWidget {
  const FestiveHero({super.key, required this.controller, required this.look});
  final FestiveController controller;
  final FestiveLook look;
  @override
  Widget build(BuildContext context) => LayoutBuilder(
    builder: (context, constraints) => SizedBox(
      height: heroHeight(constraints.maxWidth),
      child: WithArt(
        key: ValueKey(look.id),
        load: () => FestiveArt.load(look.id),
        waiting: const ColoredBox(color: forest),
        builder: (art) => MotionBuilder(
          builder: (context, clock) => _HeroPicture(
            look: look,
            art: art,
            clock: clock,
            controller: controller,
          ),
        ),
      ),
    ),
  );
}

class _HeroPicture extends StatefulWidget {
  const _HeroPicture({
    required this.look,
    required this.art,
    required this.clock,
    required this.controller,
  });
  final FestiveLook look;
  final FestiveArt art;
  final MotionClock clock;
  final FestiveController controller;
  @override
  State<_HeroPicture> createState() => _HeroPictureState();
}

class _HeroPictureState extends State<_HeroPicture> {
  late Pieces _pieces = Pieces(widget.look, widget.art, scene: true);

  @override
  void initState() {
    super.initState();
    widget.clock.addListener(_move);
    if (widget.look.has('opening') && !widget.controller.opened) {
      widget.controller.opened = true;
      _pieces.opening = true;
    }
  }

  @override
  void didUpdateWidget(_HeroPicture old) {
    super.didUpdateWidget(old);
    if (old.look != widget.look || old.art != widget.art) {
      _pieces = Pieces(widget.look, widget.art, scene: true);
    }
  }

  void _move() => _pieces.step(widget.clock.step);

  @override
  void dispose() {
    widget.clock.removeListener(_move);
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => ClipRect(
    child: LayoutBuilder(
      builder: (context, constraints) {
        final size = (constraints.maxWidth * .037).clamp(25.0, 58.0);
        return Stack(
          fit: StackFit.expand,
          children: [
            RepaintBoundary(
              child: CustomPaint(
                painter: _HeroPainter(
                  widget.look,
                  widget.art,
                  widget.clock,
                  _pieces,
                  MediaQuery.devicePixelRatioOf(context),
                ),
              ),
            ),
            Positioned(
              top: constraints.maxHeight * .2,
              left: 28,
              right: 28,
              child: _Entrance(
                moving: widget.clock.running,
                child: MediaQuery.withClampedTextScaling(
                  maxScaleFactor: 1.2,
                  child: Column(
                    children: [
                      for (final (index, part) in widget.look.lines.indexed)
                        ShiningText(
                          part,
                          clock: widget.clock,
                          period: 4.5 / widget.look.rate,
                          style: TextStyle(
                            fontSize: index == 0 ? size : size * .62,
                            height: 1.3,
                            fontWeight: FontWeight.w900,
                          ),
                          shadows: [
                            const Shadow(
                              offset: Offset(0, 1.5),
                              blurRadius: 2,
                              color: Color(0xaa000000),
                            ),
                            Shadow(blurRadius: 16, color: widget.art.sky[0]),
                            Shadow(blurRadius: 8, color: widget.art.sky[0]),
                          ],
                        ),
                    ],
                  ),
                ),
              ),
            ),
            Positioned(
              right: 4,
              bottom: 4,
              child: CloseFestive(onPressed: widget.controller.close),
            ),
          ],
        );
      },
    ),
  );
}

class _Entrance extends StatelessWidget {
  const _Entrance({required this.moving, required this.child});
  final bool moving;
  final Widget child;
  @override
  Widget build(BuildContext context) => !moving
      ? child
      : TweenAnimationBuilder(
          tween: Tween(begin: 0.0, end: 1.0),
          duration: const Duration(milliseconds: 900),
          curve: Curves.easeOutBack,
          child: child,
          builder: (context, at, child) => Opacity(
            opacity: at.clamp(0, 1),
            child: Transform.translate(
              offset: Offset(0, 40 * (1 - at)),
              child: Transform.scale(scale: .6 + .4 * at, child: child),
            ),
          ),
        );
}

class _HeroPainter extends CustomPainter {
  _HeroPainter(this.look, this.art, this.clock, this.pieces, this.pixels)
    : super(repaint: clock);
  final FestiveLook look;
  final FestiveArt art;
  final MotionClock clock;
  final Pieces pieces;
  final double pixels;

  @override
  void paint(Canvas canvas, Size size) {
    pieces.resize(size);
    canvas.clipRect(Offset.zero & size);
    canvas.drawRect(Offset.zero & size, _sky(size, art.sky, const [0, .56, 1]));
    final beat = Beat(clock.seconds * look.rate, clock.running);
    // The scene is 1440 x 384. It fills the place from the ground up.
    final scale = math.max(size.width / 1440, size.height / 384);
    final shown = size / scale;
    final view = Offset((1440 - shown.width) / 2, 384 - shown.height) & shown;
    canvas.save();
    canvas.scale(scale);
    canvas.translate(-view.left, -view.top);
    (look.has('pictures') ? art.full : art.plain).paint(
      canvas,
      beat,
      view: view,
      scale: scale * pixels,
    );
    canvas.restore();
    if (look.has('garland')) _garland(canvas, size, beat);
    if (clock.running) pieces.paint(canvas);
  }

  void _garland(Canvas canvas, Size size, Beat beat) {
    final narrow = size.width <= 700;
    final tall = size.height * (narrow ? .44 : .62) / 180;
    for (final (index, (left, item)) in art.hang.indexed) {
      if (narrow && index.isOdd) continue;
      canvas.save();
      canvas.translate(size.width * left / 100 + 18 * tall, 0);
      if (beat.running) {
        canvas.rotate(
          mix(-5, 5, swing(beat.seconds + index * .7, 3)) * math.pi / 180,
        );
      }
      canvas.scale(tall);
      item.paintSmall(canvas, beat);
      canvas.restore();
    }
    paintRow(canvas, size.width, art);
  }

  @override
  bool shouldRepaint(_HeroPainter old) =>
      old.look != look ||
      old.art != art ||
      old.pieces != pieces ||
      old.pixels != pixels;
}

/// The row of leaves, lights or flags along the top.
void paintRow(Canvas canvas, double width, FestiveArt art) {
  for (var x = 0.0; x < width; x += 96) {
    canvas.save();
    canvas.translate(x, 0);
    art.row.paintSmall(canvas, const Beat(0, false));
    canvas.restore();
  }
}

/// The greeting strip with its garland and pictures.
class FestiveBand extends StatelessWidget {
  const FestiveBand({super.key, required this.look, required this.onClose});
  final FestiveLook look;
  final VoidCallback onClose;
  @override
  Widget build(BuildContext context) => WithArt(
    key: ValueKey(look.id),
    load: () => FestiveArt.load(look.id),
    builder: (art) => MotionBuilder(
      builder: (context, clock) {
        final pictures = look.has('pictures');
        Widget picture() => RepaintBoundary(
          child: CustomPaint(
            size: const Size.square(40),
            painter: _PicturePainter(art.picture, clock, look.rate),
          ),
        );
        return DecoratedBox(
          decoration: BoxDecoration(
            gradient: LinearGradient(
              colors: [art.sky[0], art.sky[1], art.sky[0]],
            ),
          ),
          child: Column(
            children: [
              if (look.has('garland'))
                CustomPaint(
                  size: const Size(double.infinity, 34),
                  painter: _RowPainter(art),
                ),
              Padding(
                padding: const EdgeInsets.fromLTRB(12, 6, 4, 8),
                child: Row(
                  children: [
                    if (pictures) picture(),
                    Expanded(
                      child: Padding(
                        padding: const EdgeInsets.symmetric(horizontal: 10),
                        child: Text(
                          look.lines.join('\n'),
                          textAlign: TextAlign.center,
                          style: const TextStyle(
                            fontSize: 16,
                            height: 1.35,
                            fontWeight: FontWeight.w800,
                            color: Colors.white,
                            shadows: [
                              Shadow(
                                offset: Offset(0, 1),
                                blurRadius: 5,
                                color: Color(0x99000000),
                              ),
                            ],
                          ),
                        ),
                      ),
                    ),
                    if (pictures) picture(),
                    CloseFestive(onPressed: onClose),
                  ],
                ),
              ),
            ],
          ),
        );
      },
    ),
  );
}

class _PicturePainter extends CustomPainter {
  _PicturePainter(this.picture, this.clock, this.rate) : super(repaint: clock);
  final Drawing picture;
  final MotionClock clock;
  final double rate;
  @override
  void paint(Canvas canvas, Size size) {
    canvas.scale(size.width / 120);
    picture.paintSmall(canvas, Beat(clock.seconds * rate, clock.running));
  }

  @override
  bool shouldRepaint(_PicturePainter old) => old.picture != picture;
}

class _RowPainter extends CustomPainter {
  _RowPainter(this.art);
  final FestiveArt art;
  @override
  void paint(Canvas canvas, Size size) {
    canvas.clipRect(Offset.zero & size);
    paintRow(canvas, size.width, art);
  }

  @override
  bool shouldRepaint(_RowPainter old) => old.art != art;
}

/// A page with the strip on top, for festivals that show there too.
class FestivePage extends StatelessWidget {
  const FestivePage({
    super.key,
    required this.controller,
    required this.place,
    required this.child,
  });
  final FestiveController? controller;
  final FestivePlace place;
  final Widget child;
  @override
  Widget build(BuildContext context) {
    final controller = this.controller;
    if (controller == null) return child;
    return ListenableBuilder(
      listenable: controller,
      builder: (context, _) {
        final look = controller.on(place);
        return Column(
          children: [
            if (look != null)
              FestiveBand(look: look, onClose: controller.close),
            Expanded(
              child: look == null
                  ? child
                  : FestiveOverlay(look: look, child: child),
            ),
          ],
        );
      },
    );
  }
}

/// Rolls one part after another to the left, [seconds] for each part.
void _roll(
  Canvas canvas,
  Drawing part,
  Beat beat, {
  required Size size,
  required double top,
  required double height,
  required Size tile,
  required double seconds,
  required double pixels,
}) {
  final tall = height / tile.height, wide = tile.width * tall;
  final sharp = math.min(tall * pixels, 2.5);
  for (
    var x = -(beat.seconds / seconds % 1) * wide;
    x < size.width;
    x += wide
  ) {
    canvas.save();
    canvas.translate(x, top);
    canvas.scale(tall);
    part.paint(canvas, beat, view: Offset.zero & tile, scale: sharp);
    canvas.restore();
  }
}

/// The truck, the scooter and the auto, drifting a little on the road.
void _drive(Canvas canvas, Size size, Beat beat, Cars cars, double street) {
  final narrow = size.width <= 700;
  void car(
    Drawing drawing,
    Rect box,
    double left,
    double bottom,
    double height,
    double period,
    double late,
  ) {
    final tall = street * height / box.height;
    final drift = beat.running ? swing(beat.seconds + late, period) : .3;
    canvas.save();
    canvas.translate(
      size.width * (left + mix(-.015, .03, drift)),
      size.height - street * (bottom + height),
    );
    canvas.scale(tall);
    canvas.translate(-box.left, -box.top);
    drawing.paintSmall(canvas, beat);
    canvas.restore();
  }

  car(
    cars.truck,
    const Rect.fromLTWH(-110, -110, 260, 114),
    narrow ? .03 : .12,
    .04,
    .5,
    9,
    0,
  );
  car(
    cars.scooter,
    const Rect.fromLTWH(-116, -136, 172, 140),
    .54,
    .01,
    .6,
    7,
    10,
  );
  if (!narrow) {
    car(
      cars.auto,
      const Rect.fromLTWH(-60, -90, 120, 94),
      .78,
      .08,
      .43,
      11,
      5,
    );
  }
}

/// The bottom of the shop: the shop's name. While a festival is on, a street in
/// its style rolls past above it.
class ShopFooter extends StatelessWidget {
  const ShopFooter({super.key, this.look});
  final FestiveLook? look;

  static const _style = TextStyle(
    fontSize: 27,
    height: 1.2,
    fontWeight: FontWeight.w900,
    letterSpacing: 1,
    color: Colors.white,
  );

  @override
  Widget build(BuildContext context) {
    final look = this.look?.street == true ? this.look : null;
    if (look == null) return _name(const Text('CHINNU', style: _style));
    return MotionBuilder(
      builder: (context, clock) => Column(
        children: [
          LayoutBuilder(
            builder: (context, constraints) => ExcludeSemantics(
              child: SizedBox(
                height: (constraints.maxWidth * .15).clamp(150, 230),
                width: double.infinity,
                child: WithArt(
                  key: ValueKey(look.id),
                  load: () => FestiveArt.load(look.id),
                  builder: (art) => RepaintBoundary(
                    child: CustomPaint(
                      painter: _StreetPainter(
                        look,
                        art,
                        clock,
                        MediaQuery.devicePixelRatioOf(context),
                      ),
                    ),
                  ),
                ),
              ),
            ),
          ),
          _name(ShiningText('CHINNU', clock: clock, period: 5, style: _style)),
        ],
      ),
    );
  }

  Widget _name(Widget name) => Container(
    width: double.infinity,
    color: forest,
    padding: const EdgeInsets.fromLTRB(16, 20, 16, 28),
    child: Column(
      children: [
        name,
        const SizedBox(height: 4),
        const Text(
          'Modern Rice Mill & Cattle Feed',
          textAlign: TextAlign.center,
          style: TextStyle(
            fontSize: 13,
            fontWeight: FontWeight.w600,
            color: Color(0xffbfe8cb),
          ),
        ),
        const SizedBox(height: 12),
        Text(
          'Copyright © ${DateTime.now().year} CHINNU. All rights reserved.',
          textAlign: TextAlign.center,
          style: const TextStyle(fontSize: 12, color: Color(0xffe6f6eb)),
        ),
      ],
    ),
  );
}

const _tar = Color(0xff2b2a2e);

class _StreetPainter extends CustomPainter {
  _StreetPainter(this.look, this.art, this.clock, this.pixels)
    : super(repaint: clock);
  final FestiveLook look;
  final FestiveArt art;
  final MotionClock clock;
  final double pixels;

  @override
  void paint(Canvas canvas, Size size) {
    canvas.clipRect(Offset.zero & size);
    canvas.drawRect(
      Offset.zero & size,
      _sky(size, [art.sky[0], art.sky[1], _tar], const [0, .8, .96]),
    );
    final beat = Beat(clock.seconds * look.rate, clock.running);
    final pictures = look.has('pictures');
    if (pictures) {
      final tall = size.height * .3 / (art.flying == 'balloons' ? 90 : 70);
      final at = beat.running ? beat.seconds / 26 % 1 : .69;
      canvas.save();
      canvas.translate(size.width * mix(-.45, 1.04, at), size.height * .05);
      canvas.scale(tall);
      art.flyer.paintSmall(canvas, beat);
      canvas.restore();
    }
    _roll(
      canvas,
      pictures ? art.street : art.road,
      beat,
      size: size,
      top: 0,
      height: size.height,
      tile: const Size(1700, 215),
      seconds: 70,
      pixels: pixels,
    );
    _drive(canvas, size, beat, art.cars, size.height);
  }

  @override
  bool shouldRepaint(_StreetPainter old) =>
      old.art != art || old.look != look || old.pixels != pixels;
}

/// Sunny countryside with the shop street in front, for the sign-in card.
class Countryside extends StatelessWidget {
  const Countryside({super.key, required this.clock});
  final MotionClock clock;
  @override
  Widget build(BuildContext context) => WithArt(
    load: CountryArt.load,
    waiting: const ColoredBox(color: Color(0xffcdeffb)),
    builder: (art) => RepaintBoundary(
      child: CustomPaint(
        size: Size.infinite,
        painter: _CountryPainter(
          art,
          clock,
          MediaQuery.devicePixelRatioOf(context),
        ),
      ),
    ),
  );
}

class _CountryPainter extends CustomPainter {
  _CountryPainter(this.art, this.clock, this.pixels) : super(repaint: clock);
  final CountryArt art;
  final MotionClock clock;
  final double pixels;

  @override
  void paint(Canvas canvas, Size size) {
    final beat = Beat(clock.seconds, clock.running);
    final Size(:width, :height) = size;
    final street = height * .5;
    canvas.clipRect(Offset.zero & size);
    canvas.drawRect(
      Offset.zero & size,
      _sky(size, const [Color(0xff8fd6f5), Color(0xfffdf3cf)], const [0, .75]),
    );
    final sun = Offset(width * .84, height * .2);
    for (final (radius, color) in const [
      (38.0, Color(0x40ffe27a)),
      (29.0, Color(0x66ffe27a)),
      (20.0, Color(0xfffcd34d)),
    ]) {
      canvas.drawCircle(sun, radius, Paint()..color = color);
    }
    for (final (top, wide, period, late) in const [
      (.07, 84.0, 70.0, 26.0),
      (.24, 58.0, 95.0, 70.0),
    ]) {
      canvas.save();
      canvas.translate(
        mix(-90, width, (beat.seconds + late) / period % 1),
        height * top,
      );
      canvas.scale(wide / 160);
      art.cloud.paintSmall(canvas, beat);
      canvas.restore();
    }
    void land(Drawing part, double tall, double bottom, double seconds) =>
        _roll(
          canvas,
          part,
          beat,
          size: size,
          top: height - street * (bottom + tall),
          height: street * tall,
          tile: const Size(1600, 300),
          seconds: seconds,
          pixels: pixels,
        );
    land(art.far, 1.35, .42, 200);
    canvas.save();
    canvas.translate(
      width * .5,
      height * .05 + (beat.running ? mix(5, -5, swing(beat.seconds, 4)) : 0),
    );
    canvas.scale(height * .3 / 170);
    art.balloon.paintSmall(canvas, beat);
    canvas.restore();
    land(art.near, 1.3, .16, 110);
    _roll(
      canvas,
      art.street,
      beat,
      size: size,
      top: height - street,
      height: street,
      tile: const Size(1700, 215),
      seconds: 55,
      pixels: pixels,
    );
    _drive(canvas, size, beat, art.cars, street);
  }

  @override
  bool shouldRepaint(_CountryPainter old) =>
      old.art != art || old.pixels != pixels;
}
