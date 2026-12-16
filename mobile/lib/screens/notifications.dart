import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../api.dart';
import '../models.dart';
import '../state.dart';
import '../theme.dart';
import '../widgets/common.dart';

/// Notifications grouped by day.
class NotificationsScreen extends StatefulWidget {
  const NotificationsScreen({super.key});

  @override
  State<NotificationsScreen> createState() => _NotificationsScreenState();
}

class _NotificationsScreenState extends State<NotificationsScreen> {
  List<Notif>? _notifications;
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
        _notifications = const [];
      });
      return;
    }
    try {
      final result = await state.api.notifications();
      if (!mounted) return;
      setState(() {
        _notifications = result.notifications;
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

  Future<void> _markAll() async {
    try {
      await context.read<AppState>().api.readAllNotifications();
      if (!mounted) return;
      setState(() {
        _notifications = _notifications?.map((n) => Notif(
              id: n.id,
              type: n.type,
              title: n.title,
              body: n.body,
              data: n.data,
              read: true,
              createdAt: n.createdAt,
            )).toList();
      });
      await context.read<AppState>().refreshUnread();
    } on ApiException catch (e) {
      if (mounted) showToast(context, e.message);
    }
  }

  List<MapEntry<String, List<Notif>>> _grouped(List<Notif> rows) {
    final groups = <String, List<Notif>>{};
    for (final n in rows) {
      final date = DateTime.fromMillisecondsSinceEpoch(n.createdAt);
      final now = DateTime.now();
      final today = DateTime(now.year, now.month, now.day);
      final day = DateTime(date.year, date.month, date.day);
      final diff = today.difference(day).inDays;
      final key = diff == 0
          ? 'Today'
          : diff == 1
              ? 'Yesterday'
              : '${date.day} ${const ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][date.month - 1]}';
      groups.putIfAbsent(key, () => []).add(n);
    }
    return groups.entries.toList();
  }

  @override
  Widget build(BuildContext context) {
    final rows = _notifications ?? const <Notif>[];
    final unread = rows.where((n) => !n.read).length;
    return Scaffold(
      backgroundColor: Brand.mist,
      body: SafeArea(
        bottom: false,
        child: ListView(
          padding: const EdgeInsets.only(bottom: 28),
          children: [
            ScreenHeader(
              title: 'Notifications',
              subtitle: unread > 0 ? '$unread unread' : 'You’re up to date',
              actions: [
                if (unread > 0)
                  TextButton(onPressed: _markAll, child: const Text('Mark all read'))
                else
                  const SizedBox(width: 8),
              ],
            ),
            if (_loading)
              const Padding(
                padding: EdgeInsets.all(20),
                child: Column(
                  children: [
                    SkeletonBox(height: 64, radius: 14),
                    SizedBox(height: 8),
                    SkeletonBox(height: 64, radius: 14),
                    SizedBox(height: 8),
                    SkeletonBox(height: 64, radius: 14),
                  ],
                ),
              )
            else if (_error != null)
              ErrorState(message: _error!, onRetry: _load)
            else if (rows.isEmpty)
              const EmptyState(
                icon: Icons.notifications_none_rounded,
                title: 'All quiet',
                body: 'New matches, replies and inspection reminders will land here.',
              )
            else
              for (final group in _grouped(rows)) ...[
                Padding(
                  padding: const EdgeInsets.fromLTRB(20, 14, 20, 8),
                  child: Text(group.key.toUpperCase(), style: Theme.of(context).textTheme.labelSmall),
                ),
                for (final n in group.value)
                  Padding(
                    padding: const EdgeInsets.fromLTRB(20, 0, 20, 8),
                    child: _NotifRow(notif: n),
                  ),
              ],
          ],
        ),
      ),
    );
  }
}

class _NotifRow extends StatelessWidget {
  const _NotifRow({required this.notif});
  final Notif notif;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: notif.read ? Brand.paper : Brand.paper,
        borderRadius: BorderRadius.circular(Brand.rCard),
        border: Border.all(color: notif.read ? Brand.line : Brand.pinkSoft, width: notif.read ? 1 : 1.4),
      ),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Container(
            width: 38,
            height: 38,
            decoration: BoxDecoration(color: Brand.mist, borderRadius: BorderRadius.circular(11)),
            child: Icon(notif.icon, size: 18, color: Brand.ink),
          ),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    Expanded(child: Text(notif.title, style: inter(13.5, weight: FontWeight.w700), maxLines: 1, overflow: TextOverflow.ellipsis)),
                    if (!notif.read) Container(width: 7, height: 7, decoration: const BoxDecoration(color: Brand.pink, shape: BoxShape.circle)),
                  ],
                ),
                const SizedBox(height: 2),
                Text(notif.body, style: inter(12, color: Brand.muted, height: 1.45), maxLines: 3, overflow: TextOverflow.ellipsis),
                const SizedBox(height: 4),
                Text(timeAgo(notif.createdAt), style: inter(10.5, color: Brand.muted)),
              ],
            ),
          ),
        ],
      ),
    );
  }
}
