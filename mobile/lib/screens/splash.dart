import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../state.dart';
import '../theme.dart';
import '../widgets/brand.dart';
import 'shell.dart';
import 'welcome.dart';

/// Splash: white, brand mark, wordmark, thin pink progress line.
class SplashScreen extends StatefulWidget {
  const SplashScreen({super.key, this.staticOnly = false});

  /// QA screenshot mode: render the splash without booting or navigating.
  final bool staticOnly;

  @override
  State<SplashScreen> createState() => _SplashScreenState();
}

class _SplashScreenState extends State<SplashScreen> with SingleTickerProviderStateMixin {
  late final AnimationController _c = AnimationController(vsync: this, duration: const Duration(milliseconds: 700))..forward();

  @override
  void initState() {
    super.initState();
    if (!widget.staticOnly) _boot();
  }

  Future<void> _boot() async {
    final state = context.read<AppState>();
    final signedInFuture = state.init();
    await Future<void>.delayed(const Duration(milliseconds: 1050));
    final signedIn = await signedInFuture;
    if (!mounted) return;
    Navigator.of(context).pushReplacement(
      appRoute(signedIn ? const RootShell() : const WelcomeScreen()),
    );
  }

  @override
  void dispose() {
    _c.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final fade = CurvedAnimation(parent: _c, curve: Curves.easeOutCubic);
    return Scaffold(
      backgroundColor: Brand.paper,
      body: SafeArea(
        child: Column(
          children: [
            const Spacer(flex: 4),
            FadeTransition(
              opacity: fade,
              child: ScaleTransition(
                scale: Tween(begin: 0.94, end: 1.0).animate(fade),
                child: Column(
                  children: [
                    const Center(child: BrandLockup(height: 74, alignment: Alignment.center)),
                    const SizedBox(height: 24),
                    Text('Landlords list. Tenants find.', style: inter(13.5, color: Brand.muted)),
                  ],
                ),
              ),
            ),
            const Spacer(flex: 4),
            SizedBox(
              width: 88,
              child: ClipRRect(
                borderRadius: BorderRadius.circular(999),
                child: const LinearProgressIndicator(minHeight: 2.5, backgroundColor: Brand.mist2, color: Brand.pink),
              ),
            ),
            const SizedBox(height: 22),
            Text('Sydney · Direct rentals', style: inter(11.5, color: Brand.muted)),
            const SizedBox(height: 18),
          ],
        ),
      ),
    );
  }
}
