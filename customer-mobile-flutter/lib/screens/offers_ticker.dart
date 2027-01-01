import 'package:flutter/material.dart';

import '../data/offers.dart';
import '../widgets/motion.dart';

const _brown = Color(0xff78350f);

/// Today's offers moving past in one line. A tap shows the products of an offer.
class OffersTicker extends StatelessWidget {
  const OffersTicker({
    super.key,
    required this.offers,
    required this.products,
    required this.onOffer,
  });
  final List<Map> offers;
  final List products;
  final void Function(Map offer) onOffer;

  void _choose(BuildContext context) {
    if (offers.length == 1) return onOffer(offers.first);
    showDialog<void>(
      context: context,
      builder: (context) => AlertDialog(
        title: const Text('Active offers'),
        content: SizedBox(
          width: double.maxFinite,
          child: ListView.separated(
            shrinkWrap: true,
            itemCount: offers.length,
            separatorBuilder: (_, _) => const Divider(height: 16),
            itemBuilder: (context, i) => ListTile(
              contentPadding: EdgeInsets.zero,
              title: Text(
                '${offers[i]['name']}',
                style: const TextStyle(fontWeight: FontWeight.w700),
              ),
              subtitle: Text(dealText(offers[i], products)),
              trailing: const Icon(Icons.chevron_right_rounded),
              onTap: () {
                Navigator.pop(context);
                onOffer(offers[i]);
              },
            ),
          ),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context),
            child: const Text('Close'),
          ),
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final text = [
      for (final o in offers) '${o['name']} · ${dealText(o, products)}',
    ].join('   •   ');
    return Semantics(
      button: true,
      label: 'Offers: $text',
      excludeSemantics: true,
      child: Material(
        color: const Color(0xfffff8e7),
        elevation: 3,
        shadowColor: const Color(0x2892400e),
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(14),
          side: const BorderSide(color: Color(0xfff5c97b)),
        ),
        clipBehavior: Clip.antiAlias,
        child: InkWell(
          onTap: () => _choose(context),
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 9),
            child: Row(
              children: [
                const Icon(
                  Icons.local_offer_rounded,
                  size: 18,
                  color: Color(0xffb45309),
                ),
                const SizedBox(width: 8),
                Expanded(
                  child: _Moving(
                    text,
                    Theme.of(context).textTheme.bodySmall!
                        .copyWith(color: _brown, fontWeight: FontWeight.w700),
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

class _Moving extends StatelessWidget {
  const _Moving(this.text, this.style);
  final String text;
  final TextStyle style;
  static const _gap = 48.0;

  @override
  Widget build(BuildContext context) => MotionBuilder(
    builder: (context, clock) {
      if (!clock.running) {
        return Text(
          text,
          maxLines: 1,
          overflow: TextOverflow.ellipsis,
          style: style,
        );
      }
      final painter = TextPainter(
        text: TextSpan(text: text, style: style),
        maxLines: 1,
        textDirection: Directionality.of(context),
        textScaler: MediaQuery.textScalerOf(context),
      )..layout();
      final Size(:width, :height) = painter.size;
      painter.dispose();
      final line = Text(text, style: style, maxLines: 1, softWrap: false);
      return ClipRect(
        child: SizedBox(
          height: height,
          child: LayoutBuilder(
            builder: (context, box) => OverflowBox(
              alignment: Alignment.centerLeft,
              maxWidth: double.infinity,
              child: AnimatedBuilder(
                animation: clock,
                builder: (context, child) => Transform.translate(
                  offset: Offset(-(clock.seconds * 45 % (width + _gap)), 0),
                  child: child,
                ),
                child: Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    // A short line comes round again before the place is empty.
                    for (
                      var x = 0.0;
                      x < box.maxWidth + width + _gap;
                      x += width + _gap
                    )
                      Padding(
                        padding: const EdgeInsets.only(right: _gap),
                        child: line,
                      ),
                  ],
                ),
              ),
            ),
          ),
        ),
      );
    },
  );
}
