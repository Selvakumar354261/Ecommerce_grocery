import 'package:flutter/material.dart';

import 'screens/store.dart';
import 'widgets/shop_launch.dart';
import 'widgets/theme.dart';

void main() => runApp(const CustomerApp());

class CustomerApp extends StatelessWidget {
  const CustomerApp({super.key});
  @override
  Widget build(BuildContext context) => MaterialApp(
    debugShowCheckedModeBanner: false,
    title: 'CHINNU',
    theme: customerTheme(),
    home: ShopLaunch(buildShop: (mark) => Store(mark: mark)),
  );
}
