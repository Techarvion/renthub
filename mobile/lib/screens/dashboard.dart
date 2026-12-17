import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import 'package:url_launcher/url_launcher.dart';

import '../api.dart';
import '../config.dart';
import '../models.dart';
import '../payments.dart';
import '../state.dart';
import '../theme.dart';
import '../widgets/common.dart';
import '../widgets/share_sheet.dart';
import 'admin_sync.dart';
import 'listing_wizard.dart';
import 'listing_detail.dart';

/// Landlord / agent dashboard: stats, segmented listings and create CTA.
class DashboardScreen extends StatefulWidget {
  const DashboardScreen({super.key});

  @override
  State<DashboardScreen> createState() => _DashboardScreenState();
}

class _DashboardScreenState extends State<DashboardScreen> {
  List<Listing> _listings = const [];
  int _enquiries = 0;
  bool _loading = true;
  bool _paidAddons = false;
  bool _mobilePay = false;
  String? _error;
  int _tab = 0;

  /// Purchases can be made either through the sandbox one-step add-ons or the
  /// native Stripe PaymentSheet (live mode).
  bool get _canBuy => _paidAddons || _mobilePay;

  @override
  void initState() {
    super.initState();
    Future.microtask(_load);
  }

  Future<void> _load() async {
    final state = context.read<AppState>();
    if (!state.isLoggedIn) {
      setState(() => _loading = false);
      return;
    }
    try {
      final results = await Future.wait([
        state.api.myListings(),
        state.api.conversations().catchError((_) => <Conversation>[]),
        state.api.paymentCapabilities().catchError((_) => <String, dynamic>{}),
      ]);
      if (!mounted) return;
      final caps = results[2] as Map<String, dynamic>;
      setState(() {
        _listings = results[0] as List<Listing>;
        _enquiries = (results[1] as List<Conversation>).length;
        _paidAddons = caps['paidAddons'] == true;
        _mobilePay = MobilePayments.available(caps);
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

  // PRD 4.3 statuses: Active / Pending Review / Deposit Taken / Rented / Expired / Rejected.
  List<Listing> get _active => _listings.where((l) => l.status == 'active').toList();
  List<Listing> get _pending => _listings.where((l) => l.status == 'draft' || l.status == 'pending' || l.status == 'pending_review' || l.status == 'rejected').toList();
  List<Listing> get _rented => _listings.where((l) => l.status == 'rented' || l.status == 'leased' || l.status == 'deposit_taken').toList();
  List<Listing> get _expired => _listings.where((l) => l.status == 'expired' || l.status == 'archived').toList();
  int get _views => _listings.fold<int>(0, (sum, l) => sum + l.views);

  List<Listing> get _visible => switch (_tab) {
        1 => _pending,
        2 => _rented,
        3 => _expired,
        _ => _active,
      };

  Future<void> _markRented(Listing listing) async {
    try {
      await context.read<AppState>().api.markLeased(listing.id);
      if (mounted) {
        showToast(context, 'Marked as Rented — it stays visible for the grace period, then expires.');
        _load();
      }
    } on ApiException catch (e) {
      if (mounted) showToast(context, e.message);
    }
  }

  Future<void> _markDeposit(Listing listing) async {
    try {
      await context.read<AppState>().api.updateListing(listing.id, {'status': 'deposit_taken'});
      if (mounted) {
        showToast(context, 'Marked as Deposit Taken — it stays visible for the grace period.');
        _load();
      }
    } on ApiException catch (e) {
      if (mounted) showToast(context, e.message);
    }
  }

  Future<void> _reopen(Listing listing) async {
    try {
      await context.read<AppState>().api.updateListing(listing.id, {'status': 'active'});
      if (mounted) {
        showToast(context, 'Listing is Active again.');
        _load();
      }
    } on ApiException catch (e) {
      if (mounted) showToast(context, e.message);
    }
  }

  /// Runs the native PaymentSheet and refreshes the dashboard on success.
  Future<bool> _payInApp(String kind, {String? listingId, required String success}) async {
    final api = context.read<AppState>().api;
    try {
      await MobilePayments.purchase(api, kind: kind, listingId: listingId);
      if (mounted) {
        showToast(context, success);
        _load();
      }
      return true;
    } on ApiException catch (e) {
      if (mounted && !MobilePayments.isCancellation(e)) showToast(context, e.message);
      return false;
    } catch (_) {
      if (mounted) showToast(context, 'Payment could not be completed. Please try again.');
      return false;
    }
  }

  Future<void> _renew(Listing listing) async {
    final api = context.read<AppState>().api;
    try {
      await api.renew(listing.id);
      if (mounted) {
        showToast(context, 'Listing renewed');
        _load();
      }
    } on ApiException catch (e) {
      if (!mounted) return;
      if (e.code != 'AGENT_PAYMENT_REQUIRED') {
        showToast(context, e.message);
        return;
      }
      if (!_mobilePay) {
        showToast(context, 'Agent listings renew with a new \$8 four-week credit.');
        await launchUrl(Uri.parse('${AppConfig.apiBase}/pricing/agent'), mode: LaunchMode.externalApplication);
        return;
      }
      // Buy the four-week credit in the app, then retry the renewal once.
      try {
        await MobilePayments.purchase(api, kind: 'agent_listing');
        await api.renew(listing.id);
        if (mounted) {
          showToast(context, 'Listing renewed for 28 days');
          _load();
        }
      } on ApiException catch (err) {
        if (mounted && !MobilePayments.isCancellation(err)) showToast(context, err.message);
      } catch (_) {
        if (mounted) showToast(context, 'Payment could not be completed. Please try again.');
      }
    }
  }

  Future<void> _feature(Listing listing) async {
    if (_mobilePay) {
      await _payInApp('featured_badge', listingId: listing.id, success: 'Featured badge added for 7 days');
      return;
    }
    try {
      await context.read<AppState>().api.featureListing(listing.id);
      if (mounted) {
        showToast(context, 'Featured badge added for 7 days');
        _load();
      }
    } on ApiException catch (e) {
      if (mounted) showToast(context, e.message);
    }
  }

  Future<void> _agentBadge() async {
    if (_mobilePay) {
      await _payInApp('agent_badge', success: 'Agent badge added for 7 days');
      return;
    }
    try {
      await context.read<AppState>().api.buyAgentBadge();
      if (mounted) {
        showToast(context, 'Agent badge added for 7 days');
        _load();
      }
    } on ApiException catch (e) {
      if (mounted) showToast(context, e.message);
    }
  }

  Future<void> _boost(Listing listing) async {
    if (_mobilePay) {
      await _payInApp('boost', listingId: listing.id, success: 'Premium Boost applied');
      return;
    }
    try {
      await context.read<AppState>().api.boost(listing.id);
      if (mounted) {
        showToast(context, 'Listing boosted to the top of the feed');
        _load();
      }
    } on ApiException catch (e) {
      if (mounted) showToast(context, e.message);
    }
  }

  @override
  Widget build(BuildContext context) {
    final state = context.watch<AppState>();
    return Scaffold(
      backgroundColor: Brand.mist,
      body: SafeArea(
        bottom: false,
        child: RefreshIndicator(
          color: Brand.pink,
          onRefresh: _load,
          child: ListView(
            padding: const EdgeInsets.fromLTRB(0, 0, 0, 28),
            children: [
              ScreenHeader(
                title: 'Dashboard',
                subtitle: state.user?.isAgent == true ? 'Agent rent roll' : 'Your listings',
                actions: const [],
              ),
              Padding(
                padding: const EdgeInsets.fromLTRB(20, 4, 20, 0),
                child: Row(
                  children: [
                    Expanded(
                      child: Text('G’day${state.user?.firstNameOnly.isNotEmpty == true ? ', ${state.user!.firstNameOnly}' : ''}.', style: T.h1),
                    ),
                    AppButton(
                      label: 'New listing',
                      icon: Icons.add_rounded,
                      variant: AppButtonVariant.accent,
                      expand: false,
                      height: 44,
                      small: true,
                      onPressed: () async {
                        await Navigator.of(context).push(appRoute(const CreateListingScreen()));
                        if (mounted) _load();
                      },
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 16),
              if (state.user?.isAgent == true && _canBuy)
                Padding(
                  padding: const EdgeInsets.fromLTRB(20, 0, 20, 12),
                  child: OutlinedButton.icon(
                    onPressed: _agentBadge,
                    icon: const Icon(Icons.workspace_premium_outlined, size: 18),
                    label: const Text('Agent badge  ·  \$8 / 7 days'),
                    style: OutlinedButton.styleFrom(
                      foregroundColor: Brand.pinkDeep,
                      side: const BorderSide(color: Brand.line),
                      minimumSize: const Size.fromHeight(42),
                    ),
                  ),
                ),
              Padding(
                padding: const EdgeInsets.symmetric(horizontal: 20),
                child: Row(
                  children: [
                    Expanded(child: _StatCard(label: 'Active', value: _loading ? 'N/A' : '${_active.length}', caption: 'live listings')),
                    const SizedBox(width: 10),
                    Expanded(child: _StatCard(label: 'Views', value: _loading ? 'N/A' : '$_views', caption: 'all listings')),
                    const SizedBox(width: 10),
                    Expanded(child: _StatCard(label: 'Enquiries', value: _loading ? 'N/A' : '$_enquiries', caption: 'conversations')),
                  ],
                ),
              ),
              if (state.user?.isAdmin == true) ...[
                const SizedBox(height: 14),
                Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 20),
                  child: Material(
                    color: Brand.ink,
                    borderRadius: BorderRadius.circular(Brand.rCard),
                    child: InkWell(
                      onTap: () => Navigator.of(context).push(appRoute(const AdminSyncScreen())),
                      borderRadius: BorderRadius.circular(Brand.rCard),
                      child: Padding(
                        padding: const EdgeInsets.all(14),
                        child: Row(
                          children: [
                            const Icon(Icons.sync_rounded, color: Brand.paper, size: 20),
                            const SizedBox(width: 10),
                            Expanded(
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Text('Facebook sync', style: inter(13.5, weight: FontWeight.w700, color: Brand.paper)),
                                  Text('Review group posts waiting for approval', style: inter(11.5, color: Brand.paper.withValues(alpha: 0.66))),
                                ],
                              ),
                            ),
                            const Icon(Icons.arrow_forward_rounded, size: 18, color: Brand.paper),
                          ],
                        ),
                      ),
                    ),
                  ),
                ),
              ],
              const SizedBox(height: 20),
              Padding(
                padding: const EdgeInsets.symmetric(horizontal: 20),
                child: Container(
                  height: 42,
                  padding: const EdgeInsets.all(4),
                  decoration: BoxDecoration(color: Brand.mist2, borderRadius: BorderRadius.circular(Brand.rPill)),
                  child: Row(
                    children: [
                      _tabButton('Active', 0, _active.length),
                      _tabButton('Pending', 1, _pending.length),
                      _tabButton('Rented', 2, _rented.length),
                      _tabButton('Expired', 3, _expired.length),
                    ],
                  ),
                ),
              ),
              const SizedBox(height: 12),
              if (_loading)
                const Padding(
                  padding: EdgeInsets.all(20),
                  child: Column(
                    children: [
                      ListingCardSkeleton(compact: true),
                      SizedBox(height: 16),
                      ListingCardSkeleton(compact: true),
                    ],
                  ),
                )
              else if (_error != null)
                ErrorState(message: _error!, onRetry: _load)
              else if (_visible.isEmpty)
                EmptyState(
                  icon: Icons.home_work_outlined,
                  title: switch (_tab) {
                    1 => 'Nothing waiting for review',
                    2 => 'Nothing deposit-taken or rented',
                    3 => 'Nothing expired',
                    _ => 'No active listings',
                  },
                  body: 'Publish a listing and it will show up here with views and enquiries. New listings are reviewed by an admin before they go live.',
                  actionLabel: 'List a Property',
                  onAction: () async {
                    await Navigator.of(context).push(appRoute(const CreateListingScreen()));
                    if (mounted) _load();
                  },
                )
              else
                for (final listing in _visible)
                  Padding(
                    padding: const EdgeInsets.fromLTRB(20, 0, 20, 10),
                    child: _ListingRow(
                      listing: listing,
                      paidAddons: _canBuy,
                      onTap: () => Navigator.of(context).push(appRoute(ListingDetailScreen(listingId: listing.id, preview: listing))),
                      onLease: () => _markRented(listing),
                      onDeposit: () => _markDeposit(listing),
                      onReopen: () => _reopen(listing),
                      onRenew: () => _renew(listing),
                      onBoost: () => _boost(listing),
                      onFeature: () => _feature(listing),
                      onShare: () => ShareSheet.show(context, listingId: listing.id, listingTitle: listing.title),
                    ),
                  ),
              if (_canBuy) ...[
                const SizedBox(height: 10),
                Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 20),
                  child: Container(
                    padding: const EdgeInsets.all(18),
                    decoration: BoxDecoration(color: Brand.paper, borderRadius: BorderRadius.circular(Brand.rCard), border: Border.all(color: Brand.line)),
                    child: Row(
                      children: [
                        Container(
                          width: 40,
                          height: 40,
                          decoration: BoxDecoration(color: Brand.pinkSoft, borderRadius: BorderRadius.circular(11)),
                          child: const Icon(Icons.campaign_outlined, size: 20, color: Brand.pinkDeep),
                        ),
                        const SizedBox(width: 12),
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text('Want more enquiries?', style: inter(13.5, weight: FontWeight.w700)),
                              const SizedBox(height: 2),
                              Text('Featured listings get up to 3× the views for \$8.', style: inter(11.5, color: Brand.muted)),
                            ],
                          ),
                        ),
                      ],
                    ),
                  ),
                ),
              ],
            ],
          ),
        ),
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
            '$label${count > 0 ? ' $count' : ''}',
            style: inter(12.5, weight: selected ? FontWeight.w700 : FontWeight.w500, color: selected ? Brand.ink : Brand.muted),
          ),
        ),
      ),
    );
  }
}

class _StatCard extends StatelessWidget {
  const _StatCard({required this.label, required this.value, required this.caption});
  final String label;
  final String value;
  final String caption;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.fromLTRB(12, 14, 12, 14),
      decoration: BoxDecoration(color: Brand.paper, borderRadius: BorderRadius.circular(Brand.rCard), border: Border.all(color: Brand.line)),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(label.toUpperCase(), style: inter(9.5, weight: FontWeight.w700, color: Brand.muted, em: 0.08)),
          const SizedBox(height: 4),
          Text(value, style: archivo(24, weight: FontWeight.w900, em: -0.02, height: 1)),
          const SizedBox(height: 3),
          Text(caption, style: inter(9.5, color: Brand.muted), maxLines: 1, overflow: TextOverflow.ellipsis),
        ],
      ),
    );
  }
}

class _ListingRow extends StatelessWidget {
  const _ListingRow({
    required this.listing,
    this.paidAddons = false,
    required this.onTap,
    required this.onLease,
    required this.onDeposit,
    required this.onReopen,
    required this.onRenew,
    required this.onBoost,
    required this.onFeature,
    required this.onShare,
  });

  final Listing listing;
  final bool paidAddons;
  final VoidCallback onTap;
  final VoidCallback onLease;
  final VoidCallback onDeposit;
  final VoidCallback onReopen;
  final VoidCallback onRenew;
  final VoidCallback onBoost;
  final VoidCallback onFeature;
  final VoidCallback onShare;
  int get _graceHours {
    final until = listing.isDepositTaken ? listing.depositUntil : listing.rentedUntil;
    if (until == null) return 0;
    final ms = until - DateTime.now().millisecondsSinceEpoch;
    return ms <= 0 ? 0 : (ms / 3600000).ceil();
  }
  String get _subtitle {
    final base = '${listing.views} views · ${listing.suburb}';
    if (listing.isDepositTaken) {
      return '${listing.statusLabel}${_graceHours > 0 ? ' · leaves feed in ${_graceHours}h' : ''} · $base';
    }
    if (listing.isRented) {
      return '${listing.statusLabel}${_graceHours > 0 ? ' · leaves feed in ${_graceHours}h' : ''} · $base';
    }
    return base;
  }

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
          decoration: BoxDecoration(borderRadius: BorderRadius.circular(Brand.rCard), border: Border.all(color: Brand.line)),
          child: Row(
            children: [
              SizedBox(width: 78, height: 70, child: AppImage(url: listing.coverPhoto, radius: BorderRadius.circular(10))),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      children: [
                        Text(listing.rentLabel, style: inter(15, weight: FontWeight.w800)),
                        Text(listing.wkSuffix, style: inter(11, color: Brand.muted)),
                        const Spacer(),
                        if (listing.premium && listing.status == 'active') const BadgePill('Featured', tone: BadgeTone.dark),
                        if (listing.isDepositTaken) const BadgePill('Deposit Taken', tone: BadgeTone.amber),
                        if (listing.isRented) const BadgePill('Rented', tone: BadgeTone.amber),
                        if (listing.isPendingReview) const BadgePill('Pending Review', tone: BadgeTone.amber),
                        if (listing.isExpired) const BadgePill('Expired', tone: BadgeTone.neutral),
                        if (listing.isRejected) const BadgePill('Rejected', tone: BadgeTone.red),
                        if (listing.isArchived) const BadgePill('Archived', tone: BadgeTone.neutral),
                        if (listing.status == 'draft') const BadgePill('Draft', tone: BadgeTone.neutral),
                      ],
                    ),
                    const SizedBox(height: 2),
                    Text(listing.title, style: inter(13, weight: FontWeight.w600), maxLines: 1, overflow: TextOverflow.ellipsis),
                    const SizedBox(height: 3),
                    Text(_subtitle, style: inter(10.5, color: Brand.muted)),
                  ],
                ),
              ),
              PopupMenuButton<String>(
                icon: const Icon(Icons.more_horiz_rounded, size: 20, color: Brand.muted),
                tooltip: 'Listing actions',
                color: Brand.paper,
                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12), side: const BorderSide(color: Brand.line)),
                onSelected: (value) {
                  switch (value) {
                    case 'deposit':
                      onDeposit();
                    case 'lease':
                      onLease();
                    case 'reopen':
                      onReopen();
                    case 'renew':
                      onRenew();
                    case 'feature':
                      onFeature();
                    case 'boost':
                      onBoost();
                    case 'share':
                      onShare();
                  }
                },
                itemBuilder: (context) => [
                  if (listing.status == 'active') ...const [
                    PopupMenuItem(value: 'deposit', child: Text('Mark Deposit Taken')),
                    PopupMenuItem(value: 'lease', child: Text('Mark as Rented')),
                  ],
                  if (listing.isDepositTaken) ...const [
                    PopupMenuItem(value: 'lease', child: Text('Mark as Rented')),
                    PopupMenuItem(value: 'reopen', child: Text('Reopen as Active')),
                  ],
                  if (listing.isRented) const PopupMenuItem(value: 'reopen', child: Text('Reopen as Active')),
                  if (listing.status == 'active' || listing.isExpired) const PopupMenuItem(value: 'renew', child: Text('Renew listing')),
                  if (paidAddons && listing.status == 'active') ...const [
                    PopupMenuItem(value: 'feature', child: Text('Feature for \$8 / 7 days')),
                    PopupMenuItem(value: 'boost', child: Text('Boost for \$19.99')),
                  ],
                  if (listing.isPublic) const PopupMenuItem(value: 'share', child: Text('Share')),
                ],
              ),
            ],
          ),
        ),
      ),
    );
  }
}
