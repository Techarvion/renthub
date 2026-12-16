import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../api.dart';
import '../models.dart';
import '../state.dart';
import '../theme.dart';
import '../widgets/brand.dart';
import '../widgets/common.dart';

/// Tenant notices: short "I'm a Tenant making Enquiries" requests, max 40 words,
/// removed automatically after two weeks.
class EnquiriesScreen extends StatefulWidget {
  const EnquiriesScreen({super.key});

  @override
  State<EnquiriesScreen> createState() => EnquiriesScreenState();
}

class EnquiriesScreenState extends State<EnquiriesScreen> {
  List<TenantPost> _posts = const [];
  int _total = 0;
  bool _loading = true;
  String? _error;

  @override
  void initState() {
    super.initState();
    Future.microtask(load);
  }

  Future<void> load({bool silent = false}) async {
    if (!mounted) return;
    if (!silent) setState(() => _loading = true);
    try {
      final res = await context.read<AppState>().api.tenantPosts({'limit': '40'});
      if (!mounted) return;
      setState(() {
        _posts = res.posts;
        _total = res.total;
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

  Future<void> _compose() async {
    final state = context.read<AppState>();
    if (!state.isLoggedIn) {
      showToast(context, 'Sign in as a tenant to post an enquiry');
      return;
    }
    if (state.user?.role != 'tenant') {
      showToast(context, 'Only tenant accounts can post an enquiry');
      return;
    }
    final created = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      backgroundColor: Brand.paper,
      shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(22))),
      builder: (_) => const _EnquirySheet(),
    );
    if (created == true) load();
  }

  @override
  Widget build(BuildContext context) {
    return SafeArea(
      bottom: false,
      child: RefreshIndicator(
        onRefresh: () => load(silent: true),
        color: Brand.pink,
        child: ListView(
          padding: const EdgeInsets.fromLTRB(20, 18, 20, 28),
          children: [
            Row(
              children: [
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      const Eyebrow('Tenant enquiries'),
                      const SizedBox(height: 6),
                      Text('I’m a Tenant\nMaking Enquiries', style: archivo(32, weight: FontWeight.w900, em: -0.04, height: 1.0)),
                    ],
                  ),
                ),
                IconButton.filledTonal(
                  onPressed: _compose,
                  icon: const Icon(Icons.add_rounded),
                  tooltip: 'Post an enquiry',
                  style: IconButton.styleFrom(backgroundColor: Brand.pinkSoft, foregroundColor: Brand.pinkDeep),
                ),
              ],
            ),
            const SizedBox(height: 10),
            Text(
              'Short notices from Sydney renters. Up to 40 words, live for two weeks, then they drop away.',
              style: inter(14, height: 1.55, color: Brand.inkSoft),
            ),
            const SizedBox(height: 18),
            if (_loading && _posts.isEmpty) const LinearProgressIndicator(minHeight: 2, color: Brand.pink, backgroundColor: Brand.mist2),
            if (_error != null && _posts.isEmpty)
              ErrorState(title: 'Can’t load enquiries', message: _error!, onRetry: load)
            else if (!_loading && _posts.isEmpty)
              EmptyState(
                icon: Icons.group_outlined,
                title: 'No open enquiries yet',
                body: 'Be the first tenant to tell Sydney landlords what you need.',
                actionLabel: 'Post an enquiry',
                onAction: _compose,
              )
            else ...[
              Text('$_total active ${_total == 1 ? 'enquiry' : 'enquiries'}', style: inter(12.5, weight: FontWeight.w600, color: Brand.muted)),
              const SizedBox(height: 10),
              for (final post in _posts) ...[
                _EnquiryCard(post: post),
                const SizedBox(height: 10),
              ],
            ],
          ],
        ),
      ),
    );
  }
}

class _EnquiryCard extends StatelessWidget {
  const _EnquiryCard({required this.post});
  final TenantPost post;

  String get _type => switch (post.propertyType) {
        'house' => 'House',
        'granny-flat' => 'Granny flat',
        'studio' => 'Studio',
        'room' => 'Room',
        'sharehouse' => 'Sharehouse',
        _ => 'Unit',
      };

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
            BadgePill(_type, tone: BadgeTone.pink),
            const Spacer(),
            Text('up to ${post.rentLabel}/wk', style: inter(12.5, weight: FontWeight.w600, color: Brand.muted)),
          ]),
          const SizedBox(height: 9),
          Text('${post.beds.replaceFirst('B', '')} bed in ${post.suburb}', style: inter(17, weight: FontWeight.w800, em: -0.01)),
          const SizedBox(height: 5),
          Text(post.bio, style: inter(13.5, height: 1.5, color: Brand.inkSoft)),
          const SizedBox(height: 10),
          Text('Posted ${timeAgo(post.createdAt)}', style: inter(11.5, color: Brand.muted)),
        ],
      ),
    );
  }
}

class _EnquirySheet extends StatefulWidget {
  const _EnquirySheet();
  @override
  State<_EnquirySheet> createState() => _EnquirySheetState();
}

class _EnquirySheetState extends State<_EnquirySheet> {
  final _suburb = TextEditingController();
  final _rent = TextEditingController();
  final _bio = TextEditingController();
  String _type = 'unit';
  final String _beds = 'B2';
  bool _busy = false;
  String? _error;

  @override
  void dispose() {
    _suburb.dispose();
    _rent.dispose();
    _bio.dispose();
    super.dispose();
  }

  int get _words => _bio.text.trim().isEmpty ? 0 : _bio.text.trim().split(RegExp(r'\s+')).length;

  Future<void> _submit() async {
    final rent = int.tryParse(_rent.text.trim());
    if (_suburb.text.trim().isEmpty || rent == null || rent < 50 || _words == 0) {
      setState(() => _error = 'Add a suburb, weekly rent and a few words.');
      return;
    }
    if (_words > 50) {
      setState(() => _error = 'Keep it to 40 words or fewer.');
      return;
    }
    setState(() { _busy = true; _error = null; });
    try {
      await context.read<AppState>().api.createTenantPost({
        'propertyType': _type,
        'beds': _beds,
        'parking': 'carspot',
        'petFriendly': 'no',
        'suburb': _suburb.text.trim(),
        'maxRentPerWeek': rent,
        'bio': _bio.text.trim(),
      });
      if (mounted) Navigator.of(context).pop(true);
    } on ApiException catch (e) {
      if (mounted) setState(() { _busy = false; _error = e.message; });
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
            Text('Post an enquiry', style: T.h2),
            const SizedBox(height: 4),
            Text('Max 40 words. It stays live for two weeks.', style: inter(13, color: Brand.muted)),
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
            TextField(controller: _suburb, decoration: const InputDecoration(labelText: 'Suburb')),
            const SizedBox(height: 10),
            TextField(controller: _rent, keyboardType: TextInputType.number, decoration: const InputDecoration(labelText: 'Max weekly rent (AUD)', prefixText: '\$ ')),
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
                child: Text(_busy ? 'Posting…' : 'Post enquiry'),
              ),
            ),
          ],
        ),
      ),
    );
  }
}
