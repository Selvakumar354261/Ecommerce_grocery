import 'package:flutter/material.dart';

import '../data/cart_controller.dart';
import '../data/offers.dart';
import '../data/shop.dart';
import '../screens/product_page.dart';
import 'product_art.dart';
import 'quantity_stepper.dart';

const ink = Color(0xff14301f),
    softInk = Color(0xff52695a),
    line = Color(0xffdbe8df);

/// "₹390 /bag"
class Price extends StatelessWidget {
  const Price({
    super.key,
    required this.price,
    required this.unit,
    this.size = 16,
  });
  final num price;
  final String unit;
  final double size;
  @override
  Widget build(BuildContext context) => FittedBox(
    fit: BoxFit.scaleDown,
    alignment: Alignment.centerLeft,
    child: Text.rich(
      TextSpan(
        text: rupees(price),
        style: TextStyle(
          fontSize: size,
          height: 1.3,
          fontWeight: FontWeight.w800,
          color: ink,
        ),
        children: [
          TextSpan(
            text: ' /$unit',
            style: TextStyle(
              fontSize: size > 20 ? 14 : 12.5,
              fontWeight: FontWeight.w400,
              color: softInk,
            ),
          ),
        ],
      ),
      maxLines: 1,
    ),
  );
}

/// What a card needs to know about the shop around it.
class Shelf {
  const Shelf({
    required this.products,
    required this.offers,
    required this.basket,
    required this.onSet,
    required this.onBasket,
  });
  final List products, offers;
  final CustomerCartController basket;
  final BasketSet onSet;
  final VoidCallback onBasket;
}

const _imageHeight = 120.0;

/// Fixed height of a [ProductCard.compact] card in grids and rows.
double compactCardHeight(BuildContext context) =>
    _imageHeight +
    54 +
    controlGap +
    controlHeight(context) * 3 +
    60 * textScale(context).clamp(1.0, 4.0);

double compactCardWidth(BuildContext context) =>
    148 * textScale(context).clamp(1.0, 1.4);

class ProductCard extends StatefulWidget {
  const ProductCard({
    super.key,
    required this.product,
    required this.shelf,
    this.compact = false,
  });
  final Map product;
  final Shelf shelf;

  /// Compact cards stack the photo above the details and need the fixed
  /// [compactCardHeight]. Others suit one column and large text.
  final bool compact;
  @override
  State<ProductCard> createState() => _ProductCardState();
}

class _ProductCardState extends State<ProductCard> {
  Object? picked;

  @override
  Widget build(BuildContext context) {
    final product = widget.product, sizes = variantsOf(product).cast<Map>();
    if (sizes.isEmpty) return const SizedBox.shrink();
    final variant =
        sizes.where((v) => v['id'] == picked).firstOrNull ??
        firstVariant(product);
    final compact = widget.compact, available = inStock(variant);
    final name = '${product['name']}';
    final tag = tagFor(widget.shelf.offers, product, variant);
    final textTheme = Theme.of(context).textTheme;

    final image = ClipRRect(
      borderRadius: BorderRadius.circular(10),
      child: SizedBox(
        width: compact ? double.infinity : 104,
        height: compact ? _imageHeight : 104,
        child: Stack(
          fit: StackFit.expand,
          children: [
            Opacity(opacity: available ? 1 : .5, child: ProductArt(product)),
            if (tag != null)
              Align(
                alignment: Alignment.topLeft,
                child: Container(
                  padding: const EdgeInsets.symmetric(
                    horizontal: 8,
                    vertical: 4,
                  ),
                  decoration: const BoxDecoration(
                    color: Color(0xffffd166),
                    borderRadius: BorderRadius.only(
                      bottomRight: Radius.circular(10),
                    ),
                  ),
                  child: Text(
                    tag,
                    maxLines: 2,
                    overflow: TextOverflow.ellipsis,
                    textScaler: TextScaler.noScaling,
                    style: const TextStyle(
                      fontSize: 11,
                      height: 1.2,
                      fontWeight: FontWeight.w800,
                      color: Color(0xff4a2e00),
                    ),
                  ),
                ),
              ),
          ],
        ),
      ),
    );
    final title = Text(
      name,
      maxLines: compact ? 2 : null,
      overflow: compact ? TextOverflow.ellipsis : null,
      style: textTheme.titleMedium?.copyWith(
        fontSize: 14,
        height: 1.25,
        color: ink,
      ),
    );
    final label = '${variant['label']}';
    final size = SizedBox(
      height: controlHeight(context),
      child: sizes.length > 1
          ? DecoratedBox(
              decoration: BoxDecoration(
                border: Border.all(color: line),
                borderRadius: BorderRadius.circular(10),
              ),
              child: Padding(
                padding: const EdgeInsets.only(left: 10, right: 4),
                child: DropdownButtonHideUnderline(
                  child: DropdownButton<Object>(
                    value: variant['id'],
                    isExpanded: true,
                    style: textTheme.bodyMedium?.copyWith(
                      fontSize: 13,
                      color: ink,
                    ),
                    items: [
                      for (final v in sizes)
                        DropdownMenuItem(
                          value: v['id'] as Object,
                          child: Text(
                            '${v['label']}',
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                          ),
                        ),
                    ],
                    onChanged: (id) => setState(() => picked = id),
                  ),
                ),
              ),
            )
          : Align(
              alignment: Alignment.centerLeft,
              child: Text(
                // "bag" alone says nothing next to a price per bag.
                label == '${variant['unit']}' || label == name
                    ? '${product['category'] ?? ''}'
                    : label,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: textTheme.bodySmall?.copyWith(color: softInk),
              ),
            ),
    );
    final price = Align(
      alignment: Alignment.centerLeft,
      child: Price(
        price: unitPrice(
          variant,
          widget.shelf.basket.items[variant['id']] ?? 0,
        ),
        unit: '${variant['unit']}',
      ),
    );
    final control = BasketControl(
      key: ValueKey(variant['id']),
      variant: variant,
      name: name,
      basket: widget.shelf.basket,
      onSet: widget.shelf.onSet,
    );

    return Card(
      margin: compact ? EdgeInsets.zero : const EdgeInsets.only(bottom: 12),
      clipBehavior: Clip.antiAlias,
      color: Colors.white,
      elevation: 0,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(14),
        side: const BorderSide(color: line),
      ),
      child: InkWell(
        onTap: () => showProduct(
          context,
          product,
          widget.shelf,
          variant: variant,
          onSelect: (v) {
            if (mounted) setState(() => picked = v['id']);
          },
        ),
        child: Padding(
          padding: const EdgeInsets.all(10),
          child: compact
              ? Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    image,
                    const SizedBox(height: 8),
                    Expanded(child: title),
                    const SizedBox(height: 4),
                    size,
                    const SizedBox(height: 6),
                    price,
                    const SizedBox(height: 6),
                    control,
                  ],
                )
              : Row(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    image,
                    const SizedBox(width: 12),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.stretch,
                        children: [
                          title,
                          const SizedBox(height: 6),
                          size,
                          const SizedBox(height: 6),
                          price,
                          const SizedBox(height: 8),
                          control,
                        ],
                      ),
                    ),
                  ],
                ),
        ),
      ),
    );
  }
}
