import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../api.dart';
import '../models.dart';
import '../state.dart';
import '../theme.dart';
import '../widgets/brand.dart';
import '../widgets/common.dart';

/// One-to-one chat with the owner, agent or tenant. White received bubbles,
/// ink sent bubbles, listing context pinned at the top.
class ChatScreen extends StatefulWidget {
  const ChatScreen({super.key, required this.conversation});
  final Conversation conversation;

  @override
  State<ChatScreen> createState() => _ChatScreenState();
}

class _ChatScreenState extends State<ChatScreen> {
  final _input = TextEditingController();
  final _scroll = ScrollController();
  List<Message> _messages = const [];
  bool _loading = true;
  String? _error;
  bool _sending = false;

  @override
  void initState() {
    super.initState();
    Future.microtask(_load);
  }

  @override
  void dispose() {
    _input.dispose();
    _scroll.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    try {
      final rows = await context.read<AppState>().api.messages(widget.conversation.id);
      if (!mounted) return;
      setState(() {
        _messages = rows;
        _loading = false;
        _error = null;
      });
      _scrollToEnd();
    } on ApiException catch (e) {
      if (!mounted) return;
      setState(() {
        _loading = false;
        _error = e.message;
      });
    }
  }

  void _scrollToEnd() {
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (_scroll.hasClients) {
        _scroll.animateTo(_scroll.position.maxScrollExtent, duration: const Duration(milliseconds: 200), curve: Curves.easeOut);
      }
    });
  }

  Future<void> _send() async {
    final body = _input.text.trim();
    if (body.isEmpty || _sending) return;
    setState(() => _sending = true);
    try {
      final sent = await context.read<AppState>().api.sendMessage(widget.conversation.id, body);
      if (!mounted) return;
      setState(() {
        _messages = [..._messages, sent];
        _input.clear();
      });
      _scrollToEnd();
    } on ApiException catch (e) {
      if (mounted) showToast(context, e.message);
    } finally {
      if (mounted) setState(() => _sending = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final me = context.read<AppState>().user?.id ?? '';
    final other = widget.conversation.otherUser;
    return Scaffold(
      backgroundColor: Brand.mist,
      appBar: AppBar(
        backgroundColor: Brand.paper,
        titleSpacing: 0,
        title: Row(
          children: [
            Avatar(
              initials: other?.initials ?? 'R',
              size: 34,
              background: Brand.ink,
              foreground: Brand.paper,
            ),
            const SizedBox(width: 10),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    children: [
                      Text(other?.firstName ?? 'Rent Hub', style: inter(15, weight: FontWeight.w700)),
                      if (other?.verified == true) ...[
                        const SizedBox(width: 4),
                        const VerifiedTick(size: 13),
                      ],
                    ],
                  ),
                  Text(
                    other?.role == 'agent' ? 'Agent · usually replies within a day' : 'Usually replies within a day',
                    style: inter(10.5, color: Brand.muted),
                  ),
                ],
              ),
            ),
          ],
        ),
        actions: [
          IconButton(
            onPressed: () => showToast(context, 'Calling is coming soon. Messaging keeps your number private.'),
            icon: const Icon(Icons.phone_outlined, size: 20),
            tooltip: 'Call',
          ),
          const SizedBox(width: 4),
        ],
        bottom: PreferredSize(
          preferredSize: const Size.fromHeight(1),
          child: Container(height: 1, color: Brand.line),
        ),
      ),
      body: Column(
        children: [
          if (widget.conversation.listing != null) _ListingContext(listing: widget.conversation.listing!),
          Expanded(
            child: _loading
                ? const Center(child: BrandLoader(label: 'Loading messages'))
                : _error != null
                    ? ErrorState(message: _error!, onRetry: _load, compact: true)
                    : _messages.isEmpty
                        ? EmptyState(
                            icon: Icons.waving_hand_outlined,
                            title: 'Say hello',
                            body: 'Ask about inspection times, the bond or whether pets are welcome.',
                            compact: true,
                          )
                        : ListView.builder(
                            controller: _scroll,
                            padding: const EdgeInsets.fromLTRB(16, 16, 16, 12),
                            itemCount: _messages.length,
                            itemBuilder: (context, i) {
                              final message = _messages[i];
                              final mine = message.senderId == me || (me.isEmpty && message.senderId == 'u-me');
                              final showTime = i == 0 ||
                                  message.createdAt - _messages[i - 1].createdAt > 300000 ||
                                  _messages[i - 1].senderId != message.senderId;
                              return _Bubble(message: message, mine: mine, showTime: showTime);
                            },
                          ),
          ),
          _Composer(controller: _input, sending: _sending, onSend: _send),
        ],
      ),
    );
  }
}

class _ListingContext extends StatelessWidget {
  const _ListingContext({required this.listing});
  final ListingRef listing;

  @override
  Widget build(BuildContext context) {
    return Container(
      color: Brand.paper,
      padding: const EdgeInsets.fromLTRB(16, 8, 16, 10),
      child: Row(
        children: [
          SizedBox(
            width: 44,
            height: 40,
            child: AppImage(
              url: listing.photo,
              radius: BorderRadius.circular(8),
              placeholderIcon: Icons.home_work_outlined,
            ),
          ),
          const SizedBox(width: 10),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(listing.title, style: inter(12.5, weight: FontWeight.w600), maxLines: 1, overflow: TextOverflow.ellipsis),
                Text('${listing.suburb} · ${listing.rentLabel}${listing.wkSuffix}', style: inter(11, color: Brand.muted)),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

class _Bubble extends StatelessWidget {
  const _Bubble({required this.message, required this.mine, required this.showTime});
  final Message message;
  final bool mine;
  final bool showTime;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 6),
      child: Column(
        crossAxisAlignment: mine ? CrossAxisAlignment.end : CrossAxisAlignment.start,
        children: [
          if (showTime)
            Padding(
              padding: const EdgeInsets.symmetric(vertical: 8),
              child: Center(child: Text(formatTime(message.createdAt), style: inter(10.5, color: Brand.muted))),
            ),
          Container(
            constraints: BoxConstraints(maxWidth: MediaQuery.sizeOf(context).width * 0.76),
            padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
            decoration: BoxDecoration(
              color: mine ? Brand.ink : Brand.paper,
              borderRadius: BorderRadius.only(
                topLeft: const Radius.circular(16),
                topRight: const Radius.circular(16),
                bottomLeft: Radius.circular(mine ? 16 : 5),
                bottomRight: Radius.circular(mine ? 5 : 16),
              ),
              border: mine ? null : Border.all(color: Brand.line),
            ),
            child: Text(
              message.body,
              style: inter(14.5, height: 1.45, color: mine ? Brand.paper : Brand.ink),
            ),
          ),
          if (mine)
            Padding(
              padding: const EdgeInsets.only(top: 3, right: 2),
              child: Text('Sent', style: inter(9.5, color: Brand.muted)),
            ),
        ],
      ),
    );
  }
}

class _Composer extends StatelessWidget {
  const _Composer({required this.controller, required this.sending, required this.onSend});
  final TextEditingController controller;
  final bool sending;
  final VoidCallback onSend;

  @override
  Widget build(BuildContext context) {
    final bottom = MediaQuery.viewInsetsOf(context).bottom;
    return Container(
      padding: EdgeInsets.fromLTRB(12, 8, 12, 8 + (bottom > 0 ? 4 : 0)),
      decoration: const BoxDecoration(
        color: Brand.paper,
        border: Border(top: BorderSide(color: Brand.line)),
      ),
      child: SafeArea(
        top: false,
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.end,
          children: [
            Expanded(
              child: Container(
                constraints: const BoxConstraints(maxHeight: 120),
                decoration: BoxDecoration(
                  color: Brand.mist,
                  borderRadius: BorderRadius.circular(20),
                  border: Border.all(color: Brand.line),
                ),
                child: TextField(
                  controller: controller,
                  minLines: 1,
                  maxLines: 4,
                  textCapitalization: TextCapitalization.sentences,
                  textInputAction: TextInputAction.newline,
                  style: inter(14.5),
                  decoration: InputDecoration(
                    hintText: 'Write a message…',
                    hintStyle: inter(14.5, color: Brand.muted),
                    border: InputBorder.none,
                    enabledBorder: InputBorder.none,
                    focusedBorder: InputBorder.none,
                    filled: false,
                    isDense: true,
                    contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
                  ),
                ),
              ),
            ),
            const SizedBox(width: 8),
            GestureDetector(
              onTap: sending ? null : onSend,
              child: Container(
                width: 44,
                height: 44,
                decoration: const BoxDecoration(color: Brand.pink, shape: BoxShape.circle),
                child: sending
                    ? const Padding(padding: EdgeInsets.all(12), child: CircularProgressIndicator(strokeWidth: 2, color: Brand.paper))
                    : const Icon(Icons.arrow_upward_rounded, color: Brand.paper, size: 21),
              ),
            ),
          ],
        ),
      ),
    );
  }
}
