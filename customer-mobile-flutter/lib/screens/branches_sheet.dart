import 'package:flutter/material.dart';

import '../data/shop.dart';
import '../widgets/parts.dart';
import '../widgets/product_card.dart';

/// Every shop with its address, hours and whether it takes online orders.
void showBranches(
  BuildContext context,
  List branches,
) => showModalBottomSheet<void>(
  context: context,
  isScrollControlled: true,
  showDragHandle: true,
  useSafeArea: true,
  constraints: BoxConstraints(
    maxHeight: MediaQuery.sizeOf(context).height * .8,
  ),
  backgroundColor: paper,
  builder: (_) => ListView(
    shrinkWrap: true,
    padding: const EdgeInsets.fromLTRB(16, 0, 16, 20),
    children: [
      const Heading('Our shops'),
      for (final b in branches.cast<Map>())
        Panel(
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const Icon(Icons.storefront_outlined, color: leaf),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      '${b['name']}',
                      style: Theme.of(context).textTheme.titleMedium,
                    ),
                    const SizedBox(height: 3),
                    Text(
                      '${b['address']}\nOpen ${b['hours']} · Delivers within ${amount(number(b['radius_km']))} km',
                      style: const TextStyle(
                        fontSize: 13,
                        height: 1.5,
                        color: softInk,
                      ),
                    ),
                    const SizedBox(height: 8),
                    b['accepting_orders'] == true
                        ? const StatusTag('Taking online orders', Tone.good)
                        : const StatusTag('Online orders paused', Tone.wait),
                  ],
                ),
              ),
            ],
          ),
        ),
    ],
  ),
);
