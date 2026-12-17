import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import 'package:url_launcher/url_launcher.dart';

import '../api.dart';
import '../config.dart';
import '../state.dart';
import '../theme.dart';
import '../widgets/common.dart';
import 'auth.dart';

/// Billing & receipts: payment history, listing passes and downloadable PDF
/// receipts. Receipts are generated server-side by /api/me/payments, which
/// returns a short-lived signed URL for each paid transaction. The app opens
/// that URL in the external browser so the PDF downloads without needing a
/// Bearer header (external browser links cannot attach one).
class BillingScreen extends StatefulWidget {
  const BillingScreen({super.key});

  @override
  State<BillingScreen> createState() => _BillingScreenState();
}

class _BillingScreenState extends State<BillingScreen> {
  List<_PaymentItem> _payments = const [];
  List<_CreditItem> _credits = const [];
  bool _loading = true;
  String? _error;
  String? _openingId;

  @override
  void initState() {
    super.initState();
    Future.microtask(() => _load());
  }

  Future<void> _load({bool silent = false}) async {
    if (!mounted) return;
    if (!silent) {
      setState(() {
        _loading = true;
        _error = null;
      });
    }
    final state = context.read<AppState>();
    if (!state.isLoggedIn) {
      if (!mounted) return;
      setState(() {
        _loading = false;
        _payments = const [];
        _credits = const [];
      });
      return;
    }
    try {
      final data = await state.api.myPayments();
      final payments = (data['payments'] as List? ?? const [])
          .whereType<Map>()
          .map((e) => _PaymentItem.fromJson(e.cast<String, dynamic>()))
          .toList();
      final credits = (data['credits'] as List? ?? const [])
          .whereType<Map>()
          .map((e) => _CreditItem.fromJson(e.cast<String, dynamic>()))
          .toList();
      if (!mounted) return;
      setState(() {
        _payments = payments;
        _credits = credits;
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

  Future<void> _openReceipt(String? receiptUrl, String key) async {
    if (receiptUrl == null || receiptUrl.isEmpty) return;
    final absolute = receiptUrl.startsWith('http://') || receiptUrl.startsWith('https://')
        ? receiptUrl
        : '${AppConfig.apiBase}$receiptUrl';
    final uri = Uri.tryParse(absolute);
    if (uri == null) {
      showToast(context, 'Receipt link is unavailable. Please try again.');
      return;
    }
    setState(() => _openingId = key);
    try {
      final launched = await launchUrl(uri, mode: LaunchMode.externalApplication);
      if (!mounted) return;
      if (!launched) showToast(context, 'Could not open the receipt. Please try again.');
    } catch (_) {
      if (mounted) showToast(context, 'Could not open the receipt. Please try again.');
    } finally {
      if (mounted) setState(() => _openingId = null);
    }
  }

  int get _paidCount => _payments.where((p) => p.isPaid).length;
  int get _totalPaidCents => _payments.where((p) => p.isPaid).fold<int>(0, (sum, p) => sum + p.amountCents);
  int get _activeCredits {
    final now = DateTime.now().millisecondsSinceEpoch;
    return _credits.where((c) => c.status == 'paid' && (c.expiresAt == null || c.expiresAt! > now)).length;
  }

  @override
  Widget build(BuildContext context) {
    final state = context.watch<AppState>();
    final signedIn = state.isLoggedIn;
    return Scaffold(
      backgroundColor: Brand.mist,
      body: SafeArea(
        bottom: false,
        child: RefreshIndicator(
          color: Brand.pink,
          onRefresh: () => _load(silent: true),
          child: ListView(
            physics: const AlwaysScrollableScrollPhysics(),
            padding: const EdgeInsets.only(bottom: 28),
            children: [
              const ScreenHeader(
                title: 'Billing & receipts',
                subtitle: 'Payment history and downloadable PDF receipts',
                actions: [],
              ),
              if (!signedIn)
                EmptyState(
                  icon: Icons.receipt_long_outlined,
                  title: 'Sign in to view receipts',
                  body: 'Your payment history and downloadable PDF receipts appear here after you sign in.',
                  actionLabel: 'Log in',
                  onAction: () => Navigator.of(context).push(appRoute(const AuthScreen(mode: AuthMode.login))),
                )
              else ...[
                Padding(
                  padding: const EdgeInsets.fromLTRB(20, 4, 20, 0),
                  child: Row(
                    children: [
                      Expanded(child: Text('Payments & receipts', style: T.h1)),
                    ],
                  ),
                ),
                const SizedBox(height: 6),
                Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 20),
                  child: Text(
                    'Every paid transaction includes a PDF receipt you can download and keep.',
                    style: inter(13, color: Brand.muted, height: 1.45),
                  ),
                ),
                const SizedBox(height: 16),
                Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 20),
                  child: Row(
                    children: [
                      Expanded(
                        child: _SummaryCard(
                          label: 'Total paid',
                          value: _loading ? '—' : _money(_totalPaidCents),
                          caption: 'AUD, incl. GST',
                        ),
                      ),
                      const SizedBox(width: 10),
                      Expanded(
                        child: _SummaryCard(
                          label: 'Payments',
                          value: _loading ? '—' : '$_paidCount',
                          caption: 'receipts ready',
                        ),
                      ),
                      const SizedBox(width: 10),
                      Expanded(
                        child: _SummaryCard(
                          label: 'Listing passes',
                          value: _loading ? '—' : '$_activeCredits',
                          caption: 'ready to publish',
                        ),
                      ),
                    ],
                  ),
                ),
                const SizedBox(height: 20),
                if (_loading)
                  const Padding(
                    padding: EdgeInsets.symmetric(horizontal: 20),
                    child: Column(
                      children: [
                        SkeletonBox(height: 108, radius: Brand.rCard),
                        SizedBox(height: 12),
                        SkeletonBox(height: 108, radius: Brand.rCard),
                      ],
                    ),
                  )
                else if (_error != null && _payments.isEmpty && _credits.isEmpty)
                  ErrorState(message: _error!, onRetry: () => _load())
                else ...[
                  if (_error != null)
                    Padding(
                      padding: const EdgeInsets.fromLTRB(20, 0, 20, 12),
                      child: Container(
                        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
                        decoration: BoxDecoration(
                          color: Brand.redSoft,
                          borderRadius: BorderRadius.circular(12),
                          border: Border.all(color: Brand.red.withValues(alpha: 0.25)),
                        ),
                        child: Row(
                          children: [
                            const Icon(Icons.wifi_off_rounded, size: 16, color: Brand.red),
                            const SizedBox(width: 8),
                            Expanded(child: Text(_error!, style: inter(12, color: Brand.red))),
                            TextButton(
                              onPressed: () => _load(),
                              style: TextButton.styleFrom(
                                foregroundColor: Brand.red,
                                padding: const EdgeInsets.symmetric(horizontal: 8),
                                minimumSize: const Size(0, 32),
                                textStyle: inter(12, weight: FontWeight.w700),
                              ),
                              child: const Text('Retry'),
                            ),
                          ],
                        ),
                      ),
                    ),
                  Padding(
                    padding: const EdgeInsets.fromLTRB(20, 0, 20, 10),
                    child: Row(
                      children: [
                        Text('Payment history', style: T.h3),
                        const Spacer(),
                        if (_payments.isNotEmpty) Text('${_payments.length} total', style: inter(12, color: Brand.muted)),
                      ],
                    ),
                  ),
                  if (_payments.isEmpty)
                    const EmptyState(
                      icon: Icons.receipt_long_outlined,
                      title: 'No payments yet',
                      body: 'Agent listing credits, featured badges and lease holding fees will show up here with downloadable PDF receipts.',
                      compact: true,
                    )
                  else
                    for (final payment in _payments)
                      Padding(
                        padding: const EdgeInsets.fromLTRB(20, 0, 20, 10),
                        child: _PaymentCard(
                          payment: payment,
                          opening: _openingId == payment.id,
                          onReceipt: () => _openReceipt(payment.receiptUrl, payment.id),
                        ),
                      ),
                  if (_credits.isNotEmpty) ...[
                    const SizedBox(height: 10),
                    Padding(
                      padding: const EdgeInsets.fromLTRB(20, 0, 20, 10),
                      child: Row(
                        children: [
                          Text('Listing passes', style: T.h3),
                          const Spacer(),
                          Text('${_credits.length} total', style: inter(12, color: Brand.muted)),
                        ],
                      ),
                    ),
                    for (final credit in _credits)
                      Padding(
                        padding: const EdgeInsets.fromLTRB(20, 0, 20, 10),
                        child: _CreditCard(
                          credit: credit,
                          opening: _openingId == credit.id,
                          onReceipt: () => _openReceipt(credit.receiptUrl, credit.id),
                        ),
                      ),
                  ],
                  const SizedBox(height: 6),
                  Padding(
                    padding: const EdgeInsets.symmetric(horizontal: 20),
                    child: Text(
                      'Receipts include the item, amount, payment method and reference. Links are refreshed each time you open this page; need help? hello@renthub.arviontech.org',
                      style: inter(11.5, color: Brand.muted, height: 1.45),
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

/* ─────────────────────────────── models ────────────────────────────────── */

class _PaymentItem {
  const _PaymentItem({
    required this.id,
    required this.kind,
    required this.amountCents,
    required this.status,
    required this.createdAt,
    required this.listingTitle,
    required this.receiptUrl,
  });

  final String id;
  final String kind;
  final int amountCents;
  final String status;
  final int createdAt;
  final String? listingTitle;
  final String? receiptUrl;

  bool get isPaid => status == 'succeeded' || status == 'paid';

  factory _PaymentItem.fromJson(Map<String, dynamic> json) {
    final title = json['listingTitle'];
    final receipt = json['receiptUrl'];
    return _PaymentItem(
      id: '${json['id'] ?? ''}',
      kind: '${json['kind'] ?? ''}',
      amountCents: (json['amountCents'] as num?)?.toInt() ?? 0,
      status: '${json['status'] ?? ''}',
      createdAt: (json['createdAt'] as num?)?.toInt() ?? 0,
      listingTitle: title is String && title.isNotEmpty ? title : null,
      receiptUrl: receipt is String && receipt.isNotEmpty ? receipt : null,
    );
  }
}

class _CreditItem {
  const _CreditItem({
    required this.id,
    required this.plan,
    required this.amountCents,
    required this.status,
    required this.createdAt,
    required this.expiresAt,
    required this.receiptUrl,
  });

  final String id;
  final String plan;
  final int amountCents;
  final String status;
  final int createdAt;
  final int? expiresAt;
  final String? receiptUrl;

  factory _CreditItem.fromJson(Map<String, dynamic> json) {
    final receipt = json['receiptUrl'];
    final expires = json['expiresAt'];
    return _CreditItem(
      id: '${json['id'] ?? ''}',
      plan: '${json['plan'] ?? ''}',
      amountCents: (json['amountCents'] as num?)?.toInt() ?? 0,
      status: '${json['status'] ?? ''}',
      createdAt: (json['createdAt'] as num?)?.toInt() ?? 0,
      expiresAt: expires is num ? expires.toInt() : null,
      receiptUrl: receipt is String && receipt.isNotEmpty ? receipt : null,
    );
  }
}

/* ───────────────────────────── widgets ─────────────────────────────────── */

class _SummaryCard extends StatelessWidget {
  const _SummaryCard({required this.label, required this.value, required this.caption});

  final String label;
  final String value;
  final String caption;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.fromLTRB(12, 14, 12, 14),
      decoration: BoxDecoration(
        color: Brand.paper,
        borderRadius: BorderRadius.circular(Brand.rCard),
        border: Border.all(color: Brand.line),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(label.toUpperCase(), style: inter(9.5, weight: FontWeight.w700, color: Brand.muted, em: 0.08), maxLines: 1, overflow: TextOverflow.ellipsis),
          const SizedBox(height: 4),
          FittedBox(
            fit: BoxFit.scaleDown,
            alignment: Alignment.centerLeft,
            child: Text(value, style: archivo(24, weight: FontWeight.w900, em: -0.02, height: 1)),
          ),
          const SizedBox(height: 3),
          Text(caption, style: inter(9.5, color: Brand.muted), maxLines: 1, overflow: TextOverflow.ellipsis),
        ],
      ),
    );
  }
}

class _PaymentCard extends StatelessWidget {
  const _PaymentCard({required this.payment, required this.opening, required this.onReceipt});

  final _PaymentItem payment;
  final bool opening;
  final VoidCallback onReceipt;

  @override
  Widget build(BuildContext context) {
    final subtitle = [
      if (payment.listingTitle != null) payment.listingTitle!,
      _date(payment.createdAt),
    ].join(' · ');
    return Container(
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: Brand.paper,
        borderRadius: BorderRadius.circular(Brand.rCard),
        border: Border.all(color: Brand.line),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Container(
                width: 38,
                height: 38,
                decoration: BoxDecoration(color: Brand.pinkSoft, borderRadius: BorderRadius.circular(11)),
                child: Icon(_kindIcon(payment.kind), size: 19, color: Brand.pinkDeep),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      children: [
                        Expanded(
                          child: Text(
                            _kindLabel(payment.kind),
                            style: inter(14, weight: FontWeight.w700),
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                          ),
                        ),
                        const SizedBox(width: 8),
                        BadgePill(_statusLabel(payment.status), tone: _statusTone(payment.status)),
                      ],
                    ),
                    const SizedBox(height: 3),
                    Text(subtitle, style: inter(11.5, color: Brand.muted), maxLines: 2, overflow: TextOverflow.ellipsis),
                  ],
                ),
              ),
            ],
          ),
          const SizedBox(height: 12),
          Row(
            children: [
              Text(_money(payment.amountCents), style: archivo(20, weight: FontWeight.w900, em: -0.02, height: 1)),
              const Spacer(),
              if (payment.receiptUrl != null)
                _ReceiptButton(busy: opening, onPressed: onReceipt)
              else
                Text(
                  payment.isPaid ? 'Receipt unavailable' : 'No receipt for this status',
                  style: inter(11, color: Brand.muted),
                ),
            ],
          ),
        ],
      ),
    );
  }
}

class _CreditCard extends StatelessWidget {
  const _CreditCard({required this.credit, required this.opening, required this.onReceipt});

  final _CreditItem credit;
  final bool opening;
  final VoidCallback onReceipt;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: Brand.paper,
        borderRadius: BorderRadius.circular(Brand.rCard),
        border: Border.all(color: Brand.line),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Container(
                width: 38,
                height: 38,
                decoration: BoxDecoration(color: Brand.mist, borderRadius: BorderRadius.circular(11)),
                child: const Icon(Icons.sell_outlined, size: 19, color: Brand.ink),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(_planLabel(credit.plan), style: inter(14, weight: FontWeight.w700), maxLines: 1, overflow: TextOverflow.ellipsis),
                    const SizedBox(height: 3),
                    Text('Bought ${_date(credit.createdAt)}', style: inter(11.5, color: Brand.muted), maxLines: 1, overflow: TextOverflow.ellipsis),
                  ],
                ),
              ),
              const SizedBox(width: 8),
              Column(
                crossAxisAlignment: CrossAxisAlignment.end,
                children: [
                  Text(_money(credit.amountCents), style: archivo(16, weight: FontWeight.w900, em: -0.02, height: 1)),
                  const SizedBox(height: 5),
                  BadgePill(_creditStatusLabel(credit.status), tone: _statusTone(credit.status)),
                ],
              ),
            ],
          ),
          if (credit.receiptUrl != null) ...[
            const SizedBox(height: 10),
            _ReceiptButton(busy: opening, onPressed: onReceipt),
          ],
        ],
      ),
    );
  }
}

class _ReceiptButton extends StatelessWidget {
  const _ReceiptButton({required this.busy, required this.onPressed});

  final bool busy;
  final VoidCallback onPressed;

  @override
  Widget build(BuildContext context) {
    return OutlinedButton.icon(
      onPressed: busy ? null : onPressed,
      icon: busy
          ? const SizedBox(width: 14, height: 14, child: CircularProgressIndicator(strokeWidth: 2, color: Brand.ink))
          : const Icon(Icons.download_rounded, size: 16),
      label: Text(busy ? 'Opening…' : 'Download receipt'),
      style: OutlinedButton.styleFrom(
        foregroundColor: Brand.ink,
        side: const BorderSide(color: Brand.line),
        minimumSize: const Size(0, 38),
        padding: const EdgeInsets.symmetric(horizontal: 14),
        textStyle: inter(12.5, weight: FontWeight.w700),
        shape: const StadiumBorder(),
      ),
    );
  }
}

/* ───────────────────────────── helpers ─────────────────────────────────── */

const _months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

String _money(int cents) {
  final negative = cents < 0;
  final abs = cents.abs();
  final whole = abs ~/ 100;
  final frac = (abs % 100).toString().padLeft(2, '0');
  final digits = whole.toString();
  final buffer = StringBuffer();
  for (var i = 0; i < digits.length; i++) {
    if (i > 0 && (digits.length - i) % 3 == 0) buffer.write(',');
    buffer.write(digits[i]);
  }
  return '${negative ? '-' : ''}\$${buffer.toString()}.$frac';
}

String _date(int ms) {
  if (ms <= 0) return 'Date unavailable';
  final d = DateTime.fromMillisecondsSinceEpoch(ms);
  final hour = d.hour == 0 ? 12 : (d.hour > 12 ? d.hour - 12 : d.hour);
  final minute = d.minute.toString().padLeft(2, '0');
  final period = d.hour >= 12 ? 'pm' : 'am';
  return '${d.day} ${_months[d.month - 1]} ${d.year} · $hour:$minute$period';
}

String _humanise(String value) {
  final cleaned = value.replaceAll(RegExp(r'[_-]+'), ' ').trim();
  if (cleaned.isEmpty) return 'Payment';
  return cleaned[0].toUpperCase() + cleaned.substring(1);
}

String _kindLabel(String kind) => switch (kind) {
      'agent_listing' => 'Agent listing credit',
      'featured_badge' => 'Featured badge',
      'boost' => 'Premium Boost',
      'agent_badge' => 'Agent badge',
      'lease' => 'Lease holding fee',
      _ => _humanise(kind),
    };

IconData _kindIcon(String kind) => switch (kind) {
      'agent_listing' => Icons.sell_outlined,
      'featured_badge' => Icons.star_outline_rounded,
      'boost' => Icons.rocket_launch_outlined,
      'agent_badge' => Icons.workspace_premium_outlined,
      'lease' => Icons.vpn_key_outlined,
      _ => Icons.receipt_long_outlined,
    };

String _planLabel(String plan) {
  if (plan == 'agent-4-week') return 'Agent listing · 4 weeks';
  return _humanise(plan);
}

String _statusLabel(String status) => switch (status) {
      'succeeded' || 'paid' => 'Paid',
      'refunded' => 'Refunded',
      'pending' || 'requires_confirmation' => 'Pending',
      'failed' || 'error' => 'Failed',
      'expired' || 'cancelled' => 'Expired',
      _ => _humanise(status),
    };

String _creditStatusLabel(String status) => switch (status) {
      'paid' => 'Paid',
      'consumed' => 'Used',
      'expired' => 'Expired',
      'refunded' => 'Refunded',
      _ => _humanise(status),
    };

BadgeTone _statusTone(String status) => switch (status) {
      'succeeded' || 'paid' || 'consumed' => BadgeTone.green,
      'refunded' => BadgeTone.amber,
      'failed' || 'error' => BadgeTone.red,
      _ => BadgeTone.neutral,
    };
