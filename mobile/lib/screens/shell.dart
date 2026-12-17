import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../state.dart';
import '../theme.dart';
import 'browse.dart';
import 'discover.dart';
import 'enquiries.dart';
import 'home.dart';
import 'messages.dart';
import 'profile.dart';

/// Signed-in container: Home · Browse · Saved · Messages · Profile.
class RootShell extends StatefulWidget {
  const RootShell({
    super.key,
    this.initialIndex = 0,
    this.homeRevealSynced = false,
    this.qaDiscoverSaved = false,
    this.autoComposeTenantRequest = false,
  });
  final int initialIndex;

  /// QA-only: home feed opens scrolled to the Facebook-group section.
  final bool homeRevealSynced;

  /// QA-only: Discover opens resting in a right-swipe (saved) state.
  final bool qaDiscoverSaved;

  /// After signing in as a tenant, open the "Post what I need" form once the
  /// Tenant requests tab has loaded. Used by the "Post what I need" entry points.
  final bool autoComposeTenantRequest;

  @override
  State<RootShell> createState() => _RootShellState();
}

class _RootShellState extends State<RootShell> {
  late int _index = widget.initialIndex;
  final _homeKey = GlobalKey<HomeScreenState>();
  final _browseKey = GlobalKey<BrowseScreenState>();
  final _discoverKey = GlobalKey<DiscoverScreenState>();
  final _enquiriesKey = GlobalKey<EnquiriesScreenState>();
  final _messagesKey = GlobalKey<MessagesScreenState>();

  void _select(int index) {
    if (index == _index) return;
    setState(() => _index = index);
    // Refresh the tab being opened so saves, chats and saved searches are current.
    switch (index) {
      case 0:
        _homeKey.currentState?.refresh();
      case 1:
        _browseKey.currentState?.refresh();
      case 3:
        _enquiriesKey.currentState?.load(silent: true);
      case 4:
        _messagesKey.currentState?.refresh();
    }
  }

  @override
  Widget build(BuildContext context) {
    final unread = context.watch<AppState>().unreadNotifications;
    return Scaffold(
      backgroundColor: Brand.mist,
      body: IndexedStack(
        index: _index,
        children: [
          HomeScreen(key: _homeKey, onOpenTab: _select, qaRevealSynced: widget.homeRevealSynced),
          BrowseScreen(key: _browseKey),
          DiscoverScreen(key: _discoverKey, qaShowSaved: widget.qaDiscoverSaved, onOpenBrowse: () => _select(1)),
          EnquiriesScreen(key: _enquiriesKey, autoCompose: widget.autoComposeTenantRequest),
          MessagesScreen(key: _messagesKey),
          ProfileScreen(onOpenTab: _select),
        ],
      ),
      bottomNavigationBar: DecoratedBox(
        decoration: const BoxDecoration(
          color: Brand.paper,
          border: Border(top: BorderSide(color: Brand.line)),
        ),
        child: SafeArea(
          top: false,
          child: NavigationBar(
            selectedIndex: _index,
            onDestinationSelected: _select,
            destinations: [
              const NavigationDestination(icon: Icon(Icons.home_outlined), selectedIcon: Icon(Icons.home_rounded), label: 'Home'),
              const NavigationDestination(icon: Icon(Icons.search_rounded), selectedIcon: Icon(Icons.search_rounded), label: 'Browse'),
              NavigationDestination(
                icon: _SwipeTabIcon(active: false),
                selectedIcon: _SwipeTabIcon(active: true),
                label: 'Swipe',
              ),
              const NavigationDestination(icon: Icon(Icons.group_outlined), selectedIcon: Icon(Icons.group_rounded), label: 'Tenant requests'),
              NavigationDestination(
                icon: unread > 0
                    ? Badge(
                        label: Text('$unread'),
                        backgroundColor: Brand.pink,
                        textColor: Brand.paper,
                        child: const Icon(Icons.chat_bubble_outline_rounded),
                      )
                    : const Icon(Icons.chat_bubble_outline_rounded),
                selectedIcon: unread > 0
                    ? Badge(
                        label: Text('$unread'),
                        backgroundColor: Brand.pink,
                        textColor: Brand.paper,
                        child: const Icon(Icons.chat_bubble_rounded),
                      )
                    : const Icon(Icons.chat_bubble_rounded),
                label: 'Messages',
              ),
              const NavigationDestination(icon: Icon(Icons.person_outline_rounded), selectedIcon: Icon(Icons.person_rounded), label: 'Profile'),
            ],
          ),
        ),
      ),
    );
  }
}

/// Centre nav tab: a hot-pink heart in a filled circle.
class _SwipeTabIcon extends StatelessWidget {
  const _SwipeTabIcon({required this.active});
  final bool active;

  @override
  Widget build(BuildContext context) {
    return Container(
      width: 32,
      height: 32,
      decoration: BoxDecoration(
        color: active ? Brand.pink : Brand.pinkSoft,
        shape: BoxShape.circle,
      ),
      child: Icon(Icons.favorite_rounded, size: 17, color: active ? Brand.paper : Brand.pink),
    );
  }
}
