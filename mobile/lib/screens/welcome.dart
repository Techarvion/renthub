import 'package:flutter/material.dart';

import '../theme.dart';
import '../widgets/brand.dart';
import '../widgets/common.dart';
import 'auth.dart';

/// Welcome / role choice: photography, the promise, then three role cards.
class WelcomeScreen extends StatelessWidget {
  const WelcomeScreen({super.key});

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: Brand.mist,
      body: ListView(
        padding: EdgeInsets.zero,
        children: [
          SizedBox(
            height: 330,
            width: double.infinity,
            child: Image.asset('assets/photos/welcome-home.jpg', fit: BoxFit.cover),
          ),
          Padding(
            padding: const EdgeInsets.fromLTRB(20, 24, 20, 0),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                RichText(
                  text: TextSpan(
                    style: archivo(38, weight: FontWeight.w900, em: -0.035, height: 0.98),
                    children: [
                      TextSpan(text: 'RENT HUB', style: const TextStyle(color: Brand.pink)),
                      const TextSpan(text: '\nLandlords list', style: TextStyle(color: Brand.ink)),
                      TextSpan(text: '\nTenants find', style: const TextStyle(color: Brand.pink)),
                    ],
                  ),
                ),
                const SizedBox(height: 12),
                Text(
                  'Rent Hub is where landlords list and tenants find all types of rental properties in Sydney: units, homes, granny flats, studios and single rooms. Skip the agency run around and contact the landlord direct. Easy to list, free to find.',
                  style: inter(14.5, height: 1.55, color: Brand.inkSoft),
                ),
                const SizedBox(height: 26),
                const Eyebrow('Landlords list. Tenants find. Both can advertise what they need.'),
                const SizedBox(height: 12),
                _RoleCard(
                  icon: Icons.search_rounded,
                  title: 'I’m looking for a rental',
                  body: 'Browse, swipe, save and message landlords direct, tenants can also post what they are looking for.',
                  onTap: () => _open(context, 'tenant'),
                ),
                const SizedBox(height: 10),
                _RoleCard(
                  icon: Icons.key_rounded,
                  title: 'I’m listing a place',
                  body: 'Post your home, take enquiries, keep the letting fees.',
                  onTap: () => _open(context, 'landlord'),
                ),
                const SizedBox(height: 10),
                _RoleCard(
                  icon: Icons.badge_outlined,
                  title: 'I’m an agent',
                  body: 'Manage a rent roll and answer enquiries in one place.',
                  onTap: () => _open(context, 'agent'),
                ),
                const SizedBox(height: 22),
                Row(
                  children: [
                    const Expanded(child: Hairline()),
                    Padding(
                      padding: const EdgeInsets.symmetric(horizontal: 12),
                      child: Text('Already with us?', style: inter(12.5, color: Brand.muted)),
                    ),
                    const Expanded(child: Hairline()),
                  ],
                ),
                const SizedBox(height: 14),
                AppButton(
                  label: 'Log in',
                  variant: AppButtonVariant.secondary,
                  onPressed: () => _open(context, null, login: true),
                ),
                const SizedBox(height: 18),
                Center(
                  child: Text(
                    'Free for tenants · Listings from \$0',
                    style: inter(11.5, color: Brand.muted),
                  ),
                ),
                const SizedBox(height: 24),
              ],
            ),
          ),
        ],
      ),
    );
  }

  void _open(BuildContext context, String? role, {bool login = false}) {
    Navigator.of(context).push(
      appRoute(AuthScreen(mode: login ? AuthMode.login : AuthMode.register, role: role)),
    );
  }
}

class _RoleCard extends StatelessWidget {
  const _RoleCard({required this.icon, required this.title, required this.body, required this.onTap});

  final IconData icon;
  final String title;
  final String body;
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
          padding: const EdgeInsets.all(16),
          decoration: BoxDecoration(
            borderRadius: BorderRadius.circular(Brand.rCard),
            border: Border.all(color: Brand.line),
          ),
          child: Row(
            children: [
              Container(
                width: 44,
                height: 44,
                decoration: BoxDecoration(color: Brand.mist, borderRadius: BorderRadius.circular(12)),
                child: Icon(icon, size: 21, color: Brand.ink),
              ),
              const SizedBox(width: 14),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(title, style: inter(15, weight: FontWeight.w700, em: -0.01)),
                    const SizedBox(height: 2),
                    Text(body, style: inter(12.5, height: 1.4, color: Brand.muted)),
                  ],
                ),
              ),
              const SizedBox(width: 8),
              const Icon(Icons.arrow_forward_rounded, size: 18, color: Brand.inkSoft),
            ],
          ),
        ),
      ),
    );
  }
}
