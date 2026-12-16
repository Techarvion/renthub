import 'package:flutter/cupertino.dart';
import 'package:flutter/material.dart';

/// Rent Hub — "Editorial Light" design system.
///
/// Source of truth: docs/v3/DESIGN_SYSTEM_V3.md
/// Light, warm paper-and-mist surfaces, ink type, one hot-pink accent.
/// No navy, no gradients-as-decoration, no glass, no glow.
class Brand {
  const Brand._();

  // Colour tokens -----------------------------------------------------------
  static const Color ink = Color(0xFF0B0B0C);
  static const Color inkSoft = Color(0xFF43434A);
  static const Color muted = Color(0xFF71717A);
  static const Color line = Color(0xFFE9E7E2);
  static const Color paper = Color(0xFFFFFFFF);
  static const Color mist = Color(0xFFF6F5F2);
  static const Color mist2 = Color(0xFFEFEDE8);
  static const Color pink = Color(0xFFD6157F);
  static const Color pinkDeep = Color(0xFFA80E5C);
  static const Color pinkSoft = Color(0xFFFFE4F3);
  static const Color green = Color(0xFF0B9E6F);
  static const Color greenSoft = Color(0xFFE6F6F0);
  static const Color amber = Color(0xFFB7791F);
  static const Color amberSoft = Color(0xFFFBF3E6);
  static const Color red = Color(0xFFDE3B40);
  static const Color redSoft = Color(0xFFFDECEC);
  static const Color black = ink;

  // Shape -------------------------------------------------------------------
  static const double rInput = 10;
  static const double rCard = 16;
  static const double rSheet = 20;
  static const double rHero = 24;
  static const double rPill = 999;

  // Elevation ---------------------------------------------------------------
  static const List<BoxShadow> shadowSm = [
    BoxShadow(color: Color(0x0F0B0B0C), blurRadius: 2, offset: Offset(0, 1)),
  ];
  static const List<BoxShadow> shadowMd = [
    BoxShadow(color: Color(0x140B0B0C), blurRadius: 30, offset: Offset(0, 10)),
  ];
  static const List<BoxShadow> shadowLg = [
    BoxShadow(color: Color(0x1F0B0B0C), blurRadius: 60, offset: Offset(0, 24)),
  ];

  /// Uppercase eyebrow used once per screen at most.
  static const TextStyle eyebrow = TextStyle(
    fontFamily: 'Inter',
    fontSize: 10.5,
    fontWeight: FontWeight.w700,
    letterSpacing: 1.7,
    height: 1.2,
    color: Brand.muted,
  );
}

/// Typography helpers. Tracking is expressed in em, like the design spec.
TextStyle archivo(
  double size, {
  FontWeight weight = FontWeight.w800,
  double em = -0.02,
  double? height,
  Color color = Brand.ink,
}) =>
    TextStyle(
      fontFamily: 'Archivo',
      fontSize: size,
      fontWeight: weight,
      letterSpacing: size * em,
      height: height,
      color: color,
    );

TextStyle inter(
  double size, {
  FontWeight weight = FontWeight.w400,
  double? height,
  Color color = Brand.ink,
  double em = 0,
}) =>
    TextStyle(
      fontFamily: 'Inter',
      fontSize: size,
      fontWeight: weight,
      height: height,
      letterSpacing: size * em,
      color: color,
    );

/// Named text styles used across screens.
class T {
  const T._();
  static TextStyle get display => archivo(44, weight: FontWeight.w900, em: -0.035, height: 0.98);
  static TextStyle get h1 => archivo(34, weight: FontWeight.w800, em: -0.024, height: 1.06);
  static TextStyle get h2 => archivo(26, weight: FontWeight.w800, em: -0.022, height: 1.12);
  static TextStyle get h3 => archivo(19, weight: FontWeight.w800, em: -0.012, height: 1.25);
  static TextStyle get cardTitle => archivo(19, weight: FontWeight.w800, em: -0.012, height: 1.25);
  static TextStyle get price => archivo(28, weight: FontWeight.w900, em: -0.024, height: 1.05);
  static TextStyle get priceSmall => archivo(21, weight: FontWeight.w900, em: -0.02, height: 1.1);
  static TextStyle get bodyL => inter(17, height: 1.55);
  static TextStyle get body => inter(15, height: 1.55);
  static TextStyle get meta => inter(13, weight: FontWeight.w500, color: Brand.muted);
  static TextStyle get eyebrow => Brand.eyebrow;
}

/// Shared page transition: 200ms fade + small raise. Smooth, never bouncy.
Route<R> appRoute<R>(Widget page, {RouteSettings? settings}) => PageRouteBuilder<R>(
      settings: settings,
      transitionDuration: const Duration(milliseconds: 220),
      reverseTransitionDuration: const Duration(milliseconds: 200),
      pageBuilder: (_, __, ___) => page,
      transitionsBuilder: (_, animation, __, child) {
        final curved = CurvedAnimation(parent: animation, curve: Curves.easeOutCubic);
        return FadeTransition(
          opacity: curved,
          child: SlideTransition(
            position: Tween(begin: const Offset(0, 0.02), end: Offset.zero).animate(curved),
            child: child,
          ),
        );
      },
    );

ThemeData buildTheme() {
  const scheme = ColorScheme(
    brightness: Brightness.light,
    primary: Brand.ink,
    onPrimary: Brand.paper,
    primaryContainer: Brand.mist2,
    onPrimaryContainer: Brand.ink,
    secondary: Brand.pink,
    onSecondary: Brand.paper,
    secondaryContainer: Brand.pinkSoft,
    onSecondaryContainer: Brand.pinkDeep,
    tertiary: Brand.green,
    onTertiary: Brand.paper,
    error: Brand.red,
    onError: Brand.paper,
    errorContainer: Brand.redSoft,
    onErrorContainer: Brand.red,
    surface: Brand.paper,
    onSurface: Brand.ink,
    onSurfaceVariant: Brand.inkSoft,
    outline: Brand.line,
    outlineVariant: Brand.line,
    shadow: Color(0x1F0B0B0C),
    scrim: Color(0x660B0B0C),
    inverseSurface: Brand.ink,
    onInverseSurface: Brand.paper,
    inversePrimary: Brand.pink,
  );

  final base = ThemeData(
    useMaterial3: true,
    brightness: Brightness.light,
    colorScheme: scheme,
    scaffoldBackgroundColor: Brand.mist,
    fontFamily: 'Inter',
    splashFactory: InkSparkle.splashFactory,
    visualDensity: VisualDensity.standard,
  );

  final textTheme = base.textTheme
      .apply(bodyColor: Brand.ink, displayColor: Brand.ink, fontFamily: 'Inter')
      .copyWith(
        displayLarge: T.display,
        displayMedium: archivo(38, weight: FontWeight.w900, em: -0.03, height: 1.0),
        headlineLarge: T.h1,
        headlineMedium: T.h2,
        headlineSmall: T.h3,
        titleLarge: T.h3,
        titleMedium: inter(16, weight: FontWeight.w600),
        titleSmall: inter(14, weight: FontWeight.w600),
        bodyLarge: T.bodyL,
        bodyMedium: T.body,
        bodySmall: T.meta,
        labelLarge: inter(15, weight: FontWeight.w700),
        labelMedium: inter(13, weight: FontWeight.w600),
        labelSmall: Brand.eyebrow,
      );

  return base.copyWith(
    textTheme: textTheme,
    primaryTextTheme: textTheme,
    appBarTheme: const AppBarTheme(
      backgroundColor: Brand.mist,
      foregroundColor: Brand.ink,
      elevation: 0,
      scrolledUnderElevation: 0,
      surfaceTintColor: Colors.transparent,
      centerTitle: false,
      titleSpacing: 20,
      titleTextStyle: TextStyle(
        fontFamily: 'Archivo',
        color: Brand.ink,
        fontSize: 19,
        fontWeight: FontWeight.w800,
        letterSpacing: -0.25,
      ),
      iconTheme: IconThemeData(color: Brand.ink, size: 22),
      actionsIconTheme: IconThemeData(color: Brand.ink, size: 22),
    ),
    cardTheme: CardThemeData(
      color: Brand.paper,
      elevation: 0,
      margin: EdgeInsets.zero,
      surfaceTintColor: Colors.transparent,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(Brand.rCard)),
    ),
    dividerTheme: const DividerThemeData(color: Brand.line, thickness: 1, space: 1),
    filledButtonTheme: FilledButtonThemeData(
      style: FilledButton.styleFrom(
        backgroundColor: Brand.ink,
        foregroundColor: Brand.paper,
        disabledBackgroundColor: Brand.mist2,
        disabledForegroundColor: Brand.muted,
        minimumSize: const Size.fromHeight(52),
        elevation: 0,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(Brand.rPill)),
        textStyle: inter(15, weight: FontWeight.w700),
      ),
    ),
    elevatedButtonTheme: ElevatedButtonThemeData(
      style: ElevatedButton.styleFrom(
        backgroundColor: Brand.ink,
        foregroundColor: Brand.paper,
        elevation: 0,
        minimumSize: const Size.fromHeight(52),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(Brand.rPill)),
        textStyle: inter(15, weight: FontWeight.w700),
      ),
    ),
    outlinedButtonTheme: OutlinedButtonThemeData(
      style: OutlinedButton.styleFrom(
        foregroundColor: Brand.ink,
        side: const BorderSide(color: Brand.ink, width: 1),
        minimumSize: const Size.fromHeight(52),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(Brand.rPill)),
        textStyle: inter(15, weight: FontWeight.w700),
      ),
    ),
    textButtonTheme: TextButtonThemeData(
      style: TextButton.styleFrom(
        foregroundColor: Brand.ink,
        textStyle: inter(14, weight: FontWeight.w600),
      ),
    ),
    inputDecorationTheme: InputDecorationTheme(
      filled: true,
      fillColor: Brand.paper,
      isDense: false,
      contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 16),
      labelStyle: inter(14, weight: FontWeight.w500, color: Brand.muted),
      hintStyle: inter(15, color: Brand.muted),
      helperStyle: inter(12, color: Brand.muted),
      errorStyle: inter(12.5, weight: FontWeight.w500, color: Brand.red),
      floatingLabelStyle: inter(12.5, weight: FontWeight.w600, color: Brand.inkSoft),
      prefixIconColor: Brand.muted,
      suffixIconColor: Brand.muted,
      border: OutlineInputBorder(
        borderRadius: BorderRadius.circular(Brand.rInput),
        borderSide: const BorderSide(color: Brand.line),
      ),
      enabledBorder: OutlineInputBorder(
        borderRadius: BorderRadius.circular(Brand.rInput),
        borderSide: const BorderSide(color: Brand.line),
      ),
      focusedBorder: OutlineInputBorder(
        borderRadius: BorderRadius.circular(Brand.rInput),
        borderSide: const BorderSide(color: Brand.ink, width: 1.4),
      ),
      errorBorder: OutlineInputBorder(
        borderRadius: BorderRadius.circular(Brand.rInput),
        borderSide: const BorderSide(color: Brand.red),
      ),
      focusedErrorBorder: OutlineInputBorder(
        borderRadius: BorderRadius.circular(Brand.rInput),
        borderSide: const BorderSide(color: Brand.red, width: 1.4),
      ),
    ),
    chipTheme: ChipThemeData(
      backgroundColor: Brand.paper,
      selectedColor: Brand.ink,
      disabledColor: Brand.mist2,
      labelStyle: inter(13, weight: FontWeight.w600, color: Brand.ink),
      secondaryLabelStyle: inter(13, weight: FontWeight.w600, color: Brand.paper),
      side: const BorderSide(color: Brand.line),
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(Brand.rPill)),
      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
      checkmarkColor: Brand.paper,
    ),
    navigationBarTheme: NavigationBarThemeData(
      backgroundColor: Brand.paper,
      surfaceTintColor: Colors.transparent,
      elevation: 0,
      height: 66,
      indicatorColor: Brand.pinkSoft,
      indicatorShape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(Brand.rPill)),
      labelTextStyle: WidgetStateProperty.resolveWith(
        (states) => inter(
          10.5,
          weight: FontWeight.w600,
          color: states.contains(WidgetState.selected) ? Brand.ink : Brand.muted,
        ),
      ),
      iconTheme: WidgetStateProperty.resolveWith(
        (states) => IconThemeData(
          size: 22,
          color: states.contains(WidgetState.selected) ? Brand.ink : Brand.muted,
        ),
      ),
    ),
    snackBarTheme: SnackBarThemeData(
      behavior: SnackBarBehavior.floating,
      backgroundColor: Brand.ink,
      contentTextStyle: inter(14, weight: FontWeight.w500, color: Brand.paper),
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
      elevation: 0,
      insetPadding: const EdgeInsets.fromLTRB(16, 0, 16, 16),
    ),
    bottomSheetTheme: const BottomSheetThemeData(
      backgroundColor: Brand.paper,
      surfaceTintColor: Colors.transparent,
      modalBackgroundColor: Brand.paper,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(Brand.rSheet)),
      ),
      showDragHandle: false,
    ),
    dialogTheme: DialogThemeData(
      backgroundColor: Brand.paper,
      surfaceTintColor: Colors.transparent,
      elevation: 0,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(20)),
      titleTextStyle: T.h3,
      contentTextStyle: inter(15, height: 1.5, color: Brand.inkSoft),
    ),
    progressIndicatorTheme: const ProgressIndicatorThemeData(
      color: Brand.pink,
      linearTrackColor: Brand.mist2,
      circularTrackColor: Brand.mist2,
    ),
    switchTheme: SwitchThemeData(
      thumbColor: WidgetStateProperty.resolveWith(
        (s) => s.contains(WidgetState.selected) ? Brand.paper : Brand.paper,
      ),
      trackColor: WidgetStateProperty.resolveWith(
        (s) => s.contains(WidgetState.selected) ? Brand.pink : Brand.mist2,
      ),
      trackOutlineColor: WidgetStateProperty.resolveWith(
        (s) => s.contains(WidgetState.selected) ? Brand.pink : Brand.line,
      ),
    ),
    checkboxTheme: CheckboxThemeData(
      fillColor: WidgetStateProperty.resolveWith(
        (s) => s.contains(WidgetState.selected) ? Brand.ink : Colors.transparent,
      ),
      side: const BorderSide(color: Brand.line, width: 1.4),
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(5)),
    ),
    tabBarTheme: TabBarThemeData(
      labelColor: Brand.ink,
      unselectedLabelColor: Brand.muted,
      labelStyle: inter(14, weight: FontWeight.w700),
      unselectedLabelStyle: inter(14, weight: FontWeight.w500),
      indicatorColor: Brand.ink,
      indicatorSize: TabBarIndicatorSize.label,
      dividerColor: Brand.line,
    ),
    pageTransitionsTheme: const PageTransitionsTheme(
      builders: {
        TargetPlatform.android: CupertinoPageTransitionsBuilder(),
        TargetPlatform.iOS: CupertinoPageTransitionsBuilder(),
        TargetPlatform.linux: CupertinoPageTransitionsBuilder(),
        TargetPlatform.macOS: CupertinoPageTransitionsBuilder(),
        TargetPlatform.windows: CupertinoPageTransitionsBuilder(),
      },
    ),
  );
}

/// Thin 1px hairline used instead of Material elevation.
class Hairline extends StatelessWidget {
  const Hairline({super.key, this.indent = 0, this.endIndent = 0, this.color = Brand.line});
  final double indent;
  final double endIndent;
  final Color color;

  @override
  Widget build(BuildContext context) =>
      Container(height: 1, margin: EdgeInsets.only(left: indent, right: endIndent), color: color);
}
