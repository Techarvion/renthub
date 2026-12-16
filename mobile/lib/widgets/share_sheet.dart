import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import 'package:share_plus/share_plus.dart';
import 'package:url_launcher/url_launcher.dart';

import '../api.dart';
import '../models.dart';
import '../state.dart';
import '../theme.dart';
import 'brand.dart';
import 'common.dart';

/// The Rent Hub share sheet: Facebook feed, Landlords & Tenants Direct page,
/// Marketplace, Instagram, WhatsApp, copy — driven by
/// `GET /api/listings/:id/share` and opened automatically after publishing.
class ShareSheet extends StatefulWidget {
  const ShareSheet({super.key, required this.listingId, this.listingTitle});

  final String listingId;
  final String? listingTitle;

  static Future<void> show(BuildContext context, {required String listingId, String? listingTitle}) {
    return showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      enableDrag: true,
      isDismissible: true,
      backgroundColor: Brand.paper,
      barrierColor: Brand.ink.withValues(alpha: 0.38),
      shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(Brand.rSheet))),
      builder: (_) => SafeArea(
        top: false,
        child: ShareSheet(listingId: listingId, listingTitle: listingTitle),
      ),
    );
  }

  @override
  State<ShareSheet> createState() => _ShareSheetState();
}

class _ShareSheetState extends State<ShareSheet> {
  SharePayload? _payload;
  String? _error;
  bool _loading = true;
  String? _busyChannel;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      final api = context.read<AppState>().api;
      final payload = await api.sharePayload(widget.listingId);
      if (!mounted) return;
      setState(() {
        _payload = payload;
        _loading = false;
      });
    } on ApiException catch (e) {
      if (!mounted) return;
      setState(() {
        _error = e.message;
        _payload = _fallbackPayload();
        _loading = false;
      });
    }
  }

  SharePayload _fallbackPayload() {
    final url = 'https://renthub.arviontech.org/listing/${widget.listingId}';
    final caption = '${widget.listingTitle ?? 'Rental'}. Rent direct on Rent Hub, no agent fees.';
    final encoded = Uri.encodeComponent(url);
    final text = Uri.encodeComponent('$caption\n$url');
    return SharePayload(url: url, caption: caption, channels: [
      ShareChannel(id: 'facebook_feed', label: 'Facebook feed', kind: 'link', url: 'https://www.facebook.com/sharer/sharer.php?u=$encoded'),
      ShareChannel(id: 'facebook_page', label: 'Landlords & Tenants Direct page', kind: 'composer', composerUrl: 'https://www.facebook.com/'),
      ShareChannel(id: 'marketplace', label: 'Facebook Marketplace', kind: 'composer', composerUrl: 'https://www.facebook.com/marketplace/create/rental'),
      ShareChannel(id: 'instagram', label: 'Instagram', kind: 'copy', hint: 'Caption copied. Paste into your post or story', url: 'https://www.instagram.com/'),
      ShareChannel(id: 'whatsapp', label: 'WhatsApp', kind: 'link', url: 'https://wa.me/?text=$text'),
      const ShareChannel(id: 'copy', label: 'Copy link', kind: 'copy'),
    ]);
  }

  Future<void> _handle(ShareChannel channel) async {
    final payload = _payload;
    if (payload == null) return;
    setState(() => _busyChannel = channel.id);
    final api = context.read<AppState>().api;
    final text = '${payload.caption}\n${payload.url}';
    try {
      // Logging is best-effort analytics; never block the share.
      unawaited(api.logShare(widget.listingId, channel.id));
      switch (channel.id) {
        case 'copy':
          await copyToClipboard(text);
          if (mounted) _toast('Caption and link copied');
        case 'instagram':
          await copyToClipboard(payload.caption);
          if (mounted) _toast('Caption copied. Paste it into Instagram');
          if (channel.url != null) await _open(channel.url!);
        case 'facebook_page':
          final result = await api.socialPost(widget.listingId, 'facebook_page');
          if (!mounted) return;
          if (result.posted) {
            _toast('Posted to the Landlords & Tenants Direct page');
          } else {
            await copyToClipboard(text);
            if (!mounted) return;
            _toast('Caption copied. The page composer will open');
            final url = result.composerUrl ?? channel.composerUrl;
            if (url != null) await _open(url);
          }
        default:
          final url = channel.url ?? channel.composerUrl;
          if (channel.kind == 'copy' && url == null) {
            await copyToClipboard(text);
            if (mounted) _toast('Caption and link copied');
          } else if (url != null) {
            await _open(url);
          } else {
            await copyToClipboard(text);
            if (mounted) _toast('Caption and link copied');
          }
      }
    } on ApiException catch (e) {
      if (mounted) _toast(e.message);
    } finally {
      if (mounted) setState(() => _busyChannel = null);
    }
  }

  Future<void> _open(String url) async {
    final uri = Uri.tryParse(url);
    if (uri == null) return;
    final ok = await launchUrl(uri, mode: LaunchMode.externalApplication);
    if (!ok && mounted) _toast('Could not open that app');
  }

  Future<void> _nativeShare() async {
    final payload = _payload;
    if (payload == null) return;
    try {
      await SharePlus.instance.share(ShareParams(
        text: '${payload.caption}\n${payload.url}',
        title: widget.listingTitle ?? 'Rent Hub listing',
        subject: widget.listingTitle ?? 'Rent Hub listing',
      ));
    } catch (_) {
      await copyToClipboard('${payload.caption}\n${payload.url}');
      if (mounted) _toast('Caption and link copied');
    }
  }

  void _toast(String message) {
    ScaffoldMessenger.of(context)
      ..hideCurrentSnackBar()
      ..showSnackBar(SnackBar(content: Text(message)));
  }

  @override
  Widget build(BuildContext context) {
    return ConstrainedBox(
      constraints: BoxConstraints(maxHeight: MediaQuery.sizeOf(context).height * 0.86),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          const SheetHandle(),
          Padding(
            padding: const EdgeInsets.fromLTRB(20, 2, 12, 0),
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text('Share this home', style: T.h2),
                      if (widget.listingTitle != null) ...[
                        const SizedBox(height: 4),
                        Text(
                          widget.listingTitle!,
                          style: inter(13, color: Brand.muted),
                          maxLines: 2,
                          overflow: TextOverflow.ellipsis,
                        ),
                      ],
                    ],
                  ),
                ),
                IconButton(
                  onPressed: () => Navigator.of(context).pop(),
                  icon: const Icon(Icons.close_rounded, size: 20),
                  tooltip: 'Close',
                ),
              ],
            ),
          ),
          Flexible(
            child: _loading
                ? const Padding(
                    padding: EdgeInsets.symmetric(horizontal: 20, vertical: 20),
                    child: Column(
                      children: [
                        SkeletonBox(height: 64, radius: 14),
                        SizedBox(height: 10),
                        SkeletonBox(height: 64, radius: 14),
                        SizedBox(height: 10),
                        SkeletonBox(height: 64, radius: 14),
                      ],
                    ),
                  )
                : SingleChildScrollView(
                    padding: const EdgeInsets.fromLTRB(20, 8, 20, 8),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        if (_error != null)
                          Padding(
                            padding: const EdgeInsets.only(bottom: 12),
                            child: Text(
                              'Share links are using a local fallback right now.',
                              style: inter(12, color: Brand.muted),
                            ),
                          ),
                        _ShareRow(
                          icon: Icons.facebook,
                          iconColor: const Color(0xFF1877F2),
                          label: 'Facebook feed',
                          subtitle: 'Post it to your timeline',
                          onTap: () => _handle(_payload!.channel('facebook_feed') ?? _fallbackPayload().channels[0]),
                          busy: _busyChannel == 'facebook_feed',
                        ),
                        _ShareRow(
                          icon: Icons.business_rounded,
                          iconColor: Brand.ink,
                          label: 'Landlords & Tenants Direct',
                          subtitle: 'Post as the group’s page',
                          onTap: () => _handle(_payload!.channel('facebook_page') ?? _fallbackPayload().channels[1]),
                          busy: _busyChannel == 'facebook_page',
                        ),
                        _ShareRow(
                          icon: Icons.storefront_outlined,
                          iconColor: Brand.ink,
                          label: 'Facebook Marketplace',
                          subtitle: 'Create a rental listing',
                          onTap: () => _handle(_payload!.channel('marketplace') ?? _fallbackPayload().channels[2]),
                          busy: _busyChannel == 'marketplace',
                        ),
                        _ShareRow(
                          icon: Icons.camera_alt_outlined,
                          iconColor: Brand.ink,
                          label: 'Instagram',
                          subtitle: 'Copy the caption for your post or story',
                          onTap: () => _handle(_payload!.channel('instagram') ?? _fallbackPayload().channels[3]),
                          busy: _busyChannel == 'instagram',
                        ),
                        const Hairline(indent: 0),
                        const SizedBox(height: 6),
                        _ShareRow(
                          icon: Icons.chat_bubble_outline_rounded,
                          iconColor: Brand.green,
                          label: 'WhatsApp',
                          subtitle: 'Send it to a group chat',
                          onTap: () => _handle(_payload!.channel('whatsapp') ?? _fallbackPayload().channels[4]),
                          busy: _busyChannel == 'whatsapp',
                          compact: true,
                        ),
                        _ShareRow(
                          icon: Icons.link_rounded,
                          iconColor: Brand.inkSoft,
                          label: 'Copy link',
                          subtitle: 'Anyone with the link can view',
                          onTap: () => _handle(_payload!.channel('copy') ?? _fallbackPayload().channels[5]),
                          busy: _busyChannel == 'copy',
                          compact: true,
                        ),
                        _ShareRow(
                          icon: Icons.ios_share_rounded,
                          iconColor: Brand.inkSoft,
                          label: 'More options',
                          subtitle: 'Open your phone’s share menu',
                          onTap: _nativeShare,
                          compact: true,
                        ),
                        const SizedBox(height: 8),
                        Row(
                          children: [
                            const BrandLockup(height: 16),
                            const SizedBox(width: 8),
                            Expanded(
                              child: Text(
                                'Every share links back to the original listing. Rent direct, no agent fees.',
                                style: inter(11.5, color: Brand.muted, height: 1.4),
                              ),
                            ),
                          ],
                        ),
                        const SizedBox(height: 12),
                      ],
                    ),
                  ),
          ),
        ],
      ),
    );
  }
}

class _ShareRow extends StatelessWidget {
  const _ShareRow({
    required this.icon,
    required this.iconColor,
    required this.label,
    required this.subtitle,
    required this.onTap,
    this.busy = false,
    this.compact = false,
  });

  final IconData icon;
  final Color iconColor;
  final String label;
  final String subtitle;
  final VoidCallback onTap;
  final bool busy;
  final bool compact;

  @override
  Widget build(BuildContext context) {
    return Material(
      color: Colors.transparent,
      child: InkWell(
        onTap: busy ? null : onTap,
        borderRadius: BorderRadius.circular(14),
        child: Padding(
          padding: EdgeInsets.symmetric(vertical: compact ? 8 : 9),
          child: Row(
            children: [
              Container(
                width: compact ? 38 : 46,
                height: compact ? 38 : 46,
                decoration: BoxDecoration(
                  color: Brand.mist,
                  borderRadius: BorderRadius.circular(compact ? 11 : 13),
                ),
                child: busy
                    ? const Padding(padding: EdgeInsets.all(12), child: CircularProgressIndicator(strokeWidth: 2))
                    : Icon(icon, size: compact ? 19 : 22, color: iconColor),
              ),
              const SizedBox(width: 14),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(label, style: inter(15, weight: FontWeight.w600, em: -0.01)),
                    const SizedBox(height: 1),
                    Text(subtitle, style: inter(12, color: Brand.muted), maxLines: 1, overflow: TextOverflow.ellipsis),
                  ],
                ),
              ),
              const Icon(Icons.chevron_right_rounded, size: 19, color: Brand.muted),
            ],
          ),
        ),
      ),
    );
  }
}

void unawaited(Future<void> future) {
  // Fire-and-forget helper (avoids importing dart:async just for this).
  future.catchError((_) {});
}
