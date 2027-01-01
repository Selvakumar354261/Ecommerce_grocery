import 'package:flutter/material.dart';

import '../data/offers.dart';
import '../data/shop.dart';
import '../widgets/parts.dart';
import '../widgets/product_card.dart';
import '../widgets/quantity_stepper.dart' show textScale;

String _items(int n) => '$n ${n == 1 ? 'item' : 'items'}';

/// The products of one group, one offer or a search, with sorting and filters.
class ListingView extends StatefulWidget {
  const ListingView({
    super.key,
    required this.title,
    required this.about,
    required this.pool,
    required this.category,
    required this.search,
    required this.shelf,
    required this.gutter,
    required this.width,
    required this.notices,
    required this.onCategory,
    required this.onHome,
  });
  final String title, about, search;
  final List<Map> pool;
  final String? category;
  final Shelf shelf;
  final double gutter, width;
  final List<Widget> notices;
  final ValueChanged<String> onCategory;
  final VoidCallback onHome;
  @override
  State<ListingView> createState() => _ListingViewState();
}

class _ListingViewState extends State<ListingView> {
  final chosen = GlobalKey();
  Sort sort = Sort.relevance;
  Set<Band> bands = {};
  bool available = false, offersOnly = false;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      final chip = chosen.currentContext;
      if (chip != null) Scrollable.ensureVisible(chip, alignment: .5);
    });
  }

  bool onOffer(Map p) =>
      variantsOf(p).any((v) => tagFor(widget.shelf.offers, p, v) != null);

  List<Map> get shown => findProducts(
    widget.pool,
    category: widget.category,
    search: widget.search,
    sort: sort,
    bands: bands,
    available: available,
    onOffer: onOffer,
    offersOnly: offersOnly,
  );
  int get filters => bands.length + (available ? 1 : 0) + (offersOnly ? 1 : 0);

  void clear() => setState(() {
    bands = {};
    available = offersOnly = false;
  });

  void openFilters() => showModalBottomSheet<void>(
    context: context,
    isScrollControlled: true,
    useSafeArea: true,
    showDragHandle: true,
    backgroundColor: Colors.white,
    builder: (sheet) => StatefulBuilder(
      builder: (sheet, refresh) {
        void change(VoidCallback action) {
          setState(action);
          refresh(() {});
        }

        return Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Flexible(
              child: ListView(
                shrinkWrap: true,
                children: [
                  SwitchListTile(
                    title: const Text('In stock only'),
                    value: available,
                    onChanged: (v) => change(() => available = v),
                  ),
                  SwitchListTile(
                    title: const Text('With an offer or bulk price'),
                    value: offersOnly,
                    onChanged: (v) => change(() => offersOnly = v),
                  ),
                  const Divider(height: 1),
                  Padding(
                    padding: const EdgeInsets.fromLTRB(16, 14, 16, 4),
                    child: Text(
                      'Price',
                      style: Theme.of(context).textTheme.titleMedium,
                    ),
                  ),
                  for (final band in Band.values)
                    CheckboxListTile(
                      dense: true,
                      title: Text(band.label),
                      value: bands.contains(band),
                      onChanged: (v) => change(
                        () => bands = v == true
                            ? {...bands, band}
                            : ({...bands}..remove(band)),
                      ),
                    ),
                ],
              ),
            ),
            SafeArea(
              top: false,
              child: Padding(
                padding: const EdgeInsets.fromLTRB(16, 10, 16, 14),
                child: Row(
                  children: [
                    TextButton(
                      onPressed: () => change(clear),
                      child: const Text('Clear'),
                    ),
                    const SizedBox(width: 12),
                    Expanded(
                      child: FilledButton(
                        onPressed: () => Navigator.pop(sheet),
                        child: Text('Show ${_items(shown.length)}'),
                      ),
                    ),
                  ],
                ),
              ),
            ),
          ],
        );
      },
    ),
  );

  Widget chip(String group) {
    final on = group == widget.category;
    return Padding(
      padding: const EdgeInsets.only(right: 8),
      child: ChoiceChip(
        key: on ? chosen : null,
        showCheckmark: false,
        shape: const StadiumBorder(),
        side: BorderSide(color: on ? Colors.transparent : line),
        backgroundColor: Colors.white,
        selectedColor: leaf,
        labelStyle: TextStyle(
          color: on ? Colors.white : ink,
          fontWeight: FontWeight.w700,
        ),
        label: Text(group),
        selected: on,
        onSelected: (_) => widget.onCategory(group),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final items = shown, gutter = widget.gutter;
    final small = Theme.of(context).textTheme.bodySmall;
    final columns = textScale(context) > 1.15 || widget.width < 284
        ? 1
        : (widget.width / 190).floor().clamp(2, 5);
    final cards = SliverChildBuilderDelegate(
      (context, i) => ProductCard(
        key: ValueKey(items[i]['id']),
        product: items[i],
        shelf: widget.shelf,
        compact: columns > 1,
      ),
      childCount: items.length,
      findChildIndexCallback: (key) {
        final i = items.indexWhere((p) => p['id'] == (key as ValueKey).value);
        return i < 0 ? null : i;
      },
    );
    return CustomScrollView(
      keyboardDismissBehavior: ScrollViewKeyboardDismissBehavior.onDrag,
      physics: const AlwaysScrollableScrollPhysics(),
      slivers: [
        SliverToBoxAdapter(
          child: SingleChildScrollView(
            scrollDirection: Axis.horizontal,
            padding: EdgeInsets.symmetric(horizontal: gutter),
            child: Row(
              children: [
                for (final c in categoriesOf(widget.shelf.products)) chip(c),
              ],
            ),
          ),
        ),
        SliverPadding(
          padding: EdgeInsets.fromLTRB(gutter, 8, gutter, 12),
          sliver: SliverList.list(
            children: [
              Row(
                children: [
                  IconButton(
                    tooltip: 'Back to shop home',
                    onPressed: widget.onHome,
                    icon: const Icon(Icons.arrow_back_rounded),
                  ),
                  Expanded(
                    child: Semantics(
                      header: true,
                      child: Text(
                        widget.title,
                        style: const TextStyle(
                          fontSize: 19,
                          fontWeight: FontWeight.w800,
                          color: ink,
                        ),
                      ),
                    ),
                  ),
                  const SizedBox(width: 8),
                  Text(_items(items.length), style: small),
                ],
              ),
              if (widget.about.isNotEmpty)
                Padding(
                  padding: const EdgeInsets.fromLTRB(4, 0, 4, 4),
                  child: Text(widget.about, style: small),
                ),
              const SizedBox(height: 6),
              ...widget.notices,
              Row(
                children: [
                  Expanded(
                    child: OutlinedButton.icon(
                      onPressed: openFilters,
                      icon: const Icon(Icons.tune_rounded, size: 18),
                      label: Text(
                        filters == 0 ? 'Filters' : 'Filters ($filters)',
                      ),
                    ),
                  ),
                  const SizedBox(width: 10),
                  Expanded(
                    child: PopupMenuButton<Sort>(
                      tooltip: 'Sort products',
                      initialValue: sort,
                      onSelected: (value) => setState(() => sort = value),
                      itemBuilder: (_) => [
                        for (final s in Sort.values)
                          PopupMenuItem(value: s, child: Text(s.label)),
                      ],
                      child: IgnorePointer(
                        child: OutlinedButton.icon(
                          onPressed: () {},
                          icon: const Icon(Icons.swap_vert_rounded, size: 18),
                          label: Text(
                            sort == Sort.relevance ? 'Sort' : sort.label,
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                          ),
                        ),
                      ),
                    ),
                  ),
                ],
              ),
              if (items.isEmpty) ...[
                const SizedBox(height: 14),
                Notice(
                  filters > 0
                      ? 'Clear the filters to see more products.'
                      : 'Try another product name.',
                  icon: Icons.search_off_rounded,
                  title: 'No matches found',
                  action: filters > 0 ? 'Clear filters' : 'Browse all products',
                  onAction: filters > 0 ? clear : widget.onHome,
                ),
              ],
            ],
          ),
        ),
        SliverPadding(
          padding: EdgeInsets.fromLTRB(gutter, 0, gutter, 24),
          sliver: columns == 1
              ? SliverList(delegate: cards)
              : SliverGrid(
                  delegate: cards,
                  gridDelegate: SliverGridDelegateWithFixedCrossAxisCount(
                    crossAxisCount: columns,
                    crossAxisSpacing: 10,
                    mainAxisSpacing: 10,
                    mainAxisExtent: compactCardHeight(context),
                  ),
                ),
        ),
      ],
    );
  }
}
