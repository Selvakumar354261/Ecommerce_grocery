import 'package:flutter/material.dart';

import '../data/cart_controller.dart';
import '../data/shop.dart';
import 'parts.dart';
import 'product_card.dart';

/// Puts this quantity of a size in the basket; zero takes it out.
/// Gives back a message when the basket could not be changed.
typedef BasketSet = Future<String?> Function(Map variant, num quantity);

Future<num?> askQuantity(BuildContext context, Map variant, num quantity) =>
    showDialog<num>(
      context: context,
      builder: (_) => _TypeQuantity(variant: variant, quantity: quantity),
    );

String quantityText(Map variant, num quantity) =>
    '${amount(quantity)} ${variant['unit'] ?? ''}'.trim();

/// Height of the size box and the basket button; grows with the phone's text.
double controlHeight(BuildContext context) =>
    40 * (textScale(context) / 1.2).clamp(1.0, 3.0);
double textScale(BuildContext context) =>
    MediaQuery.textScalerOf(context).scale(14) / 14;
const controlGap = 6.0;

/// The number in the middle of − and +. Tapping it lets the customer type one.
class _Amount extends StatelessWidget {
  const _Amount({
    required this.text,
    required this.name,
    required this.size,
    required this.onTap,
  });
  final String text, name;
  final double size;
  final VoidCallback? onTap;
  @override
  Widget build(BuildContext context) => Semantics(
    liveRegion: true,
    button: true,
    label: '$text of $name. Type a quantity',
    excludeSemantics: true,
    child: InkWell(
      onTap: onTap,
      child: Center(
        child: FittedBox(
          fit: BoxFit.scaleDown,
          child: Text(
            text,
            style: TextStyle(
              fontSize: size,
              fontWeight: FontWeight.w800,
              color: ink,
            ),
          ),
        ),
      ),
    ),
  );
}

/// − 2 bag +, for a product that is in the basket already.
class QuantityStepper extends StatelessWidget {
  const QuantityStepper({
    super.key,
    required this.variant,
    required this.name,
    required this.quantity,
    required this.onStep,
    required this.onType,
  });
  final Map variant;
  final String name;
  final num quantity;
  final void Function(int direction) onStep;
  final void Function(num quantity) onType;

  @override
  Widget build(BuildContext context) {
    final least = nextQuantity(variant, quantity, -1) == null;
    final most = nextQuantity(variant, quantity, 1) == quantity;
    return Row(
      children: [
        IconButton.outlined(
          tooltip: 'Decrease quantity of $name',
          onPressed: least ? null : () => onStep(-1),
          icon: const Icon(Icons.remove_rounded),
        ),
        Expanded(
          child: SizedBox(
            height: 44,
            child: _Amount(
              text: quantityText(variant, quantity),
              name: name,
              size: 19,
              onTap: () async {
                final value = await askQuantity(context, variant, quantity);
                if (value != null) onType(value);
              },
            ),
          ),
        ),
        IconButton.outlined(
          tooltip: 'Increase quantity of $name',
          onPressed: most ? null : () => onStep(1),
          icon: const Icon(Icons.add_rounded),
        ),
      ],
    );
  }
}

/// The customer first chooses a quantity; the basket only changes with the
/// button below it.
class BasketControl extends StatefulWidget {
  const BasketControl({
    super.key,
    required this.variant,
    required this.name,
    required this.basket,
    required this.onSet,
    this.onError,
  });
  final Map variant;
  final String name;
  final CustomerCartController basket;
  final BasketSet onSet;
  final ValueChanged<String?>? onError;
  @override
  State<BasketControl> createState() => _BasketControlState();
}

class _BasketControlState extends State<BasketControl> {
  /// Null follows the basket.
  num? chosen;
  late num inBasket = _now();
  bool saving = false;

  num _now() => widget.basket.items[widget.variant['id']] ?? 0;

  void _basketChanged() {
    final now = _now();
    if (now == inBasket) return;
    setState(() {
      inBasket = now;
      chosen = null;
    });
  }

  @override
  void initState() {
    super.initState();
    widget.basket.addListener(_basketChanged);
  }

  @override
  void didUpdateWidget(BasketControl old) {
    super.didUpdateWidget(old);
    if (old.basket == widget.basket) return;
    old.basket.removeListener(_basketChanged);
    widget.basket.addListener(_basketChanged);
    inBasket = _now();
    chosen = null;
  }

  @override
  void dispose() {
    widget.basket.removeListener(_basketChanged);
    super.dispose();
  }

  Future<void> confirm(num quantity) async {
    setState(() => saving = true);
    final problem = await widget.onSet(widget.variant, quantity);
    if (!mounted) return;
    setState(() => saving = false);
    widget.onError?.call(problem);
  }

  @override
  Widget build(BuildContext context) {
    final height = controlHeight(context), v = widget.variant;
    Widget action(String label, VoidCallback? onPressed, {bool done = false}) =>
        SizedBox(
          width: double.infinity,
          height: height,
          child: FilledButton(
            onPressed: onPressed,
            style: FilledButton.styleFrom(
              minimumSize: Size.zero,
              padding: const EdgeInsets.symmetric(horizontal: 8),
              disabledBackgroundColor: done ? mint : const Color(0xffeef2ef),
              disabledForegroundColor: done ? const Color(0xff166534) : softInk,
              shape: const StadiumBorder(),
              tapTargetSize: MaterialTapTargetSize.shrinkWrap,
              textStyle: const TextStyle(
                fontSize: 14,
                fontWeight: FontWeight.w700,
              ),
            ),
            child: FittedBox(
              child: Row(
                mainAxisSize: MainAxisSize.min,
                children: [
                  if (done) ...[
                    const Icon(Icons.check_rounded, size: 18),
                    const SizedBox(width: 6),
                  ],
                  Text(label),
                ],
              ),
            ),
          ),
        );
    if (inBasket <= 0 && !inStock(v)) return action('Out of stock', null);

    final quantity =
        chosen ?? (inBasket > 0 ? inBasket : nextQuantity(v, 0, 1)!);
    final less = quantity <= 0
        ? null
        : nextQuantity(v, quantity, -1) ?? (inBasket > 0 ? 0 : null);
    final next = nextQuantity(v, quantity, 1)!;
    final more =
        next <= quantity || next > number(v['available_somewhere'], 999999)
        ? null
        : next;
    Widget button(IconData icon, String label, num? value) => IconButton(
      tooltip: '$label of ${widget.name}',
      onPressed: value == null || saving
          ? null
          : () => setState(() => chosen = value),
      icon: Icon(icon, size: 20),
      style: IconButton.styleFrom(
        foregroundColor: leaf,
        minimumSize: Size(42, height),
        padding: EdgeInsets.zero,
        tapTargetSize: MaterialTapTargetSize.shrinkWrap,
      ),
    );
    return Column(
      mainAxisSize: MainAxisSize.min,
      children: [
        Material(
          color: Colors.white,
          shape: const StadiumBorder(side: BorderSide(color: line)),
          clipBehavior: Clip.antiAlias,
          child: SizedBox(
            height: height,
            child: Row(
              children: [
                button(Icons.remove_rounded, 'Less', less),
                Expanded(
                  child: _Amount(
                    text: quantityText(v, quantity),
                    name: widget.name,
                    size: 15,
                    onTap: saving
                        ? null
                        : () async {
                            final value = await askQuantity(
                              context,
                              v,
                              quantity,
                            );
                            if (value != null && mounted) {
                              setState(() => chosen = value);
                            }
                          },
                  ),
                ),
                button(Icons.add_rounded, 'More', more),
              ],
            ),
          ),
        ),
        const SizedBox(height: controlGap),
        if (saving)
          action('Saving', null)
        else if (quantity == inBasket)
          action('In cart', null, done: true)
        else
          action(
            inBasket <= 0
                ? 'Add to cart'
                : quantity > 0
                ? 'Update cart'
                : 'Remove',
            () => confirm(quantity),
          ),
      ],
    );
  }
}

class _TypeQuantity extends StatefulWidget {
  const _TypeQuantity({required this.variant, required this.quantity});
  final Map variant;
  final num quantity;
  @override
  State<_TypeQuantity> createState() => _TypeQuantityState();
}

class _TypeQuantityState extends State<_TypeQuantity> {
  late final field = TextEditingController(text: amount(widget.quantity));
  String error = '';
  @override
  void dispose() {
    field.dispose();
    super.dispose();
  }

  void save() {
    final v = widget.variant, value = num.tryParse(field.text.trim());
    final steps = value == null ? 0 : (value - minimum(v)) / stepOf(v);
    if (value == null ||
        value < minimum(v) ||
        value > maximum(v) ||
        (steps - steps.round()).abs() > .0001) {
      setState(
        () => error =
            'Enter ${amount(minimum(v))} to ${amount(maximum(v))}, in steps of ${amount(stepOf(v))}.',
      );
      return;
    }
    Navigator.pop(context, value);
  }

  @override
  Widget build(BuildContext context) => AlertDialog(
    title: const Text('How many?'),
    content: TextField(
      controller: field,
      autofocus: true,
      keyboardType: const TextInputType.numberWithOptions(decimal: true),
      onSubmitted: (_) => save(),
      decoration: InputDecoration(
        suffixText: '${widget.variant['unit'] ?? ''}',
        errorText: error.isEmpty ? null : error,
        errorMaxLines: 3,
      ),
    ),
    actions: [
      TextButton(
        onPressed: () => Navigator.pop(context),
        child: const Text('Back'),
      ),
      FilledButton(onPressed: save, child: const Text('Save')),
    ],
  );
}
