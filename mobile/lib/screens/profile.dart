import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import 'package:url_launcher/url_launcher.dart';

import '../api.dart';
import '../models.dart';
import '../state.dart';
import '../theme.dart';
import '../widgets/brand.dart';
import '../widgets/common.dart';
import 'admin_sync.dart';
import 'auth.dart';
import 'billing.dart';
import 'dashboard.dart';
import 'enquiries.dart';
import 'inspections.dart';
import 'saved.dart';
import 'notifications.dart';
import 'shell.dart';
import 'welcome.dart';

/// Profile: identity, verification, tools and account actions.
class ProfileScreen extends StatefulWidget {
  const ProfileScreen({super.key, this.onOpenTab});
  final void Function(int index)? onOpenTab;

  @override
  State<ProfileScreen> createState() => _ProfileScreenState();
}

class _ProfileScreenState extends State<ProfileScreen> {
  bool _kycBusy = false;

  Future<void> _submitKyc() async {
    final state = context.read<AppState>();
    setState(() => _kycBusy = true);
    try {
      await state.api.submitKyc();
      await state.refreshUser();
      if (mounted) showToast(context, 'Verification submitted. We’ll be in touch within a day.');
    } on ApiException catch (e) {
      if (mounted) showToast(context, e.message);
    } finally {
      if (mounted) setState(() => _kycBusy = false);
    }
  }

  Future<void> _signOut() async {
    final state = context.read<AppState>();
    await state.logout();
    if (!mounted) return;
    Navigator.of(context).pushAndRemoveUntil(appRoute(const WelcomeScreen()), (_) => false);
  }

  @override
  Widget build(BuildContext context) {
    final state = context.watch<AppState>();
    final user = state.user;
    if (user == null) {
      return SafeArea(
        bottom: false,
        child: EmptyState(
          icon: Icons.person_outline_rounded,
          title: 'Not signed in',
          body: 'Log in to manage your listings, saved homes and messages.',
          actionLabel: 'Log in',
          onAction: () => Navigator.of(context).push(appRoute(const AuthScreen(mode: AuthMode.login))),
        ),
      );
    }

    return SafeArea(
      bottom: false,
      child: ListView(
        padding: const EdgeInsets.fromLTRB(20, 16, 20, 28),
        children: [
          const Eyebrow('Your account'),
          const SizedBox(height: 10),
          Row(
            children: [
              Avatar(initials: user.initials, size: 64, background: Brand.ink, foreground: Brand.paper),
              const SizedBox(width: 14),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(user.fullName.isEmpty ? 'Rent Hub member' : user.fullName, style: T.h2, maxLines: 1, overflow: TextOverflow.ellipsis),
                    const SizedBox(height: 3),
                    Row(
                      children: [
                        BadgePill(user.roleLabel, tone: user.isAdmin ? BadgeTone.dark : BadgeTone.neutral),
                        if (user.verified) ...[
                          const SizedBox(width: 6),
                          const BadgePill('Verified', tone: BadgeTone.green, icon: Icons.verified_rounded),
                        ],
                      ],
                    ),
                  ],
                ),
              ),
            ],
          ),
          const SizedBox(height: 20),
          _VerificationCard(status: user.kycLabel, verified: user.verified, busy: _kycBusy, onSubmit: _submitKyc),
          const SizedBox(height: 18),
          if (user.isLandlord) ...[
            _ActionCard(
              icon: Icons.insights_rounded,
              title: 'Dashboard',
              subtitle: user.isAgent ? 'Rent roll, views and enquiries' : 'Listings, views and enquiries',
              onTap: () => Navigator.of(context).push(appRoute(const DashboardScreen())),
            ),
            const SizedBox(height: 10),
          ],
          if (user.isAdmin) ...[
            _ActionCard(
              icon: Icons.facebook,
              title: 'Facebook sync',
              subtitle: 'Group sync status and pending posts',
              onTap: () => Navigator.of(context).push(appRoute(const AdminSyncScreen())),
            ),
            const SizedBox(height: 10),
          ],
          if (user.isTenant) ...[
            _ActionCard(
              icon: Icons.post_add_rounded,
              title: 'Post what I need',
              subtitle: 'Tell landlords what you are looking for',
              onTap: () async {
                final created = await showModalBottomSheet<TenantPost>(
                  context: context,
                  isScrollControlled: true,
                  backgroundColor: Brand.paper,
                  shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(22))),
                  builder: (_) => const TenantRequestSheet(),
                );
                if (created != null && context.mounted) {
                  showToast(context, 'Your tenant request is live. Verified landlords can now message you.');
                }
              },
            ),
            const SizedBox(height: 10),
            _ActionCard(
              icon: Icons.group_outlined,
              title: 'Tenant requests',
              subtitle: 'What renters are asking for · manage your requests',
              onTap: () {
                if (widget.onOpenTab != null) {
                  widget.onOpenTab!(3);
                } else {
                  Navigator.of(context).push(appRoute(const RootShell(initialIndex: 3)));
                }
              },
            ),
            const SizedBox(height: 10),
          ],
          _ActionCard(
            icon: Icons.event_available_outlined,
            title: 'Inspections',
            subtitle: 'Upcoming and past inspections',
            onTap: () => Navigator.of(context).push(appRoute(const InspectionsScreen())),
          ),
          const SizedBox(height: 10),
          _ActionCard(
            icon: Icons.favorite_border_rounded,
            title: 'Saved homes',
            subtitle: 'Your shortlist and search alerts',
            onTap: () => Navigator.of(context).push(appRoute(const SavedHomesScreen())),
          ),
          const SizedBox(height: 10),
          _ActionCard(
            icon: Icons.notifications_none_rounded,
            title: 'Notifications',
            subtitle: state.unreadNotifications > 0 ? '${state.unreadNotifications} unread' : 'You’re up to date',
            onTap: () => Navigator.of(context).push(appRoute(const NotificationsScreen())),
          ),
          const SizedBox(height: 10),
          _ActionCard(
            icon: Icons.receipt_long_outlined,
            title: 'Billing & receipts',
            subtitle: 'Payment history and downloadable PDF receipts',
            onTap: () => Navigator.of(context).push(appRoute(const BillingScreen())),
          ),
          const SizedBox(height: 24),
          const Hairline(),
          const SizedBox(height: 16),
          Text('Account', style: inter(12, weight: FontWeight.w700, color: Brand.muted, em: 0.06)),
          const SizedBox(height: 10),
          _InfoLine(label: 'Email', value: user.email),
          _InfoLine(label: 'Role', value: user.roleLabel),
          if (user.company != null && user.company!.isNotEmpty) _InfoLine(label: 'Company', value: user.company!),
          const SizedBox(height: 18),
          _ActionCard(
            icon: Icons.shield_outlined,
            title: 'Renting safely',
            subtitle: 'How we keep Rent Hub scam-free',
            onTap: () => showAppSheet(
              context,
              Padding(
                padding: const EdgeInsets.fromLTRB(20, 8, 20, 24),
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    const SheetHandle(),
                    Text('Renting safely', style: T.h2),
                    const SizedBox(height: 12),
                    for (final tip in const [
                      'Inspect the property before you pay any bond or holding deposit.',
                      'Never send money by gift card, crypto or wire transfer.',
                      'Keep conversations inside Rent Hub until you have met the owner.',
                      'Report anything that feels off. Our team reviews every report.',
                    ])
                      Padding(
                        padding: const EdgeInsets.only(bottom: 10),
                        child: Row(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            const Padding(
                              padding: EdgeInsets.only(top: 3),
                              child: Icon(Icons.check_circle_outline_rounded, size: 16, color: Brand.green),
                            ),
                            const SizedBox(width: 8),
                            Expanded(child: Text(tip, style: inter(13.5, height: 1.5, color: Brand.inkSoft))),
                          ],
                        ),
                      ),
                    const SizedBox(height: 8),
                    AppButton(label: 'Got it', onPressed: () => Navigator.of(context).pop()),
                  ],
                ),
              ),
            ),
          ),
          const SizedBox(height: 10),
          _ActionCard(
            icon: Icons.description_outlined,
            title: 'Terms & privacy',
            subtitle: 'Fair-use rules and how we handle your data',
            onTap: _openTerms,
          ),
          const SizedBox(height: 26),
          AppButton(
            label: 'Sign out',
            variant: AppButtonVariant.secondary,
            onPressed: _signOut,
          ),
          const SizedBox(height: 22),
          Center(child: const BrandLockup(height: 26)),
          const SizedBox(height: 8),
          Center(child: Text('Rent Hub 1.2.0 · Made in Sydney', style: inter(11, color: Brand.muted))),
        ],
      ),
    );
  }

  Future<void> _openTerms() async {
    final uri = Uri.parse('https://renthub.arviontech.org/terms');
    final ok = await launchUrl(uri, mode: LaunchMode.externalApplication);
    if (!ok && mounted) {
      showToast(context, 'Terms: renthub.arviontech.org/terms · Privacy: renthub.arviontech.org/privacy');
    }
  }
}

class _VerificationCard extends StatelessWidget {
  const _VerificationCard({required this.status, required this.verified, required this.busy, required this.onSubmit});
  final String status;
  final bool verified;
  final bool busy;
  final VoidCallback onSubmit;

  @override
  Widget build(BuildContext context) {
    final pending = status.toLowerCase().contains('review');
    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: verified ? Brand.greenSoft : Brand.paper,
        borderRadius: BorderRadius.circular(Brand.rCard),
        border: Border.all(color: verified ? Brand.green.withValues(alpha: 0.2) : Brand.line),
      ),
      child: Row(
        children: [
          Container(
            width: 42,
            height: 42,
            decoration: BoxDecoration(
              color: verified ? Brand.paper : Brand.mist,
              borderRadius: BorderRadius.circular(12),
            ),
            child: Icon(
              verified ? Icons.verified_user_rounded : Icons.fingerprint_rounded,
              size: 21,
              color: verified ? Brand.green : Brand.inkSoft,
            ),
          ),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text('Identity verification', style: inter(13.5, weight: FontWeight.w700)),
                const SizedBox(height: 2),
                Text(
                  verified
                      ? 'Verified. Your listings show the green tick.'
                      : pending
                          ? 'In review. Usually takes less than a day.'
                          : 'Verified landlords get more replies. Takes about two minutes.',
                  style: inter(11.5, color: Brand.inkSoft, height: 1.4),
                ),
              ],
            ),
          ),
          const SizedBox(width: 8),
          if (verified)
            const BadgePill('Verified', tone: BadgeTone.green)
          else if (pending)
            const BadgePill('In review', tone: BadgeTone.amber)
          else
            AppButton(label: 'Verify', variant: AppButtonVariant.primary, expand: false, height: 38, small: true, loading: busy, onPressed: busy ? null : onSubmit),
        ],
      ),
    );
  }
}

class _ActionCard extends StatelessWidget {
  const _ActionCard({required this.icon, required this.title, required this.subtitle, required this.onTap});
  final IconData icon;
  final String title;
  final String subtitle;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return Material(
      color: Brand.paper,
      borderRadius: BorderRadius.circular(Brand.rCard),
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(Brand.rCard),
        child: Container(
          padding: const EdgeInsets.all(14),
          decoration: BoxDecoration(borderRadius: BorderRadius.circular(Brand.rCard), border: Border.all(color: Brand.line)),
          child: Row(
            children: [
              Container(
                width: 38,
                height: 38,
                decoration: BoxDecoration(color: Brand.mist, borderRadius: BorderRadius.circular(11)),
                child: Icon(icon, size: 19, color: Brand.ink),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(title, style: inter(14, weight: FontWeight.w600)),
                    Text(subtitle, style: inter(11.5, color: Brand.muted), maxLines: 1, overflow: TextOverflow.ellipsis),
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

class _InfoLine extends StatelessWidget {
  const _InfoLine({required this.label, required this.value});
  final String label;
  final String value;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 7),
      child: Row(
        children: [
          Text(label, style: inter(13, color: Brand.muted)),
          const Spacer(),
          Text(value, style: inter(13, weight: FontWeight.w500)),
        ],
      ),
    );
  }
}
