import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:provider/provider.dart';

import '../api.dart';
import '../models.dart';
import '../state.dart';
import '../theme.dart';
import '../widgets/brand.dart';
import '../widgets/common.dart';
import 'auth.dart';
import 'listing_detail.dart';

/// One swipe decision, kept so it can be undone.
class SwipeDecision {
  const SwipeDecision({required this.listing, required this.saved, required this.wasSaved});
  final Listing listing;
  final bool saved;
  final bool wasSaved;
}

/// Pure deck model for Discover — unit-testable without widgets or network.
class SwipeDeck {
  SwipeDeck(List<Listing> listings) : total = listings.length, _queue = List<Listing>.of(listings);

  final int total;
  final List<Listing> _queue;
  final List<SwipeDecision> _history = [];

  List<Listing> get queue => List.unmodifiable(_queue);
  Listing? get current => _queue.isEmpty ? null : _queue.first;
  Listing? get next => _queue.length < 2 ? null : _queue[1];
  bool get isEmpty => _queue.isEmpty;
  bool get canUndo => _history.isNotEmpty;
  int get decided => total - _queue.length;

  /// 1-based position of the visible card, e.g. "7 of 19".
  String get progressLabel => isEmpty ? '$total of $total' : '${decided + 1} of $total';
  String get deckLabel => _queue.isEmpty ? 'Deck finished' : '${_queue.length} left';

  SwipeDecision decide({required bool saved, required bool wasSaved}) {
    final listing = _queue.removeAt(0);
    final decision = SwipeDecision(listing: listing, saved: saved, wasSaved: wasSaved);
    _history.add(decision);
    return decision;
  }

  SwipeDecision? undo() {
    if (_history.isEmpty) return null;
    final decision = _history.removeLast();
    _queue.insert(0, decision.listing);
    return decision;
  }
}

/// Tinder-style Discover deck backed by the real listings API.
/// Drag right to save, left to pass, tap (or drag up) to open the listing.
class DiscoverScreen extends StatefulWidget {
  const DiscoverScreen({super.key, this.qaShowSaved = false, this.onOpenBrowse});

  /// QA screenshot helper: rests the top card in a right-swipe state.
  final bool qaShowSaved;
  final VoidCallback? onOpenBrowse;

  @override
  State<DiscoverScreen> createState() => DiscoverScreenState();
}

class DiscoverScreenState extends State<DiscoverScreen> with SingleTickerProviderStateMixin {
  SwipeDeck? _deck;
  bool _loading = true;
  String? _error;
  Offset _drag = Offset.zero;
  bool _animating = false;
  bool _burst = false;
  Timer? _burstTimer;

  late final AnimationController _controller = AnimationController(vsync: this, duration: const Duration(milliseconds: 240));
  Animation<Offset>? _tween;

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void dispose() {
    _burstTimer?.cancel();
    _controller.dispose();
    super.dispose();
  }

  Future<void> refresh() => _load(silent: true);

  Future<void> _load({bool silent = false}) async {
    final state = context.read<AppState>();
    if (!state.isLoggedIn) {
      setState(() {
        _loading = false;
        _deck = SwipeDeck(const []);
      });
      return;
    }
    if (!silent) setState(() => _loading = true);
    try {
      final res = await state.api.listings({'limit': '24'});
      final deck = SwipeDeck(res.listings.where((l) => !state.isSkipped(l.id)).toList());
      if (!mounted) return;
      setState(() {
        _deck = deck;
        _loading = false;
        _error = null;
        _drag = Offset.zero;
      });
      if (widget.qaShowSaved && deck.current != null) {
        WidgetsBinding.instance.addPostFrameCallback((_) {
          if (!mounted) return;
          setState(() {
            _drag = Offset(MediaQuery.sizeOf(context).width * 0.22, 18);
            _burst = true;
          });
        });
      }
    } on ApiException catch (e) {
      if (!mounted) return;
      setState(() {
        _loading = false;
        _error = e.message;
      });
    }
  }

  void _animateTo(Offset target, {VoidCallback? onDone}) {
    if (_animating) return;
    _animating = true;
    _tween = Tween<Offset>(begin: _drag, end: target).animate(CurvedAnimation(parent: _controller, curve: Curves.easeOutCubic));
    _controller.reset();
    _controller.forward().whenComplete(() {
      if (!mounted) return;
      setState(() {
        _drag = target;
        _animating = false;
        _tween = null;
        _controller.reset();
      });
      onDone?.call();
    });
  }

  void _snapBack() {
    HapticFeedback.selectionClick();
    _animateTo(Offset.zero);
  }

  void _open(Listing listing) {
    Navigator.of(context).push(appRoute(ListingDetailScreen(listingId: listing.id, preview: listing)));
  }

  void _decide(Listing listing, {required bool saved}) {
    final state = context.read<AppState>();
    final wasSaved = state.isFavourite(listing.id);
    HapticFeedback.mediumImpact();
    if (saved && !wasSaved) {
      state.toggleFavourite(listing.id).catchError((Object error) {
        if (mounted && error is ApiException) showToast(context, error.message);
      });
      _showBurst();
    }
    if (!saved) state.skipListing(listing.id);
    setState(() {
      _deck?.decide(saved: saved, wasSaved: wasSaved);
      _drag = Offset.zero;
    });
  }

  void _fling({required bool saved}) {
    final deck = _deck;
    final listing = deck?.current;
    if (listing == null || _animating) return;
    final width = MediaQuery.sizeOf(context).width;
    final sign = saved ? 1 : -1;
    _animateTo(Offset(sign * width * 1.45, _drag.dy + 60), onDone: () => _decide(listing, saved: saved));
  }

  void _undo() {
    final deck = _deck;
    if (deck == null || !deck.canUndo) return;
    final decision = deck.undo();
    if (decision == null) return;
    final state = context.read<AppState>();
    if (decision.saved && !decision.wasSaved) {
      state.toggleFavourite(decision.listing.id).catchError((_) {});
    }
    if (!decision.saved) state.unskipListing(decision.listing.id);
    setState(() {
      _drag = Offset.zero;
    });
    HapticFeedback.selectionClick();
  }

  void _showBurst() {
    _burstTimer?.cancel();
    setState(() => _burst = true);
    _burstTimer = Timer(const Duration(milliseconds: 700), () {
      if (mounted) setState(() => _burst = false);
    });
  }

  @override
  Widget build(BuildContext context) {
    final state = context.watch<AppState>();
    if (!state.isLoggedIn) {
      return SafeArea(
        bottom: false,
        child: EmptyState(
          icon: Icons.favorite_rounded,
          title: 'Swipe into your next home',
          body: 'Sign in to save the places you love, one card at a time.',
          actionLabel: 'Log in',
          onAction: () => Navigator.of(context).push(appRoute(const AuthScreen(mode: AuthMode.login))),
        ),
      );
    }
    return SafeArea(
      bottom: false,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(20, 14, 20, 8),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const Eyebrow('One card at a time'),
                const SizedBox(height: 6),
                Row(
                  crossAxisAlignment: CrossAxisAlignment.end,
                  children: [
                    Text('Swipe', style: T.h1),
                    const Spacer(),
                    if (_deck != null && !_loading)
                      Column(
                        crossAxisAlignment: CrossAxisAlignment.end,
                        children: [
                          Text(_deck!.progressLabel, style: inter(13, weight: FontWeight.w700)),
                          Text(_deck!.deckLabel, style: inter(10.5, color: Brand.muted)),
                        ],
                      ),
                  ],
                ),
                const SizedBox(height: 4),
                Text('Right to save · left to pass · tap to open the home.', style: inter(12.5, color: Brand.muted)),
              ],
            ),
          ),
          Expanded(child: _body()),
          if (_deck != null && !_deck!.isEmpty && !_loading && _error == null) _actions(),
        ],
      ),
    );
  }

  Widget _body() {
    if (_loading) {
      return Padding(
        padding: const EdgeInsets.fromLTRB(20, 8, 20, 16),
        child: Column(
          children: const [
            Expanded(child: SkeletonBox(radius: Brand.rHero)),
            SizedBox(height: 14),
            SkeletonBox(height: 52, radius: 26),
          ],
        ),
      );
    }
    if (_error != null) return ErrorState(message: _error!, onRetry: _load);
    final deck = _deck!;
    if (deck.isEmpty) return _EndState(total: deck.total, onRefresh: _load, onBrowse: widget.onOpenBrowse);
    return LayoutBuilder(
      builder: (context, constraints) {
        final width = constraints.maxWidth - 40;
        final angle = (_drag.dx / width).clamp(-1.0, 1.0) * 0.14;
        final savedOpacity = (_drag.dx / (width * 0.3)).clamp(0.0, 1.0);
        final passOpacity = (-_drag.dx / (width * 0.3)).clamp(0.0, 1.0);
        return Padding(
          padding: const EdgeInsets.fromLTRB(20, 4, 20, 10),
          child: Stack(
            alignment: Alignment.center,
            children: [
              if (deck.next != null)
                Transform.translate(
                  offset: const Offset(0, 14),
                  child: Transform.scale(
                    scale: 0.955,
                    child: IgnorePointer(child: _DiscoverCard(listing: deck.next!)),
                  ),
                ),
              AnimatedBuilder(
                animation: _controller,
                builder: (context, _) {
                  final offset = _tween?.value ?? _drag;
                  return Transform.translate(
                    offset: offset,
                    child: Transform.rotate(
                      angle: angle,
                      child: GestureDetector(
                        onTap: () => _open(deck.current!),
                        onPanStart: (_) => HapticFeedback.selectionClick(),
                        onPanUpdate: (details) {
                          if (_animating) return;
                          setState(() => _drag += details.delta);
                        },
                        onPanEnd: (details) {
                          if (_animating) return;
                          final dx = _drag.dx;
                          final dy = _drag.dy;
                          final threshold = width * 0.3;
                          if (dx > threshold) {
                            _fling(saved: true);
                          } else if (dx < -threshold) {
                            _fling(saved: false);
                          } else if (dy < -110 && dy.abs() > dx.abs()) {
                            _animateTo(Offset.zero);
                            _open(deck.current!);
                          } else {
                            _snapBack();
                          }
                        },
                        child: Stack(
                          fit: StackFit.passthrough,
                          children: [
                            _DiscoverCard(listing: deck.current!),
                            if (savedOpacity > 0.02)
                              Positioned(
                                left: 18,
                                top: 26,
                                child: Opacity(
                                  opacity: savedOpacity,
                                  child: Transform.rotate(angle: -0.18, child: _Stamp(label: 'SAVED', color: Brand.green)),
                                ),
                              ),
                            if (passOpacity > 0.02)
                              Positioned(
                                right: 18,
                                top: 26,
                                child: Opacity(
                                  opacity: passOpacity,
                                  child: Transform.rotate(angle: 0.18, child: _Stamp(label: 'PASS', color: Brand.ink)),
                                ),
                              ),
                            Positioned.fill(
                              child: IgnorePointer(
                                child: Center(
                                  child: AnimatedScale(
                                    scale: _burst ? 1.0 : 0.4,
                                    duration: const Duration(milliseconds: 200),
                                    curve: Curves.easeOutBack,
                                    child: AnimatedOpacity(
                                      opacity: _burst ? 1 : 0,
                                      duration: const Duration(milliseconds: 180),
                                      child: Container(
                                        padding: const EdgeInsets.all(18),
                                        decoration: BoxDecoration(
                                          color: Brand.pink,
                                          shape: BoxShape.circle,
                                          boxShadow: [BoxShadow(color: Brand.pink.withValues(alpha: 0.35), blurRadius: 40, spreadRadius: 12)],
                                        ),
                                        child: const Icon(Icons.favorite_rounded, color: Brand.paper, size: 54),
                                      ),
                                    ),
                                  ),
                                ),
                              ),
                            ),
                          ],
                        ),
                      ),
                    ),
                  );
                },
              ),
            ],
          ),
        );
      },
    );
  }

  Widget _actions() {
    final deck = _deck!;
    final canUndo = deck.canUndo && !_animating;
    return Padding(
      padding: const EdgeInsets.fromLTRB(20, 2, 20, 16),
      child: Row(
        mainAxisAlignment: MainAxisAlignment.spaceEvenly,
        children: [
          _ActionButton(label: 'Pass', icon: Icons.close_rounded, color: Brand.ink, onTap: _animating ? null : () => _fling(saved: false)),
          _ActionButton(label: 'Undo', icon: Icons.replay_rounded, color: Brand.inkSoft, onTap: canUndo ? _undo : null),
          _ActionButton(label: 'Details', icon: Icons.info_outline_rounded, color: Brand.ink, onTap: () => _open(deck.current!)),
          _ActionButton(
            label: 'Save',
            icon: Icons.favorite_rounded,
            color: Brand.pink,
            filled: true,
            onTap: _animating
                ? null
                : () {
                    _showBurst();
                    _fling(saved: true);
                  },
          ),
        ],
      ),
    );
  }
}

class _ActionButton extends StatelessWidget {
  const _ActionButton({required this.label, required this.icon, required this.color, this.onTap, this.filled = false});
  final String label;
  final IconData icon;
  final Color color;
  final VoidCallback? onTap;
  final bool filled;

  @override
  Widget build(BuildContext context) {
    final enabled = onTap != null;
    final bg = filled ? (enabled ? Brand.pink : Brand.mist2) : Brand.paper;
    final fg = filled ? Brand.paper : (enabled ? color : Brand.muted.withValues(alpha: 0.4));
    return Column(
      mainAxisSize: MainAxisSize.min,
      children: [
        GestureDetector(
          onTap: onTap,
          child: AnimatedContainer(
            duration: const Duration(milliseconds: 200),
            width: filled ? 62 : 54,
            height: filled ? 62 : 54,
            decoration: BoxDecoration(
              color: bg,
              shape: BoxShape.circle,
              border: Border.all(color: filled ? Colors.transparent : Brand.line),
              boxShadow: Brand.shadowMd,
            ),
            child: Icon(icon, size: filled ? 28 : 24, color: fg),
          ),
        ),
        const SizedBox(height: 6),
        Text(label, style: inter(10.5, weight: FontWeight.w600, color: enabled ? Brand.inkSoft : Brand.muted)),
      ],
    );
  }
}

class _DiscoverCard extends StatelessWidget {
  const _DiscoverCard({required this.listing});
  final Listing listing;

  @override
  Widget build(BuildContext context) {
    return SizedBox.expand(
      child: ClipRRect(
        borderRadius: BorderRadius.circular(Brand.rHero),
        child: Stack(
          fit: StackFit.expand,
          children: [
            AppImage(url: listing.coverPhoto, fit: BoxFit.cover),
            DecoratedBox(
              decoration: BoxDecoration(
                gradient: LinearGradient(
                  begin: Alignment.center,
                  end: Alignment.bottomCenter,
                  colors: [Colors.transparent, Brand.ink.withValues(alpha: 0.82)],
                  stops: const [0.35, 1],
                ),
              ),
            ),
            Positioned(
              left: 14,
              top: 14,
              child: Row(
                children: [
                  if (listing.landlord?.verified == true) ...[
                    const BadgePill('Verified', tone: BadgeTone.green, icon: Icons.verified_rounded),
                    const SizedBox(width: 6),
                  ],
                  if (listing.landlord?.isAgent == true) ...[
                    const BadgePill('Agent', tone: BadgeTone.neutral),
                    const SizedBox(width: 6),
                  ],
                  if (listing.isSynced) const BadgePill('Synced', tone: BadgeTone.pink, icon: Icons.facebook),
                ],
              ),
            ),
            Positioned(
              right: 12,
              top: 12,
              child: Container(
                padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                decoration: BoxDecoration(color: Brand.ink.withValues(alpha: 0.6), borderRadius: BorderRadius.circular(Brand.rPill)),
                child: Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    const Icon(Icons.photo_library_outlined, size: 11, color: Brand.paper),
                    const SizedBox(width: 4),
                    Text('${listing.photoTotal}', style: inter(10.5, weight: FontWeight.w700, color: Brand.paper)),
                  ],
                ),
              ),
            ),
            Positioned(
              left: 18,
              right: 18,
              bottom: 20,
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    crossAxisAlignment: CrossAxisAlignment.baseline,
                    textBaseline: TextBaseline.alphabetic,
                    children: [
                      Text(listing.rentLabel, style: archivo(34, weight: FontWeight.w900, em: -0.03, height: 1, color: Brand.paper)),
                      if (!listing.rentOnAsk) Text('/wk', style: inter(13, weight: FontWeight.w500, color: Brand.paper.withValues(alpha: 0.8))),
                      const Spacer(),
                      Text(listing.typeLabel, style: inter(11.5, weight: FontWeight.w600, color: Brand.paper.withValues(alpha: 0.8))),
                    ],
                  ),
                  const SizedBox(height: 6),
                  Text(
                    listing.title,
                    style: archivo(21, weight: FontWeight.w800, em: -0.015, height: 1.2, color: Brand.paper),
                    maxLines: 2,
                    overflow: TextOverflow.ellipsis,
                  ),
                  const SizedBox(height: 6),
                  Row(
                    children: [
                      const Icon(Icons.place_outlined, size: 14, color: Brand.paper),
                      const SizedBox(width: 4),
                      Expanded(
                        child: Text(
                          '${listing.locationLabel} · ${listing.factsLine}',
                          style: inter(12.5, color: Brand.paper.withValues(alpha: 0.85)),
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                        ),
                      ),
                    ],
                  ),
                  if (listing.isSynced && listing.sourceAuthor?.isNotEmpty == true) ...[
                    const SizedBox(height: 6),
                    Row(
                      children: [
                        const FbGlyph(size: 13, color: Brand.paper),
                        const SizedBox(width: 5),
                        Text('Shared by ${listing.sourceAuthor}', style: inter(11, color: Brand.paper.withValues(alpha: 0.75))),
                      ],
                    ),
                  ],
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _Stamp extends StatelessWidget {
  const _Stamp({required this.label, required this.color});
  final String label;
  final Color color;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 7),
      decoration: BoxDecoration(
        color: Brand.paper.withValues(alpha: 0.92),
        borderRadius: BorderRadius.circular(10),
        border: Border.all(color: color, width: 2.5),
      ),
      child: Text(label, style: archivo(22, weight: FontWeight.w900, em: 0.02, color: color)),
    );
  }
}

class _EndState extends StatelessWidget {
  const _EndState({required this.total, required this.onRefresh, this.onBrowse});
  final int total;
  final VoidCallback onRefresh;
  final VoidCallback? onBrowse;

  @override
  Widget build(BuildContext context) {
    return Center(
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 32),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Container(
              width: 72,
              height: 72,
              decoration: const BoxDecoration(color: Brand.pinkSoft, shape: BoxShape.circle),
              child: const Icon(Icons.favorite_rounded, size: 30, color: Brand.pink),
            ),
            const SizedBox(height: 18),
            Text('You’ve seen everything nearby', style: T.h2, textAlign: TextAlign.center),
            const SizedBox(height: 8),
            Text(
              'That’s all $total homes in range right now. Check back later or browse every listing.',
              style: inter(14, height: 1.5, color: Brand.muted),
              textAlign: TextAlign.center,
            ),
            const SizedBox(height: 20),
            AppButton(label: 'Refresh deck', variant: AppButtonVariant.accent, expand: false, height: 46, small: true, onPressed: onRefresh),
            const SizedBox(height: 8),
            AppButton(label: 'Browse all homes', variant: AppButtonVariant.secondary, expand: false, height: 46, small: true, onPressed: onBrowse),
          ],
        ),
      ),
    );
  }
}
