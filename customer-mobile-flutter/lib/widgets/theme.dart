import 'package:flutter/material.dart';

import 'parts.dart';
import 'product_card.dart';

ThemeData customerTheme() {
  final theme = ThemeData(
    useMaterial3: true,
    colorScheme: ColorScheme.fromSeed(seedColor: leaf).copyWith(
      primary: leaf,
      onPrimary: Colors.white,
      primaryContainer: mint,
      onPrimaryContainer: forest,
      surface: Colors.white,
      onSurface: ink,
      onSurfaceVariant: softInk,
      outlineVariant: line,
      error: danger,
    ),
  );
  final shape = RoundedRectangleBorder(borderRadius: BorderRadius.circular(16));
  final field = OutlineInputBorder(
    borderRadius: BorderRadius.circular(16),
    borderSide: const BorderSide(color: line),
  );
  TextStyle text(double size, FontWeight weight, {double? height}) =>
      TextStyle(fontSize: size, fontWeight: weight, height: height, color: ink);
  return theme.copyWith(
    scaffoldBackgroundColor: paper,
    appBarTheme: AppBarTheme(
      backgroundColor: Colors.white,
      foregroundColor: ink,
      surfaceTintColor: Colors.transparent,
      titleTextStyle: text(20, FontWeight.w800),
      shape: const Border(bottom: BorderSide(color: line)),
    ),
    textTheme: theme.textTheme.copyWith(
      headlineMedium: text(27, FontWeight.w800, height: 1.1),
      titleLarge: text(22, FontWeight.w800),
      titleMedium: text(16, FontWeight.w700),
      titleSmall: text(14, FontWeight.w800),
      bodyMedium: text(14, FontWeight.w400, height: 1.45),
      bodySmall: text(
        12.5,
        FontWeight.w400,
        height: 1.45,
      ).copyWith(color: softInk),
    ),
    inputDecorationTheme: InputDecorationTheme(
      filled: true,
      fillColor: Colors.white,
      contentPadding: const EdgeInsets.symmetric(vertical: 15, horizontal: 16),
      border: field,
      enabledBorder: field,
      focusedBorder: field.copyWith(
        borderSide: const BorderSide(color: leaf, width: 1.5),
      ),
    ),
    filledButtonTheme: FilledButtonThemeData(
      style: FilledButton.styleFrom(
        minimumSize: const Size(0, 50),
        shape: shape,
        textStyle: const TextStyle(fontSize: 15, fontWeight: FontWeight.w700),
      ),
    ),
    outlinedButtonTheme: OutlinedButtonThemeData(
      style: OutlinedButton.styleFrom(
        minimumSize: const Size(0, 48),
        backgroundColor: Colors.white,
        side: const BorderSide(color: line),
        shape: shape,
      ),
    ),
    cardTheme: CardThemeData(
      color: Colors.white,
      elevation: 0,
      margin: const EdgeInsets.only(bottom: 12),
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(18),
        side: const BorderSide(color: line),
      ),
    ),
    navigationBarTheme: NavigationBarThemeData(
      backgroundColor: Colors.white,
      indicatorColor: mint,
      surfaceTintColor: Colors.transparent,
      height: 66,
      indicatorShape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(12),
      ),
      iconTheme: WidgetStateProperty.resolveWith(
        (states) => IconThemeData(
          color: states.contains(WidgetState.selected) ? leaf : softInk,
          size: 22,
        ),
      ),
      labelTextStyle: WidgetStateProperty.resolveWith((states) {
        final on = states.contains(WidgetState.selected);
        return TextStyle(
          color: on ? leaf : softInk,
          fontSize: 12,
          fontWeight: on ? FontWeight.w800 : FontWeight.w600,
        );
      }),
    ),
    snackBarTheme: SnackBarThemeData(
      behavior: SnackBarBehavior.floating,
      backgroundColor: forest,
      contentTextStyle: const TextStyle(
        color: Colors.white,
        fontWeight: FontWeight.w600,
      ),
      actionTextColor: const Color(0xffffd166),
      shape: shape,
    ),
  );
}
