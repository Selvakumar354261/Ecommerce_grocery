import 'package:flutter/material.dart';

import '../data/offers.dart';
import '../data/shop.dart';
import '../widgets/parts.dart';
import '../widgets/product_art.dart';
import '../widgets/product_card.dart';
import '../widgets/quantity_stepper.dart';

/// Everything about one product, in a sheet over the shop.
void showProduct(
  BuildContext context,
  Map product,
  Shelf shelf, {
  Map? variant,
  void Function(Map variant)? onSelect,
}) => showModalBottomSheet<void>(
  context: context,
  isScrollControlled: true,
  useSafeArea: true,
  showDragHandle: true,
  backgroundColor: Colors.white,
  builder: (_) => _ProductDetails(
    product: product,
    variant: variant ?? firstVariant(product),
    shelf: shelf,
    onSelect: onSelect,
  ),
);

class _ProductDetails extends StatefulWidget {
  const _ProductDetails({
    required this.product,
    required this.variant,
    required this.shelf,
    required this.onSelect,
  });
  final Map product, variant;
  final Shelf shelf;
  final void Function(Map variant)? onSelect;
  @override
  State<_ProductDetails> createState() => _ProductDetailsState();
}

class _ProductDetailsState extends State<_ProductDetails> {
  late Map variant = widget.variant;
  final pages = PageController();
  int shown = 0;
  String? error;

  @override
  void dispose() {
    pages.dispose();
    super.dispose();
  }

  Widget pictures() {
    final p = widget.product, photos = p['images'] as List? ?? const [];
    return Column(
      children: [
        ClipRRect(
          borderRadius: BorderRadius.circular(14),
          child: SizedBox(
            height: 210,
            width: double.infinity,
            child: photos.length < 2
                ? ProductArt(p, large: true)
                : PageView(
                    controller: pages,
                    onPageChanged: (i) => setState(() => shown = i),
                    children: [
                      for (final id in photos)
                        ProductArt(p, photo: id, large: true),
                    ],
                  ),
          ),
        ),
        if (photos.length > 1)
          Padding(
            padding: const EdgeInsets.only(top: 10),
            child: Wrap(
              spacing: 8,
              children: [
                for (var i = 0; i < photos.length; i++)
                  Semantics(
                    button: true,
                    selected: i == shown,
                    label: 'Photo ${i + 1} of ${photos.length}',
                    child: GestureDetector(
                      onTap: () => pages.jumpToPage(i),
                      child: Container(
                        width: 52,
                        height: 52,
                        clipBehavior: Clip.antiAlias,
                        decoration: BoxDecoration(
                          borderRadius: BorderRadius.circular(10),
                          border: Border.all(
                            color: i == shown ? leaf : line,
                            width: 2,
                          ),
                        ),
                        child: ProductArt(p, photo: photos[i]),
                      ),
                    ),
                  ),
              ],
            ),
          ),
      ],
    );
  }

  Widget similar(Map other) => Padding(
    padding: const EdgeInsets.only(right: 12),
    child: InkWell(
      borderRadius: BorderRadius.circular(12),
      onTap: () {
        final page = Navigator.of(context);
        page.pop();
        showProduct(page.context, other, widget.shelf);
      },
      child: SizedBox(
        width: 112,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Picture(product: other, size: 112),
            const SizedBox(height: 6),
            Text(
              '${other['name']}',
              maxLines: 2,
              overflow: TextOverflow.ellipsis,
              style: const TextStyle(
                fontSize: 13,
                fontWeight: FontWeight.w600,
                color: ink,
              ),
            ),
            Text(
              rupees(unitPrice(firstVariant(other))),
              style: const TextStyle(fontWeight: FontWeight.w800, color: ink),
            ),
          ],
        ),
      ),
    ),
  );

  @override
  Widget build(BuildContext context) {
    final p = widget.product, shelf = widget.shelf;
    final textTheme = Theme.of(context).textTheme;
    final sizes = variantsOf(p).cast<Map>();
    final slabs = variant['retail_price_slabs'] as List? ?? const [];
    final description = '${p['description'] ?? ''}'.trim();
    final deals = [
      for (final o in shelf.offers.cast<Map>())
        if (includes(o, p, variant['id'])) o,
    ];
    final others = findProducts(
      shelf.products,
      category: '${p['category']}',
      available: true,
    ).where((other) => other['id'] != p['id']).take(10).toList();
    return SingleChildScrollView(
      padding: const EdgeInsets.fromLTRB(20, 0, 20, 24),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          pictures(),
          const SizedBox(height: 16),
          Text('${p['category'] ?? ''}', style: textTheme.bodySmall),
          Text('${p['name']}', style: textTheme.titleLarge),
          const SizedBox(height: 8),
          ListenableBuilder(
            listenable: shelf.basket,
            builder: (context, _) => Align(
              alignment: Alignment.centerLeft,
              child: Price(
                price: unitPrice(
                  variant,
                  shelf.basket.items[variant['id']] ?? 0,
                ),
                unit: '${variant['unit']}',
                size: 24,
              ),
            ),
          ),
          if (sizes.length > 1) ...[
            const SizedBox(height: 14),
            Wrap(
              spacing: 10,
              runSpacing: 10,
              children: [
                for (final v in sizes)
                  _SizeTile(
                    variant: v,
                    selected: v['id'] == variant['id'],
                    onTap: () {
                      setState(() {
                        variant = v;
                        error = null;
                      });
                      widget.onSelect?.call(v);
                    },
                  ),
              ],
            ),
          ],
          for (final o in deals) ...[
            const SizedBox(height: 14),
            _Tinted(
              color: const Color(0xfffff8e7),
              icon: Icons.local_offer_rounded,
              title: '${o['name']}',
              lines: [sentence(o, shelf.products)],
            ),
          ],
          if (slabs.isNotEmpty) ...[
            const SizedBox(height: 14),
            _Tinted(
              color: mint,
              icon: Icons.savings_outlined,
              title: 'Buy more, save more',
              lines: [
                for (final s in slabs)
                  '${amount(number(s['from_qty']))} ${variant['unit']} or more: '
                      '${rupees(number(s['price']))} per ${variant['unit']}',
              ],
            ),
          ],
          const SizedBox(height: 16),
          BasketControl(
            key: ValueKey(variant['id']),
            variant: variant,
            name: '${p['name']}',
            basket: shelf.basket,
            onSet: shelf.onSet,
            onError: (message) => setState(() => error = message),
          ),
          if (error != null)
            Padding(
              padding: const EdgeInsets.only(top: 8),
              child: Semantics(
                liveRegion: true,
                child: Text(error!, style: const TextStyle(color: danger)),
              ),
            ),
          ListenableBuilder(
            listenable: shelf.basket,
            builder: (context, _) => shelf.basket.items.isEmpty
                ? const SizedBox.shrink()
                : Padding(
                    padding: const EdgeInsets.only(top: 6),
                    child: TextButton.icon(
                      onPressed: () {
                        Navigator.pop(context);
                        shelf.onBasket();
                      },
                      icon: const Icon(Icons.shopping_bag_outlined, size: 20),
                      label: const Text('View basket'),
                    ),
                  ),
          ),
          if (inStock(variant)) ...[
            const SizedBox(height: 8),
            Text(
              'Stock at each shop is checked at checkout.',
              style: textTheme.bodySmall,
            ),
          ],
          if (description.isNotEmpty) ...[
            const SizedBox(height: 18),
            Text('Product details', style: textTheme.titleMedium),
            const SizedBox(height: 4),
            Text(description, style: textTheme.bodyMedium),
          ],
          if (others.isNotEmpty) ...[
            const SizedBox(height: 20),
            Text('More in ${p['category']}', style: textTheme.titleMedium),
            const SizedBox(height: 10),
            SingleChildScrollView(
              scrollDirection: Axis.horizontal,
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [for (final other in others) similar(other)],
              ),
            ),
          ],
        ],
      ),
    );
  }
}

class _Tinted extends StatelessWidget {
  const _Tinted({
    required this.color,
    required this.icon,
    required this.title,
    required this.lines,
  });
  final Color color;
  final IconData icon;
  final String title;
  final List<String> lines;
  @override
  Widget build(BuildContext context) => Container(
    padding: const EdgeInsets.all(12),
    decoration: BoxDecoration(
      color: color,
      borderRadius: BorderRadius.circular(12),
    ),
    child: Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Icon(icon, size: 20, color: forest),
        const SizedBox(width: 10),
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(title, style: Theme.of(context).textTheme.titleSmall),
              for (final text in lines)
                Text(text, style: const TextStyle(height: 1.5, color: ink)),
            ],
          ),
        ),
      ],
    ),
  );
}

class _SizeTile extends StatelessWidget {
  const _SizeTile({
    required this.variant,
    required this.selected,
    required this.onTap,
  });
  final Map variant;
  final bool selected;
  final VoidCallback onTap;
  @override
  Widget build(BuildContext context) => Semantics(
    button: true,
    selected: selected,
    child: Material(
      color: selected ? mint : Colors.white,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(10),
        side: BorderSide(
          color: selected ? leaf : line,
          width: selected ? 1.6 : 1,
        ),
      ),
      clipBehavior: Clip.antiAlias,
      child: InkWell(
        onTap: onTap,
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 8),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            mainAxisSize: MainAxisSize.min,
            children: [
              Text(
                '${variant['label']}',
                style: Theme.of(context).textTheme.titleSmall,
              ),
              Text(
                '${rupees(unitPrice(variant))}'
                '${inStock(variant) ? '' : ' · Out of stock'}',
                style: Theme.of(context).textTheme.bodySmall,
              ),
            ],
          ),
        ),
      ),
    ),
  );
}
