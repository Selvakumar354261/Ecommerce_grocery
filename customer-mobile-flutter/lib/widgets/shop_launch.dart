import 'dart:async';

import 'package:flutter/material.dart';

import 'parts.dart';
import 'product_card.dart';

const _mark = AssetImage('assets/chinnu-mark.png');
const _bigMark = 104.0;

/// Opens the app: the logo waits in the middle, then slides to its place in the
/// shop's top bar while the shop appears behind it.
class ShopLaunch extends StatefulWidget {
  const ShopLaunch({super.key, required this.buildShop});
  final Widget Function(Widget mark) buildShop;
  @override
  State<ShopLaunch> createState() => _ShopLaunchState();
}

class _ShopLaunchState extends State<ShopLaunch>
    with SingleTickerProviderStateMixin {
  final _screen = GlobalKey(), _landing = GlobalKey();
  late final AnimationController _motion = AnimationController(
    vsync: this,
    duration: const Duration(milliseconds: 1100),
  )..addStatusListener(_onStatus);
  late final Animation<double> _slide = _motion.drive(
    CurveTween(curve: const Interval(.1, 1, curve: Curves.easeInOutCubic)),
  );
  late final Animation<double> _curtain = _motion.drive(
    Tween(
      begin: 1.0,
      end: 0.0,
    ).chain(CurveTween(curve: const Interval(0, .68, curve: Curves.easeOut))),
  );
  MaterialRectCenterArcTween? _path;
  Timer? _hold;
  bool _opening = true;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) => _prepare());
  }

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (_opening && still(context)) {
      _opening = false;
      _hold?.cancel();
      _motion.stop();
    }
  }

  Future<void> _prepare() async {
    if (!mounted || !_opening) return;
    await precacheImage(_mark, context);
    if (!mounted || !_opening) return;
    await WidgetsBinding.instance.endOfFrame;
    if (!mounted || !_opening) return;
    _hold = Timer(const Duration(milliseconds: 320), _start);
  }

  void _start() {
    final screen = _screen.currentContext?.findRenderObject();
    final landing = _landing.currentContext?.findRenderObject();
    if (screen is! RenderBox ||
        landing is! RenderBox ||
        !screen.hasSize ||
        !landing.hasSize) {
      setState(() => _opening = false);
      return;
    }
    _path = MaterialRectCenterArcTween(
      begin: _middle(screen.size),
      end: landing.localToGlobal(Offset.zero, ancestor: screen) & landing.size,
    );
    _motion.forward();
  }

  void _onStatus(AnimationStatus status) {
    if (status == AnimationStatus.completed) setState(() => _opening = false);
  }

  @override
  void dispose() {
    _hold?.cancel();
    _motion.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => Stack(
    key: _screen,
    fit: StackFit.expand,
    children: [
      ExcludeSemantics(
        excluding: _opening,
        child: IgnorePointer(
          ignoring: _opening,
          child: RepaintBoundary(
            child: widget.buildShop(
              SizedBox.square(
                key: _landing,
                dimension: 42,
                child: _opening ? null : const ShopMark(),
              ),
            ),
          ),
        ),
      ),
      if (_opening)
        Positioned.fill(
          child: Semantics(
            label: 'CHINNU',
            child: LayoutBuilder(
              builder: (context, constraints) => AnimatedBuilder(
                animation: _motion,
                child: const ShopMark(),
                builder: (context, child) => Stack(
                  children: [
                    Positioned.fill(
                      child: ColoredBox(
                        color: Colors.white.withValues(alpha: _curtain.value),
                      ),
                    ),
                    Positioned.fromRect(
                      rect:
                          _path?.evaluate(_slide) ??
                          _middle(constraints.biggest),
                      child: child!,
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

Rect _middle(Size screen) => Rect.fromCenter(
  center: screen.center(Offset.zero),
  width: _bigMark,
  height: _bigMark,
);

/// The picture of the logo, without its words.
class ShopMark extends StatelessWidget {
  const ShopMark({super.key});
  @override
  Widget build(BuildContext context) => LayoutBuilder(
    builder: (context, constraints) => ClipRRect(
      borderRadius: BorderRadius.circular(constraints.maxWidth * .26),
      child: const Image(
        image: _mark,
        fit: BoxFit.cover,
        excludeFromSemantics: true,
      ),
    ),
  );
}

/// The shop's sign: its picture, name and trade on dark green.
class ShopSign extends StatelessWidget {
  const ShopSign({super.key});
  @override
  Widget build(BuildContext context) => Semantics(
    label: 'CHINNU, Modern Rice Mill and Cattle Feed',
    excludeSemantics: true,
    child: const Row(
      children: [
        SizedBox.square(dimension: 78, child: ShopMark()),
        SizedBox(width: 16),
        Expanded(
          child: FittedBox(
            fit: BoxFit.scaleDown,
            alignment: Alignment.centerLeft,
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  'CHINNU',
                  style: TextStyle(
                    fontSize: 32,
                    height: 1.1,
                    letterSpacing: 2.5,
                    fontWeight: FontWeight.w900,
                    color: Colors.white,
                  ),
                ),
                SizedBox(height: 4),
                Text(
                  'MODERN RICE MILL & CATTLE FEED',
                  style: TextStyle(
                    fontSize: 12,
                    letterSpacing: .5,
                    fontWeight: FontWeight.w800,
                    color: Color(0xffffd166),
                  ),
                ),
                SizedBox(height: 3),
                Text(
                  'Pure grains · Healthy cattle · Better tomorrow',
                  style: TextStyle(fontSize: 11.5, color: Color(0xffd6f0de)),
                ),
              ],
            ),
          ),
        ),
      ],
    ),
  );
}

/// Logo and name in the top bar of the shop.
class ShopBrand extends StatelessWidget {
  const ShopBrand({super.key, required this.mark});
  final Widget mark;
  @override
  Widget build(BuildContext context) => Semantics(
    label: 'CHINNU',
    excludeSemantics: true,
    child: Row(
      children: [
        mark,
        const SizedBox(width: 10),
        const Flexible(
          child: FittedBox(
            fit: BoxFit.scaleDown,
            alignment: Alignment.centerLeft,
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  'CHINNU',
                  style: TextStyle(
                    fontSize: 20,
                    height: 1.1,
                    letterSpacing: 1.2,
                    fontWeight: FontWeight.w900,
                    color: ink,
                  ),
                ),
                SizedBox(height: 2),
                Text(
                  'MODERN RICE MILL & CATTLE FEED',
                  style: TextStyle(
                    fontSize: 10,
                    height: 1.1,
                    letterSpacing: .4,
                    fontWeight: FontWeight.w800,
                    color: leaf,
                  ),
                ),
              ],
            ),
          ),
        ),
      ],
    ),
  );
}
