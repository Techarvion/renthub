import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import 'api.dart';
import 'config.dart';
import 'models.dart';
import 'state.dart';
import 'screens/admin_sync.dart';
import 'screens/auth.dart';
import 'screens/browse.dart';
import 'screens/chat.dart';
import 'screens/dashboard.dart';
import 'screens/inspections.dart';
import 'screens/listing_detail.dart';
import 'screens/listing_wizard.dart';
import 'screens/notifications.dart';
import 'screens/saved.dart' show SavedHomesScreen;
import 'screens/shell.dart';
import 'screens/splash.dart';
import 'screens/welcome.dart';
import 'theme.dart';
import 'widgets/brand.dart';
import 'widgets/common.dart';

/// Screenshot / QA harness for the web build. Visiting
/// `http://127.0.0.1:3220/?screen=home&as=tenant` boots the app directly into
/// a screen with a demo session, so every state can be captured at 390×844.
///
/// This never runs in the shipped app: only `?screen=` on a web URL triggers it.
class QaHost extends StatefulWidget {
  const QaHost({super.key, required this.screen, this.role});
  final String screen;
  final String? role;

  @override
  State<QaHost> createState() => _QaHostState();
}

class _QaHostState extends State<QaHost> {
  bool _ready = false;
  List<Listing> _listings = const [];
  Conversation? _conversation;

  static const _publicScreens = {'splash', 'welcome', 'auth'};

  @override
  void initState() {
    super.initState();
    Future.microtask(_boot);
  }

  Future<void> _boot() async {
    if (_publicScreens.contains(widget.screen)) {
      setState(() => _ready = true);
      return;
    }
    final state = context.read<AppState>();
    final role = widget.role ??
        switch (widget.screen) {
          'dashboard' || 'create' || 'create_details' || 'create_review' => 'landlord',
          'admin_sync' => 'admin',
          _ => 'tenant',
        };
    final account = DemoAccount.forRole(role) ?? DemoAccount.tenant;
    try {
      await state.loginDemo(account);
      final res = await state.api.listings({'limit': '12'});
      _listings = res.listings;
      if (widget.screen == 'saved' || widget.screen == 'saved_searches') {
        final favourites = await state.api.favourites();
        if (favourites.length < 3) {
          for (final listing in _listings) {
            if (favourites.length >= 3) break;
            if (favourites.any((f) => f.id == listing.id)) continue;
            try {
              await state.api.addFavourite(listing.id);
              favourites.add(listing);
            } catch (_) {}
          }
          await state.loadFavourites();
        }
      }
      if (widget.screen == 'inspections') {
        final mine = await state.api.myInspections();
        if (mine.isEmpty && _listings.isNotEmpty) {
          try {
            final slots = await state.api.slots(_listings.first.id);
            final free = slots.where((s) => !s.booked).toList();
            if (free.isNotEmpty) {
              await state.api.bookInspection(_listings.first.id, free.first.start);
            }
          } catch (_) {}
        }
      }
      if (widget.screen == 'saved_searches') {
        final searches = await state.api.savedSearches();
        if (searches.isEmpty) {
          try {
            await state.api.saveSearch({'suburb': 'Chatswood', 'maxRentPerWeek': 85000, 'beds': 2, 'propertyType': 'unit'});
          } catch (_) {}
        }
      }
      if (widget.screen == 'messages' || widget.screen == 'chat') {
        var conversations = await state.api.conversations();
        if (conversations.isEmpty && _listings.isNotEmpty) {
          final created = await state.api.startConversation(listingId: _listings.first.id);
          try {
            await state.api.sendMessage(created.id, 'Hi, is this place still available for an inspection this week?');
          } catch (_) {}
          conversations = await state.api.conversations();
          _conversation = conversations.isNotEmpty ? conversations.first : created;
        } else {
          _conversation = conversations.isNotEmpty ? conversations.first : null;
        }
      }
    } on ApiException {
      // Render the screen anyway — each screen shows its own error/empty state.
    }
    if (mounted) setState(() => _ready = true);
  }

  Listing? _listing(String? id) {
    if (_listings.isEmpty) return null;
    if (id == null) return _listings.first;
    for (final listing in _listings) {
      if (listing.id == id) return listing;
    }
    return _listings.first;
  }

  Widget _screen() {
    final listing = _listing(Uri.base.queryParameters['id']);
    switch (widget.screen) {
      case 'splash':
        return const SplashScreen(staticOnly: true);
      case 'welcome':
        return const WelcomeScreen();
      case 'auth':
        return const AuthScreen(mode: AuthMode.login);
      case 'home':
        return const RootShell(initialIndex: 0);
      case 'home_synced':
        return const RootShell(initialIndex: 0, homeRevealSynced: true);
      case 'browse':
        return const RootShell(initialIndex: 1);
      case 'saved':
        return const SavedHomesScreen();
      case 'discover':
        return const RootShell(initialIndex: 2);
      case 'discover_saved':
        return const RootShell(initialIndex: 2, qaDiscoverSaved: true);
      case 'messages':
        return const RootShell(initialIndex: 3);
      case 'profile':
        return const RootShell(initialIndex: 4);
      case 'map':
        return Scaffold(
          backgroundColor: Brand.mist,
          body: BrowseScreen(standalone: true, initialMap: true),
        );
      case 'filters':
        return Scaffold(
          backgroundColor: Brand.mist,
          body: BrowseScreen(standalone: true, autoOpenFilters: true),
        );
      case 'detail':
        return ListingDetailScreen(listingId: listing?.id ?? 'l3', preview: listing);
      case 'detail_share':
        return ListingDetailScreen(listingId: listing?.id ?? 'l3', preview: listing, autoShare: true);
      case 'create':
        return CreateListingScreen(demoPhotos: listing?.photos.take(4).toList() ?? const []);
      case 'create_details':
        return CreateListingScreen(initialStep: 1, demoPhotos: listing?.photos.take(4).toList() ?? const []);
      case 'create_review':
        return CreateListingScreen(initialStep: 2, demoPhotos: listing?.photos.take(4).toList() ?? const []);
      case 'dashboard':
        return const DashboardScreen();
      case 'inspections':
        return const InspectionsScreen();
      case 'notifications':
        return const NotificationsScreen();
      case 'admin_sync':
        return const AdminSyncScreen();
      case 'saved_searches':
        return const SavedHomesScreen(initialTab: 1);
      case 'chat':
        final conversation = _conversation;
        if (conversation == null) {
          return Scaffold(
            backgroundColor: Brand.mist,
            body: const EmptyState(
              icon: Icons.chat_bubble_outline_rounded,
              title: 'No conversation to preview',
              body: 'Start a conversation from a listing to see the chat screen.',
            ),
          );
        }
        return ChatScreen(conversation: conversation);
      default:
        return const RootShell(initialIndex: 0);
    }
  }

  @override
  Widget build(BuildContext context) {
    if (!_ready) {
      return const Scaffold(
        backgroundColor: Brand.mist,
        body: Center(child: BrandLoader(label: 'Preparing the demo')),
      );
    }
    return _screen();
  }
}
