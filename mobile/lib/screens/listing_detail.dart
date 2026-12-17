import 'package:flutter/material.dart';
import 'package:just_audio/just_audio.dart';
import 'package:provider/provider.dart';
import 'package:url_launcher/url_launcher.dart';

import '../api.dart';
import '../config.dart';
import '../models.dart';
import '../state.dart';
import '../theme.dart';
import '../widgets/brand.dart';
import '../widgets/common.dart';
import '../widgets/listing_card.dart';
import '../widgets/share_sheet.dart';
import 'auth.dart';
import 'chat.dart';

/// Listing detail: gallery, price + facts, description, soundtrack, inspection
/// times, owner card, safety note, similar homes and the sticky action bar.
class ListingDetailScreen extends StatefulWidget {
  const ListingDetailScreen({super.key, required this.listingId, this.preview, this.autoShare = false});

  final String listingId;
  final Listing? preview;
  final bool autoShare;

  @override
  State<ListingDetailScreen> createState() => _ListingDetailScreenState();
}

class _ListingDetailScreenState extends State<ListingDetailScreen> {
  Listing? _listing;
  bool _loading = true;
  String? _error;
  int _photo = 0;
  List<Slot> _slots = const [];
  bool _slotsLoading = true;
  List<Listing> _similar = const [];
  bool _autoShared = false;

  final _pageController = PageController();
  AudioPlayer? _player;
  bool _playing = false;
  bool _audioLoading = false;

  @override
  void initState() {
    super.initState();
    _listing = widget.preview;
    _loading = widget.preview == null;
    Future.microtask(_load);
  }

  @override
  void dispose() {
    _player?.dispose();
    _pageController.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    final api = context.read<AppState>().api;
    try {
      final listing = await api.listing(widget.listingId);
      if (!mounted) return;
      setState(() {
        _listing = listing;
        _loading = false;
        _error = null;
      });
      _loadSlots(listing.id);
      _loadSimilar(listing);
      if (widget.autoShare && !_autoShared) {
        _autoShared = true;
        WidgetsBinding.instance.addPostFrameCallback((_) {
          if (mounted) ShareSheet.show(context, listingId: listing.id, listingTitle: listing.title);
        });
      }
    } on ApiException catch (e) {
      if (!mounted) return;
      if (_listing == null) {
        setState(() {
          _loading = false;
          _error = e.message;
        });
      } else {
        showToast(context, e.message);
      }
    }
  }

  Future<void> _loadSlots(String listingId) async {
    try {
      final slots = await context.read<AppState>().api.slots(listingId);
      if (!mounted) return;
      setState(() {
        _slots = slots.where((s) => !s.booked).take(3).toList();
        _slotsLoading = false;
      });
    } catch (_) {
      if (mounted) setState(() => _slotsLoading = false);
    }
  }

  Future<void> _loadSimilar(Listing listing) async {
    try {
      final res = await context.read<AppState>().api.listings({
        'limit': '8',
        'maxRent': '${listing.rentDollars + 450}',
      });
      if (!mounted) return;
      setState(() {
        _similar = res.listings.where((l) => l.id != listing.id).take(6).toList();
      });
    } catch (_) {}
  }

  Future<void> _toggleFavourite() async {
    final state = context.read<AppState>();
    final listing = _listing;
    if (listing == null) return;
    if (!state.isLoggedIn) {
      _requireAuth('Sign in to save this home');
      return;
    }
    try {
      await state.toggleFavourite(listing.id);
      if (mounted) showToast(context, state.isFavourite(listing.id) ? 'Saved to your shortlist' : 'Removed from saved');
    } on ApiException catch (e) {
      if (mounted) showToast(context, e.message);
    }
  }

  void _requireAuth(String message) {
    showToast(context, message);
    Navigator.of(context).push(appRoute(const AuthScreen(mode: AuthMode.login)));
  }

  Future<void> _messageOwner() async {
    final listing = _listing;
    if (listing == null) return;
    final state = context.read<AppState>();
    if (!state.isLoggedIn) {
      _requireAuth('Sign in to message the landlord');
      return;
    }
    try {
      final conv = await state.api.startConversation(listingId: listing.id);
      if (!mounted) return;
      Navigator.of(context).push(appRoute(ChatScreen(conversation: conv)));
    } on ApiException catch (e) {
      if (mounted) showToast(context, e.message);
    }
  }

  void _callOwner() {
    final listing = _listing;
    if (listing == null) return;
    showAppSheet(
      context,
      Padding(
        padding: const EdgeInsets.fromLTRB(20, 8, 20, 20),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const SheetHandle(),
            Text('Call ${listing.ownerName.split(' ').first}', style: T.h2),
            const SizedBox(height: 8),
            Text(
              'Owner numbers are shared once you’ve messaged them. It keeps spam calls off good landlords.',
              style: inter(14, height: 1.5, color: Brand.muted),
            ),
            const SizedBox(height: 20),
            AppButton(
              label: 'Message instead',
              icon: Icons.chat_bubble_outline_rounded,
              variant: AppButtonVariant.accent,
              onPressed: () {
                Navigator.of(context).pop();
                _messageOwner();
              },
            ),
          ],
        ),
      ),
    );
  }

  Future<void> _book(Slot slot) async {
    final state = context.read<AppState>();
    final listing = _listing;
    if (listing == null) return;
    if (!state.isLoggedIn) {
      _requireAuth('Sign in to book an inspection');
      return;
    }
    try {
      await state.api.bookInspection(listing.id, slot.start);
      if (!mounted) return;
      showToast(context, 'Inspection booked: ${formatDayTime(slot.start)}');
      setState(() => _slots = _slots.where((s) => s.start != slot.start).toList());
    } on ApiException catch (e) {
      if (mounted) showToast(context, e.message);
    }
  }

  Future<void> _report() async {
    final listing = _listing;
    if (listing == null) return;
    const reasons = ['Scam or fake listing', 'Price looks wrong', 'Already rented', 'Discriminatory language', 'Something else'];
    final api = context.read<AppState>().api;
    final chosen = await showModalBottomSheet<String>(
      context: context,
      backgroundColor: Brand.paper,
      barrierColor: Brand.ink.withValues(alpha: 0.38),
      shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(Brand.rSheet))),
      builder: (context) => SafeArea(
        top: false,
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            const SheetHandle(),
            Padding(
              padding: const EdgeInsets.fromLTRB(20, 4, 20, 8),
              child: Align(alignment: Alignment.centerLeft, child: Text('Report this listing', style: T.h2)),
            ),
            for (final reason in reasons)
              ListTile(
                title: Text(reason, style: inter(14.5)),
                trailing: const Icon(Icons.chevron_right_rounded, size: 18, color: Brand.muted),
                onTap: () => Navigator.of(context).pop(reason),
              ),
            const SizedBox(height: 10),
          ],
        ),
      ),
    );
    if (chosen == null) return;
    try {
      await api.reportListing(listing.id, chosen);
      if (mounted) showToast(context, 'Thanks. Our team will review this listing.');
    } on ApiException catch (e) {
      if (mounted) showToast(context, e.message);
    }
  }

  Future<void> _toggleMusic() async {
    final music = _listing?.music;
    if (music == null) return;
    if (_player == null) {
      setState(() => _audioLoading = true);
      final player = AudioPlayer();
      try {
        await player.setUrl(AppConfig.media(music.url));
        player.playerStateStream.listen((state) {
          if (!mounted) return;
          if (state.processingState == ProcessingState.completed) {
            player.pause();
            player.seek(Duration.zero);
            setState(() => _playing = false);
          }
        });
        _player = player;
      } catch (_) {
        await player.dispose();
        if (mounted) {
          setState(() => _audioLoading = false);
          showToast(context, 'That soundtrack could not be played.');
        }
        return;
      }
      if (!mounted) return;
      setState(() => _audioLoading = false);
    }
    final player = _player!;
    if (_playing) {
      await player.pause();
      if (mounted) setState(() => _playing = false);
    } else {
      try {
        await player.play();
        if (mounted) setState(() => _playing = true);
      } catch (_) {
        if (mounted) showToast(context, 'Tap again to allow audio playback.');
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final listing = _listing;
    if (_loading && listing == null) return const _DetailSkeleton();
    if (_error != null && listing == null) {
      return Scaffold(
        backgroundColor: Brand.mist,
        appBar: AppBar(title: const Text('Listing')),
        body: ErrorState(message: _error!, onRetry: _load),
      );
    }
    if (listing == null) return const SizedBox.shrink();

    final state = context.watch<AppState>();
    final isSaved = state.isFavourite(listing.id);
    final photos = listing.photos.isEmpty ? <String>[] : listing.photos.take(6).toList();

    return Scaffold(
      backgroundColor: Brand.mist,
      body: CustomScrollView(
        slivers: [
          SliverToBoxAdapter(
            child: _Gallery(
              photos: photos,
              controller: _pageController,
              index: _photo,
              onChanged: (i) => setState(() => _photo = i),
              isSaved: isSaved,
              onFavourite: _toggleFavourite,
              onShare: () => ShareSheet.show(context, listingId: listing.id, listingTitle: listing.title),
            ),
          ),
          SliverToBoxAdapter(
            child: Padding(
              padding: const EdgeInsets.fromLTRB(20, 18, 20, 0),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  _TitleBlock(listing: listing),
                  const SizedBox(height: 18),
                  _FactsRow(listing: listing),
                  if (listing.music != null) ...[
                    const SizedBox(height: 14),
                    _MusicChip(
                      music: listing.music!,
                      playing: _playing,
                      loading: _audioLoading,
                      onTap: _toggleMusic,
                    ),
                  ],
                  if (listing.isSynced) ...[
                    const SizedBox(height: 14),
                    _SyncedSource(listing: listing),
                  ],
                  const SizedBox(height: 24),
                  Text('About this home', style: T.h3),
                  const SizedBox(height: 8),
                  Text(
                    listing.description.isEmpty ? 'The landlord hasn’t added a description yet. Message them for details.' : listing.description,
                    style: inter(15, height: 1.62, color: Brand.inkSoft),
                  ),
                  const SizedBox(height: 26),
                  Row(
                    children: [
                      Expanded(child: Text('Inspection times', style: T.h3)),
                      Text('${listing.suburb}', style: inter(12, color: Brand.muted)),
                    ],
                  ),
                  const SizedBox(height: 10),
                  _InspectionList(slots: _slots, loading: _slotsLoading, onBook: _book),
                  const SizedBox(height: 26),
                  _OwnerCard(listing: listing, onMessage: _messageOwner, onCall: _callOwner),
                  const SizedBox(height: 18),
                  _SafetyCard(onReport: _report),
                  if (_similar.isNotEmpty) ...[
                    const SizedBox(height: 28),
                    Text('Similar nearby', style: T.h3),
                    const SizedBox(height: 12),
                    SizedBox(
                      height: 210,
                      child: ListView.separated(
                        scrollDirection: Axis.horizontal,
                        clipBehavior: Clip.none,
                        itemCount: _similar.length,
                        separatorBuilder: (_, __) => const SizedBox(width: 12),
                        itemBuilder: (context, i) => ListingMiniCard(
                          listing: _similar[i],
                          onTap: () => Navigator.of(context).pushReplacement(
                            appRoute(ListingDetailScreen(listingId: _similar[i].id, preview: _similar[i])),
                          ),
                        ),
                      ),
                    ),
                  ],
                  const SizedBox(height: 30),
                ],
              ),
            ),
          ),
        ],
      ),
      bottomNavigationBar: _ActionBar(
        listing: listing,
        onMessage: _messageOwner,
        onCall: _callOwner,
      ),
    );
  }
}

class _Gallery extends StatelessWidget {
  const _Gallery({
    required this.photos,
    required this.controller,
    required this.index,
    required this.onChanged,
    required this.isSaved,
    required this.onFavourite,
    required this.onShare,
  });

  final List<String> photos;
  final PageController controller;
  final int index;
  final ValueChanged<int> onChanged;
  final bool isSaved;
  final VoidCallback onFavourite;
  final VoidCallback onShare;

  @override
  Widget build(BuildContext context) {
    return SizedBox(
      height: 424,
      child: Stack(
        children: [
          Positioned.fill(
            child: ClipRRect(
              borderRadius: const BorderRadius.vertical(bottom: Radius.circular(Brand.rHero)),
              child: photos.isEmpty
                  ? const AppImage(url: null, fit: BoxFit.cover)
                  : GestureDetector(
                      onTap: () => Navigator.of(context).push(PageRouteBuilder<void>(
                        opaque: false,
                        barrierColor: Brand.ink,
                        transitionDuration: const Duration(milliseconds: 220),
                        reverseTransitionDuration: const Duration(milliseconds: 200),
                        pageBuilder: (_, __, ___) => PhotoViewer(photos: photos, initialIndex: index),
                        transitionsBuilder: (_, animation, __, child) => FadeTransition(opacity: animation, child: child),
                      )),
                      child: PageView.builder(
                        controller: controller,
                        itemCount: photos.length,
                        onPageChanged: onChanged,
                        itemBuilder: (context, i) => AppImage(url: photos[i]),
                      ),
                    ),
            ),
          ),
          // Top scrim so controls read on any photo.
          Positioned(
            left: 0,
            right: 0,
            top: 0,
            height: 120,
            child: IgnorePointer(
              child: DecoratedBox(
                decoration: BoxDecoration(
                  gradient: LinearGradient(
                    begin: Alignment.topCenter,
                    end: Alignment.bottomCenter,
                    colors: [Brand.ink.withValues(alpha: 0.34), Colors.transparent],
                  ),
                ),
              ),
            ),
          ),
          SafeArea(
            bottom: false,
            child: Padding(
              padding: const EdgeInsets.fromLTRB(12, 10, 12, 0),
              child: Row(
                children: [
                  CircleIconButton(
                    icon: Icons.arrow_back_rounded,
                    onPressed: () => Navigator.of(context).maybePop(),
                    tooltip: 'Back',
                  ),
                  const Spacer(),
                  CircleIconButton(icon: Icons.ios_share_rounded, onPressed: onShare, tooltip: 'Share'),
                  const SizedBox(width: 8),
                  CircleIconButton(
                    icon: isSaved ? Icons.favorite_rounded : Icons.favorite_border_rounded,
                    color: isSaved ? Brand.pink : Brand.ink,
                    onPressed: onFavourite,
                    tooltip: isSaved ? 'Remove from saved' : 'Save',
                  ),
                ],
              ),
            ),
          ),
          if (photos.length > 1)
            Positioned(
              right: 14,
              bottom: 24,
              child: Container(
                padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
                decoration: BoxDecoration(color: Brand.ink.withValues(alpha: 0.68), borderRadius: BorderRadius.circular(Brand.rPill)),
                child: Text('${index + 1}/${photos.length}', style: inter(11.5, weight: FontWeight.w700, color: Brand.paper)),
              ),
            ),
        ],
      ),
    );
  }
}

class _TitleBlock extends StatelessWidget {
  const _TitleBlock({required this.listing});
  final Listing listing;

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Row(
          children: [
            Text(
              '${listing.typeLabel} · ${listing.suburb}',
              style: inter(11, weight: FontWeight.w700, color: Brand.muted, em: 0.08),
            ),
            const Spacer(),
            Text(listing.postedLabel, style: inter(12, color: Brand.muted)),
          ],
        ),
        const SizedBox(height: 8),
        Text(listing.title, style: T.h1),
        const SizedBox(height: 12),
        Row(
          crossAxisAlignment: CrossAxisAlignment.baseline,
          textBaseline: TextBaseline.alphabetic,
          children: [
            Text(listing.rentLabel, style: archivo(34, weight: FontWeight.w900, em: -0.03, height: 1)),
            const SizedBox(width: 4),
            Text(listing.wkSuffix, style: inter(14, weight: FontWeight.w500, color: Brand.muted)),
            const SizedBox(width: 12),
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 5),
              decoration: BoxDecoration(color: Brand.mist2, borderRadius: BorderRadius.circular(Brand.rPill)),
              child: Text('Bond ${listing.bondLabel}', style: inter(11.5, weight: FontWeight.w600, color: Brand.inkSoft)),
            ),
          ],
        ),
        const SizedBox(height: 10),
        Row(
          children: [
            const Icon(Icons.place_outlined, size: 14, color: Brand.muted),
            const SizedBox(width: 4),
            Expanded(
              child: Text(
                listing.address.isEmpty ? listing.locationLabel : '${listing.address}, ${listing.suburb}',
                style: inter(13, color: Brand.muted),
              ),
            ),
          ],
        ),
        const SizedBox(height: 12),
        Wrap(
          spacing: 6,
          runSpacing: 6,
          children: [
            if (listing.landlord?.verified == true) const BadgePill('Verified landlord', tone: BadgeTone.green, icon: Icons.verified_rounded),
            if (listing.landlord?.agentBadge == true) const BadgePill('Agent', tone: BadgeTone.neutral),
            if (listing.petFriendly) const BadgePill('Pets ok', tone: BadgeTone.neutral, icon: Icons.pets_outlined),
            if (listing.condition == 'new') const BadgePill('New build', tone: BadgeTone.pink),
            if (listing.isRented) const BadgePill('Rented', tone: BadgeTone.amber),
            if (listing.isDepositTaken) const BadgePill('Deposit Taken', tone: BadgeTone.amber),
          ],
        ),
      ],
    );
  }
}

class _FactsRow extends StatelessWidget {
  const _FactsRow({required this.listing});
  final Listing listing;

  @override
  Widget build(BuildContext context) {
    final facts = [
      (Icons.bed_outlined, listing.beds == 0 ? 'Studio' : '${listing.beds}', 'bed'),
      (Icons.bathtub_outlined, '${listing.baths}', 'bath'),
      (Icons.directions_car_outlined, listing.parking == 'none' ? 'None' : '1', 'car'),
      (Icons.event_outlined, formatDateLabel(listing.availableDate), 'available'),
    ];
    return Container(
      padding: const EdgeInsets.symmetric(vertical: 14, horizontal: 6),
      decoration: BoxDecoration(
        color: Brand.paper,
        borderRadius: BorderRadius.circular(Brand.rCard),
        border: Border.all(color: Brand.line),
      ),
      child: Row(
        children: [
          for (var i = 0; i < facts.length; i++) ...[
            if (i > 0) Container(width: 1, height: 34, color: Brand.line),
            Expanded(
              child: Column(
                children: [
                  Icon(facts[i].$1, size: 19, color: Brand.inkSoft),
                  const SizedBox(height: 5),
                  Text(facts[i].$2, style: inter(13.5, weight: FontWeight.w700), maxLines: 1),
                  const SizedBox(height: 1),
                  Text(facts[i].$3, style: inter(10.5, color: Brand.muted), maxLines: 1),
                ],
              ),
            ),
          ],
        ],
      ),
    );
  }
}

class _MusicChip extends StatelessWidget {
  const _MusicChip({required this.music, required this.playing, required this.loading, required this.onTap});
  final MusicTrack music;
  final bool playing;
  final bool loading;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.fromLTRB(12, 10, 14, 10),
      decoration: BoxDecoration(
        color: Brand.paper,
        borderRadius: BorderRadius.circular(Brand.rPill),
        border: Border.all(color: Brand.line),
      ),
      child: Row(
        children: [
          Container(
            width: 34,
            height: 34,
            decoration: const BoxDecoration(color: Brand.pinkSoft, shape: BoxShape.circle),
            child: Icon(Icons.music_note_rounded, size: 17, color: Brand.pinkDeep),
          ),
          const SizedBox(width: 10),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text('Soundtrack · ${music.title}', style: inter(13, weight: FontWeight.w600), maxLines: 1, overflow: TextOverflow.ellipsis),
                Text('Muted by default · ${music.durationLabel}', style: inter(11, color: Brand.muted)),
              ],
            ),
          ),
          IconButton(
            onPressed: loading ? null : onTap,
            icon: loading
                ? const SizedBox(width: 17, height: 17, child: CircularProgressIndicator(strokeWidth: 2))
                : Icon(playing ? Icons.pause_rounded : Icons.play_arrow_rounded, size: 24),
            style: IconButton.styleFrom(backgroundColor: Brand.ink, foregroundColor: Brand.paper),
            tooltip: playing ? 'Pause soundtrack' : 'Play soundtrack',
          ),
        ],
      ),
    );
  }
}

class _SyncedSource extends StatelessWidget {
  const _SyncedSource({required this.listing});
  final Listing listing;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: Brand.paper,
        borderRadius: BorderRadius.circular(Brand.rCard),
        border: Border.all(color: Brand.line),
      ),
      child: Row(
        children: [
          const FbGlyph(size: 22),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text('Synced from the Facebook group', style: inter(13, weight: FontWeight.w700)),
                const SizedBox(height: 1),
                Text(
                  listing.sourceAuthor?.isNotEmpty == true
                      ? 'Originally posted by ${listing.sourceAuthor}'
                      : 'Originally posted in the Landlords & Tenants Direct group',
                  style: inter(11.5, color: Brand.muted),
                ),
              ],
            ),
          ),
          if (listing.sourceUrl != null && listing.sourceUrl!.isNotEmpty)
            IconButton(
              onPressed: () async {
                final uri = Uri.tryParse(listing.sourceUrl!);
                if (uri != null) await launchUrl(uri, mode: LaunchMode.externalApplication);
              },
              icon: const Icon(Icons.open_in_new_rounded, size: 17),
              tooltip: 'View original post',
            ),
        ],
      ),
    );
  }
}

class _InspectionList extends StatelessWidget {
  const _InspectionList({required this.slots, required this.loading, required this.onBook});
  final List<Slot> slots;
  final bool loading;
  final ValueChanged<Slot> onBook;

  @override
  Widget build(BuildContext context) {
    if (loading) {
      return const Column(
        children: [
          SkeletonBox(height: 56, radius: 12),
          SizedBox(height: 8),
          SkeletonBox(height: 56, radius: 12),
        ],
      );
    }
    if (slots.isEmpty) {
      return Container(
        padding: const EdgeInsets.all(14),
        decoration: BoxDecoration(color: Brand.paper, borderRadius: BorderRadius.circular(Brand.rCard), border: Border.all(color: Brand.line)),
        child: Row(
          children: [
            const Icon(Icons.event_busy_outlined, size: 19, color: Brand.inkSoft),
            const SizedBox(width: 10),
            Expanded(
              child: Text('No open times right now. Message the landlord and they’ll arrange one.', style: inter(12.5, color: Brand.muted, height: 1.4)),
            ),
          ],
        ),
      );
    }
    return Container(
      decoration: BoxDecoration(color: Brand.paper, borderRadius: BorderRadius.circular(Brand.rCard), border: Border.all(color: Brand.line)),
      child: Column(
        children: [
          for (var i = 0; i < slots.length; i++) ...[
            if (i > 0) const Hairline(),
            Padding(
              padding: const EdgeInsets.fromLTRB(14, 10, 8, 10),
              child: Row(
                children: [
                  const Icon(Icons.schedule_rounded, size: 18, color: Brand.inkSoft),
                  const SizedBox(width: 10),
                  Expanded(child: Text(formatDayTime(slots[i].start), style: inter(13.5, weight: FontWeight.w600))),
                  TextButton(
                    onPressed: () => onBook(slots[i]),
                    style: TextButton.styleFrom(foregroundColor: Brand.pinkDeep),
                    child: const Text('Book'),
                  ),
                ],
              ),
            ),
          ],
        ],
      ),
    );
  }
}

class _OwnerCard extends StatelessWidget {
  const _OwnerCard({required this.listing, required this.onMessage, required this.onCall});
  final Listing listing;
  final VoidCallback onMessage;
  final VoidCallback onCall;

  @override
  Widget build(BuildContext context) {
    final landlord = listing.landlord;
    final name = listing.ownerName;
    final initials = landlord?.initials ?? (name.isNotEmpty ? name[0].toUpperCase() : 'R');
    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(color: Brand.paper, borderRadius: BorderRadius.circular(Brand.rCard), border: Border.all(color: Brand.line)),
      child: Column(
        children: [
          Row(
            children: [
              Avatar(initials: initials, size: 48, background: Brand.ink, foreground: Brand.paper),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      children: [
                        Flexible(child: Text(name, style: inter(15, weight: FontWeight.w700), overflow: TextOverflow.ellipsis)),
                        if (landlord?.verified == true) ...[
                          const SizedBox(width: 5),
                          const VerifiedTick(size: 15),
                        ],
                      ],
                    ),
                    const SizedBox(height: 2),
                    Text(
                      '${landlord?.roleLabel ?? 'Owner'}${landlord?.company != null && landlord!.company!.isNotEmpty ? ' · ${landlord.company}' : ''} · Usually replies within a day',
                      style: inter(11.5, color: Brand.muted),
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                    ),
                  ],
                ),
              ),
            ],
          ),
          const SizedBox(height: 14),
          Row(
            children: [
              Expanded(
                child: AppButton(
                  label: 'Message',
                  icon: Icons.chat_bubble_outline_rounded,
                  variant: AppButtonVariant.accent,
                  height: 46,
                  small: true,
                  onPressed: onMessage,
                ),
              ),
              const SizedBox(width: 10),
              Expanded(
                child: AppButton(
                  label: 'Call',
                  icon: Icons.phone_outlined,
                  variant: AppButtonVariant.secondary,
                  height: 46,
                  small: true,
                  onPressed: onCall,
                ),
              ),
            ],
          ),
        ],
      ),
    );
  }
}

class _SafetyCard extends StatelessWidget {
  const _SafetyCard({required this.onReport});
  final VoidCallback onReport;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(color: Brand.amberSoft, borderRadius: BorderRadius.circular(Brand.rCard)),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              const Icon(Icons.shield_outlined, size: 18, color: Brand.amber),
              const SizedBox(width: 8),
              Text('Renting safely', style: inter(13.5, weight: FontWeight.w700, color: Brand.amber)),
            ],
          ),
          const SizedBox(height: 7),
          Text(
            'Inspect the property first and never transfer a bond before you have. Rent Hub never asks for payments by gift card, crypto or wire transfer.',
            style: inter(12.5, height: 1.5, color: Brand.inkSoft),
          ),
          const SizedBox(height: 4),
          TextButton(
            onPressed: onReport,
            style: TextButton.styleFrom(
              foregroundColor: Brand.inkSoft,
              padding: EdgeInsets.zero,
              minimumSize: Size.zero,
              tapTargetSize: MaterialTapTargetSize.shrinkWrap,
            ),
            child: Text('Report this listing', style: inter(12, weight: FontWeight.w600, color: Brand.inkSoft)),
          ),
        ],
      ),
    );
  }
}

class _ActionBar extends StatelessWidget {
  const _ActionBar({required this.listing, required this.onMessage, required this.onCall});
  final Listing listing;
  final VoidCallback onMessage;
  final VoidCallback onCall;

  @override
  Widget build(BuildContext context) {
    return Container(
      decoration: const BoxDecoration(
        color: Brand.paper,
        border: Border(top: BorderSide(color: Brand.line)),
      ),
      padding: const EdgeInsets.fromLTRB(16, 10, 16, 10),
      child: SafeArea(
        top: false,
        child: Row(
          children: [
            Expanded(
              child: AppButton(
                label: 'Message landlord',
                icon: Icons.chat_bubble_outline_rounded,
                variant: AppButtonVariant.accent,
                height: 50,
                onPressed: onMessage,
              ),
            ),
            const SizedBox(width: 10),
            AppButton(
              label: 'Call',
              icon: Icons.phone_outlined,
              variant: AppButtonVariant.secondary,
              expand: false,
              height: 50,
              onPressed: onCall,
            ),
          ],
        ),
      ),
    );
  }
}

/// Full-screen photo viewer: pinch to zoom, swipe down to dismiss.
class PhotoViewer extends StatefulWidget {
  const PhotoViewer({super.key, required this.photos, this.initialIndex = 0});
  final List<String> photos;
  final int initialIndex;

  @override
  State<PhotoViewer> createState() => _PhotoViewerState();
}

class _PhotoViewerState extends State<PhotoViewer> {
  late final PageController _controller = PageController(initialPage: widget.initialIndex);
  late int _index = widget.initialIndex;
  double _dragY = 0;
  bool _dragging = false;

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  void _onDragUpdate(DragUpdateDetails details) {
    setState(() {
      _dragging = true;
      _dragY = (_dragY + details.delta.dy).clamp(0, 400);
    });
  }

  void _onDragEnd(DragEndDetails details) {
    if (_dragY > 120) {
      Navigator.of(context).maybePop();
      return;
    }
    setState(() {
      _dragging = false;
      _dragY = 0;
    });
  }

  @override
  Widget build(BuildContext context) {
    final opacity = (1 - _dragY / 500).clamp(0.35, 1.0);
    return GestureDetector(
      onVerticalDragUpdate: _onDragUpdate,
      onVerticalDragEnd: _onDragEnd,
      child: AnimatedContainer(
        duration: _dragging ? Duration.zero : const Duration(milliseconds: 200),
        curve: Curves.easeOut,
        color: Brand.ink.withValues(alpha: 0.94 * opacity),
        child: Transform.translate(
          offset: Offset(0, _dragY),
          child: SafeArea(
            child: Stack(
              children: [
                PageView.builder(
                  controller: _controller,
                  itemCount: widget.photos.length,
                  onPageChanged: (i) => setState(() => _index = i),
                  itemBuilder: (context, i) => InteractiveViewer(
                    minScale: 1,
                    maxScale: 4,
                    panEnabled: false,
                    child: SizedBox.expand(
                      child: AppImage(url: widget.photos[i], fit: BoxFit.contain),
                    ),
                  ),
                ),
                Positioned(
                  left: 12,
                  top: 8,
                  child: CircleIconButton(
                    icon: Icons.close_rounded,
                    onPressed: () => Navigator.of(context).maybePop(),
                    tooltip: 'Close photo',
                  ),
                ),
                Positioned(
                  top: 18,
                  left: 0,
                  right: 0,
                  child: IgnorePointer(
                    child: Center(
                      child: Container(
                        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
                        decoration: BoxDecoration(color: Brand.paper.withValues(alpha: 0.18), borderRadius: BorderRadius.circular(Brand.rPill)),
                        child: Text('${_index + 1}/${widget.photos.length}', style: inter(11.5, weight: FontWeight.w700, color: Brand.paper)),
                      ),
                    ),
                  ),
                ),
                Positioned(
                  left: 0,
                  right: 0,
                  bottom: 18,
                  child: IgnorePointer(
                    child: Text('Pinch to zoom · swipe down to close', textAlign: TextAlign.center, style: inter(11, color: Brand.paper.withValues(alpha: 0.66))),
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

class _DetailSkeleton extends StatelessWidget {
  const _DetailSkeleton();

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: Brand.mist,
      appBar: AppBar(title: const Text('Listing')),
      body: ListView(
        padding: const EdgeInsets.all(20),
        children: const [
          SkeletonBox(height: 280, radius: Brand.rHero),
          SizedBox(height: 18),
          SkeletonBox(width: 220, height: 26, radius: 6),
          SizedBox(height: 10),
          SkeletonBox(width: 140, height: 30, radius: 6),
          SizedBox(height: 20),
          SkeletonBox(height: 80, radius: 14),
          SizedBox(height: 18),
          SkeletonBox(height: 14, radius: 6),
          SizedBox(height: 8),
          SkeletonBox(height: 14, radius: 6),
          SizedBox(height: 8),
          SkeletonBox(width: 240, height: 14, radius: 6),
        ],
      ),
    );
  }
}
