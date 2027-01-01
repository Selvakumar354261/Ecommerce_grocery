/// The path of an order in the customer's words. No screens here, so it is easy to test.
library;

typedef OrderStep = ({String status, String name, String hint});

const _steps = <OrderStep>[
  (
    status: 'placed',
    name: 'Placed',
    hint: 'The shop will accept your order soon.',
  ),
  (
    status: 'confirmed',
    name: 'Accepted',
    hint: 'The shop has accepted your order.',
  ),
  (status: 'preparing', name: 'Packing', hint: 'Your items are being packed.'),
  (
    status: 'ready',
    name: 'Packed',
    hint: 'Packed and waiting for the delivery person.',
  ),
  (
    status: 'dispatched',
    name: 'On the way',
    hint: 'Your order is on its way to you.',
  ),
  (status: 'completed', name: 'Delivered', hint: 'Your order was delivered.'),
];

bool isPickup(Map order) => order['method'] == 'pickup';
String statusOf(Map order) => '${order['display_status'] ?? order['status']}';
bool isStopped(Map order) =>
    const ['cancelled', 'rejected'].contains(statusOf(order));
bool isFinished(Map order) =>
    isStopped(order) || statusOf(order) == 'completed';

/// A shop pickup is never "on the way".
List<OrderStep> stepsFor(Map order) => !isPickup(order)
    ? _steps
    : [
        for (final s in _steps)
          if (s.status == 'ready')
            (
              status: 'ready',
              name: 'Ready',
              hint: 'Ready at the shop. Show your pickup code.',
            )
          else if (s.status == 'completed')
            (
              status: 'completed',
              name: 'Collected',
              hint: 'You collected this order.',
            )
          else if (s.status != 'dispatched')
            s,
      ];

/// −1 when the order is outside the normal path, for example cancelled.
int stepIndex(Map order) =>
    stepsFor(order).indexWhere((s) => s.status == statusOf(order));

String statusName(Map order) => switch (statusOf(order)) {
  'approval_pending' => 'Waiting for approval',
  'cancelled' => 'Cancelled',
  'rejected' => 'Not accepted',
  final other =>
    stepIndex(order) < 0
        ? _words(other)
        : stepsFor(order)[stepIndex(order)].name,
};

String statusHint(Map order) => switch (statusOf(order)) {
  'approval_pending' => 'You are outside the usual delivery area. The shop will decide within 24 hours and set the delivery charge.',
  'cancelled' => 'This order was cancelled.',
  'rejected' => 'The shop could not take this order.',
  _ => stepIndex(order) < 0 ? '' : stepsFor(order)[stepIndex(order)].hint,
};

String eventName(Map event) => switch ('${event['status']}') {
  'approval_pending' => 'Order placed, waiting for approval',
  'placed' => 'Order placed',
  'confirmed' => 'Accepted by the shop',
  'vehicle_changed' => 'Vehicle changed',
  'preparing' => 'Packing started',
  'ready' => 'Packed and ready',
  'delivery_assigned' => 'Delivery person chosen',
  'dispatched' => 'On the way',
  'delivery_failed' => 'Could not be delivered',
  'delivery_retry' => 'Back at the shop, trying again',
  'payment_received' => 'Payment received',
  'completed' => 'Handed over',
  'cancelled' => 'Cancelled',
  'rejected' => 'Not accepted',
  final other => _words(other),
};

/// The note under a step. Notes written for shop staff are left out or said simply.
String eventNote(Map event) {
  final note = '${event['note'] ?? ''}';
  if (const ['placed', 'approval_pending'].contains(event['status'])) return '';
  return note == 'Customer cancellation' ? 'You cancelled this order.' : note;
}

String _words(String status) {
  final text = status.replaceAll('_', ' ');
  return text.isEmpty ? text : text[0].toUpperCase() + text.substring(1);
}

/// 2027-01-01T17:10:00Z → 1 Jan, 10:40 pm in India
String shortDate(Object? value, [DateTime? today]) {
  final at = DateTime.tryParse('${value ?? ''}')?.toLocal();
  if (at == null) return '';
  const months = [
    'Jan',
    'Feb',
    'Mar',
    'Apr',
    'May',
    'Jun',
    'Jul',
    'Aug',
    'Sep',
    'Oct',
    'Nov',
    'Dec',
  ];
  final year = at.year == (today ?? DateTime.now()).year ? '' : ' ${at.year}';
  final hour = at.hour % 12 == 0 ? 12 : at.hour % 12;
  return '${at.day} ${months[at.month - 1]}$year, $hour:${'${at.minute}'.padLeft(2, '0')} ${at.hour < 12 ? 'am' : 'pm'}';
}
