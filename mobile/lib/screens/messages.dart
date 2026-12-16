import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../api.dart';
import '../models.dart';
import '../state.dart';
import '../theme.dart';
import '../widgets/brand.dart';
import '../widgets/common.dart';
import 'auth.dart';
import 'chat.dart';

/// Message inbox: conversation list with unread markers.
class MessagesScreen extends StatefulWidget {
  const MessagesScreen({super.key});

  @override
  State<MessagesScreen> createState() => MessagesScreenState();
}

class MessagesScreenState extends State<MessagesScreen> {
  List<Conversation>? _conversations;
  bool _loading = true;
  String? _error;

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
        _conversations = const [];
      });
      return;
    }
    if (!silent) setState(() => _loading = true);
    try {
      final rows = await state.api.conversations();
      if (!mounted) return;
      setState(() {
        _conversations = rows;
        _loading = false;
        _error = null;
      });
    } on ApiException catch (e) {
      if (!mounted) return;
      setState(() {
        _loading = false;
        if (_conversations == null) _error = e.message;
      });
    }
  }

  Future<void> _open(Conversation conversation) async {
    await Navigator.of(context).push(appRoute(ChatScreen(conversation: conversation)));
    if (mounted) _load(silent: true);
  }

  @override
  Widget build(BuildContext context) {
    final state = context.watch<AppState>();
    final conversations = _conversations ?? const <Conversation>[];
    final unread = conversations.fold<int>(0, (sum, c) => sum + c.unread);
    if (!state.isLoggedIn) {
      return SafeArea(
        bottom: false,
        child: EmptyState(
          icon: Icons.chat_bubble_outline_rounded,
          title: 'Your messages live here',
          body: 'Sign in to message landlords, agents and answer enquiries from your listings.',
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
            padding: const EdgeInsets.fromLTRB(20, 14, 20, 12),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const Eyebrow('Direct to the owner'),
                const SizedBox(height: 6),
                Row(
                  crossAxisAlignment: CrossAxisAlignment.end,
                  children: [
                    Text('Messages', style: T.h1),
                    const SizedBox(width: 10),
                    if (unread > 0)
                      Padding(
                        padding: const EdgeInsets.only(bottom: 7),
                        child: BadgePill('$unread new', tone: BadgeTone.pink),
                      ),
                  ],
                ),
              ],
            ),
          ),
          const Hairline(indent: 20, endIndent: 20),
          Expanded(child: _body(state)),
        ],
      ),
    );
  }

  Widget _body(AppState state) {
    if (_loading) {
      return ListView.separated(
        padding: const EdgeInsets.all(20),
        itemCount: 4,
        separatorBuilder: (_, __) => const SizedBox(height: 18),
        itemBuilder: (_, __) => Row(
          children: const [
            SkeletonBox(width: 48, height: 48, radius: 24),
            SizedBox(width: 12),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  SkeletonBox(width: 120, height: 14, radius: 5),
                  SizedBox(height: 8),
                  SkeletonBox(width: 200, height: 12, radius: 5),
                ],
              ),
            ),
          ],
        ),
      );
    }
    if (_error != null) return ErrorState(message: _error!, onRetry: _load);
    final conversations = _conversations ?? const <Conversation>[];
    if (conversations.isEmpty) {
      return EmptyState(
        icon: Icons.forum_outlined,
        title: 'No messages yet',
        body: 'Message an owner from any listing and the conversation will appear here.',
        actionLabel: 'Browse homes',
        onAction: () => Navigator.of(context).push(appRoute(const AuthScreen(mode: AuthMode.login))),
      );
    }
    return RefreshIndicator(
      color: Brand.pink,
      onRefresh: () => _load(silent: true),
      child: ListView.separated(
        padding: const EdgeInsets.fromLTRB(16, 8, 16, 24),
        itemCount: conversations.length,
        separatorBuilder: (_, __) => const SizedBox(height: 2),
        itemBuilder: (context, i) {
          final conversation = conversations[i];
          return _ConversationRow(
            conversation: conversation,
            onTap: () => _open(conversation),
          );
        },
      ),
    );
  }
}

class _ConversationRow extends StatelessWidget {
  const _ConversationRow({required this.conversation, required this.onTap});
  final Conversation conversation;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final unread = conversation.unread > 0;
    final preview = conversation.lastMessage?.body ?? 'Start the conversation';
    return Material(
      color: Colors.transparent,
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(14),
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 12),
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Stack(
                clipBehavior: Clip.none,
                children: [
                  Avatar(
                    initials: conversation.otherUser?.initials ?? 'R',
                    size: 48,
                    background: unread ? Brand.ink : Brand.mist2,
                    foreground: unread ? Brand.paper : Brand.ink,
                  ),
                  if (conversation.otherUser?.verified == true)
                    const Positioned(
                      right: -1,
                      bottom: -1,
                      child: CircleAvatar(radius: 8, backgroundColor: Brand.paper, child: VerifiedTick(size: 13)),
                    ),
                ],
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      children: [
                        Flexible(
                          child: Text(
                            conversation.title,
                            style: inter(14.5, weight: unread ? FontWeight.w800 : FontWeight.w600),
                            overflow: TextOverflow.ellipsis,
                          ),
                        ),
                        const Spacer(),
                        Text(timeAgo(conversation.updatedAt), style: inter(10.5, color: Brand.muted)),
                      ],
                    ),
                    const SizedBox(height: 2),
                    if (conversation.listing != null)
                      Text(
                        '${conversation.listing!.title} · ${conversation.listing!.rentLabel}${conversation.listing!.wkSuffix}',
                        style: inter(11, color: Brand.pinkDeep),
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                      ),
                    const SizedBox(height: 2),
                    Row(
                      children: [
                        Expanded(
                          child: Text(
                            preview,
                            style: inter(12.5, color: unread ? Brand.inkSoft : Brand.muted, weight: unread ? FontWeight.w500 : FontWeight.w400),
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                          ),
                        ),
                        if (unread) ...[
                          const SizedBox(width: 8),
                          Container(width: 8, height: 8, decoration: const BoxDecoration(color: Brand.pink, shape: BoxShape.circle)),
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
