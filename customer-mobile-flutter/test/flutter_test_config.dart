import 'dart:async';

import 'package:chinnu_customer/widgets/motion.dart';

/// Tests wait until everything on the screen is still.
Future<void> testExecutable(FutureOr<void> Function() testMain) async {
  endlessMotion = false;
  await testMain();
}
