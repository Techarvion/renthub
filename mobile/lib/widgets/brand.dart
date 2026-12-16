import 'package:flutter/material.dart';

import '../theme.dart';

/// The official Rent Hub lockup — "Landlords & Tenants Direct" over a glowing
/// hot-pink "Rent Hub" — supplied by the client and bundled as transparent
/// PNGs (dark and white variants), cropped to the artwork.
class BrandLockup extends StatelessWidget {
  const BrandLockup({super.key, this.height = 40, this.light = false, this.alignment = Alignment.centerLeft});

  final double height;

  /// White "Landlords & Tenants Direct" for photography / dark surfaces.
  final bool light;
  final Alignment alignment;

  @override
  Widget build(BuildContext context) {
    final ratio = 1427 / 1102;
    return SizedBox(
      height: height,
      width: height * ratio,
      child: Image.asset(
        'assets/brand/rent-hub-cover-web.jpg',
        fit: BoxFit.contain,
        alignment: alignment,
        filterQuality: FilterQuality.high,
        semanticLabel: 'Rent Hub, Landlords & Tenants Direct',
      ),
    );
  }
}

/// The house badge is the launcher / app-icon mark and is no longer used in
/// the in-app lockups. Kept available for icon surfaces.
class BrandMark extends StatelessWidget {
  const BrandMark({super.key, this.size = 40});

  final double size;

  @override
  Widget build(BuildContext context) {
    return Image.asset(
      'assets/brand/mark.png',
      width: size,
      height: size,
      fit: BoxFit.contain,
      filterQuality: FilterQuality.high,
    );
  }
}

/// RENT HUB wordmark (Poppins 900, tight) used only where the full lockup would
/// be too tall (e.g. dense footers).
class Wordmark extends StatelessWidget {
  const Wordmark({super.key, this.size = 22, this.color = Brand.ink, this.tracking = -0.03});

  final double size;
  final Color color;
  final double tracking;

  @override
  Widget build(BuildContext context) {
    return Text(
      'Rent Hub',
      style: TextStyle(
        fontFamily: 'Poppins',
        fontSize: size,
        fontWeight: FontWeight.w900,
        letterSpacing: size * tracking,
        height: 1,
        color: color,
      ),
    );
  }
}

class Eyebrow extends StatelessWidget {
  const Eyebrow(this.text, {super.key, this.color = Brand.muted});
  final String text;
  final Color color;

  @override
  Widget build(BuildContext context) => Text(
        text.toUpperCase(),
        style: Brand.eyebrow.copyWith(color: color),
      );
}

/// Facebook glyph used for synced-from-the-group affordances.
class FbGlyph extends StatelessWidget {
  const FbGlyph({super.key, this.size = 16, this.color = const Color(0xFF1877F2)});
  final double size;
  final Color color;

  @override
  Widget build(BuildContext context) => Icon(Icons.facebook, size: size, color: color);
}

class VerifiedTick extends StatelessWidget {
  const VerifiedTick({super.key, this.size = 14, this.color = Brand.green});
  final double size;
  final Color color;

  @override
  Widget build(BuildContext context) => Icon(Icons.verified_rounded, size: size, color: color);
}

/// Circular initials avatar used for owners, agents and conversations.
class Avatar extends StatelessWidget {
  const Avatar({super.key, required this.initials, this.size = 40, this.background = Brand.mist2, this.foreground = Brand.ink});

  final String initials;
  final double size;
  final Color background;
  final Color foreground;

  @override
  Widget build(BuildContext context) {
    return Container(
      width: size,
      height: size,
      alignment: Alignment.center,
      decoration: BoxDecoration(color: background, shape: BoxShape.circle),
      child: Text(
        initials,
        style: archivo(size * 0.36, weight: FontWeight.w800, em: -0.01, color: foreground),
      ),
    );
  }
}

/// App-wide loading mark — the client lockup with a thin pink progress line.
class BrandLoader extends StatelessWidget {
  const BrandLoader({super.key, this.label});
  final String? label;

  @override
  Widget build(BuildContext context) {
    return Column(
      mainAxisSize: MainAxisSize.min,
      children: [
        const BrandLockup(height: 54),
        const SizedBox(height: 22),
        SizedBox(
          width: 76,
          child: ClipRRect(
            borderRadius: BorderRadius.circular(999),
            child: const LinearProgressIndicator(
              minHeight: 2.5,
              backgroundColor: Brand.mist2,
              color: Brand.pink,
            ),
          ),
        ),
        if (label != null) ...[
          const SizedBox(height: 14),
          Text(label!, style: T.meta),
        ],
      ],
    );
  }
}
