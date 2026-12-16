import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../config.dart';
import '../theme.dart';

// ── Images ──────────────────────────────────────────────────────────────────

/// Network photo with a warm placeholder, fade-in and graceful failure.
/// Uses the HTML-image fallback on web when a cross-origin fetch is blocked.
class AppImage extends StatelessWidget {
  const AppImage({
    super.key,
    required this.url,
    this.fit = BoxFit.cover,
    this.width,
    this.height,
    this.radius,
    this.placeholderIcon = Icons.home_work_outlined,
  });

  final String? url;
  final BoxFit fit;
  final double? width;
  final double? height;
  final BorderRadius? radius;
  final IconData placeholderIcon;

  @override
  Widget build(BuildContext context) {
    final src = AppConfig.media(url);
    Widget child;
    if (src.isEmpty) {
      child = _placeholder();
    } else {
      child = Image.network(
        src,
        fit: fit,
        width: width,
        height: height,
        webHtmlElementStrategy: WebHtmlElementStrategy.fallback,
        frameBuilder: (context, image, frame, wasSync) {
          if (wasSync) return image;
          return AnimatedOpacity(
            opacity: frame == null ? 0 : 1,
            duration: const Duration(milliseconds: 240),
            curve: Curves.easeOut,
            child: image,
          );
        },
        loadingBuilder: (context, image, progress) => progress == null ? image : _placeholder(),
        errorBuilder: (context, error, stack) => _placeholder(broken: true),
      );
    }
    if (radius != null) {
      child = ClipRRect(borderRadius: radius!, child: child);
    }
    return child;
  }

  Widget _placeholder({bool broken = false}) => Container(
        width: width,
        height: height,
        color: Brand.mist2,
        alignment: Alignment.center,
        child: Icon(broken ? Icons.image_not_supported_outlined : placeholderIcon, color: Brand.muted.withValues(alpha: 0.55), size: 26),
      );
}

// ── Skeleton loading ────────────────────────────────────────────────────────

class SkeletonBox extends StatefulWidget {
  const SkeletonBox({super.key, this.width, this.height = 16, this.radius = 8});
  final double? width;
  final double height;
  final double radius;

  @override
  State<SkeletonBox> createState() => _SkeletonBoxState();
}

class _SkeletonBoxState extends State<SkeletonBox> with SingleTickerProviderStateMixin {
  late final AnimationController _c = AnimationController(vsync: this, duration: const Duration(milliseconds: 1100))..repeat(reverse: true);

  @override
  void dispose() {
    _c.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return AnimatedBuilder(
      animation: _c,
      builder: (context, _) => Container(
        width: widget.width,
        height: widget.height,
        decoration: BoxDecoration(
          color: Color.lerp(Brand.mist2, Brand.line, _c.value * 0.9),
          borderRadius: BorderRadius.circular(widget.radius),
        ),
      ),
    );
  }
}

/// Card-shaped loading skeleton used on feed, browse and saved.
class ListingCardSkeleton extends StatelessWidget {
  const ListingCardSkeleton({super.key, this.compact = false});
  final bool compact;

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        AspectRatio(aspectRatio: compact ? 16 / 10 : 4 / 3, child: const SkeletonBox(radius: Brand.rCard)),
        const SizedBox(height: 12),
        const SkeletonBox(width: 110, height: 22, radius: 6),
        const SizedBox(height: 8),
        const SkeletonBox(width: 220, height: 16, radius: 6),
        const SizedBox(height: 8),
        const SkeletonBox(width: 160, height: 13, radius: 6),
      ],
    );
  }
}

// ── Buttons ─────────────────────────────────────────────────────────────────

enum AppButtonVariant { primary, accent, secondary, ghost, danger }

class AppButton extends StatelessWidget {
  const AppButton({
    super.key,
    required this.label,
    this.onPressed,
    this.icon,
    this.variant = AppButtonVariant.primary,
    this.loading = false,
    this.expand = true,
    this.height = 52,
    this.small = false,
  });

  final String label;
  final VoidCallback? onPressed;
  final IconData? icon;
  final AppButtonVariant variant;
  final bool loading;
  final bool expand;
  final double height;
  final bool small;

  @override
  Widget build(BuildContext context) {
    final (bg, fg, border) = switch (variant) {
      AppButtonVariant.primary => (Brand.ink, Brand.paper, Brand.ink),
      AppButtonVariant.accent => (Brand.pink, Brand.paper, Brand.pink),
      AppButtonVariant.secondary => (Brand.paper, Brand.ink, Brand.ink),
      AppButtonVariant.ghost => (Colors.transparent, Brand.ink, Colors.transparent),
      AppButtonVariant.danger => (Brand.paper, Brand.red, Brand.red),
    };
    final disabled = onPressed == null || loading;
    final effectiveBg = disabled && variant != AppButtonVariant.ghost && variant != AppButtonVariant.secondary
        ? Brand.mist2
        : bg;
    final effectiveFg = disabled ? Brand.muted : fg;

    final content = Row(
      mainAxisSize: MainAxisSize.min,
      mainAxisAlignment: MainAxisAlignment.center,
      children: [
        if (loading)
          SizedBox(
            width: 18,
            height: 18,
            child: CircularProgressIndicator(strokeWidth: 2, color: effectiveFg),
          )
        else if (icon != null)
          Icon(icon, size: small ? 18 : 19, color: effectiveFg),
        if (loading || icon != null) const SizedBox(width: 9),
        Text(
          label,
          style: inter(small ? 14 : 15, weight: FontWeight.w700, color: effectiveFg, em: -0.005),
        ),
      ],
    );

    return AnimatedContainer(
      duration: const Duration(milliseconds: 200),
      height: height,
      width: expand ? double.infinity : null,
      decoration: BoxDecoration(
        color: effectiveBg,
        borderRadius: BorderRadius.circular(Brand.rPill),
        border: Border.all(color: disabled ? Brand.line : border),
      ),
      child: Material(
        color: Colors.transparent,
        child: InkWell(
          onTap: disabled ? null : onPressed,
          borderRadius: BorderRadius.circular(Brand.rPill),
          highlightColor: effectiveFg.withValues(alpha: 0.06),
          splashColor: effectiveFg.withValues(alpha: 0.08),
          child: Padding(
            padding: EdgeInsets.symmetric(horizontal: expand ? 18 : (small ? 16 : 22)),
            child: Center(child: content),
          ),
        ),
      ),
    );
  }
}

/// White circular icon button used on top of photography.
class CircleIconButton extends StatelessWidget {
  const CircleIconButton({
    super.key,
    required this.icon,
    this.onPressed,
    this.size = 40,
    this.background = Brand.paper,
    this.color = Brand.ink,
    this.tooltip,
    this.active = false,
  });

  final IconData icon;
  final VoidCallback? onPressed;
  final double size;
  final Color background;
  final Color color;
  final String? tooltip;
  final bool active;

  @override
  Widget build(BuildContext context) {
    final button = Container(
      width: size,
      height: size,
      decoration: BoxDecoration(
        color: active ? Brand.pink : background,
        shape: BoxShape.circle,
        boxShadow: Brand.shadowSm,
      ),
      child: Material(
        color: Colors.transparent,
        shape: const CircleBorder(),
        child: InkWell(
          onTap: onPressed,
          customBorder: const CircleBorder(),
          child: Icon(icon, size: size * 0.46, color: active ? Brand.paper : color),
        ),
      ),
    );
    return tooltip == null ? button : Tooltip(message: tooltip!, child: button);
  }
}

// ── Badges & chips ──────────────────────────────────────────────────────────

enum BadgeTone { neutral, pink, green, amber, red, dark }

class BadgePill extends StatelessWidget {
  const BadgePill(this.label, {super.key, this.tone = BadgeTone.neutral, this.icon});

  final String label;
  final BadgeTone tone;
  final IconData? icon;

  @override
  Widget build(BuildContext context) {
    final (bg, fg) = switch (tone) {
      BadgeTone.pink => (Brand.pinkSoft, Brand.pinkDeep),
      BadgeTone.green => (Brand.greenSoft, Brand.green),
      BadgeTone.amber => (Brand.amberSoft, Brand.amber),
      BadgeTone.red => (Brand.redSoft, Brand.red),
      BadgeTone.dark => (Brand.ink, Brand.paper),
      BadgeTone.neutral => (Brand.mist2, Brand.inkSoft),
    };
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 5),
      decoration: BoxDecoration(color: bg, borderRadius: BorderRadius.circular(Brand.rPill)),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          if (icon != null) ...[
            Icon(icon, size: 11.5, color: fg),
            const SizedBox(width: 4),
          ],
          Text(
            label,
            style: inter(10.5, weight: FontWeight.w700, color: fg, em: 0.01),
          ),
        ],
      ),
    );
  }
}

class AppChip extends StatelessWidget {
  const AppChip({super.key, required this.label, this.selected = false, this.onTap, this.icon});
  final String label;
  final bool selected;
  final VoidCallback? onTap;
  final IconData? icon;

  @override
  Widget build(BuildContext context) {
    return AnimatedContainer(
      duration: const Duration(milliseconds: 200),
      decoration: BoxDecoration(
        color: selected ? Brand.ink : Brand.paper,
        borderRadius: BorderRadius.circular(Brand.rPill),
        border: Border.all(color: selected ? Brand.ink : Brand.line),
      ),
      child: Material(
        color: Colors.transparent,
        borderRadius: BorderRadius.circular(Brand.rPill),
        child: InkWell(
          onTap: onTap,
          borderRadius: BorderRadius.circular(Brand.rPill),
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 9),
            child: Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                if (icon != null) ...[
                  Icon(icon, size: 14, color: selected ? Brand.paper : Brand.inkSoft),
                  const SizedBox(width: 6),
                ],
                Text(
                  label,
                  style: inter(13, weight: FontWeight.w600, color: selected ? Brand.paper : Brand.ink),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

// ── Layout helpers ──────────────────────────────────────────────────────────

class SectionHeader extends StatelessWidget {
  const SectionHeader({super.key, required this.title, this.subtitle, this.eyebrow, this.actionLabel, this.onAction, this.padding = const EdgeInsets.fromLTRB(20, 0, 20, 12)});

  final String title;
  final String? subtitle;
  final String? eyebrow;
  final String? actionLabel;
  final VoidCallback? onAction;
  final EdgeInsets padding;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: padding,
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.end,
        children: [
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                if (eyebrow != null) ...[
                  Text(eyebrow!.toUpperCase(), style: Brand.eyebrow),
                  const SizedBox(height: 6),
                ],
                Text(title, style: T.h2),
                if (subtitle != null) ...[
                  const SizedBox(height: 4),
                  Text(subtitle!, style: inter(13.5, color: Brand.muted, height: 1.4)),
                ],
              ],
            ),
          ),
          if (actionLabel != null)
            TextButton(
              onPressed: onAction,
              style: TextButton.styleFrom(
                foregroundColor: Brand.ink,
                padding: const EdgeInsets.symmetric(horizontal: 4),
                minimumSize: Size.zero,
                tapTargetSize: MaterialTapTargetSize.shrinkWrap,
              ),
              child: Row(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Text(actionLabel!, style: inter(13.5, weight: FontWeight.w600)),
                  const SizedBox(width: 2),
                  const Icon(Icons.arrow_forward_rounded, size: 15),
                ],
              ),
            ),
        ],
      ),
    );
  }
}

/// Page header for pushed screens: back button, title, optional actions.
class ScreenHeader extends StatelessWidget {
  const ScreenHeader({super.key, required this.title, this.subtitle, this.actions, this.onBack, this.transparent = false, this.bottom});

  final String title;
  final String? subtitle;
  final List<Widget>? actions;
  final VoidCallback? onBack;
  final bool transparent;
  final Widget? bottom;

  @override
  Widget build(BuildContext context) {
    return Container(
      color: transparent ? Colors.transparent : Brand.mist,
      padding: EdgeInsets.fromLTRB(8, 4, 12, bottom == null ? 8 : 0),
      child: Column(
        children: [
          Row(
            children: [
              IconButton(
                onPressed: onBack ?? () => Navigator.of(context).maybePop(),
                icon: const Icon(Icons.arrow_back_rounded),
                tooltip: 'Back',
              ),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(title, style: T.h3.copyWith(fontSize: 20), maxLines: 1, overflow: TextOverflow.ellipsis),
                    if (subtitle != null)
                      Text(subtitle!, style: inter(12.5, color: Brand.muted), maxLines: 1, overflow: TextOverflow.ellipsis),
                  ],
                ),
              ),
              ...?actions,
            ],
          ),
          if (bottom != null) bottom!,
        ],
      ),
    );
  }
}

// ── States ──────────────────────────────────────────────────────────────────

class EmptyState extends StatelessWidget {
  const EmptyState({super.key, required this.icon, required this.title, required this.body, this.actionLabel, this.onAction, this.compact = false});

  final IconData icon;
  final String title;
  final String body;
  final String? actionLabel;
  final VoidCallback? onAction;
  final bool compact;

  @override
  Widget build(BuildContext context) {
    return Center(
      child: Padding(
        padding: EdgeInsets.symmetric(horizontal: 32, vertical: compact ? 26 : 48),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Container(
              width: 64,
              height: 64,
              decoration: const BoxDecoration(color: Brand.paper, shape: BoxShape.circle, boxShadow: Brand.shadowSm),
              child: Icon(icon, size: 27, color: Brand.inkSoft),
            ),
            const SizedBox(height: 18),
            Text(title, style: T.h3, textAlign: TextAlign.center),
            const SizedBox(height: 7),
            Text(body, style: inter(14, height: 1.5, color: Brand.muted), textAlign: TextAlign.center),
            if (actionLabel != null) ...[
              const SizedBox(height: 20),
              AppButton(label: actionLabel!, onPressed: onAction, expand: false, height: 46, small: true),
            ],
          ],
        ),
      ),
    );
  }
}

class ErrorState extends StatelessWidget {
  const ErrorState({super.key, required this.message, this.onRetry, this.title = 'Something went wrong', this.compact = false});

  final String message;
  final VoidCallback? onRetry;
  final String title;
  final bool compact;

  @override
  Widget build(BuildContext context) {
    return EmptyState(
      icon: Icons.wifi_off_rounded,
      title: title,
      body: message,
      compact: compact,
      actionLabel: onRetry != null ? 'Try again' : null,
      onAction: onRetry,
    );
  }
}

// ── Sheets ──────────────────────────────────────────────────────────────────

void showAppSheet(BuildContext context, Widget child, {bool isScrollControlled = true, Color background = Brand.paper}) {
  showModalBottomSheet<void>(
    context: context,
    isScrollControlled: isScrollControlled,
    backgroundColor: background,
    barrierColor: Brand.ink.withValues(alpha: 0.38),
    shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(Brand.rSheet))),
    builder: (context) => SafeArea(top: false, child: child),
  );
}

class SheetHandle extends StatelessWidget {
  const SheetHandle({super.key, this.padding = const EdgeInsets.only(top: 10, bottom: 6)});
  final EdgeInsets padding;

  @override
  Widget build(BuildContext context) => Padding(
        padding: padding,
        child: Center(
          child: Container(width: 40, height: 4, decoration: BoxDecoration(color: Brand.line, borderRadius: BorderRadius.circular(999))),
        ),
      );
}

// ── Misc ────────────────────────────────────────────────────────────────────

/// Staggered fade/raise used for feed cards. Keeps motion under 200ms.
class FadeUp extends StatefulWidget {
  const FadeUp({super.key, required this.child, this.delay = Duration.zero});
  final Widget child;
  final Duration delay;

  @override
  State<FadeUp> createState() => _FadeUpState();
}

class _FadeUpState extends State<FadeUp> with SingleTickerProviderStateMixin {
  late final AnimationController _c = AnimationController(vsync: this, duration: const Duration(milliseconds: 260));

  @override
  void initState() {
    super.initState();
    Future<void>.delayed(widget.delay, () {
      if (mounted) _c.forward();
    });
  }

  @override
  void dispose() {
    _c.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final anim = CurvedAnimation(parent: _c, curve: Curves.easeOutCubic);
    return FadeTransition(
      opacity: anim,
      child: SlideTransition(
        position: Tween(begin: const Offset(0, 0.028), end: Offset.zero).animate(anim),
        child: widget.child,
      ),
    );
  }
}

void showToast(BuildContext context, String message) {
  ScaffoldMessenger.of(context)
    ..hideCurrentSnackBar()
    ..showSnackBar(
      SnackBar(
        content: Text(message),
        duration: const Duration(seconds: 3),
        margin: const EdgeInsets.fromLTRB(16, 0, 16, 16),
      ),
    );
}

Future<void> copyToClipboard(String text) async {
  await Clipboard.setData(ClipboardData(text: text));
}

/// Warm section container on white, used for owner cards etc.
class PaperCard extends StatelessWidget {
  const PaperCard({super.key, required this.child, this.padding = const EdgeInsets.all(18), this.radius = Brand.rCard, this.border = false, this.onTap});
  final Widget child;
  final EdgeInsets padding;
  final double radius;
  final bool border;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final content = Container(
      padding: padding,
      decoration: BoxDecoration(
        color: Brand.paper,
        borderRadius: BorderRadius.circular(radius),
        border: border ? Border.all(color: Brand.line) : null,
        boxShadow: border ? null : Brand.shadowSm,
      ),
      child: child,
    );
    if (onTap == null) return content;
    return Material(
      color: Colors.transparent,
      borderRadius: BorderRadius.circular(radius),
      child: InkWell(onTap: onTap, borderRadius: BorderRadius.circular(radius), child: content),
    );
  }
}
