import 'package:flutter/material.dart';
import 'package:flutter/scheduler.dart';

/// Tests switch this off, because they wait until nothing moves any more.
@visibleForTesting
bool endlessMotion = true;

/// Seconds since the picture appeared. Notifies on every frame while it moves.
class MotionClock extends ChangeNotifier {
  double seconds = 0, step = 0;

  /// False when the person prefers reduced motion: pictures stay still then.
  bool running = false;

  void _tick(double now) {
    step = (now - seconds).clamp(0, .05);
    seconds = now;
    notifyListeners();
  }
}

/// Gives never-ending motion its clock, and stands still for reduced motion.
class MotionBuilder extends StatefulWidget {
  const MotionBuilder({super.key, required this.builder});

  final Widget Function(BuildContext context, MotionClock clock) builder;

  @override
  State<MotionBuilder> createState() => _MotionBuilderState();
}

class _MotionBuilderState extends State<MotionBuilder>
    with SingleTickerProviderStateMixin {
  final clock = MotionClock();
  late final Ticker _ticker = createTicker(
    (elapsed) => clock._tick(elapsed.inMicroseconds / 1e6),
  );

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    clock.running = endlessMotion && !MediaQuery.disableAnimationsOf(context);
    if (clock.running && !_ticker.isActive) {
      clock.seconds = 0;
      _ticker.start();
    } else if (!clock.running && _ticker.isActive) {
      _ticker.stop();
    }
  }

  @override
  void dispose() {
    _ticker.dispose();
    clock.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => widget.builder(context, clock);
}

/// A light that travels over white text.
class ShiningText extends StatelessWidget {
  const ShiningText(
    this.text, {
    super.key,
    required this.clock,
    required this.style,
    this.shadows = const [],
    this.period = 4.5,
  });

  final String text;
  final MotionClock clock;
  final TextStyle style;
  final List<Shadow> shadows;
  final double period;

  @override
  Widget build(BuildContext context) {
    final white = Text(
      text,
      textAlign: TextAlign.center,
      style: style.copyWith(color: Colors.white, shadows: shadows),
    );
    if (!clock.running) return white;
    return Stack(
      children: [
        white,
        ExcludeSemantics(
          child: AnimatedBuilder(
            animation: clock,
            builder: (context, child) => ShaderMask(
              blendMode: BlendMode.srcIn,
              shaderCallback: (bounds) {
                final x = (clock.seconds / period % 1) * 5 - 2.5;
                return LinearGradient(
                  begin: Alignment(x - .7, -.2),
                  end: Alignment(x + .7, .2),
                  colors: const [
                    Color(0x00ffd34d),
                    Color(0xffffd34d),
                    Color(0x00ffd34d),
                  ],
                ).createShader(bounds);
              },
              child: child,
            ),
            child: Text(
              text,
              textAlign: TextAlign.center,
              style: style.copyWith(color: Colors.white),
            ),
          ),
        ),
      ],
    );
  }
}
