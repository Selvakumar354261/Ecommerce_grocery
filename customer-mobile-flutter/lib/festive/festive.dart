import 'package:flutter/material.dart';

import '../data/api.dart';

/// Where a page belongs, for festivals that show on some pages only.
enum FestivePlace { home, browse, shop }

/// What the shop shows today, as set on the Festive animations page of the workspace.
class FestiveLook {
  const FestiveLook({
    required this.id,
    this.greeting = '',
    this.effects = const {},
    this.piece = 'petals',
    this.amount = 'normal',
    this.speed = 'normal',
    this.where = 'browse',
    this.big = true,
    this.street = true,
  });

  final String id, greeting, piece, amount, speed, where;
  final Set<String> effects;

  /// A big moving scene, or only a small strip.
  final bool big;
  final bool street;

  bool has(String effect) => effects.contains(effect);
  int get count => const {'few': 9, 'many': 34}[amount] ?? 18;
  double get rate => const {'slow': .6, 'fast': 1.6}[speed] ?? 1;
  List<String> get lines => [
    for (final part in greeting.split('·'))
      if (part.trim().isNotEmpty) part.trim(),
  ];

  bool showsOn(FestivePlace place) => switch (place) {
    FestivePlace.home => true,
    FestivePlace.browse => where != 'home',
    FestivePlace.shop => where == 'shop',
  };

  static final _name = RegExp(r'^[a-z-]+$');

  /// Null when nothing is on today, or when the answer is not understood.
  static FestiveLook? read(dynamic data) {
    if (data is! Map) return null;
    final id = data['id'], effects = data['effects'];
    if (id is! String || !_name.hasMatch(id)) return null;
    return FestiveLook(
      id: id,
      greeting: '${data['greeting'] ?? ''}',
      effects: {
        if (effects is List)
          for (final effect in effects) '$effect',
      },
      piece: '${data['piece']}',
      amount: '${data['amount']}',
      speed: '${data['speed']}',
      where: '${data['where']}',
      big: data['banner'] != 'small',
      street: data['street'] != false,
    );
  }
}

/// Today's festival for the whole app. Checkout never uses it, so it stays calm.
class FestiveController extends ChangeNotifier {
  FestiveController(this.api);

  final Api api;
  FestiveLook? _look;
  DateTime? _asked;
  bool _closed = false, _disposed = false;

  /// The opening burst plays once per visit.
  bool opened = false;

  FestiveLook? get look => _closed ? null : _look;
  FestiveLook? on(FestivePlace place) =>
      look?.showsOn(place) == true ? look : null;

  /// A festival is only decoration: the shop goes on when it cannot be loaded.
  Future<void> load() async {
    _asked = DateTime.now();
    try {
      _look = FestiveLook.read(await api.call('/festival'));
    } catch (_) {
      return;
    }
    if (!_disposed) notifyListeners();
  }

  /// After the app was away for a while, the day may have changed.
  Future<void> refresh() async {
    final asked = _asked;
    if (asked == null ||
        DateTime.now().difference(asked) > const Duration(minutes: 5)) {
      await load();
    }
  }

  void close() {
    _closed = true;
    notifyListeners();
  }

  @override
  void dispose() {
    _disposed = true;
    super.dispose();
  }
}
