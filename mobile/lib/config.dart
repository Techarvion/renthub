import 'package:flutter/foundation.dart';

/// API base resolution.
///
/// Override at build time with `--dart-define=API_BASE=http://host:port`.
/// Defaults: web uses the origin serving the app when it is a real http(s)
/// origin (so a same-origin proxy works), Android emulator reaches the host
/// through 10.0.2.2, everything else uses 127.0.0.1. The local dev backend
/// for this repo listens on :3210.
class AppConfig {
  const AppConfig._();

  static const String _apiBaseOverride = String.fromEnvironment('API_BASE');

  static String get apiBase {
    if (_apiBaseOverride.isNotEmpty) return _stripTrailingSlash(_apiBaseOverride);
    if (kIsWeb) {
      final origin = Uri.base.origin;
      if (origin.isNotEmpty && origin != 'null' && origin.startsWith('http')) {
        return _stripTrailingSlash(origin);
      }
      return 'http://localhost:3210';
    }
    if (defaultTargetPlatform == TargetPlatform.android) return 'http://10.0.2.2:3210';
    return 'http://127.0.0.1:3210';
  }

  static String _stripTrailingSlash(String v) => v.endsWith('/') ? v.substring(0, v.length - 1) : v;

  static String api(String path) => '$apiBase$path';

  /// Resolve a media path returned by the API ("/photos-real/x.jpg") to a URL.
  static String media(String? path) {
    if (path == null || path.isEmpty) return '';
    if (path.startsWith('http://') || path.startsWith('https://') || path.startsWith('data:')) return path;
    return path.startsWith('/') ? '$apiBase$path' : '$apiBase/$path';
  }

  static String get hostLabel => apiBase.replaceFirst(RegExp(r'^https?://'), '');
}

/// Demo accounts seeded by the backend for reviewers.
/// Passwords are never committed: pass them at build time, e.g.
///   flutter run --dart-define=DEMO_PASSWORD=... --dart-define=ADMIN_PASSWORD=...
class DemoAccount {
  final String label;
  final String role;
  final String email;
  final String password;
  const DemoAccount(this.label, this.role, this.email, this.password);

  static const _demoPassword = String.fromEnvironment('DEMO_PASSWORD');
  static const _adminPassword = String.fromEnvironment('ADMIN_PASSWORD');

  static const landlord = DemoAccount('Landlord', 'landlord', 'peter@ltd.demo', _demoPassword);
  static const tenant = DemoAccount('Tenant', 'tenant', 'mia@ltd.demo', _demoPassword);
  static const agent = DemoAccount('Agent', 'agent', 'agent@ltd.demo', _demoPassword);
  static const admin = DemoAccount('Admin', 'admin', 'admin@ltd.demo', _adminPassword);

  static const all = [tenant, landlord, agent, admin];

  static DemoAccount? forRole(String role) {
    for (final account in all) {
      if (account.role == role) return account;
    }
    return null;
  }
}
