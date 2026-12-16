import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../api.dart';
import '../models.dart';
import '../state.dart';
import '../theme.dart';
import '../widgets/brand.dart';
import '../widgets/common.dart';
import '../widgets/filter_sheet.dart';
import '../widgets/listing_card.dart';
import 'auth.dart';
import 'browse.dart';
import 'listing_detail.dart';

/// Saved: shortlisted homes and saved-search alerts.
class SavedScreen extends StatefulWidget {
  const SavedScreen({super.key, this.initialTab = 0, this.hideHeader = false});

  final int initialTab;

  /// When opened as a pushed screen the wrapper supplies its own header.
  final bool hideHeader;

  @override
  State<SavedScreen> createState() => SavedScreenState();
}

class SavedScreenState extends State<SavedScreen> {
  late int _tab = widget.initialTab;
  List<Listing>? _saved;
  List<SavedSearch>? _searches;
  bool _loading = true;
  String? _error;
  final Set<String> _alertsOff = {};

  @override
  void initState() {
    super.initState();
    Future.microtask(_load);
  }

  Future<void> refresh() => _load(silent: true);

  Future<void> _load({bool silent = false}) async {
    if (!mounted) return;
    final state = context.read<AppState>();
    if (!state.isLoggedIn) {
      setState(() {
        _loading = false;
        _saved = const [];
        _searches = const [];
      });
      return;
    }
    if (!silent) setState(() => _loading = true);
    try {
      final results = await Future.wait([
        state.api.favourites(),
        state.api.savedSearches(),
      ]);
      if (!mounted) return;
      setState(() {
        _saved = results[0] as List<Listing>;
        _searches = results[1] as List<SavedSearch>;
        _loading = false;
        _error = null;
      });
    } on ApiException catch (e) {
      if (!mounted) return;
      setState(() {
        _loading = false;
        if (_saved == null) _error = e.message;
      });
    }
  }

  Future<void> _remove(Listing listing) async {
    try {
      await context.read<AppState>().toggleFavourite(listing.id);
      if (mounted) {
        setState(() => _saved = _saved?.where((l) => l.id != listing.id).toList());
        showToast(context, 'Removed from saved');
      }
    } on ApiException catch (e) {
      if (mounted) showToast(context, e.message);
    }
  }

  Future<void> _deleteSearch(SavedSearch search) async {
    try {
      final api = context.read<AppState>().api;
      await api.deleteSavedSearch(search.id);
      if (!mounted) return;
      setState(() => _searches = _searches?.where((s) => s.id != search.id).toList());
      ScaffoldMessenger.of(context)
        ..hideCurrentSnackBar()
        ..showSnackBar(SnackBar(
          content: const Text('Search alert removed'),
          action: SnackBarAction(
            label: 'Undo',
            textColor: Brand.pinkSoft,
            onPressed: () async {
              try {
                await api.saveSearch(search.filters);
                if (mounted) _load(silent: true);
              } catch (_) {}
            },
          ),
        ));
    } on ApiException catch (e) {
      if (mounted) showToast(context, e.message);
    }
  }

  void _openSearch(SavedSearch search) {
    final filters = ListingFilters(
      propertyType: search.filters['propertyType'] as String?,
      minBeds: (search.filters['beds'] as num?)?.toInt(),
      maxRent: ((search.filters['maxRentPerWeek'] as num?)?.toInt() ?? 0) > 0
          ? ((search.filters['maxRentPerWeek'] as num).toInt() / 100).round()
          : null,
      petFriendly: search.filters['petFriendly'] == true,
      suburb: search.filters['suburb'] as String?,
    );
    Navigator.of(context).push(appRoute(Scaffold(
      backgroundColor: Brand.mist,
      body: BrowseScreen(initialFilters: filters, standalone: true),
    )));
  }

  @override
  Widget build(BuildContext context) {
    final state = context.watch<AppState>();
    if (!state.isLoggedIn) {
      return SafeArea(
        bottom: false,
        child: EmptyState(
          icon: Icons.favorite_border_rounded,
          title: 'Save the good ones',
          body: 'Sign in to shortlist homes and keep search alerts in one place.',
          actionLabel: 'Log in',
          onAction: () => Navigator.of(context).push(appRoute(const AuthScreen(mode: AuthMode.login))),
        ),
      );
    }
    final saved = _saved ?? const <Listing>[];
    final searches = _searches ?? const <SavedSearch>[];
    return SafeArea(
      bottom: false,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          if (!widget.hideHeader)
            Padding(
              padding: const EdgeInsets.fromLTRB(20, 14, 20, 12),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    const Eyebrow('Your shortlist'),
                    const SizedBox(height: 6),
                    Row(
                      crossAxisAlignment: CrossAxisAlignment.end,
                      children: [
                        Text('Saved', style: T.h1),
                        const SizedBox(width: 10),
                        if (!_loading)
                          Padding(
                            padding: const EdgeInsets.only(bottom: 7),
                            child: Text('${saved.length} ${saved.length == 1 ? 'home' : 'homes'}', style: inter(12.5, color: Brand.muted)),
                          ),
                      ],
                    ),
                ],
              ),
            ),
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 20),
            child: Container(
              height: 42,
              padding: const EdgeInsets.all(4),
              decoration: BoxDecoration(color: Brand.mist2, borderRadius: BorderRadius.circular(Brand.rPill)),
              child: Row(
                children: [
                  _tabButton('Saved homes', 0, saved.length),
                  _tabButton('Search alerts', 1, searches.length),
                ],
              ),
            ),
          ),
          const SizedBox(height: 14),
          Expanded(child: _body(saved, searches)),
        ],
      ),
    );
  }

  Widget _tabButton(String label, int index, int count) {
    final selected = _tab == index;
    return Expanded(
      child: GestureDetector(
        onTap: () => setState(() => _tab = index),
        behavior: HitTestBehavior.opaque,
        child: AnimatedContainer(
          duration: const Duration(milliseconds: 200),
          decoration: BoxDecoration(
            color: selected ? Brand.paper : Colors.transparent,
            borderRadius: BorderRadius.circular(Brand.rPill),
            boxShadow: selected ? Brand.shadowSm : null,
          ),
          alignment: Alignment.center,
          child: Text(
            '$label${count > 0 ? ' · $count' : ''}',
            style: inter(12.5, weight: selected ? FontWeight.w700 : FontWeight.w500, color: selected ? Brand.ink : Brand.muted),
          ),
        ),
      ),
    );
  }

  Widget _body(List<Listing> saved, List<SavedSearch> searches) {
    if (_loading) {
      return GridView.count(
        padding: const EdgeInsets.all(20),
        crossAxisCount: 2,
        crossAxisSpacing: 12,
        mainAxisSpacing: 16,
        childAspectRatio: 0.74,
        children: List.generate(4, (_) => const ListingCardSkeleton(compact: true)),
      );
    }
    if (_error != null) return ErrorState(message: _error!, onRetry: _load);
    if (_tab == 0) {
      if (saved.isEmpty) {
        return EmptyState(
          icon: Icons.favorite_border_rounded,
          title: 'No saved homes yet',
          body: 'Tap the heart on any listing and it will be waiting here.',
          actionLabel: 'Browse homes',
          onAction: () => Navigator.of(context).push(appRoute(const AuthScreen(mode: AuthMode.login))),
        );
      }
      return GridView.builder(
        padding: const EdgeInsets.fromLTRB(20, 4, 20, 24),
        gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(
          crossAxisCount: 2,
          crossAxisSpacing: 12,
          mainAxisSpacing: 18,
          childAspectRatio: 0.74,
        ),
        itemCount: saved.length,
        itemBuilder: (context, i) => SavedTile(
          listing: saved[i],
          onTap: () => Navigator.of(context).push(appRoute(ListingDetailScreen(listingId: saved[i].id, preview: saved[i]))),
          onRemove: () => _remove(saved[i]),
        ),
      );
    }
    if (searches.isEmpty) {
      return EmptyState(
        icon: Icons.notifications_none_rounded,
        title: 'No search alerts yet',
        body: 'Save a search from Browse and we’ll flag new homes that match in Sydney.',
        actionLabel: 'Open Browse',
        onAction: () => Navigator.of(context).push(appRoute(const AuthScreen(mode: AuthMode.login))),
      );
    }
    return ListView.separated(
      padding: const EdgeInsets.fromLTRB(20, 4, 20, 24),
      itemCount: searches.length,
      separatorBuilder: (_, __) => const SizedBox(height: 10),
      itemBuilder: (context, i) {
        final search = searches[i];
        final on = !_alertsOff.contains(search.id);
        return Material(
          color: Brand.paper,
          borderRadius: BorderRadius.circular(Brand.rCard),
          child: InkWell(
            onTap: () => _openSearch(search),
            borderRadius: BorderRadius.circular(Brand.rCard),
            child: Container(
              padding: const EdgeInsets.fromLTRB(16, 14, 10, 14),
              decoration: BoxDecoration(borderRadius: BorderRadius.circular(Brand.rCard), border: Border.all(color: Brand.line)),
              child: Row(
                children: [
                  Container(
                    width: 40,
                    height: 40,
                    decoration: BoxDecoration(color: Brand.pinkSoft, borderRadius: BorderRadius.circular(11)),
                    child: const Icon(Icons.notifications_active_outlined, size: 19, color: Brand.pinkDeep),
                  ),
                  const SizedBox(width: 12),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(search.summary, style: inter(13.5, weight: FontWeight.w600), maxLines: 1, overflow: TextOverflow.ellipsis),
                        const SizedBox(height: 2),
                        Text(
                          on ? 'Alerting you to new matches' : 'Alerts paused',
                          style: inter(11, color: on ? Brand.green : Brand.muted),
                        ),
                      ],
                    ),
                  ),
                  Switch(
                    value: on,
                    onChanged: (v) => setState(() {
                      if (v) {
                        _alertsOff.remove(search.id);
                      } else {
                        _alertsOff.add(search.id);
                      }
                    }),
                  ),
                  IconButton(
                    onPressed: () => _deleteSearch(search),
                    icon: const Icon(Icons.delete_outline_rounded, size: 18, color: Brand.muted),
                    tooltip: 'Delete search',
                  ),
                ],
              ),
            ),
          ),
        );
      },
    );
  }
}

/// Pushed Saved homes screen (moved off the bottom nav when Swipe took the
/// centre tab). Reached from Profile and the Home heart shortcut.
class SavedHomesScreen extends StatelessWidget {
  const SavedHomesScreen({super.key, this.initialTab = 0});
  final int initialTab;

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: Brand.mist,
      body: SafeArea(
        bottom: false,
        child: Column(
          children: [
            ScreenHeader(
              title: initialTab == 1 ? 'Search alerts' : 'Saved homes',
              subtitle: 'Your shortlist and saved searches',
            ),
            Expanded(child: SavedScreen(initialTab: initialTab, hideHeader: true)),
          ],
        ),
      ),
    );
  }
}
