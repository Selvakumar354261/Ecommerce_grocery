import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../festive/scenes.dart';
import '../widgets/motion.dart';
import '../widgets/parts.dart';
import '../widgets/product_card.dart';
import '../widgets/shop_launch.dart';

const _gold = Color(0xffffd166);

/// The card of the sign-in page: the shop's sign, a moving scene, then the form.
class LoginCard extends StatelessWidget {
  const LoginCard({super.key, required this.child});
  final Widget child;
  @override
  Widget build(BuildContext context) => Stack(
    children: [
      const Positioned(
        left: 0,
        right: 0,
        top: 0,
        height: 220,
        child: DecoratedBox(
          decoration: BoxDecoration(
            gradient: LinearGradient(
              begin: Alignment.topLeft,
              end: Alignment.bottomRight,
              colors: [Color(0xff2aa95a), leaf, Color(0xff0f4a26)],
            ),
          ),
        ),
      ),
      Center(
        heightFactor: 1,
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 560),
          child: Padding(
            padding: const EdgeInsets.fromLTRB(16, 18, 16, 28),
            child: Container(
              clipBehavior: Clip.antiAlias,
              decoration: BoxDecoration(
                color: Colors.white,
                borderRadius: BorderRadius.circular(20),
                boxShadow: const [
                  BoxShadow(
                    color: Color(0x3d14301f),
                    blurRadius: 40,
                    offset: Offset(0, 18),
                  ),
                ],
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Container(
                    color: forest,
                    padding: const EdgeInsets.symmetric(
                      horizontal: 18,
                      vertical: 10,
                    ),
                    child: const ShopSign(),
                  ),
                  MotionBuilder(builder: (_, clock) => _Scene(clock)),
                  Padding(
                    padding: const EdgeInsets.fromLTRB(22, 24, 22, 24),
                    child: child,
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    ],
  );
}

class _Scene extends StatelessWidget {
  const _Scene(this.clock);
  final MotionClock clock;

  static const _words = [
    'daily rice,',
    'cooking oil,',
    'pulses and millets,',
    'cattle feed,',
  ];
  static const _style = TextStyle(
    fontSize: 23,
    height: 1.15,
    fontWeight: FontWeight.w800,
    letterSpacing: -.5,
    color: Colors.white,
  );

  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    children: [
      SizedBox(
        height: 150,
        child: ExcludeSemantics(child: Countryside(clock: clock)),
      ),
      Container(
        color: forest,
        padding: const EdgeInsets.fromLTRB(22, 12, 22, 16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            ExcludeSemantics(child: _Route(clock)),
            const SizedBox(height: 8),
            Semantics(
              label: 'Your ${_words[0]} one sign-in away',
              excludeSemantics: true,
              child: AnimatedBuilder(
                animation: clock,
                builder: (context, _) => Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text.rich(
                      TextSpan(
                        text: 'Your ',
                        children: [
                          WidgetSpan(
                            alignment: PlaceholderAlignment.baseline,
                            baseline: TextBaseline.alphabetic,
                            child: _word(),
                          ),
                        ],
                      ),
                      style: _style,
                    ),
                    Text(
                      'one sign-in away',
                      style: _style.copyWith(color: _gold),
                    ),
                  ],
                ),
              ),
            ),
          ],
        ),
      ),
    ],
  );

  /// Each phrase comes up, stays, and goes on upwards.
  Widget _word() {
    final now = clock.seconds / 3, at = now % 1;
    final arrive = now < 1 ? 1.0 : (at / .14).clamp(0.0, 1.0);
    final leave = ((at - .88) / .12).clamp(0.0, 1.0);
    return Opacity(
      opacity: arrive * (1 - leave),
      child: Transform.translate(
        offset: Offset(0, 14 * (1 - arrive) - 14 * leave),
        child: Text(
          _words[now.floor() % _words.length],
          textScaler: TextScaler.noScaling,
          style: _style,
        ),
      ),
    );
  }
}

/// A scooter brings the order from the shop to the home.
class _Route extends StatelessWidget {
  const _Route(this.clock);
  final MotionClock clock;
  @override
  Widget build(BuildContext context) => SizedBox(
    height: 34,
    child: AnimatedBuilder(
      animation: clock,
      builder: (context, _) {
        final moving = clock.running;
        final at = moving ? clock.seconds / 8 % 1 : 1.0;
        final way = moving
            ? Curves.easeInOut.transform(((at - .06) / .64).clamp(0, 1))
            : 1.0;
        final gone = moving ? ((at - .94) / .06).clamp(0.0, 1.0) : 0.0;
        final hello = moving
            ? math.sin(((at - .68) / .18).clamp(0.0, 1.0) * math.pi)
            : 0.0;
        return Row(
          crossAxisAlignment: CrossAxisAlignment.end,
          children: [
            const Icon(Icons.storefront_outlined, size: 22, color: _gold),
            const SizedBox(width: 8),
            Expanded(
              child: Stack(
                clipBehavior: Clip.none,
                children: [
                  const Positioned(
                    left: 0,
                    right: 0,
                    bottom: 2,
                    child: CustomPaint(painter: _RoadPainter()),
                  ),
                  Align(
                    alignment: Alignment(way * 2 - 1, 1),
                    child: Opacity(
                      opacity: 1 - gone,
                      child: const Icon(
                        Icons.delivery_dining_outlined,
                        size: 32,
                        color: Colors.white,
                      ),
                    ),
                  ),
                ],
              ),
            ),
            const SizedBox(width: 8),
            Transform.scale(
              scale: 1 + .35 * hello,
              child: const Icon(Icons.home_outlined, size: 22, color: _gold),
            ),
          ],
        );
      },
    ),
  );
}

class _RoadPainter extends CustomPainter {
  const _RoadPainter();
  @override
  void paint(Canvas canvas, Size size) {
    final road = Paint()
      ..color = const Color(0x73ffffff)
      ..strokeWidth = 2;
    for (var x = 0.0; x < size.width; x += 9) {
      canvas.drawLine(
        Offset(x, 0),
        Offset(math.min(x + 5, size.width), 0),
        road,
      );
    }
  }

  @override
  bool shouldRepaint(_RoadPainter old) => false;
}

class LoginSteps extends StatelessWidget {
  const LoginSteps({super.key, required this.current});
  final int current;
  @override
  Widget build(BuildContext context) => Row(
    crossAxisAlignment: CrossAxisAlignment.start,
    children: [
      for (final (i, label) in const ['Mobile number', 'Verify code'].indexed)
        Expanded(
          child: Semantics(
            selected: i == current,
            child: Padding(
              padding: EdgeInsets.only(left: i == 0 ? 0 : 10),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  ClipRRect(
                    borderRadius: BorderRadius.circular(2),
                    child: Stack(
                      children: [
                        Container(height: 4, color: line),
                        AnimatedFractionallySizedBox(
                          duration: motion(context) * 3,
                          curve: Curves.easeOutCubic,
                          alignment: Alignment.centerLeft,
                          widthFactor: i <= current ? 1 : 0,
                          child: Container(height: 4, color: leaf),
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(height: 9),
                  Text(
                    label,
                    style: TextStyle(
                      fontSize: 13,
                      fontWeight: FontWeight.w600,
                      color: i <= current ? leaf : softInk,
                    ),
                  ),
                ],
              ),
            ),
          ),
        ),
    ],
  );
}

/// Six boxes drawn under one real field, so paste and SMS autofill keep working.
class OtpBoxes extends StatefulWidget {
  const OtpBoxes({
    super.key,
    required this.controller,
    required this.enabled,
    required this.onDone,
  });
  final TextEditingController controller;
  final bool enabled;
  final VoidCallback onDone;
  @override
  State<OtpBoxes> createState() => _OtpBoxesState();
}

class _OtpBoxesState extends State<OtpBoxes> {
  static const _length = 6, _label = 'Six-digit code';
  final _focus = FocusNode();

  @override
  void dispose() {
    _focus.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.start,
    children: [
      const ExcludeSemantics(
        child: Text(
          _label,
          style: TextStyle(fontWeight: FontWeight.w600, color: ink),
        ),
      ),
      const SizedBox(height: 10),
      SizedBox(
        height: 54,
        child: Stack(
          children: [
            ExcludeSemantics(
              child: ListenableBuilder(
                listenable: Listenable.merge([widget.controller, _focus]),
                builder: (context, _) => Row(
                  children: [
                    for (var i = 0; i < _length; i++)
                      Expanded(
                        child: Padding(
                          padding: EdgeInsets.only(left: i == 0 ? 0 : 7),
                          child: _box(context, i),
                        ),
                      ),
                  ],
                ),
              ),
            ),
            Positioned.fill(
              child: Semantics(
                label: _label,
                child: TextField(
                  controller: widget.controller,
                  focusNode: _focus,
                  enabled: widget.enabled,
                  autofocus: true,
                  showCursor: false,
                  autofillHints: const [AutofillHints.oneTimeCode],
                  keyboardType: TextInputType.number,
                  onSubmitted: (_) => widget.onDone(),
                  inputFormatters: [
                    FilteringTextInputFormatter.digitsOnly,
                    LengthLimitingTextInputFormatter(_length),
                  ],
                  style: const TextStyle(color: Colors.transparent),
                  decoration: const InputDecoration(
                    filled: false,
                    border: InputBorder.none,
                    enabledBorder: InputBorder.none,
                    focusedBorder: InputBorder.none,
                    disabledBorder: InputBorder.none,
                  ),
                ),
              ),
            ),
          ],
        ),
      ),
    ],
  );

  Widget _box(BuildContext context, int index) {
    final text = widget.controller.text, done = text.length == _length;
    final digit = index < text.length ? text[index] : '';
    final active =
        _focus.hasFocus && index == math.min(text.length, _length - 1);
    return TweenAnimationBuilder(
      // A little hop from left to right once the code is complete.
      tween: Tween(end: done && !still(context) ? 1.0 : 0.0),
      duration: Duration(milliseconds: done ? 450 + index * 60 : 1),
      builder: (context, at, child) {
        final late = index * 60 / (450 + index * 60);
        final hop = ((at - late) / (1 - late)).clamp(0.0, 1.0);
        return Transform.translate(
          offset: Offset(0, done ? -9 * math.sin(hop * math.pi) : 0),
          child: child,
        );
      },
      child: AnimatedContainer(
        duration: motion(context),
        alignment: Alignment.center,
        decoration: BoxDecoration(
          color: done
              ? mint
              : active || digit.isNotEmpty
              ? Colors.white
              : paper,
          borderRadius: BorderRadius.circular(12),
          border: Border.all(
            width: 1.5,
            color: done || active
                ? leaf
                : digit.isNotEmpty
                ? ink
                : const Color(0xffb3c7ba),
          ),
          boxShadow: [
            if (active)
              const BoxShadow(spreadRadius: 4, color: Color(0xffd6ecdd)),
          ],
        ),
        child: Text(
          digit,
          textScaler: TextScaler.noScaling,
          style: TextStyle(
            fontSize: 22,
            fontWeight: FontWeight.w800,
            color: done ? forest : ink,
          ),
        ),
      ),
    );
  }
}

/// Comes up into place when it first appears, or whenever [name] changes.
class RiseIn extends StatelessWidget {
  const RiseIn({super.key, required this.name, required this.child});
  final Object name;
  final Widget child;
  @override
  Widget build(BuildContext context) => still(context)
      ? child
      : TweenAnimationBuilder(
          key: ValueKey(name),
          tween: Tween(begin: 1.0, end: 0.0),
          duration: const Duration(milliseconds: 550),
          curve: Curves.easeOutCubic,
          child: child,
          builder: (context, at, child) => Opacity(
            opacity: 1 - at,
            child: Transform.translate(
              offset: Offset(0, 22 * at),
              child: child,
            ),
          ),
        );
}

/// Shakes a new error once, so it is noticed.
class Shake extends StatelessWidget {
  const Shake({super.key, required this.child});
  final Widget child;
  @override
  Widget build(BuildContext context) => TweenAnimationBuilder(
    tween: Tween(begin: 0.0, end: 1.0),
    duration: motion(context) * 2,
    child: child,
    builder: (context, at, child) => Transform.translate(
      offset: Offset(7 * math.sin(at * math.pi * 4) * (1 - at), 0),
      child: child,
    ),
  );
}
