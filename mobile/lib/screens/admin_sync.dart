import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import 'package:url_launcher/url_launcher.dart';

import '../api.dart';
import '../models.dart';
import '../state.dart';
import '../theme.dart';
import '../widgets/brand.dart';
import '../widgets/common.dart';

/// Admin-only Facebook group sync: status, run now, and the pending-post queue
/// with approve / reject.
class AdminSyncScreen extends StatefulWidget {
  const AdminSyncScreen({super.key});

  @override
  State<AdminSyncScreen> createState() => _AdminSyncScreenState();
}

class _AdminSyncScreenState extends State<AdminSyncScreen> {
  SyncStatus? _status;
  List<FbPost> _posts = const [];
  bool _loading = true;
  bool _syncing = false;
  String? _error;
  final Set<String> _acting = {};

  @override
  void initState() {
    super.initState();
    Future.microtask(_load);
  }

  Future<void> _load({bool silent = false}) async {
    final state = context.read<AppState>();
    if (state.user?.isAdmin != true) {
      setState(() => _loading = false);
      return;
    }
    if (!silent) setState(() => _loading = true);
    try {
      final results = await Future.wait([
        state.api.syncStatus(),
        state.api.fbPosts(status: 'pending'),
      ]);
      if (!mounted) return;
      setState(() {
        _status = results[0] as SyncStatus;
        _posts = (results[1] as ({List<FbPost> posts, int total})).posts;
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

  Future<void> _runSync() async {
    setState(() => _syncing = true);
    try {
      final run = await context.read<AppState>().api.runSync();
      if (!mounted) return;
      showToast(
        context,
        run == null
            ? 'Sync finished'
            : 'Sync ${run.status}: ${run.imported} imported, ${run.updated} updated, ${run.skipped} skipped',
      );
      await _load(silent: true);
    } on ApiException catch (e) {
      if (mounted) showToast(context, e.message);
    } finally {
      if (mounted) setState(() => _syncing = false);
    }
  }

  Future<void> _act(FbPost post, String action) async {
    setState(() => _acting.add(post.id));
    try {
      await context.read<AppState>().api.fbPostAction(post.id, action);
      if (!mounted) return;
      setState(() => _posts = _posts.where((p) => p.id != post.id).toList());
      showToast(context, action == 'approve' ? 'Published to Rent Hub' : 'Post rejected');
      _load(silent: true);
    } on ApiException catch (e) {
      if (mounted) showToast(context, e.message);
    } finally {
      if (mounted) setState(() => _acting.remove(post.id));
    }
  }

  @override
  Widget build(BuildContext context) {
    final admin = context.watch<AppState>().user?.isAdmin == true;
    return Scaffold(
      backgroundColor: Brand.mist,
      body: SafeArea(
        bottom: false,
        child: RefreshIndicator(
          color: Brand.pink,
          onRefresh: () => _load(silent: true),
          child: ListView(
            padding: const EdgeInsets.only(bottom: 30),
            children: [
              ScreenHeader(
                title: 'Facebook sync',
                subtitle: 'Group posts, approved before publishing',
                actions: [
                  IconButton(
                    onPressed: _loading ? null : () => _load(silent: true),
                    icon: const Icon(Icons.refresh_rounded, size: 20),
                    tooltip: 'Refresh',
                  ),
                ],
              ),
              if (!admin)
                const EmptyState(
                  icon: Icons.lock_outline_rounded,
                  title: 'Admins only',
                  body: 'This screen manages the Facebook group sync and is limited to admin accounts.',
                )
              else if (_loading)
                const Padding(
                  padding: EdgeInsets.all(20),
                  child: Column(
                    children: [
                      SkeletonBox(height: 190, radius: 20),
                      SizedBox(height: 16),
                      SkeletonBox(height: 120, radius: 16),
                    ],
                  ),
                )
              else ...[
                if (_error != null)
                  Padding(
                    padding: const EdgeInsets.fromLTRB(20, 8, 20, 8),
                    child: Container(
                      padding: const EdgeInsets.all(12),
                      decoration: BoxDecoration(color: Brand.redSoft, borderRadius: BorderRadius.circular(10)),
                      child: Text(_error!, style: inter(12.5, color: Brand.red)),
                    ),
                  ),
                if (_status != null) _StatusCard(status: _status!, syncing: _syncing, onSync: _runSync),
                const SizedBox(height: 20),
                SectionHeader(
                  title: 'Pending posts',
                  subtitle: _posts.isEmpty ? 'Nothing waiting for review' : '${_posts.length} from the group',
                  padding: const EdgeInsets.fromLTRB(20, 0, 20, 10),
                ),
                if (_posts.isEmpty)
                  const EmptyState(
                    icon: Icons.check_circle_outline_rounded,
                    title: 'Queue is clear',
                    body: 'Approved posts go live in the feed with the original author credited.',
                    compact: true,
                  )
                else
                  for (final post in _posts)
                    Padding(
                      padding: const EdgeInsets.fromLTRB(20, 0, 20, 12),
                      child: _PostCard(
                        post: post,
                        busy: _acting.contains(post.id),
                        onApprove: () => _act(post, 'approve'),
                        onReject: () => _act(post, 'reject'),
                      ),
                    ),
                if (_status != null && _status!.recentRuns.isNotEmpty) ...[
                  const SizedBox(height: 10),
                  const SectionHeader(title: 'Recent runs', padding: EdgeInsets.fromLTRB(20, 0, 20, 8)),
                  Padding(
                    padding: const EdgeInsets.symmetric(horizontal: 20),
                    child: Container(
                      decoration: BoxDecoration(color: Brand.paper, borderRadius: BorderRadius.circular(Brand.rCard), border: Border.all(color: Brand.line)),
                      child: Column(
                        children: [
                          for (var i = 0; i < _status!.recentRuns.length; i++) ...[
                            if (i > 0) const Hairline(),
                            Padding(
                              padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 11),
                              child: Row(
                                children: [
                                  Icon(
                                    _status!.recentRuns[i].status == 'ok' || _status!.recentRuns[i].status == 'success'
                                        ? Icons.check_circle_outline_rounded
                                        : Icons.error_outline_rounded,
                                    size: 16,
                                    color: _status!.recentRuns[i].status == 'ok' || _status!.recentRuns[i].status == 'success'
                                        ? Brand.green
                                        : Brand.amber,
                                  ),
                                  const SizedBox(width: 8),
                                  Expanded(
                                    child: Text(
                                      '${_status!.recentRuns[i].adapter} · ${timeAgo(_status!.recentRuns[i].startedAt)}',
                                      style: inter(12, color: Brand.inkSoft),
                                    ),
                                  ),
                                  Text(
                                    '+${_status!.recentRuns[i].imported} / ↻${_status!.recentRuns[i].updated}',
                                    style: inter(11, weight: FontWeight.w600, color: Brand.muted),
                                  ),
                                ],
                              ),
                            ),
                          ],
                        ],
                      ),
                    ),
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

class _StatusCard extends StatelessWidget {
  const _StatusCard({required this.status, required this.syncing, required this.onSync});
  final SyncStatus status;
  final bool syncing;
  final VoidCallback onSync;

  @override
  Widget build(BuildContext context) {
    return Container(
      margin: const EdgeInsets.fromLTRB(20, 4, 20, 0),
      padding: const EdgeInsets.all(20),
      decoration: BoxDecoration(color: Brand.ink, borderRadius: BorderRadius.circular(Brand.rHero)),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              const FbGlyph(size: 20, color: Brand.paper),
              const SizedBox(width: 8),
              Text('Landlords & Tenants Direct group', style: inter(12.5, weight: FontWeight.w600, color: Brand.paper)),
              const Spacer(),
              BadgePill(
                status.enabled ? 'Enabled' : 'Off',
                tone: status.enabled ? BadgeTone.green : BadgeTone.neutral,
              ),
            ],
          ),
          const SizedBox(height: 16),
          Row(
            children: [
              _stat('${status.total}', 'synced'),
              _divider(),
              _stat('${status.pending}', 'pending'),
              _divider(),
              _stat('${status.published}', 'published'),
            ],
          ),
          const SizedBox(height: 16),
          Row(
            children: [
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      status.lastRun == null ? 'Not run yet' : 'Last run ${timeAgo(status.lastRun!)}',
                      style: inter(11.5, color: Brand.paper.withValues(alpha: 0.66)),
                    ),
                    const SizedBox(height: 2),
                    Text(
                      'Adapter: ${status.adapter.isEmpty ? 'auto' : status.adapter}${status.connected ? ' · connected' : ''}',
                      style: inter(10.5, color: Brand.paper.withValues(alpha: 0.5)),
                    ),
                  ],
                ),
              ),
              AppButton(
                label: 'Sync now',
                icon: Icons.sync_rounded,
                variant: AppButtonVariant.accent,
                expand: false,
                height: 42,
                small: true,
                loading: syncing,
                onPressed: syncing ? null : onSync,
              ),
            ],
          ),
          if (status.groupUrl != null && status.groupUrl!.isNotEmpty) ...[
            const SizedBox(height: 10),
            InkWell(
              onTap: () async {
                final uri = Uri.tryParse(status.groupUrl!);
                if (uri != null) await launchUrl(uri, mode: LaunchMode.externalApplication);
              },
              child: Row(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Icon(Icons.open_in_new_rounded, size: 13, color: Brand.paper.withValues(alpha: 0.6)),
                  const SizedBox(width: 5),
                  Text('Open the Facebook group', style: inter(11, color: Brand.paper.withValues(alpha: 0.6))),
                ],
              ),
            ),
          ],
        ],
      ),
    );
  }

  Widget _stat(String value, String label) => Expanded(
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(value, style: archivo(26, weight: FontWeight.w900, em: -0.02, height: 1, color: Brand.paper)),
            const SizedBox(height: 2),
            Text(label, style: inter(10, color: Brand.paper.withValues(alpha: 0.56))),
          ],
        ),
      );

  Widget _divider() => Container(width: 1, height: 30, margin: const EdgeInsets.symmetric(horizontal: 12), color: Brand.paper.withValues(alpha: 0.14));
}

class _PostCard extends StatelessWidget {
  const _PostCard({required this.post, required this.busy, required this.onApprove, required this.onReject});
  final FbPost post;
  final bool busy;
  final VoidCallback onApprove;
  final VoidCallback onReject;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(color: Brand.paper, borderRadius: BorderRadius.circular(Brand.rCard), border: Border.all(color: Brand.line)),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              const FbGlyph(size: 16),
              const SizedBox(width: 6),
              Expanded(child: Text(post.author.isEmpty ? 'Facebook group member' : post.author, style: inter(12.5, weight: FontWeight.w600))),
              Text(timeAgo(post.postedAt), style: inter(10.5, color: Brand.muted)),
            ],
          ),
          const SizedBox(height: 8),
          Text(post.text, style: inter(12.5, color: Brand.inkSoft, height: 1.5), maxLines: 4, overflow: TextOverflow.ellipsis),
          if (post.parsedSummary.isNotEmpty) ...[
            const SizedBox(height: 8),
            Text(post.parsedSummary, style: inter(11.5, weight: FontWeight.w600, color: Brand.pinkDeep), maxLines: 2, overflow: TextOverflow.ellipsis),
          ],
          if (post.media.isNotEmpty) ...[
            const SizedBox(height: 10),
            SizedBox(
              height: 64,
              child: ListView.separated(
                scrollDirection: Axis.horizontal,
                itemCount: post.media.length.clamp(0, 4),
                separatorBuilder: (_, __) => const SizedBox(width: 6),
                itemBuilder: (_, i) => SizedBox(width: 80, height: 64, child: AppImage(url: post.media[i], radius: BorderRadius.circular(8))),
              ),
            ),
          ],
          const SizedBox(height: 12),
          Row(
            children: [
              Expanded(
                child: AppButton(
                  label: 'Reject',
                  variant: AppButtonVariant.secondary,
                  height: 42,
                  small: true,
                  onPressed: busy ? null : onReject,
                ),
              ),
              const SizedBox(width: 8),
              Expanded(
                child: AppButton(
                  label: 'Approve',
                  icon: Icons.check_rounded,
                  height: 42,
                  small: true,
                  loading: busy,
                  onPressed: busy ? null : onApprove,
                ),
              ),
            ],
          ),
        ],
      ),
    );
  }
}
