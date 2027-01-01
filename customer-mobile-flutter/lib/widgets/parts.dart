import 'package:flutter/material.dart';

import '../data/shop.dart';
import 'motion.dart';
import 'product_art.dart';
import 'product_card.dart';

/// Pieces shared by the basket, orders, account and sign-in pages.
const leaf = Color(0xff15803d),
    forest = Color(0xff14532d),
    mint = Color(0xffe6f6eb);
const danger = Color(0xffb42318), paper = Color(0xfff3f9f5);

bool still(BuildContext context) => MediaQuery.disableAnimationsOf(context);

/// How long small changes take. Nothing moves for people who asked for that.
Duration motion(BuildContext context) =>
    still(context) ? Duration.zero : const Duration(milliseconds: 220);

/// Slides up softly the first time it is shown. Later items start a little later.
class Rise extends StatelessWidget {
  const Rise({super.key, this.order = 0, required this.child});
  final int order;
  final Widget child;
  @override
  Widget build(BuildContext context) {
    if (still(context)) return child;
    final wait = order.clamp(0, 6) * 55, total = 320 + wait;
    return TweenAnimationBuilder<double>(
      tween: Tween(begin: 0, end: 1),
      duration: Duration(milliseconds: total),
      curve: Interval(wait / total, 1, curve: Curves.easeOutCubic),
      builder: (_, t, child) => Opacity(
        opacity: t,
        child: Transform.translate(
          offset: Offset(0, 18 * (1 - t)),
          child: child,
        ),
      ),
      child: child,
    );
  }
}

class Panel extends StatelessWidget {
  const Panel({
    super.key,
    required this.child,
    this.padding = const EdgeInsets.all(16),
    this.onTap,
    this.selected = false,
  });
  final Widget child;
  final EdgeInsets padding;
  final VoidCallback? onTap;
  final bool selected;
  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.only(bottom: 12),
    child: Material(
      color: selected ? mint : Colors.white,
      clipBehavior: Clip.antiAlias,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(16),
        side: BorderSide(
          color: selected ? leaf : line,
          width: selected ? 1.8 : 1,
        ),
      ),
      child: InkWell(
        onTap: onTap,
        child: Padding(padding: padding, child: child),
      ),
    ),
  );
}

class Heading extends StatelessWidget {
  const Heading(this.text, {super.key, this.action, this.onAction});
  final String text;
  final String? action;
  final VoidCallback? onAction;
  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.fromLTRB(2, 10, 0, 10),
    child: Row(
      children: [
        Expanded(
          child: Semantics(
            header: true,
            child: Text(
              text,
              style: const TextStyle(
                fontSize: 17,
                fontWeight: FontWeight.w800,
                color: ink,
              ),
            ),
          ),
        ),
        if (action != null)
          TextButton(onPressed: onAction, child: Text(action!)),
      ],
    ),
  );
}

/// "Products ........ ₹450"
class BillLine extends StatelessWidget {
  const BillLine(
    this.label,
    this.value, {
    super.key,
    this.strong = false,
    this.saving = false,
  });
  final String label, value;
  final bool strong, saving;
  @override
  Widget build(BuildContext context) {
    final style = TextStyle(
      fontSize: strong ? 17 : 14.5,
      fontWeight: strong ? FontWeight.w800 : FontWeight.w500,
      color: saving
          ? leaf
          : strong
          ? ink
          : softInk,
    );
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 5),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Expanded(flex: 3, child: Text(label, style: style)),
          const SizedBox(width: 10),
          Expanded(
            flex: 2,
            child: Text(
              value,
              textAlign: TextAlign.end,
              style: style.copyWith(
                color: saving ? leaf : ink,
                fontWeight: strong ? FontWeight.w800 : FontWeight.w700,
              ),
            ),
          ),
        ],
      ),
    );
  }
}

enum Tone {
  info(Color(0xffe8f1fb), Color(0xff1d4f86), Icons.info_outline),
  good(mint, Color(0xff166534), Icons.check_circle_outline),
  wait(Color(0xfffdf3d8), Color(0xff7a4b00), Icons.schedule),
  bad(Color(0xfffdeaea), danger, Icons.error_outline);

  const Tone(this.back, this.front, this.icon);
  final Color back, front;
  final IconData icon;
}

class Notice extends StatelessWidget {
  const Notice(
    this.text, {
    super.key,
    this.tone = Tone.info,
    this.title,
    this.action,
    this.onAction,
    this.icon,
  });
  final String text;
  final Tone tone;
  final String? title, action;
  final VoidCallback? onAction;
  final IconData? icon;
  @override
  Widget build(BuildContext context) {
    final front = tone == Tone.info ? leaf : tone.front;
    final words = tone == Tone.info ? ink : tone.front;
    return Semantics(
      liveRegion: tone == Tone.bad,
      child: Container(
        margin: const EdgeInsets.only(bottom: 12),
        padding: const EdgeInsets.all(16),
        decoration: BoxDecoration(
          color: tone == Tone.info ? Colors.white : tone.back,
          border: tone == Tone.info ? Border.all(color: line) : null,
          borderRadius: BorderRadius.circular(18),
        ),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Icon(icon ?? tone.icon, color: front, size: 24),
            const SizedBox(width: 12),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  if (title != null)
                    Text(
                      title!,
                      style: TextStyle(
                        color: words,
                        fontWeight: FontWeight.w800,
                        height: 1.4,
                      ),
                    ),
                  if (text.isNotEmpty)
                    Text(text, style: TextStyle(color: words, height: 1.4)),
                  if (action != null)
                    TextButton(
                      style: TextButton.styleFrom(
                        foregroundColor: front,
                        padding: EdgeInsets.zero,
                        textStyle: const TextStyle(
                          fontWeight: FontWeight.w800,
                          decoration: TextDecoration.underline,
                        ),
                      ),
                      onPressed: onAction,
                      child: Text(action!),
                    ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class StatusTag extends StatelessWidget {
  const StatusTag(this.text, this.tone, {super.key});
  final String text;
  final Tone tone;
  @override
  Widget build(BuildContext context) => Container(
    padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
    decoration: BoxDecoration(
      color: tone.back,
      borderRadius: BorderRadius.circular(20),
    ),
    child: Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        Icon(tone.icon, size: 15, color: tone.front),
        const SizedBox(width: 5),
        Flexible(
          child: Text(
            text,
            style: TextStyle(
              fontSize: 12.5,
              fontWeight: FontWeight.w800,
              color: tone.front,
            ),
          ),
        ),
      ],
    ),
  );
}

/// A rounded product picture. Works for products that are no longer in the shop.
class Picture extends StatelessWidget {
  const Picture({
    super.key,
    this.product,
    this.name = '',
    this.unit = '',
    this.size = 56,
  });
  final Map? product;
  final String name, unit;
  final double size;
  @override
  Widget build(BuildContext context) => ClipRRect(
    borderRadius: BorderRadius.circular(size / 5),
    child: SizedBox.square(
      dimension: size,
      child: product == null
          ? PackArt(lookOf(name, name, unit: unit))
          : ProductArt(product!),
    ),
  );
}

Map? productOf(List products, Object? variantId) {
  for (final p in products.cast<Map>()) {
    if (variantsOf(p).any((v) => v['id'] == variantId)) return p;
  }
  return null;
}

/// The bar that stays at the bottom with the main button.
class ActionBar extends StatelessWidget {
  const ActionBar({super.key, required this.child, this.busy = false});
  final Widget child;
  final bool busy;
  @override
  Widget build(BuildContext context) => Material(
    color: Colors.white,
    child: Column(
      mainAxisSize: MainAxisSize.min,
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        SizedBox(
          height: 3,
          child: busy
              ? const LinearProgressIndicator(minHeight: 3)
              : const Divider(height: 1, color: line),
        ),
        SafeArea(
          top: false,
          child: Padding(
            padding: const EdgeInsets.fromLTRB(16, 9, 16, 12),
            child: child,
          ),
        ),
      ],
    ),
  );
}

void say(
  BuildContext context,
  String text, {
  String? action,
  VoidCallback? onAction,
}) {
  ScaffoldMessenger.of(context)
    ..hideCurrentSnackBar()
    ..showSnackBar(
      SnackBar(
        content: Text(text),
        behavior: SnackBarBehavior.floating,
        persist: false,
        action: action == null
            ? null
            : SnackBarAction(label: action, onPressed: onAction!),
      ),
    );
}

Future<bool> sure(
  BuildContext context, {
  required String title,
  required String text,
  required String yes,
  String no = 'Go back',
}) async =>
    await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: Text(title),
        content: Text(text),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context, false),
            child: Text(no),
          ),
          FilledButton(
            style: FilledButton.styleFrom(backgroundColor: danger),
            onPressed: () => Navigator.pop(context, true),
            child: Text(yes),
          ),
        ],
      ),
    ) ==
    true;

/// Grey shapes with a passing light, while something is loading.
class LoadingCards extends StatelessWidget {
  const LoadingCards({super.key, required this.label, this.count = 3});
  final String label;
  final int count;

  static Widget _bar(double width, double height) => Container(
    width: width,
    height: height,
    decoration: BoxDecoration(
      color: Colors.white,
      borderRadius: BorderRadius.circular(height > 40 ? 16 : 6),
    ),
  );

  @override
  Widget build(BuildContext context) => Semantics(
    label: label,
    liveRegion: true,
    excludeSemantics: true,
    child: MotionBuilder(
      builder: (context, clock) => AnimatedBuilder(
        animation: clock,
        builder: (context, child) => ShaderMask(
          blendMode: BlendMode.srcIn,
          shaderCallback: (bounds) {
            final x = (clock.seconds / 1.45 % 1) * 4 - 2;
            return LinearGradient(
              begin: Alignment(x - 1, -.35),
              end: Alignment(x + 1, .35),
              colors: const [line, mint, line],
            ).createShader(bounds);
          },
          child: child,
        ),
        child: Column(
          children: [
            for (var i = 0; i < count; i++)
              Padding(
                padding: const EdgeInsets.only(bottom: 18),
                child: Row(
                  children: [
                    _bar(68, 68),
                    const SizedBox(width: 14),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          _bar(double.infinity, 14),
                          const SizedBox(height: 10),
                          FractionallySizedBox(
                            widthFactor: .68,
                            child: _bar(double.infinity, 10),
                          ),
                          const SizedBox(height: 10),
                          _bar(72, 12),
                        ],
                      ),
                    ),
                  ],
                ),
              ),
          ],
        ),
      ),
    ),
  );
}

/// The main button of a page. Shows a small circle while it works.
class BusyButton extends StatelessWidget {
  const BusyButton({
    super.key,
    required this.label,
    required this.onPressed,
    required this.busy,
    this.busyLabel = 'Please wait',
    this.icon = Icons.arrow_forward_rounded,
  });
  final String label, busyLabel;
  final VoidCallback? onPressed;
  final bool busy;
  final IconData icon;
  @override
  Widget build(BuildContext context) => FilledButton(
    onPressed: busy ? null : onPressed,
    style: FilledButton.styleFrom(
      minimumSize: const Size(0, 54),
      disabledBackgroundColor: const Color(0xffd6ecdd),
      disabledForegroundColor: const Color(0xff3c6b4d),
    ),
    child: AnimatedSwitcher(
      duration: motion(context),
      child: Row(
        key: ValueKey(busy),
        mainAxisSize: MainAxisSize.min,
        children: [
          if (busy)
            SizedBox.square(
              dimension: 16,
              child: CircularProgressIndicator(
                strokeWidth: 2,
                value: still(context) ? .65 : null,
              ),
            )
          else
            Icon(icon, size: 18),
          const SizedBox(width: 8),
          Flexible(child: Text(busy ? busyLabel : label)),
        ],
      ),
    ),
  );
}
