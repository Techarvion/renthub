import 'dart:async';

import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../api.dart';
import '../models.dart';
import '../state.dart';
import '../theme.dart';
import '../widgets/brand.dart';
import '../widgets/common.dart';
import '../widgets/listing_card.dart';
import 'auth.dart';
import 'enquiries.dart';
import 'listing_wizard.dart';
import 'shell.dart';
import 'saved.dart';
import 'listing_detail.dart';
import 'notifications.dart';

/// Home feed: greeting + location, search, quick filters, listing cards and
/// the "Fresh from the Facebook group" synced section.
class HomeScreen extends StatefulWidget {
  const HomeScreen({super.key, this.onOpenTab, this.qaRevealSynced = false});
  final void Function(int index)? onOpenTab;

  /// QA screenshot helper: scroll the feed to the Facebook-group section once
  /// it has loaded. Never set in the shipped app.
  final bool qaRevealSynced;

  @override
  State<HomeScreen> createState() => HomeScreenState();
}

class HomeScreenState extends State<HomeScreen> {
  List<Listing> _feed = const [];
  List<Listing> _featured = const [];
  List<Listing> _synced = const [];
  final _reel = PageController(viewportFraction: 0.88);
  Timer? _reelTimer;
  bool _loading = true;
  String? _error;
  String _quick = 'All';
  final _syncedKey = GlobalKey();

  static const _quickOptions = ['All', 'Houses', 'Units', 'Granny flat', 'Studio', 'Room', 'Sharehouse', 'Under \$700', 'Pets ok'];

  @override
  void initState() {
    super.initState();
    Future.microtask(_load);
    _reelTimer = Timer.periodic(const Duration(seconds: 4), (_) {
      if (!mounted || !_reel.hasClients || _featured.length < 2) return;
      final next = ((_reel.page ?? 0).round() + 1) % _featured.length;
      _reel.animateToPage(next, duration: const Duration(milliseconds: 650), curve: Curves.easeInOutCubic);
    });
  }

  @override
  void dispose() {
    _reelTimer?.cancel();
    _reel.dispose();
    super.dispose();
  }

  Future<void> refresh() => _load(silent: true);

  Future<void> _load({bool silent = false}) async {
    if (!mounted) return;
    if (!silent) setState(() => _loading = true);
    final api = context.read<AppState>().api;
    final query = <String, String>{'limit': '40'};
    switch (_quick) {
      case 'Houses':
        query['propertyType'] = 'house';
      case 'Units':
        query['propertyType'] = 'unit';
      case 'Granny flat':
        query['propertyType'] = 'granny-flat';
      case 'Studio':
        query['propertyType'] = 'studio';
      case 'Room':
        query['propertyType'] = 'room';
      case 'Sharehouse':
        query['propertyType'] = 'sharehouse';
      case 'Under \$700':
        query['maxRent'] = '700';
      case 'Pets ok':
        query['petFriendly'] = '1';
    }
    try {
      final all = await api.listings(query);
      final native = all.listings.where((l) => !l.isSynced).toList();
      final syncedFromFeed = all.listings.where((l) => l.isSynced).toList();
      List<Listing> synced = syncedFromFeed;
      try {
        final res = await api.listings({'source': 'facebook', 'limit': '8'});
        if (res.listings.isNotEmpty) synced = res.listings;
      } catch (_) {
        // Source filter lands with the v3 backend; fall back to client split.
      }
      if (!mounted) return;
      setState(() {
        _feed = native.take(12).toList();
        _featured = all.listings.where((l) => l.featured).take(8).toList();
        _synced = synced.take(6).toList();
        _loading = false;
        _error = null;
      });
      if (widget.qaRevealSynced) {
        WidgetsBinding.instance.addPostFrameCallback((_) {
          final target = _syncedKey.currentContext;
          if (target != null && mounted) {
            Scrollable.ensureVisible(target, alignment: 0.02, duration: const Duration(milliseconds: 1));
          }
        });
      }
    } on ApiException catch (e) {
      if (!mounted) return;
      setState(() {
        _loading = false;
        if (_feed.isEmpty) _error = e.message;
      });
      if (silent && _feed.isNotEmpty) showToast(context, e.message);
    }
  }

  String get _greeting {
    final hour = DateTime.now().hour;
    final part = hour < 5
        ? 'Good evening'
        : hour < 12
            ? 'Good morning'
            : hour < 17
                ? 'Good afternoon'
                : 'Good evening';
    final name = context.watch<AppState>().user?.firstNameOnly;
    return name == null || name.isEmpty ? part : '$part, $name';
  }

  void _openProfile() => widget.onOpenTab?.call(4);
  void _openBrowse() => widget.onOpenTab?.call(1);
  void _openSwipe() => widget.onOpenTab?.call(2);

  void _openSaved() {
    Navigator.of(context).push(appRoute(const SavedHomesScreen()));
  }

  void _openDetail(Listing listing) {
    Navigator.of(context).push(appRoute(ListingDetailScreen(listingId: listing.id, preview: listing)));
  }

  void _openCreate() {
    final state = context.read<AppState>();
    if (!state.isLoggedIn) {
      Navigator.of(context).push(appRoute(const AuthScreen(mode: AuthMode.register, role: 'landlord')));
      return;
    }
    if (!state.canList) {
      showToast(context, 'Only landlord and agent accounts can publish listings.');
      return;
    }
    Navigator.of(context).push(appRoute(const CreateListingScreen()));
  }

  Future<void> _openPostNeed() async {
    final state = context.read<AppState>();
    if (!state.isLoggedIn) {
      Navigator.of(context).push(appRoute(const AuthScreen(
        mode: AuthMode.register,
        role: 'tenant',
        next: RootShell(initialIndex: 3, autoComposeTenantRequest: true),
      )));
      return;
    }
    if (!state.canPostNeed) {
      showToast(context, 'Tenant requests are for tenant accounts only.');
      return;
    }
    final created = await showModalBottomSheet<TenantPost>(
      context: context,
      isScrollControlled: true,
      backgroundColor: Brand.paper,
      shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(22))),
      builder: (_) => const TenantRequestSheet(),
    );
    if (created != null && mounted) {
      showToast(context, 'Your tenant request is live. Verified landlords can now message you.');
      widget.onOpenTab?.call(3);
    }
  }

  @override
  Widget build(BuildContext context) {
    final state = context.watch<AppState>();
    return SafeArea(
      bottom: false,
      child: RefreshIndicator(
        color: Brand.pink,
        backgroundColor: Brand.paper,
        onRefresh: () => _load(silent: true),
        child: ListView(
          physics: const AlwaysScrollableScrollPhysics(),
          padding: const EdgeInsets.only(bottom: 28),
          children: [
            _Header(
              greeting: _greeting,
              user: state.user,
              unread: state.unreadNotifications,
              onProfile: _openProfile,
              onSaved: _openSaved,
              onNotifications: () => Navigator.of(context).push(appRoute(const NotificationsScreen())),
              onLocation: _openBrowse,
            ),
            _SearchBar(onTap: _openBrowse),
            const SizedBox(height: 14),
            SizedBox(
              height: 38,
              child: ListView.separated(
                scrollDirection: Axis.horizontal,
                padding: const EdgeInsets.symmetric(horizontal: 20),
                itemCount: _quickOptions.length,
                separatorBuilder: (_, __) => const SizedBox(width: 8),
                itemBuilder: (context, i) {
                  final option = _quickOptions[i];
                  return AppChip(
                    label: option,
                    selected: _quick == option,
                    onTap: () {
                      setState(() => _quick = option);
                      _load(silent: true);
                    },
                  );
                },
              ),
            ),
            const SizedBox(height: 16),
            _SwipeCta(onTap: _openSwipe),
            const SizedBox(height: 8),
            _NoticesCta(onTap: () => widget.onOpenTab?.call(3), onPost: _openPostNeed, canPost: state.canPostNeed),
            const SizedBox(height: 22),
            if (_loading)
              const _HomeSkeleton()
            else if (_error != null)
              ErrorState(
                message: _error!,
                title: 'Can’t load listings',
                onRetry: _load,
              )
            else ...[
              if (_featured.isNotEmpty) ...[
                const SectionHeader(
                  title: 'Featured this week',
                  subtitle: 'Paid featured homes, sliding on their own or swipe across',
                  padding: EdgeInsets.fromLTRB(20, 0, 20, 12),
                ),
                SizedBox(
                  height: 380,
                  child: PageView.builder(
                    controller: _reel,
                    padEnds: false,
                    itemCount: _featured.length,
                    itemBuilder: (context, i) => Padding(
                      padding: const EdgeInsets.only(left: 20, right: 6),
                      child: ListingCard(
                        listing: _featured[i],
                        onTap: () => _openDetail(_featured[i]),
                        favourite: state.isFavourite(_featured[i].id),
                        onFavourite: () => state.toggleFavourite(_featured[i].id),
                      ),
                    ),
                  ),
                ),
                const SizedBox(height: 18),
              ],
              SectionHeader(
                title: 'Fresh on Rent Hub',
                subtitle: 'Direct from Sydney owners and agents',
                actionLabel: 'See all',
                onAction: _openBrowse,
              ),
              if (_feed.isEmpty)
                EmptyState(
                  icon: Icons.home_work_outlined,
                  title: 'Nothing here just yet',
                  body: 'No homes match that filter. Try a wider search.',
                  actionLabel: 'Clear filter',
                  onAction: () {
                    setState(() => _quick = 'All');
                    _load();
                  },
                )
              else ...[
                for (var i = 0; i < _feed.take(4).length; i++)
                  _FeedCard(
                    listing: _feed[i],
                    index: i,
                    state: state,
                    onOpen: _openDetail,
                  ),
                _SyncedSection(key: _syncedKey, listings: _synced, onOpen: _openDetail, state: state),
                if (_feed.length > 4) ...[
                  const SectionHeader(
                    title: 'More homes nearby',
                    subtitle: 'Keep going. Sydney has plenty on offer',
                    padding: EdgeInsets.fromLTRB(20, 10, 20, 12),
                  ),
                  for (var i = 4; i < _feed.length; i++)
                    _FeedCard(listing: _feed[i], index: i, state: state, onOpen: _openDetail),
                ],
              ],
              const SizedBox(height: 8),
              if (state.canPostNeed) ...[
                _PostNeedCta(onTap: _openPostNeed),
                const SizedBox(height: 4),
              ],
              _ListCta(canList: state.isLoggedIn && state.canList, onTap: _openCreate),
            ],
          ],
        ),
      ),
    );
  }
}

class _FeedCard extends StatelessWidget {
  const _FeedCard({required this.listing, required this.index, required this.state, required this.onOpen});

  final Listing listing;
  final int index;
  final AppState state;
  final void Function(Listing) onOpen;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.fromLTRB(20, 0, 20, 24),
      child: FadeUp(
        delay: Duration(milliseconds: 30 * index.clamp(0, 5)),
        child: ListingCard(
          listing: listing,
          onTap: () => onOpen(listing),
          favourite: state.isFavourite(listing.id),
          onFavourite: state.isLoggedIn
              ? () async {
                  try {
                    await state.toggleFavourite(listing.id);
                  } on ApiException catch (e) {
                    if (context.mounted) showToast(context, e.message);
                  }
                }
              : () => showToast(context, 'Sign in to save homes'),
        ),
      ),
    );
  }
}

class _Header extends StatelessWidget {
  const _Header({
    required this.greeting,
    required this.user,
    required this.unread,
    required this.onProfile,
    required this.onSaved,
    required this.onNotifications,
    required this.onLocation,
  });

  final String greeting;
  final User? user;
  final int unread;
  final VoidCallback onProfile;
  final VoidCallback onSaved;
  final VoidCallback onNotifications;
  final VoidCallback onLocation;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.fromLTRB(20, 14, 20, 0),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    const Eyebrow('Landlords & Tenants Direct'),
                    const SizedBox(height: 7),
                    Text(greeting, style: T.h2.copyWith(fontSize: 22), maxLines: 1, overflow: TextOverflow.ellipsis),
                  ],
                ),
              ),
              CircleIconButton(icon: Icons.favorite_border_rounded, onPressed: onSaved, tooltip: 'Saved homes', size: 36),
              const SizedBox(width: 6),
              Stack(
                clipBehavior: Clip.none,
                children: [
                  CircleIconButton(icon: Icons.notifications_none_rounded, onPressed: onNotifications, tooltip: 'Notifications', size: 36),
                  if (unread > 0)
                    Positioned(
                      right: 1,
                      top: 1,
                      child: Container(
                        width: 9,
                        height: 9,
                        decoration: BoxDecoration(
                          color: Brand.pink,
                          shape: BoxShape.circle,
                          border: Border.all(color: Brand.mist, width: 1.6),
                        ),
                      ),
                    ),
                ],
              ),
              const SizedBox(width: 6),
              GestureDetector(
                onTap: onProfile,
                child: Avatar(initials: user?.initials ?? 'R', size: 36, background: Brand.ink, foreground: Brand.paper),
              ),
            ],
          ),
          const SizedBox(height: 12),
          InkWell(
            onTap: onLocation,
            borderRadius: BorderRadius.circular(Brand.rPill),
            child: Padding(
              padding: const EdgeInsets.symmetric(vertical: 2),
              child: Row(
                mainAxisSize: MainAxisSize.min,
                children: [
                  const Icon(Icons.place_rounded, size: 15, color: Brand.ink),
                  const SizedBox(width: 5),
                  Text('Sydney · All suburbs', style: inter(13, weight: FontWeight.w600)),
                  const SizedBox(width: 2),
                  const Icon(Icons.keyboard_arrow_down_rounded, size: 17, color: Brand.muted),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }
}

class _SwipeCta extends StatelessWidget {
  const _SwipeCta({required this.onTap});
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 20),
      child: Material(
        color: Brand.pinkSoft,
        borderRadius: BorderRadius.circular(Brand.rCard),
        child: InkWell(
          onTap: onTap,
          borderRadius: BorderRadius.circular(Brand.rCard),
          child: Padding(
            padding: const EdgeInsets.fromLTRB(14, 12, 12, 12),
            child: Row(
              children: [
                Container(
                  width: 38,
                  height: 38,
                  decoration: const BoxDecoration(color: Brand.pink, shape: BoxShape.circle),
                  child: const Icon(Icons.favorite_rounded, size: 18, color: Brand.paper),
                ),
                const SizedBox(width: 11),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text('Swipe your next home', style: inter(13.5, weight: FontWeight.w700, color: Brand.pinkDeep)),
                      Text('Right to save, left to pass. One card at a time.', style: inter(11, color: Brand.inkSoft)),
                    ],
                  ),
                ),
                const Icon(Icons.arrow_forward_rounded, size: 18, color: Brand.pinkDeep),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

class _SearchBar extends StatelessWidget {
  const _SearchBar({required this.onTap});
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.fromLTRB(20, 14, 20, 0),
      child: Material(
        color: Brand.paper,
        borderRadius: BorderRadius.circular(Brand.rPill),
        child: InkWell(
          onTap: onTap,
          borderRadius: BorderRadius.circular(Brand.rPill),
          child: Container(
            height: 56,
            padding: const EdgeInsets.fromLTRB(16, 0, 6, 0),
            decoration: BoxDecoration(
              borderRadius: BorderRadius.circular(Brand.rPill),
              border: Border.all(color: Brand.line),
              boxShadow: Brand.shadowSm,
            ),
            child: Row(
              children: [
                const Icon(Icons.search_rounded, size: 21, color: Brand.inkSoft),
                const SizedBox(width: 10),
                Expanded(
                  child: Text('Suburb, postcode or station', style: inter(14.5, color: Brand.muted), maxLines: 1, overflow: TextOverflow.ellipsis),
                ),
                Container(
                  width: 44,
                  height: 44,
                  decoration: const BoxDecoration(color: Brand.pink, shape: BoxShape.circle),
                  child: const Icon(Icons.arrow_forward_rounded, size: 20, color: Brand.paper),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

class _SyncedSection extends StatelessWidget {
  const _SyncedSection({super.key, required this.listings, required this.onOpen, required this.state});
  final List<Listing> listings;
  final void Function(Listing) onOpen;
  final AppState state;

  @override
  Widget build(BuildContext context) {
    return Container(
      margin: const EdgeInsets.fromLTRB(12, 0, 12, 14),
      padding: const EdgeInsets.fromLTRB(8, 18, 8, 8),
      decoration: BoxDecoration(color: Brand.paper, borderRadius: BorderRadius.circular(Brand.rHero)),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 10),
            child: Row(
              children: [
                const FbGlyph(size: 18),
                const SizedBox(width: 7),
                Expanded(child: Text('Fresh from the Facebook group', style: T.h3.copyWith(fontSize: 18))),
              ],
            ),
          ),
          Padding(
            padding: const EdgeInsets.fromLTRB(10, 4, 10, 14),
            child: Text(
              'Landlords post in the group first. We sync the good ones, admin-approved.',
              style: inter(12.5, color: Brand.muted, height: 1.4),
            ),
          ),
          if (listings.isEmpty)
            Padding(
              padding: const EdgeInsets.fromLTRB(10, 0, 10, 12),
              child: Container(
                padding: const EdgeInsets.all(14),
                decoration: BoxDecoration(color: Brand.mist, borderRadius: BorderRadius.circular(14)),
                child: Row(
                  children: [
                    const Icon(Icons.sync_rounded, size: 19, color: Brand.inkSoft),
                    const SizedBox(width: 10),
                    Expanded(
                      child: Text(
                        'The next group sync is on its way. New posts appear here after our team checks them.',
                        style: inter(12.5, color: Brand.inkSoft, height: 1.4),
                      ),
                    ),
                  ],
                ),
              ),
            )
          else
            for (var i = 0; i < listings.length; i++)
              Padding(
                padding: EdgeInsets.fromLTRB(10, 0, 10, i == listings.length - 1 ? 4 : 20),
                child: ListingCard(
                  listing: listings[i],
                  onTap: () => onOpen(listings[i]),
                  favourite: state.isFavourite(listings[i].id),
                  onFavourite: state.isLoggedIn
                      ? () async {
                          try {
                            await state.toggleFavourite(listings[i].id);
                          } on ApiException catch (e) {
                            if (context.mounted) showToast(context, e.message);
                          }
                        }
                      : () => showToast(context, 'Sign in to save homes'),
                  showSyncedAuthor: true,
                ),
              ),
        ],
      ),
    );
  }
}

class _ListCta extends StatelessWidget {
  const _ListCta({required this.canList, required this.onTap});
  final bool canList;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return Container(
      margin: const EdgeInsets.fromLTRB(20, 10, 20, 0),
      padding: const EdgeInsets.all(24),
      decoration: BoxDecoration(color: Brand.ink, borderRadius: BorderRadius.circular(Brand.rHero)),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text('List a property.\nKeep the fees.', style: archivo(27, weight: FontWeight.w900, em: -0.03, height: 1.02, color: Brand.paper)),
          const SizedBox(height: 10),
          Text(
            'Owners save \$4,000–\$5,000 a year in letting fees. Post it yourself in about five minutes.',
            style: inter(13.5, height: 1.5, color: Brand.paper.withValues(alpha: 0.7)),
          ),
          const SizedBox(height: 18),
          AppButton(
            label: 'List a Property',
            icon: Icons.add_rounded,
            variant: AppButtonVariant.accent,
            expand: false,
            height: 48,
            small: true,
            onPressed: onTap,
          ),
        ],
      ),
    );
  }
}

class _HomeSkeleton extends StatelessWidget {
  const _HomeSkeleton();

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 20),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const SkeletonBox(width: 180, height: 26, radius: 6),
          const SizedBox(height: 8),
          const SkeletonBox(width: 240, height: 14, radius: 6),
          const SizedBox(height: 20),
          for (var i = 0; i < 3; i++) ...[
            const AspectRatio(aspectRatio: 4 / 3, child: SkeletonBox(radius: Brand.rCard)),
            const SizedBox(height: 12),
            const SkeletonBox(width: 110, height: 24, radius: 6),
            const SizedBox(height: 8),
            const SkeletonBox(width: 230, height: 16, radius: 6),
            const SizedBox(height: 22),
          ],
        ],
      ),
    );
  }
}

class _PostNeedCta extends StatelessWidget {
  const _PostNeedCta({required this.onTap});
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return Container(
      margin: const EdgeInsets.fromLTRB(20, 10, 20, 0),
      padding: const EdgeInsets.all(24),
      decoration: BoxDecoration(color: Brand.pink, borderRadius: BorderRadius.circular(Brand.rHero)),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text('Post what I need.\nLet landlords find you.', style: archivo(27, weight: FontWeight.w900, em: -0.03, height: 1.02, color: Brand.paper)),
          const SizedBox(height: 10),
          Text(
            'Tell Sydney landlords what you are looking for in 40 words. Verified owners message you directly.',
            style: inter(13.5, height: 1.5, color: Brand.paper.withValues(alpha: 0.85)),
          ),
          const SizedBox(height: 18),
          AppButton(
            label: 'Post what I need',
            icon: Icons.add_rounded,
            variant: AppButtonVariant.secondary,
            expand: false,
            height: 48,
            small: true,
            onPressed: onTap,
          ),
        ],
      ),
    );
  }
}

class _NoticesCta extends StatelessWidget {
  const _NoticesCta({required this.onTap, required this.onPost, required this.canPost});
  final VoidCallback onTap;
  final VoidCallback onPost;
  final bool canPost;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 20),
      child: Material(
        color: Brand.paper,
        borderRadius: BorderRadius.circular(Brand.rCard),
        child: InkWell(
          onTap: onTap,
          borderRadius: BorderRadius.circular(Brand.rCard),
          child: Container(
            padding: const EdgeInsets.fromLTRB(14, 12, 12, 12),
            decoration: BoxDecoration(
              borderRadius: BorderRadius.circular(Brand.rCard),
              border: Border.all(color: Brand.line),
            ),
            child: Row(
              children: [
                Container(
                  width: 38,
                  height: 38,
                  decoration: const BoxDecoration(color: Brand.pinkSoft, shape: BoxShape.circle),
                  child: const Icon(Icons.group_outlined, size: 18, color: Brand.pinkDeep),
                ),
                const SizedBox(width: 11),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text('Tenant requests', style: inter(13.5, weight: FontWeight.w700, color: Brand.ink)),
                      Text('See what renters are asking for across Sydney.', style: inter(11, color: Brand.inkSoft)),
                    ],
                  ),
                ),
                if (canPost)
                  TextButton(
                    onPressed: onPost,
                    style: TextButton.styleFrom(
                      foregroundColor: Brand.pinkDeep,
                      padding: const EdgeInsets.symmetric(horizontal: 8),
                      minimumSize: const Size(0, 34),
                      textStyle: inter(12, weight: FontWeight.w800),
                    ),
                    child: const Text('Post'),
                  )
                else
                  const Icon(Icons.arrow_forward_rounded, size: 18, color: Brand.pinkDeep),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
