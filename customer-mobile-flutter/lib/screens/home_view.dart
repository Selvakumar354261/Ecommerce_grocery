import 'package:flutter/material.dart';

import '../data/shop.dart';
import '../festive/festive.dart';
import '../festive/pieces.dart';
import '../festive/scenes.dart';
import '../widgets/parts.dart';
import '../widgets/product_art.dart';
import '../widgets/product_card.dart';
import '../widgets/shop_launch.dart';
import '../widgets/quantity_stepper.dart' show textScale;

/// The front page: the festival, the shop's sign, the groups, then one row of
/// products for each group.
class HomeView extends StatefulWidget {
  const HomeView({
    super.key,
    required this.shelf,
    required this.gutter,
    required this.notices,
    required this.festive,
    required this.onCategory,
  });
  final Shelf shelf;
  final double gutter;
  final List<Widget> notices;
  final FestiveController festive;
  final ValueChanged<String> onCategory;
  @override
  State<HomeView> createState() => _HomeViewState();
}

class _HomeViewState extends State<HomeView> {
  /// How much of the festival scene is on the screen. Nothing falls over it.
  final _scene = ValueNotifier(0.0);

  @override
  void dispose() {
    _scene.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => ListenableBuilder(
    listenable: widget.festive,
    builder: (context, _) {
      final look = widget.festive.on(FestivePlace.home);
      if (look == null) return _page(null);
      return LayoutBuilder(
        builder: (context, box) {
          final height = look.big ? heroHeight(box.maxWidth).toDouble() : 0.0;
          bool seen(ScrollMetrics metrics) {
            if (metrics.axis == Axis.vertical) {
              _scene.value = (height - metrics.pixels).clamp(0.0, height);
            }
            return false;
          }

          return NotificationListener<ScrollMetricsNotification>(
            onNotification: (notice) => seen(notice.metrics),
            child: NotificationListener<ScrollNotification>(
              onNotification: (notice) => seen(notice.metrics),
              child: FestiveOverlay(
                look: look,
                clear: _scene,
                child: _page(look),
              ),
            ),
          );
        },
      );
    },
  );

  Widget _page(FestiveLook? look) {
    final HomeView(:shelf, :gutter, :festive, :onCategory) = widget;
    final groups = categoriesOf(shelf.products);
    return CustomScrollView(
      key: const PageStorageKey('home'),
      physics: const AlwaysScrollableScrollPhysics(),
      slivers: [
        if (look != null)
          SliverToBoxAdapter(
            child: look.big
                ? FestiveHero(controller: festive, look: look)
                : FestiveBand(look: look, onClose: festive.close),
          ),
        SliverPadding(
          padding: EdgeInsets.fromLTRB(gutter, 12, gutter, 0),
          sliver: SliverList.list(
            children: [
              Container(
                decoration: BoxDecoration(
                  color: forest,
                  borderRadius: BorderRadius.circular(18),
                ),
                padding: const EdgeInsets.symmetric(
                  horizontal: 14,
                  vertical: 12,
                ),
                child: Center(
                  child: ConstrainedBox(
                    constraints: const BoxConstraints(maxWidth: 420),
                    child: const ShopSign(),
                  ),
                ),
              ),
              const SizedBox(height: 14),
              ...widget.notices,
              if (groups.isNotEmpty)
                Section(
                  title: 'Shop by category',
                  child: _Groups(
                    products: shelf.products,
                    groups: groups,
                    onCategory: onCategory,
                  ),
                ),
            ],
          ),
        ),
        SliverPadding(
          padding: EdgeInsets.fromLTRB(gutter, 0, gutter, 12),
          sliver: SliverList.builder(
            itemCount: groups.length,
            itemBuilder: (context, i) {
              final group = groups[i];
              final row = findProducts(
                shelf.products,
                category: group,
              ).take(12).toList();
              return Section(
                title: group,
                action: TextButton(
                  onPressed: () => onCategory(group),
                  child: Text('View all', semanticsLabel: 'View all $group'),
                ),
                child: SizedBox(
                  height: compactCardHeight(context),
                  child: ListView.separated(
                    key: PageStorageKey('row-$group'),
                    scrollDirection: Axis.horizontal,
                    itemCount: row.length,
                    separatorBuilder: (_, _) => const SizedBox(width: 10),
                    itemBuilder: (context, j) => SizedBox(
                      width: compactCardWidth(context),
                      child: ProductCard(
                        key: ValueKey(row[j]['id']),
                        product: row[j],
                        shelf: shelf,
                        compact: true,
                      ),
                    ),
                  ),
                ),
              );
            },
          ),
        ),
        SliverToBoxAdapter(child: ShopFooter(look: look)),
      ],
    );
  }
}

/// A white card with a heading.
class Section extends StatelessWidget {
  const Section({
    super.key,
    required this.title,
    required this.child,
    this.action,
  });
  final String title;
  final Widget child;
  final Widget? action;
  @override
  Widget build(BuildContext context) => Container(
    margin: const EdgeInsets.only(bottom: 12),
    padding: const EdgeInsets.all(14),
    decoration: BoxDecoration(
      color: Colors.white,
      border: Border.all(color: line),
      borderRadius: BorderRadius.circular(16),
    ),
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        ConstrainedBox(
          constraints: const BoxConstraints(minHeight: 40),
          child: Row(
            children: [
              Expanded(
                child: Semantics(
                  header: true,
                  child: Text(
                    title,
                    style: const TextStyle(
                      fontSize: 18,
                      fontWeight: FontWeight.w800,
                      color: ink,
                    ),
                  ),
                ),
              ),
              ?action,
            ],
          ),
        ),
        const SizedBox(height: 8),
        child,
      ],
    ),
  );
}

class _Groups extends StatelessWidget {
  const _Groups({
    required this.products,
    required this.groups,
    required this.onCategory,
  });
  final List products;
  final List<String> groups;
  final ValueChanged<String> onCategory;

  /// A product with a photo stands for its group, when there is one.
  Map _face(String group) {
    final all = findProducts(products, category: group);
    return all
            .where((p) => (p['images'] as List? ?? const []).isNotEmpty)
            .firstOrNull ??
        all.first;
  }

  @override
  Widget build(BuildContext context) => LayoutBuilder(
    builder: (context, box) {
      final columns = textScale(context) > 1.28
          ? 2
          : (box.maxWidth / 104).floor().clamp(2, 9);
      return Wrap(
        runSpacing: 8,
        children: [
          for (final group in groups)
            SizedBox(
              width: box.maxWidth / columns,
              child: InkWell(
                borderRadius: BorderRadius.circular(14),
                onTap: () => onCategory(group),
                child: Padding(
                  padding: const EdgeInsets.all(4),
                  child: Column(
                    children: [
                      ClipOval(
                        child: SizedBox.square(
                          dimension: 68,
                          child: ProductArt(_face(group)),
                        ),
                      ),
                      const SizedBox(height: 8),
                      Text(
                        group,
                        textAlign: TextAlign.center,
                        maxLines: 3,
                        overflow: TextOverflow.ellipsis,
                        style: const TextStyle(
                          fontSize: 12,
                          height: 1.3,
                          fontWeight: FontWeight.w700,
                          color: ink,
                        ),
                      ),
                    ],
                  ),
                ),
              ),
            ),
        ],
      );
    },
  );
}
