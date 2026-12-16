import 'package:flutter/material.dart';

import '../models.dart';
import '../theme.dart';
import 'common.dart';

/// Everything the browse + home quick filters can express.
class ListingFilters {
  final String? propertyType; // studio | unit | house | granny-flat | room | sharehouse
  final int? minBeds;
  final int? maxRent; // dollars per week
  final bool petFriendly;
  final String? suburb;
  final String? parking;

  const ListingFilters({
    this.propertyType,
    this.minBeds,
    this.maxRent,
    this.petFriendly = false,
    this.suburb,
    this.parking,
  });

  static const empty = ListingFilters();

  bool get isEmpty =>
      propertyType == null && minBeds == null && maxRent == null && !petFriendly && suburb == null && parking == null;

  int get activeCount =>
      [propertyType, minBeds, maxRent, parking, suburb].where((v) => v != null).length + (petFriendly ? 1 : 0);

  String get rentLabel => maxRent == null ? 'Any rent' : '\$$maxRent/wk';
  String get bedsLabel => minBeds == null ? 'Any beds' : '$minBeds+ bed';
  String get typeLabel => switch (propertyType) {
        'studio' => 'Studio',
        'house' => 'House',
        'unit' => 'Unit',
        _ => 'Any type',
      };

  Map<String, String> toQuery({int limit = 24, int offset = 0}) => {
        if (propertyType != null) 'propertyType': '${propertyType!}',
        if (minBeds != null) 'beds': '$minBeds',
        if (maxRent != null) 'maxRent': '$maxRent',
        if (petFriendly) 'petFriendly': '1',
        if (suburb != null && suburb!.isNotEmpty) 'suburb': suburb!,
        if (parking != null) 'parking': '${parking!}',
        'limit': '$limit',
        'offset': '$offset',
      };

  Map<String, dynamic> toSavedSearchJson() => {
        if (propertyType != null) 'propertyType': propertyType,
        if (minBeds != null) 'beds': minBeds,
        if (maxRent != null) 'maxRentPerWeek': maxRent! * 100,
        if (petFriendly) 'petFriendly': true,
        if (suburb != null) 'suburb': suburb,
        if (parking != null) 'parking': parking,
      };

  ListingFilters copyWith({
    String? propertyType,
    int? minBeds,
    int? maxRent,
    bool? petFriendly,
    String? suburb,
    String? parking,
    bool clearType = false,
    bool clearBeds = false,
    bool clearRent = false,
    bool clearSuburb = false,
    bool clearParking = false,
  }) =>
      ListingFilters(
        propertyType: clearType ? null : (propertyType ?? this.propertyType),
        minBeds: clearBeds ? null : (minBeds ?? this.minBeds),
        maxRent: clearRent ? null : (maxRent ?? this.maxRent),
        petFriendly: petFriendly ?? this.petFriendly,
        suburb: clearSuburb ? null : (suburb ?? this.suburb),
        parking: clearParking ? null : (parking ?? this.parking),
      );

  @override
  bool operator ==(Object other) =>
      other is ListingFilters &&
      other.propertyType == propertyType &&
      other.minBeds == minBeds &&
      other.maxRent == maxRent &&
      other.petFriendly == petFriendly &&
      other.suburb == suburb &&
      other.parking == parking;

  @override
  int get hashCode => Object.hash(propertyType, minBeds, maxRent, petFriendly, suburb, parking);
}

/// Bottom sheet with type, beds, rent, pets, parking and suburb.
class FilterSheet extends StatefulWidget {
  const FilterSheet({super.key, required this.initial, required this.onSearchSuburbs, this.resultCount});

  final ListingFilters initial;
  final Future<List<Suburb>> Function(String query) onSearchSuburbs;
  final int? resultCount;

  static Future<ListingFilters?> show(
    BuildContext context, {
    required ListingFilters initial,
    required Future<List<Suburb>> Function(String query) onSearchSuburbs,
    int? resultCount,
  }) {
    return showModalBottomSheet<ListingFilters>(
      context: context,
      isScrollControlled: true,
      backgroundColor: Brand.paper,
      barrierColor: Brand.ink.withValues(alpha: 0.38),
      shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(Brand.rSheet))),
      builder: (_) => SafeArea(
        top: false,
        child: FilterSheet(initial: initial, onSearchSuburbs: onSearchSuburbs, resultCount: resultCount),
      ),
    );
  }

  @override
  State<FilterSheet> createState() => _FilterSheetState();
}

class _FilterSheetState extends State<FilterSheet> {
  late ListingFilters _f = widget.initial;
  final _suburbController = TextEditingController();
  List<Suburb> _suburbResults = [];
  bool _searching = false;

  @override
  void initState() {
    super.initState();
    if (_f.suburb != null) _suburbController.text = _f.suburb!;
  }

  @override
  void dispose() {
    _suburbController.dispose();
    super.dispose();
  }

  Future<void> _onSuburbChanged(String value) async {
    setState(() => _searching = true);
    try {
      final results = value.trim().length >= 2 ? await widget.onSearchSuburbs(value.trim()) : <Suburb>[];
      if (mounted) setState(() => _suburbResults = results);
    } catch (_) {
      if (mounted) setState(() => _suburbResults = []);
    } finally {
      if (mounted) setState(() => _searching = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final bottom = MediaQuery.viewInsetsOf(context).bottom;
    return Padding(
      padding: EdgeInsets.only(bottom: bottom),
      child: ConstrainedBox(
        constraints: BoxConstraints(maxHeight: MediaQuery.sizeOf(context).height * 0.88),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            const SheetHandle(padding: EdgeInsets.only(top: 10, bottom: 2)),
            Padding(
              padding: const EdgeInsets.fromLTRB(20, 8, 12, 4),
              child: Row(
                children: [
                  Text('Filters', style: T.h2),
                  const Spacer(),
                  TextButton(
                    onPressed: () => setState(() {
                      _f = ListingFilters.empty;
                      _suburbController.clear();
                      _suburbResults = [];
                    }),
                    style: TextButton.styleFrom(foregroundColor: Brand.inkSoft),
                    child: const Text('Clear all'),
                  ),
                ],
              ),
            ),
            Flexible(
              child: SingleChildScrollView(
                padding: const EdgeInsets.fromLTRB(20, 8, 20, 8),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    const _Label('Property type'),
                    Wrap(
                      spacing: 8,
                      runSpacing: 8,
                      children: [
                        AppChip(label: 'Any', selected: _f.propertyType == null, onTap: () => setState(() => _f = _f.copyWith(clearType: true))),
                        AppChip(label: 'Unit', selected: _f.propertyType == 'unit', onTap: () => setState(() => _f = _f.copyWith(propertyType: 'unit'))),
                        AppChip(label: 'House', selected: _f.propertyType == 'house', onTap: () => setState(() => _f = _f.copyWith(propertyType: 'house'))),
                        AppChip(label: 'Granny flat', selected: _f.propertyType == 'granny-flat', onTap: () => setState(() => _f = _f.copyWith(propertyType: 'granny-flat'))),
                        AppChip(label: 'Studio', selected: _f.propertyType == 'studio', onTap: () => setState(() => _f = _f.copyWith(propertyType: 'studio'))),
                        AppChip(label: 'Room', selected: _f.propertyType == 'room', onTap: () => setState(() => _f = _f.copyWith(propertyType: 'room'))),
                        AppChip(label: 'Sharehouse', selected: _f.propertyType == 'sharehouse', onTap: () => setState(() => _f = _f.copyWith(propertyType: 'sharehouse'))),
                      ],
                    ),
                    const SizedBox(height: 22),
                    const _Label('Bedrooms'),
                    Wrap(
                      spacing: 8,
                      runSpacing: 8,
                      children: [
                        AppChip(label: 'Any', selected: _f.minBeds == null, onTap: () => setState(() => _f = _f.copyWith(clearBeds: true))),
                        for (final b in [1, 2, 3, 4])
                          AppChip(label: '$b+', selected: _f.minBeds == b, onTap: () => setState(() => _f = _f.copyWith(minBeds: b))),
                      ],
                    ),
                    const SizedBox(height: 22),
                    Row(
                      children: [
                        const _Label('Max rent per week'),
                        const Spacer(),
                        Text(
                          _f.maxRent == null ? 'No limit' : '\$${_f.maxRent}/wk',
                          style: inter(13.5, weight: FontWeight.w700, color: _f.maxRent == null ? Brand.muted : Brand.ink),
                        ),
                      ],
                    ),
                    Wrap(
                      spacing: 8,
                      runSpacing: 8,
                      children: [
                        AppChip(label: 'No limit', selected: _f.maxRent == null, onTap: () => setState(() => _f = _f.copyWith(clearRent: true))),
                        for (final r in [450, 550, 700, 850, 1000, 1250])
                          AppChip(label: '\$$r', selected: _f.maxRent == r, onTap: () => setState(() => _f = _f.copyWith(maxRent: r))),
                      ],
                    ),
                    const SizedBox(height: 22),
                    const _Label('Parking'),
                    Wrap(
                      spacing: 8,
                      runSpacing: 8,
                      children: [
                        AppChip(label: 'Any', selected: _f.parking == null, onTap: () => setState(() => _f = _f.copyWith(clearParking: true))),
                        AppChip(label: 'Garage', selected: _f.parking == 'garage', onTap: () => setState(() => _f = _f.copyWith(parking: 'garage'))),
                        AppChip(label: 'Carspot', selected: _f.parking == 'carspot', onTap: () => setState(() => _f = _f.copyWith(parking: 'carspot'))),
                      ],
                    ),
                    const SizedBox(height: 22),
                    const _Label('Suburb'),
                    TextField(
                      controller: _suburbController,
                      onChanged: _onSuburbChanged,
                      decoration: InputDecoration(
                        hintText: 'Chatswood, Newtown, Parramatta…',
                        prefixIcon: const Icon(Icons.place_outlined, size: 19),
                        suffixIcon: _searching
                            ? const Padding(padding: EdgeInsets.all(14), child: SizedBox(width: 16, height: 16, child: CircularProgressIndicator(strokeWidth: 2)))
                            : (_f.suburb != null
                                ? IconButton(
                                    tooltip: 'Clear suburb',
                                    icon: const Icon(Icons.close_rounded, size: 18),
                                    onPressed: () {
                                      _suburbController.clear();
                                      setState(() {
                                        _suburbResults = [];
                                        _f = _f.copyWith(clearSuburb: true);
                                      });
                                    },
                                  )
                                : null),
                      ),
                    ),
                    if (_suburbResults.isNotEmpty)
                      Container(
                        margin: const EdgeInsets.only(top: 6),
                        decoration: BoxDecoration(
                          border: Border.all(color: Brand.line),
                          borderRadius: BorderRadius.circular(Brand.rInput),
                        ),
                        child: Column(
                          children: [
                            for (final s in _suburbResults.take(4))
                              InkWell(
                                onTap: () {
                                  _suburbController.text = s.name;
                                  setState(() {
                                    _f = _f.copyWith(suburb: s.name);
                                    _suburbResults = [];
                                  });
                                },
                                child: Padding(
                                  padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
                                  child: Row(
                                    children: [
                                      const Icon(Icons.place_outlined, size: 16, color: Brand.muted),
                                      const SizedBox(width: 8),
                                      Text(s.label, style: inter(14)),
                                    ],
                                  ),
                                ),
                              ),
                          ],
                        ),
                      ),
                    const SizedBox(height: 20),
                    Row(
                      children: [
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text('Pet friendly', style: inter(15, weight: FontWeight.w600)),
                              Text('Only show homes that allow pets', style: inter(12, color: Brand.muted)),
                            ],
                          ),
                        ),
                        Switch(
                          value: _f.petFriendly,
                          onChanged: (v) => setState(() => _f = _f.copyWith(petFriendly: v)),
                        ),
                      ],
                    ),
                    const SizedBox(height: 12),
                  ],
                ),
              ),
            ),
            Container(
              padding: const EdgeInsets.fromLTRB(20, 12, 20, 12),
              decoration: const BoxDecoration(
                color: Brand.paper,
                border: Border(top: BorderSide(color: Brand.line)),
              ),
              child: Row(
                children: [
                  Expanded(
                    flex: 2,
                    child: AppButton(
                      label: 'Show homes',
                      variant: AppButtonVariant.accent,
                      onPressed: () => Navigator.of(context).pop(_f),
                    ),
                  ),
                  const SizedBox(width: 10),
                  AppButton(
                    label: 'Reset',
                    variant: AppButtonVariant.secondary,
                    expand: false,
                    onPressed: () => setState(() {
                      _f = ListingFilters.empty;
                      _suburbController.clear();
                      _suburbResults = [];
                    }),
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _Label extends StatelessWidget {
  const _Label(this.text);
  final String text;

  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.only(bottom: 10),
        child: Text(text, style: inter(13.5, weight: FontWeight.w700, color: Brand.ink)),
      );
}
