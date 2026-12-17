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
import 'shell.dart';

/// Tenant requests: short "Post what I need" requests from renters, max 40
/// words, live for two weeks. Verified landlords can message the tenant, and
/// tenants can edit, hide, fulfil or delete their own requests.
class EnquiriesScreen extends StatefulWidget {
  const EnquiriesScreen({super.key, this.autoCompose = false});

  /// Used after sign-in from a "Post what I need" entry point: open the
  /// compose sheet once the screen has loaded.
  final bool autoCompose;

  @override
  State<EnquiriesScreen> createState() => EnquiriesScreenState();
}

class EnquiriesScreenState extends State<EnquiriesScreen> {
  List<TenantPost> _posts = const [];
  List<TenantPost> _mine = const [];
  int _total = 0;
  bool _loading = true;
  String? _error;
  String? _busyId;
  bool _autoComposed = false;

  @override
  void initState() {
    super.initState();
    Future.microtask(() async {
      await load();
      await _maybeAutoCompose();
    });
  }

  Future<void> load({bool silent = false}) async {
    if (!mounted) return;
    if (!silent) setState(() => _loading = true);
    final state = context.read<AppState>();
    try {
      final res = await state.api.tenantPosts({'limit': '40'});
      List<TenantPost> mine = const [];
      if (state.isLoggedIn && state.isTenant) {
        try {
          mine = await state.api.myTenantPosts();
        } on ApiException {
          mine = const [];
        }
      }
      if (!mounted) return;
      setState(() {
        _posts = res.posts;
        _total = res.total;
        _mine = mine;
        _loading = false;
        _error = null;
      });
    } on ApiException catch (e) {
      if (!mounted) return;
      setState(() {
        _loading = false;
        if (_posts.isEmpty) _error = e.message;
      });
    }
  }

  Future<void> _maybeAutoCompose() async {
    if (_autoComposed || !widget.autoCompose || !mounted) return;
    final state = context.read<AppState>();
    if (!state.isLoggedIn || !state.isTenant) return;
    _autoComposed = true;
    await _compose();
  }

  Future<void> _startPost() async {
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
    await _compose();
  }

  Future<void> _compose({TenantPost? existing}) async {
    final result = await showModalBottomSheet<TenantPost>(
      context: context,
      isScrollControlled: true,
      backgroundColor: Brand.paper,
      shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(22))),
      builder: (_) => TenantRequestSheet(existing: existing),
    );
    if (result == null || !mounted) return;
    showToast(context, existing == null ? 'Your tenant request is live. Verified landlords can now message you.' : 'Your tenant request was updated.');
    load(silent: true);
  }

  Future<void> _message(TenantPost post) async {
    final state = context.read<AppState>();
    if (!state.isLoggedIn) {
      Navigator.of(context).push(appRoute(const AuthScreen(
        mode: AuthMode.login,
        next: RootShell(initialIndex: 3),
      )));
      return;
    }
    setState(() => _busyId = post.id);
    try {
      final conversation = await state.api.startConversation(tenantPostId: post.id);
      if (!mounted) return;
      setState(() => _busyId = null);
      await Navigator.of(context).push(appRoute(ChatScreen(conversation: conversation)));
    } on ApiException catch (e) {
      if (!mounted) return;
      setState(() => _busyId = null);
      showToast(context, e.message);
    }
  }

  Future<void> _updatePost(TenantPost post, Map<String, dynamic> payload, String done) async {
    setState(() => _busyId = post.id);
    try {
      await context.read<AppState>().api.updateTenantPost(post.id, payload);
      if (!mounted) return;
      setState(() => _busyId = null);
      showToast(context, done);
      await load(silent: true);
    } on ApiException catch (e) {
      if (!mounted) return;
      setState(() => _busyId = null);
      showToast(context, e.message);
    }
  }

  Future<void> _deletePost(TenantPost post) async {
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Delete request?'),
        content: const Text('This removes your tenant request permanently. Landlords will no longer see or message about it.'),
        actions: [
          TextButton(onPressed: () => Navigator.of(ctx).pop(false), child: const Text('Keep it')),
          FilledButton(onPressed: () => Navigator.of(ctx).pop(true), child: const Text('Delete')),
        ],
      ),
    );
    if (ok != true || !mounted) return;
    setState(() => _busyId = post.id);
    try {
      await context.read<AppState>().api.deleteTenantPost(post.id);
      if (!mounted) return;
      setState(() => _busyId = null);
      showToast(context, 'Request deleted.');
      await load(silent: true);
    } on ApiException catch (e) {
      if (!mounted) return;
      setState(() => _busyId = null);
      showToast(context, e.message);
    }
  }

  @override
  Widget build(BuildContext context) {
    final state = context.watch<AppState>();
    final canPost = state.canPostNeed;
    return SafeArea(
      bottom: false,
      child: RefreshIndicator(
        onRefresh: () => load(silent: true),
        color: Brand.pink,
        child: ListView(
          padding: const EdgeInsets.fromLTRB(20, 18, 20, 28),
          children: [
            const Eyebrow('Tenant requests'),
            const SizedBox(height: 6),
            Text('Tenant requests', style: archivo(32, weight: FontWeight.w900, em: -0.04, height: 1.0)),
            const SizedBox(height: 10),
            Text(
              'Short requests from Sydney renters. Up to 40 words, live for two weeks. Verified landlords can message them directly from here.',
              style: inter(14, height: 1.55, color: Brand.inkSoft),
            ),
            if (canPost) ...[
              const SizedBox(height: 14),
              SizedBox(
                width: double.infinity,
                child: FilledButton.icon(
                  onPressed: _startPost,
                  icon: const Icon(Icons.add_rounded, size: 18),
                  label: const Text('Post what I need'),
                ),
              ),
            ],
            if (state.isLoggedIn && state.isTenant) ...[
              const SizedBox(height: 18),
              _MineSection(
                posts: _mine,
                busyId: _busyId,
                onEdit: (p) => _compose(existing: p),
                onStatus: (p) => _updatePost(
                  p,
                  {'status': p.isOpen ? 'fulfilled' : 'active'},
                  p.isOpen ? 'Marked as fulfilled. Congratulations!' : 'Request reopened.',
                ),
                onVisibility: (p) => _updatePost(
                  p,
                  {'visibility': p.isHidden ? 'public' : 'hidden'},
                  p.isHidden ? 'Request is visible again.' : 'Request hidden from the public feed.',
                ),
                onDelete: _deletePost,
              ),
            ],
            const SizedBox(height: 18),
            if (_loading && _posts.isEmpty) const LinearProgressIndicator(minHeight: 2, color: Brand.pink, backgroundColor: Brand.mist2),
            if (_error != null && _posts.isEmpty)
              ErrorState(title: 'Can’t load tenant requests', message: _error!, onRetry: load)
            else if (!_loading && _posts.isEmpty)
              EmptyState(
                icon: Icons.group_outlined,
                title: 'No open tenant requests yet',
                body: 'Be the first tenant to tell Sydney landlords what you need.',
                actionLabel: canPost ? 'Post what I need' : null,
                onAction: canPost ? _startPost : null,
              )
            else ...[
              Text('$_total active ${_total == 1 ? 'request' : 'requests'}', style: inter(12.5, weight: FontWeight.w600, color: Brand.muted)),
              const SizedBox(height: 10),
              for (final post in _posts) ...[
                _EnquiryCard(
                  post: post,
                  canMessage: state.canMessageTenants,
                  loggedIn: state.isLoggedIn,
                  busy: _busyId == post.id,
                  onMessage: () => _message(post),
                ),
                const SizedBox(height: 10),
              ],
            ],
          ],
        ),
      ),
    );
  }
}

/// The signed-in tenant's own requests: edit, fulfil, hide or delete.
class _MineSection extends StatelessWidget {
  const _MineSection({
    required this.posts,
    required this.busyId,
    required this.onEdit,
    required this.onStatus,
    required this.onVisibility,
    required this.onDelete,
  });

  final List<TenantPost> posts;
  final String? busyId;
  final void Function(TenantPost) onEdit;
  final void Function(TenantPost) onStatus;
  final void Function(TenantPost) onVisibility;
  final void Function(TenantPost) onDelete;

  @override
  Widget build(BuildContext context) {
    if (posts.isEmpty) {
      return Container(
        padding: const EdgeInsets.all(14),
        decoration: BoxDecoration(color: Brand.paper, borderRadius: BorderRadius.circular(Brand.rCard), border: Border.all(color: Brand.line)),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text('Your requests', style: inter(13.5, weight: FontWeight.w800)),
            const SizedBox(height: 4),
            Text('No requests yet. Tell landlords what you need — a short post gets replies from verified owners.', style: inter(12, color: Brand.inkSoft, height: 1.45)),
          ],
        ),
      );
    }
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text('Your requests', style: inter(13.5, weight: FontWeight.w800)),
        const SizedBox(height: 8),
        for (final p in posts) ...[
          Container(
            padding: const EdgeInsets.fromLTRB(14, 12, 8, 12),
            decoration: BoxDecoration(color: Brand.paper, borderRadius: BorderRadius.circular(Brand.rCard), border: Border.all(color: Brand.line)),
            child: Row(
              children: [
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Wrap(
                        spacing: 6,
                        runSpacing: 4,
                        crossAxisAlignment: WrapCrossAlignment.center,
                        children: [
                          Text('${p.bedLabel} in ${p.suburb}', style: inter(13.5, weight: FontWeight.w700)),
                          BadgePill(
                            p.statusLabel,
                            tone: p.isFulfilled ? BadgeTone.green : p.isOpen ? BadgeTone.pink : BadgeTone.neutral,
                          ),
                          if (p.isHidden) const BadgePill('Hidden', tone: BadgeTone.neutral),
                        ],
                      ),
                      const SizedBox(height: 3),
                      Text('${p.budgetLabel}${p.detailLabels.isEmpty ? '' : ' · ${p.detailLabels.join(' · ')}'}', style: inter(11.5, color: Brand.muted)),
                    ],
                  ),
                ),
                PopupMenuButton<String>(
                  enabled: busyId != p.id,
                  icon: const Icon(Icons.more_horiz_rounded, size: 20, color: Brand.muted),
                  tooltip: 'Request actions',
                  color: Brand.paper,
                  shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12), side: const BorderSide(color: Brand.line)),
                  onSelected: (value) {
                    switch (value) {
                      case 'edit':
                        onEdit(p);
                      case 'status':
                        onStatus(p);
                      case 'visibility':
                        onVisibility(p);
                      case 'delete':
                        onDelete(p);
                    }
                  },
                  itemBuilder: (_) => [
                    const PopupMenuItem(value: 'edit', child: Text('Edit request')),
                    PopupMenuItem(value: 'status', child: Text(p.isOpen ? 'Mark fulfilled' : 'Reopen request')),
                    PopupMenuItem(value: 'visibility', child: Text(p.isHidden ? 'Show publicly' : 'Hide from public')),
                    const PopupMenuItem(value: 'delete', child: Text('Delete request')),
                  ],
                ),
              ],
            ),
          ),
          const SizedBox(height: 8),
        ],
      ],
    );
  }
}

class _EnquiryCard extends StatelessWidget {
  const _EnquiryCard({
    required this.post,
    required this.canMessage,
    required this.loggedIn,
    required this.busy,
    required this.onMessage,
  });

  final TenantPost post;
  final bool canMessage;
  final bool loggedIn;
  final bool busy;
  final VoidCallback onMessage;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: Brand.paper,
        borderRadius: BorderRadius.circular(Brand.rCard),
        border: Border.all(color: Brand.line),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(children: [
            BadgePill(post.typeLabel, tone: BadgeTone.pink),
            const Spacer(),
            Text(post.budgetLabel, style: inter(12.5, weight: FontWeight.w600, color: Brand.muted)),
          ]),
          const SizedBox(height: 9),
          Text('${post.bedLabel} in ${post.suburb}', style: inter(17, weight: FontWeight.w800, em: -0.01)),
          if (post.detailLabels.isNotEmpty) ...[
            const SizedBox(height: 4),
            Text(post.detailLabels.join(' · '), style: inter(12, color: Brand.muted)),
          ],
          const SizedBox(height: 6),
          Text(post.bio, style: inter(13.5, height: 1.5, color: Brand.inkSoft)),
          const SizedBox(height: 10),
          Row(
            children: [
              Expanded(child: Text('Posted ${timeAgo(post.createdAt)}', style: inter(11.5, color: Brand.muted))),
              if (!loggedIn || canMessage)
                FilledButton.icon(
                  onPressed: busy ? null : onMessage,
                  icon: Icon(loggedIn ? Icons.message_outlined : Icons.login_rounded, size: 16),
                  label: Text(busy ? 'Opening…' : loggedIn ? 'Message this tenant' : 'Log in to message'),
                  style: FilledButton.styleFrom(
                    backgroundColor: Brand.pink,
                    foregroundColor: Brand.paper,
                    padding: const EdgeInsets.symmetric(horizontal: 14),
                    minimumSize: const Size(0, 38),
                    textStyle: inter(12.5, weight: FontWeight.w700),
                  ),
                ),
            ],
          ),
        ],
      ),
    );
  }
}

/// Compose / edit sheet for a tenant request. Returns the saved [TenantPost].
class TenantRequestSheet extends StatefulWidget {
  const TenantRequestSheet({super.key, this.existing});
  final TenantPost? existing;

  @override
  State<TenantRequestSheet> createState() => _TenantRequestSheetState();
}

class _TenantRequestSheetState extends State<TenantRequestSheet> {
  late final _suburb = TextEditingController(text: widget.existing?.suburb ?? '');
  late final _minRent = TextEditingController(text: widget.existing?.minRentDollars?.toString() ?? '');
  late final _maxRent = TextEditingController(text: widget.existing?.maxRentDollars.toString() ?? '');
  late final _moveIn = TextEditingController(text: widget.existing?.moveInDate ?? '');
  late final _occupants = TextEditingController(text: widget.existing?.occupants?.toString() ?? '');
  late final _bio = TextEditingController(text: widget.existing?.bio ?? '');
  late String _type = widget.existing?.propertyType ?? 'unit';
  late String _beds = widget.existing?.beds ?? 'B2';
  late String _baths = widget.existing?.baths == null ? 'any' : '${widget.existing!.baths}';
  late String _parking = widget.existing?.parking ?? 'carspot';
  late String _pets = widget.existing?.petFriendly ?? 'no';
  late String _contact = widget.existing?.contactPreference ?? 'message';
  late String _status = widget.existing?.status ?? 'active';
  late String _visibility = widget.existing?.visibility ?? 'public';
  bool _busy = false;
  String? _error;

  bool get _editing => widget.existing != null;

  @override
  void dispose() {
    _suburb.dispose();
    _minRent.dispose();
    _maxRent.dispose();
    _moveIn.dispose();
    _occupants.dispose();
    _bio.dispose();
    super.dispose();
  }

  int get _words => _bio.text.trim().isEmpty ? 0 : _bio.text.trim().split(RegExp(r'\s+')).length;

  Future<void> _submit() async {
    final maxRent = int.tryParse(_maxRent.text.trim());
    final minRent = _minRent.text.trim().isEmpty ? null : int.tryParse(_minRent.text.trim());
    final occupants = _occupants.text.trim().isEmpty ? null : int.tryParse(_occupants.text.trim());
    if (_suburb.text.trim().isEmpty || maxRent == null || maxRent < 50 || _words == 0) {
      setState(() => _error = 'Add a suburb, maximum weekly rent and a few words.');
      return;
    }
    if (minRent != null && (minRent < 50 || minRent > maxRent)) {
      setState(() => _error = 'Minimum rent must be at least \$50 and no higher than the maximum.');
      return;
    }
    if (occupants != null && (occupants < 1 || occupants > 20)) {
      setState(() => _error = 'Occupants must be between 1 and 20.');
      return;
    }
    if (_words > 40) {
      setState(() => _error = 'Keep it to 40 words or fewer.');
      return;
    }
    setState(() {
      _busy = true;
      _error = null;
    });
    final payload = <String, dynamic>{
      'propertyType': _type,
      'beds': _beds,
      'baths': _baths == 'any' ? null : int.parse(_baths),
      'parking': _parking,
      'petFriendly': _pets,
      'suburb': _suburb.text.trim(),
      'minRentPerWeek': minRent,
      'maxRentPerWeek': maxRent,
      'moveInDate': _moveIn.text.trim().isEmpty ? null : _moveIn.text.trim(),
      'occupants': occupants,
      'contactPreference': _contact,
      'bio': _bio.text.trim(),
      if (_editing) 'status': _status,
      if (_editing) 'visibility': _visibility,
    };
    try {
      final api = context.read<AppState>().api;
      final saved = _editing ? await api.updateTenantPost(widget.existing!.id, payload) : await api.createTenantPost(payload);
      if (mounted) Navigator.of(context).pop(saved);
    } on ApiException catch (e) {
      if (mounted) {
        setState(() {
          _busy = false;
          _error = e.message;
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: EdgeInsets.fromLTRB(20, 18, 20, MediaQuery.of(context).viewInsets.bottom + 22),
      child: SingleChildScrollView(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Center(child: Container(width: 38, height: 4, decoration: BoxDecoration(color: Brand.line, borderRadius: BorderRadius.circular(999)))),
            const SizedBox(height: 16),
            Text(_editing ? 'Edit tenant request' : 'Post what I need', style: T.h2),
            const SizedBox(height: 4),
            Text('Max 40 words. It stays live for two weeks. Only KYC-verified landlords can message you.', style: inter(13, color: Brand.muted)),
            const SizedBox(height: 16),
            DropdownButtonFormField<String>(
              initialValue: _type,
              decoration: const InputDecoration(labelText: 'Property type'),
              items: const [
                DropdownMenuItem(value: 'house', child: Text('House')),
                DropdownMenuItem(value: 'unit', child: Text('Unit or apartment')),
                DropdownMenuItem(value: 'granny-flat', child: Text('Granny flat')),
                DropdownMenuItem(value: 'studio', child: Text('Studio')),
                DropdownMenuItem(value: 'room', child: Text('Room')),
                DropdownMenuItem(value: 'sharehouse', child: Text('Sharehouse')),
              ],
              onChanged: (v) => setState(() => _type = v ?? 'unit'),
            ),
            const SizedBox(height: 10),
            Row(
              children: [
                Expanded(
                  child: DropdownButtonFormField<String>(
                    initialValue: _beds,
                    decoration: const InputDecoration(labelText: 'Bedrooms'),
                    items: const [
                      DropdownMenuItem(value: 'B1', child: Text('1 bed')),
                      DropdownMenuItem(value: 'B2', child: Text('2 bed')),
                      DropdownMenuItem(value: 'B3', child: Text('3 bed')),
                      DropdownMenuItem(value: 'B4+', child: Text('4+ bed')),
                    ],
                    onChanged: (v) => setState(() => _beds = v ?? 'B2'),
                  ),
                ),
                const SizedBox(width: 10),
                Expanded(
                  child: DropdownButtonFormField<String>(
                    initialValue: _baths,
                    decoration: const InputDecoration(labelText: 'Bathrooms'),
                    items: const [
                      DropdownMenuItem(value: 'any', child: Text('Any')),
                      DropdownMenuItem(value: '1', child: Text('1')),
                      DropdownMenuItem(value: '2', child: Text('2')),
                      DropdownMenuItem(value: '3', child: Text('3')),
                      DropdownMenuItem(value: '4', child: Text('4')),
                      DropdownMenuItem(value: '5', child: Text('5+')),
                    ],
                    onChanged: (v) => setState(() => _baths = v ?? 'any'),
                  ),
                ),
              ],
            ),
            const SizedBox(height: 10),
            Row(
              children: [
                Expanded(
                  child: DropdownButtonFormField<String>(
                    initialValue: _parking,
                    decoration: const InputDecoration(labelText: 'Parking'),
                    items: const [
                      DropdownMenuItem(value: 'carspot', child: Text('Car spot')),
                      DropdownMenuItem(value: 'garage', child: Text('Garage')),
                      DropdownMenuItem(value: 'on-street', child: Text('Street parking')),
                      DropdownMenuItem(value: 'none', child: Text('No parking')),
                    ],
                    onChanged: (v) => setState(() => _parking = v ?? 'none'),
                  ),
                ),
                const SizedBox(width: 10),
                Expanded(
                  child: DropdownButtonFormField<String>(
                    initialValue: _pets,
                    decoration: const InputDecoration(labelText: 'Pets'),
                    items: const [
                      DropdownMenuItem(value: 'no', child: Text('No pets')),
                      DropdownMenuItem(value: 'yes', child: Text('Pet friendly')),
                      DropdownMenuItem(value: 'must-have', child: Text('Need pet friendly')),
                    ],
                    onChanged: (v) => setState(() => _pets = v ?? 'no'),
                  ),
                ),
              ],
            ),
            const SizedBox(height: 10),
            TextField(controller: _suburb, decoration: const InputDecoration(labelText: 'Target suburb')),
            const SizedBox(height: 10),
            Row(
              children: [
                Expanded(
                  child: TextField(
                    controller: _minRent,
                    keyboardType: TextInputType.number,
                    decoration: const InputDecoration(labelText: 'Budget min (optional)', prefixText: '\$ '),
                  ),
                ),
                const SizedBox(width: 10),
                Expanded(
                  child: TextField(
                    controller: _maxRent,
                    keyboardType: TextInputType.number,
                    decoration: const InputDecoration(labelText: 'Max weekly rent (AUD)', prefixText: '\$ '),
                  ),
                ),
              ],
            ),
            const SizedBox(height: 10),
            Row(
              children: [
                Expanded(
                  child: TextField(
                    controller: _moveIn,
                    decoration: const InputDecoration(labelText: 'Move-in date (optional)', hintText: 'YYYY-MM-DD'),
                  ),
                ),
                const SizedBox(width: 10),
                Expanded(
                  child: TextField(
                    controller: _occupants,
                    keyboardType: TextInputType.number,
                    decoration: const InputDecoration(labelText: 'Occupants (optional)'),
                  ),
                ),
              ],
            ),
            const SizedBox(height: 10),
            DropdownButtonFormField<String>(
              initialValue: _contact,
              decoration: const InputDecoration(labelText: 'Preferred contact'),
              items: const [
                DropdownMenuItem(value: 'message', child: Text('Message me on Rent Hub')),
                DropdownMenuItem(value: 'phone', child: Text('Phone call')),
                DropdownMenuItem(value: 'email', child: Text('Email')),
              ],
              onChanged: (v) => setState(() => _contact = v ?? 'message'),
            ),
            if (_editing) ...[
              const SizedBox(height: 10),
              Row(
                children: [
                  Expanded(
                    child: DropdownButtonFormField<String>(
                      initialValue: _status,
                      decoration: const InputDecoration(labelText: 'Status'),
                      items: const [
                        DropdownMenuItem(value: 'active', child: Text('Open — still looking')),
                        DropdownMenuItem(value: 'fulfilled', child: Text('Fulfilled')),
                        DropdownMenuItem(value: 'closed', child: Text('Closed')),
                      ],
                      onChanged: (v) => setState(() => _status = v ?? 'active'),
                    ),
                  ),
                  const SizedBox(width: 10),
                  Expanded(
                    child: DropdownButtonFormField<String>(
                      initialValue: _visibility,
                      decoration: const InputDecoration(labelText: 'Visibility'),
                      items: const [
                        DropdownMenuItem(value: 'public', child: Text('Public')),
                        DropdownMenuItem(value: 'hidden', child: Text('Hidden')),
                      ],
                      onChanged: (v) => setState(() => _visibility = v ?? 'public'),
                    ),
                  ),
                ],
              ),
            ],
            const SizedBox(height: 10),
            TextField(
              controller: _bio,
              maxLines: 3,
              onChanged: (_) => setState(() {}),
              decoration: InputDecoration(labelText: 'What are you looking for?', helperText: '$_words/40 words'),
            ),
            if (_error != null) ...[
              const SizedBox(height: 8),
              Text(_error!, style: inter(12.5, color: Brand.red)),
            ],
            const SizedBox(height: 14),
            SizedBox(
              width: double.infinity,
              child: FilledButton(
                onPressed: _busy ? null : _submit,
                child: Text(_busy ? 'Saving…' : _editing ? 'Save changes' : 'Post what I need'),
              ),
            ),
          ],
        ),
      ),
    );
  }
}
