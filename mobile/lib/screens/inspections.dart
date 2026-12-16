import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../api.dart';
import '../models.dart';
import '../state.dart';
import '../theme.dart';
import '../widgets/common.dart';
import 'listing_detail.dart';

/// Inspections: upcoming and past inspection bookings.
class InspectionsScreen extends StatefulWidget {
  const InspectionsScreen({super.key});

  @override
  State<InspectionsScreen> createState() => _InspectionsScreenState();
}

class _InspectionsScreenState extends State<InspectionsScreen> {
  List<Inspection>? _inspections;
  bool _loading = true;
  String? _error;

  @override
  void initState() {
    super.initState();
    Future.microtask(_load);
  }

  Future<void> _load() async {
    final state = context.read<AppState>();
    if (!state.isLoggedIn) {
      setState(() {
        _loading = false;
        _inspections = const [];
      });
      return;
    }
    try {
      final rows = await state.api.myInspections();
      if (!mounted) return;
      setState(() {
        _inspections = rows;
        _loading = false;
        _error = null;
      });
    } on ApiException catch (e) {
      if (!mounted) return;
      setState(() {
        _loading = false;
        _error = e.message;
      });
    }
  }

  Future<void> _cancel(Inspection inspection) async {
    try {
      await context.read<AppState>().api.updateInspection(inspection.id, 'cancelled');
      if (mounted) {
        showToast(context, 'Inspection cancelled');
        _load();
      }
    } on ApiException catch (e) {
      if (mounted) showToast(context, e.message);
    }
  }

  @override
  Widget build(BuildContext context) {
    final upcoming = _inspections?.where((i) => i.isUpcoming && i.status != 'cancelled').toList() ?? const <Inspection>[];
    final past = _inspections?.where((i) => !i.isUpcoming || i.status == 'cancelled').toList() ?? const <Inspection>[];
    return Scaffold(
      backgroundColor: Brand.mist,
      body: SafeArea(
        bottom: false,
        child: RefreshIndicator(
          color: Brand.pink,
          onRefresh: _load,
          child: ListView(
            padding: const EdgeInsets.only(bottom: 28),
            children: [
              ScreenHeader(
                title: 'Inspections',
                subtitle: 'Booked viewings and their details',
                actions: [
                  IconButton(onPressed: _load, icon: const Icon(Icons.refresh_rounded, size: 20), tooltip: 'Refresh'),
                ],
              ),
              if (_loading)
                const Padding(
                  padding: EdgeInsets.all(20),
                  child: Column(
                    children: [
                      SkeletonBox(height: 78, radius: 16),
                      SizedBox(height: 10),
                      SkeletonBox(height: 78, radius: 16),
                    ],
                  ),
                )
              else if (_error != null)
                ErrorState(message: _error!, onRetry: _load)
              else if (upcoming.isEmpty && past.isEmpty)
                const EmptyState(
                  icon: Icons.event_available_outlined,
                  title: 'No inspections booked',
                  body: 'Open a listing and pick an inspection time. We’ll keep the details here.',
                )
              else ...[
                if (upcoming.isNotEmpty) ...[
                  const SectionHeader(title: 'Upcoming', padding: EdgeInsets.fromLTRB(20, 6, 20, 10)),
                  for (final inspection in upcoming)
                    Padding(
                      padding: const EdgeInsets.fromLTRB(20, 0, 20, 10),
                      child: _InspectionCard(inspection: inspection, onCancel: () => _cancel(inspection)),
                    ),
                ],
                if (past.isNotEmpty) ...[
                  const SectionHeader(title: 'Past', padding: EdgeInsets.fromLTRB(20, 18, 20, 10)),
                  for (final inspection in past)
                    Padding(
                      padding: const EdgeInsets.fromLTRB(20, 0, 20, 10),
                      child: _InspectionCard(inspection: inspection, past: true, onCancel: null),
                    ),
                ],
              ],
            ],
          ),
        ),
      ),
    );
  }
}

class _InspectionCard extends StatelessWidget {
  const _InspectionCard({required this.inspection, this.past = false, this.onCancel});
  final Inspection inspection;
  final bool past;
  final VoidCallback? onCancel;

  @override
  Widget build(BuildContext context) {
    final date = DateTime.fromMillisecondsSinceEpoch(inspection.slotStart);
    const months = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
    final listing = inspection.listing;
    return Material(
      color: Brand.paper,
      borderRadius: BorderRadius.circular(Brand.rCard),
      child: InkWell(
        onTap: listing == null
            ? null
            : () => Navigator.of(context).push(appRoute(ListingDetailScreen(listingId: listing.id))),
        borderRadius: BorderRadius.circular(Brand.rCard),
        child: Container(
          padding: const EdgeInsets.all(14),
          decoration: BoxDecoration(borderRadius: BorderRadius.circular(Brand.rCard), border: Border.all(color: Brand.line)),
          child: Row(
            children: [
              Container(
                width: 54,
                height: 58,
                decoration: BoxDecoration(
                  color: past ? Brand.mist2 : Brand.ink,
                  borderRadius: BorderRadius.circular(11),
                ),
                child: Column(
                  mainAxisAlignment: MainAxisAlignment.center,
                  children: [
                    Text('${date.day}', style: archivo(21, weight: FontWeight.w900, em: -0.02, height: 1, color: past ? Brand.muted : Brand.paper)),
                    Text(months[date.month - 1], style: inter(8.5, weight: FontWeight.w700, color: past ? Brand.muted : Brand.paper.withValues(alpha: 0.7), em: 0.08)),
                  ],
                ),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(listing?.title ?? 'Rental inspection', style: inter(13.5, weight: FontWeight.w700), maxLines: 1, overflow: TextOverflow.ellipsis),
                    const SizedBox(height: 3),
                    Text(
                      '${formatDayTime(inspection.slotStart)}${listing != null ? ' · ${listing.suburb}' : ''}',
                      style: inter(11.5, color: Brand.muted),
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                    ),
                    const SizedBox(height: 6),
                    Row(
                      children: [
                        BadgePill(
                          inspection.status == 'cancelled' ? 'Cancelled' : past ? 'Completed' : 'Confirmed',
                          tone: inspection.status == 'cancelled' ? BadgeTone.red : past ? BadgeTone.neutral : BadgeTone.green,
                        ),
                        if (inspection.other != null) ...[
                          const SizedBox(width: 6),
                          Text('with ${inspection.other!.firstName}', style: inter(10.5, color: Brand.muted)),
                        ],
                      ],
                    ),
                  ],
                ),
              ),
              if (onCancel != null && !past)
                PopupMenuButton<String>(
                  icon: const Icon(Icons.more_horiz_rounded, size: 20, color: Brand.muted),
                  color: Brand.paper,
                  shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12), side: const BorderSide(color: Brand.line)),
                  onSelected: (v) {
                    if (v == 'cancel') onCancel!();
                  },
                  itemBuilder: (_) => const [PopupMenuItem(value: 'cancel', child: Text('Cancel inspection'))],
                ),
            ],
          ),
        ),
      ),
    );
  }
}
