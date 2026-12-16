import 'package:flutter/material.dart';
import 'package:flutter_map/flutter_map.dart';
import 'package:latlong2/latlong.dart';
import 'package:provider/provider.dart';

import '../api.dart';
import '../models.dart';
import '../state.dart';
import '../theme.dart';
import '../widgets/brand.dart';
import '../widgets/common.dart';
import '../widgets/filter_sheet.dart';
import 'listing_detail.dart';

/// Browse: search, filters, result count, list/map segmented control.
class BrowseScreen extends StatefulWidget {
  const BrowseScreen({super.key, this.initialFilters, this.standalone = false, this.initialMap = false, this.autoOpenFilters = false});

  final ListingFilters? initialFilters;
  final bool standalone;
  final bool initialMap;
  final bool autoOpenFilters;

  @override
  State<BrowseScreen> createState() => BrowseScreenState();
}

class BrowseScreenState extends State<BrowseScreen> {
  final _searchController = TextEditingController();
  final _focusNode = FocusNode();
  late ListingFilters _filters = widget.initialFilters ?? ListingFilters.empty;
  List<Listing> _results = const [];
  int _total = 0;
  bool _loading = true;
  String? _error;
  late bool _map = widget.initialMap;
  String _query = '';
  Listing? _selected;

  @override
  void initState() {
    super.initState();
    Future.microtask(() async {
      await _load();
      if (widget.autoOpenFilters && mounted) {
        WidgetsBinding.instance.addPostFrameCallback((_) {
          if (mounted) _openFilters();
        });
      }
    });
  }

  @override
  void dispose() {
    _searchController.dispose();
    _focusNode.dispose();
    super.dispose();
  }

  Future<void> refresh() => _load(silent: true);

  Future<void> _load({bool silent = false}) async {
    if (!mounted) return;
    if (!silent) setState(() => _loading = true);
    final api = context.read<AppState>().api;
    final query = <String, String>{
      ..._filters.toQuery(limit: 40),
      if (_query.isNotEmpty) 'q': _query,
    };
    try {
      final res = await api.listings(query);
      if (!mounted) return;
      setState(() {
        _results = res.listings;
        _total = res.total;
        _loading = false;
        _error = null;
        if (_selected != null && !_results.any((l) => l.id == _selected!.id)) _selected = null;
      });
    } on ApiException catch (e) {
      if (!mounted) return;
      setState(() {
        _loading = false;
        if (_results.isEmpty) _error = e.message;
      });
      if (silent && _results.isNotEmpty) showToast(context, e.message);
    }
  }

  Future<void> _openFilters() async {
    final api = context.read<AppState>().api;
    final next = await FilterSheet.show(
      context,
      initial: _filters,
      onSearchSuburbs: (q) => api.suburbs(q),
      resultCount: _total,
    );
    if (next != null && mounted) {
      setState(() => _filters = next);
      _load();
    }
  }

  Future<void> _saveSearch() async {
    final state = context.read<AppState>();
    if (!state.isLoggedIn) {
      showToast(context, 'Sign in to save this search');
      return;
    }
    try {
      await state.api.saveSearch(_filters.toSavedSearchJson());
      if (mounted) showToast(context, 'Search saved. We’ll flag new matches');
    } on ApiException catch (e) {
      if (mounted) showToast(context, e.message);
    }
  }

  void _openDetail(Listing listing) {
    Navigator.of(context).push(appRoute(ListingDetailScreen(listingId: listing.id, preview: listing)));
  }

  @override
  Widget build(BuildContext context) {
    return SafeArea(
      bottom: false,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(20, 14, 12, 0),
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.end,
              children: [
                if (widget.standalone)
                  IconButton(
                    onPressed: () => Navigator.of(context).maybePop(),
                    icon: const Icon(Icons.arrow_back_rounded),
                    tooltip: 'Back',
                  ),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      const Eyebrow('Sydney rentals'),
                      const SizedBox(height: 6),
                      Text.rich(
                        TextSpan(
                          style: T.h1,
                          children: [
                            const TextSpan(text: 'Browse '),
                            TextSpan(text: 'Rent Hub', style: T.h1.copyWith(color: Brand.pink)),
                          ],
                        ),
                      ),
                    ],
                  ),
                ),
                IconButton(
                  onPressed: _saveSearch,
                  icon: const Icon(Icons.bookmark_add_outlined, size: 21),
                  tooltip: 'Save this search',
                ),
              ],
            ),
          ),
          Padding(
            padding: const EdgeInsets.fromLTRB(20, 12, 20, 0),
            child: Container(
              height: 52,
              decoration: BoxDecoration(
                color: Brand.paper,
                borderRadius: BorderRadius.circular(Brand.rPill),
                border: Border.all(color: Brand.line),
                boxShadow: Brand.shadowSm,
              ),
              child: Row(
                children: [
                  const SizedBox(width: 14),
                  const Icon(Icons.search_rounded, size: 20, color: Brand.inkSoft),
                  const SizedBox(width: 9),
                  Expanded(
                    child: TextField(
                      controller: _searchController,
                      focusNode: _focusNode,
                      textInputAction: TextInputAction.search,
                      onSubmitted: (v) {
                        setState(() => _query = v.trim());
                        _load();
                        _focusNode.unfocus();
                      },
                      style: inter(14.5),
                      decoration: InputDecoration(
                        hintText: 'Suburb, postcode or station',
                        hintStyle: inter(14.5, color: Brand.muted),
                        filled: false,
                        isDense: true,
                        border: InputBorder.none,
                        enabledBorder: InputBorder.none,
                        focusedBorder: InputBorder.none,
                        contentPadding: EdgeInsets.zero,
                        suffixIcon: _searchController.text.isEmpty
                            ? null
                            : IconButton(
                                icon: const Icon(Icons.close_rounded, size: 18),
                                onPressed: () {
                                  _searchController.clear();
                                  setState(() => _query = '');
                                  _load();
                                },
                              ),
                      ),
                      onChanged: (_) => setState(() {}),
                    ),
                  ),
                  const SizedBox(width: 6),
                ],
              ),
            ),
          ),
          const SizedBox(height: 12),
          SizedBox(
            height: 38,
            child: ListView(
              scrollDirection: Axis.horizontal,
              padding: const EdgeInsets.symmetric(horizontal: 20),
              children: [
                _filterChip('Type', _filters.propertyType == null ? null : _filters.typeLabel),
                const SizedBox(width: 8),
                _filterChip('Beds', _filters.minBeds == null ? null : '${_filters.minBeds!}+'),
                const SizedBox(width: 8),
                _filterChip('Price', _filters.maxRent == null ? null : _filters.rentLabel),
                const SizedBox(width: 8),
                AppChip(
                  label: 'More',
                  icon: Icons.tune_rounded,
                  selected: _filters.activeCount > 0,
                  onTap: _openFilters,
                ),
                if (_filters.activeCount > 0) ...[
                  const SizedBox(width: 8),
                  AppChip(
                    label: 'Clear',
                    icon: Icons.close_rounded,
                    onTap: () {
                      setState(() => _filters = ListingFilters.empty);
                      _load();
                    },
                  ),
                ],
              ],
            ),
          ),
          Padding(
            padding: const EdgeInsets.fromLTRB(20, 14, 20, 10),
            child: Row(
              children: [
                Expanded(
                  child: Text(
                    _loading ? 'Finding homes…' : '$_total ${_total == 1 ? 'home' : 'homes'} in Sydney',
                    style: inter(13, weight: FontWeight.w500, color: Brand.muted),
                  ),
                ),
                _Segmented(
                  map: _map,
                  onChanged: (map) => setState(() => _map = map),
                ),
              ],
            ),
          ),
          Expanded(child: _body()),
        ],
      ),
    );
  }

  Widget _filterChip(String label, String? value) {
    return AppChip(
      label: value == null ? label : '$label · $value',
      icon: value == null ? Icons.keyboard_arrow_down_rounded : null,
      selected: value != null,
      onTap: _openFilters,
    );
  }

  Widget _body() {
    if (_loading) {
      return ListView(
        padding: const EdgeInsets.fromLTRB(20, 8, 20, 24),
        children: const [
          ListingCardSkeleton(compact: true),
          SizedBox(height: 20),
          ListingCardSkeleton(compact: true),
          SizedBox(height: 20),
          ListingCardSkeleton(compact: true),
        ],
      );
    }
    if (_error != null) return ErrorState(message: _error!, onRetry: _load);
    if (_results.isEmpty) {
      return EmptyState(
        icon: Icons.search_off_rounded,
        title: 'No homes match yet',
        body: 'Try fewer filters or a nearby suburb. New listings land every day.',
        actionLabel: 'Clear filters',
        onAction: () {
          setState(() {
            _filters = ListingFilters.empty;
            _query = '';
            _searchController.clear();
          });
          _load();
        },
      );
    }
    if (_map) return _MapPanel(results: _results, selected: _selected, onSelect: (l) => setState(() => _selected = l), onOpen: _openDetail);
    return ListView.separated(
      padding: const EdgeInsets.fromLTRB(20, 4, 20, 28),
      itemCount: _results.length,
      separatorBuilder: (_, __) => const SizedBox(height: 14),
      itemBuilder: (context, i) => FadeUp(
        delay: Duration(milliseconds: 24 * i.clamp(0, 5)),
        child: _ResultCard(listing: _results[i], onTap: () => _openDetail(_results[i])),
      ),
    );
  }
}

class _Segmented extends StatelessWidget {
  const _Segmented({required this.map, required this.onChanged});
  final bool map;
  final ValueChanged<bool> onChanged;

  @override
  Widget build(BuildContext context) {
    return Container(
      height: 36,
      padding: const EdgeInsets.all(3),
      decoration: BoxDecoration(color: Brand.mist2, borderRadius: BorderRadius.circular(Brand.rPill)),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          _seg(icon: Icons.format_list_bulleted_rounded, label: 'List', selected: !map, onTap: () => onChanged(false)),
          _seg(icon: Icons.map_outlined, label: 'Map', selected: map, onTap: () => onChanged(true)),
        ],
      ),
    );
  }

  Widget _seg({required IconData icon, required String label, required bool selected, required VoidCallback onTap}) {
    return GestureDetector(
      onTap: onTap,
      behavior: HitTestBehavior.opaque,
      child: AnimatedContainer(
        duration: const Duration(milliseconds: 200),
        padding: const EdgeInsets.symmetric(horizontal: 10),
        decoration: BoxDecoration(
          color: selected ? Brand.paper : Colors.transparent,
          borderRadius: BorderRadius.circular(Brand.rPill),
          boxShadow: selected ? Brand.shadowSm : null,
        ),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(icon, size: 14, color: selected ? Brand.ink : Brand.muted),
            const SizedBox(width: 4),
            Text(label, style: inter(12, weight: selected ? FontWeight.w700 : FontWeight.w500, color: selected ? Brand.ink : Brand.muted)),
          ],
        ),
      ),
    );
  }
}

class _ResultCard extends StatelessWidget {
  const _ResultCard({required this.listing, required this.onTap});
  final Listing listing;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return Material(
      color: Brand.paper,
      borderRadius: BorderRadius.circular(Brand.rCard),
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(Brand.rCard),
        child: Container(
          padding: const EdgeInsets.all(10),
          decoration: BoxDecoration(
            borderRadius: BorderRadius.circular(Brand.rCard),
            border: Border.all(color: Brand.line),
          ),
          child: Row(
            children: [
              SizedBox(
                width: 118,
                height: 96,
                child: AppImage(url: listing.coverPhoto, radius: BorderRadius.circular(11)),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      crossAxisAlignment: CrossAxisAlignment.baseline,
                      textBaseline: TextBaseline.alphabetic,
                      children: [
                        Text(listing.rentLabel, style: T.priceSmall),
                        Text(listing.wkSuffix, style: inter(11.5, color: Brand.muted)),
                        const Spacer(),
                        Text(listing.postedLabel, style: inter(10.5, color: Brand.muted)),
                      ],
                    ),
                    const SizedBox(height: 3),
                    Text(listing.title, style: inter(14, weight: FontWeight.w700), maxLines: 1, overflow: TextOverflow.ellipsis),
                    const SizedBox(height: 2),
                    Text('${listing.suburb} · ${listing.factsLine}', style: inter(12, color: Brand.muted), maxLines: 1, overflow: TextOverflow.ellipsis),
                    const SizedBox(height: 7),
                    Row(
                      children: [
                        if (listing.landlord?.verified == true) const BadgePill('Verified', tone: BadgeTone.green),
                        if (listing.isSynced) ...[
                          const SizedBox(width: 5),
                          const BadgePill('Synced', tone: BadgeTone.pink, icon: Icons.facebook),
                        ],
                      ],
                    ),
                  ],
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _MapPanel extends StatelessWidget {
  const _MapPanel({required this.results, required this.selected, required this.onSelect, required this.onOpen});
  final List<Listing> results;
  final Listing? selected;
  final ValueChanged<Listing> onSelect;
  final ValueChanged<Listing> onOpen;

  @override
  Widget build(BuildContext context) {
    final points = results.where((l) => l.lat != 0 && l.lng != 0).toList();
    final center = points.isEmpty ? const LatLng(-33.7966, 151.1832) : LatLng(points.first.lat, points.first.lng);
    return Stack(
      children: [
        Positioned.fill(
          child: ClipRRect(
            borderRadius: const BorderRadius.vertical(top: Radius.circular(20)),
            child: FlutterMap(
              options: MapOptions(
                initialCenter: center,
                initialZoom: 12,
                minZoom: 9,
                maxZoom: 18,
                backgroundColor: Brand.mist2,
              ),
              children: [
                TileLayer(
                  urlTemplate: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
                  userAgentPackageName: 'au.com.ltd.renthub',
                ),
                MarkerLayer(
                  markers: [
                    for (final listing in points)
                      Marker(
                        point: LatLng(listing.lat, listing.lng),
                        width: 92,
                        height: 38,
                        child: GestureDetector(
                          onTap: () => onSelect(listing),
                          child: _PricePin(listing: listing, selected: selected?.id == listing.id),
                        ),
                      ),
                  ],
                ),
              ],
            ),
          ),
        ),
        Positioned(
          left: 12,
          bottom: selected == null ? 12 : null,
          top: selected == null ? null : 12,
          child: selected == null
              ? Container(
                  padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                  decoration: BoxDecoration(color: Brand.paper.withValues(alpha: 0.9), borderRadius: BorderRadius.circular(6)),
                  child: Text('Map © OpenStreetMap', style: inter(9.5, color: Brand.muted)),
                )
              : const SizedBox.shrink(),
        ),
        if (selected != null)
          Positioned(
            left: 14,
            right: 14,
            bottom: 14,
            child: _MapPreview(
              listing: selected!,
              onClose: () => onSelect(selected!),
              onOpen: () => onOpen(selected!),
            ),
          ),
      ],
    );
  }
}

class _PricePin extends StatelessWidget {
  const _PricePin({required this.listing, required this.selected});
  final Listing listing;
  final bool selected;

  @override
  Widget build(BuildContext context) {
    return Column(
      mainAxisSize: MainAxisSize.min,
      children: [
        AnimatedContainer(
          duration: const Duration(milliseconds: 160),
          padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 7),
          decoration: BoxDecoration(
            color: selected ? Brand.ink : Brand.paper,
            borderRadius: BorderRadius.circular(Brand.rPill),
            border: Border.all(color: selected ? Brand.ink : Brand.line),
            boxShadow: Brand.shadowMd,
          ),
          child: Text(
            '${listing.rentLabel}',
            style: inter(12.5, weight: FontWeight.w800, color: selected ? Brand.paper : Brand.ink),
          ),
        ),
        Container(
          width: 2,
          height: 6,
          color: selected ? Brand.ink : Brand.paper,
        ),
      ],
    );
  }
}

class _MapPreview extends StatelessWidget {
  const _MapPreview({required this.listing, required this.onClose, required this.onOpen});
  final Listing listing;
  final VoidCallback onClose;
  final VoidCallback onOpen;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.all(10),
      decoration: BoxDecoration(
        color: Brand.paper,
        borderRadius: BorderRadius.circular(Brand.rCard),
        boxShadow: Brand.shadowLg,
      ),
      child: Row(
        children: [
          SizedBox(width: 84, height: 76, child: AppImage(url: listing.coverPhoto, radius: BorderRadius.circular(10))),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  crossAxisAlignment: CrossAxisAlignment.baseline,
                  textBaseline: TextBaseline.alphabetic,
                  children: [
                    Text(listing.rentLabel, style: T.priceSmall),
                    Text(listing.wkSuffix, style: inter(11, color: Brand.muted)),
                  ],
                ),
                Text(listing.title, style: inter(13, weight: FontWeight.w600), maxLines: 1, overflow: TextOverflow.ellipsis),
                Text('${listing.suburb} · ${listing.beds} bed', style: inter(11.5, color: Brand.muted)),
              ],
            ),
          ),
          IconButton(
            onPressed: onOpen,
            icon: const Icon(Icons.arrow_forward_rounded, size: 19),
            style: IconButton.styleFrom(backgroundColor: Brand.ink, foregroundColor: Brand.paper),
            tooltip: 'Open listing',
          ),
        ],
      ),
    );
  }
}
