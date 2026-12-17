import 'package:flutter/foundation.dart';

import 'api.dart';
import 'config.dart';
import 'models.dart';

/// App-wide session + shortlist state. Screens own their own feed state.
class AppState extends ChangeNotifier {
  final ApiClient api = ApiClient();

  User? user;
  bool initialized = false;
  String? authError;
  int unreadNotifications = 0;
  final Set<String> favouriteIds = {};

  /// Session-only skips for the Discover deck (never persisted to the backend).
  final Set<String> skippedListingIds = {};

  bool get isLoggedIn => user != null;
  bool get canList => user?.isLandlord == true || user?.isAdmin == true;
  bool get isTenant => user?.role == 'tenant';

  /// Tenants and logged-out visitors can start a "Post what I need" flow.
  bool get canPostNeed => user == null || isTenant;

  /// Verified landlords and admins can message a tenant request; agents are
  /// gated behind the commercial tier and tenants can't message each other.
  bool get canMessageTenants => user != null && (user!.role == 'landlord' || user!.isAdmin);

  void setUser(User? u) {
    user = u;
    favouriteIds.clear();
    notifyListeners();
  }

  bool isFavourite(String listingId) => favouriteIds.contains(listingId);

  bool isSkipped(String listingId) => skippedListingIds.contains(listingId);
  void skipListing(String listingId) {
    skippedListingIds.add(listingId);
    notifyListeners();
  }

  void unskipListing(String listingId) {
    skippedListingIds.remove(listingId);
    notifyListeners();
  }

  Future<void> loadFavourites() async {
    if (user == null) return;
    try {
      final list = await api.favourites();
      favouriteIds
        ..clear()
        ..addAll(list.map((l) => l.id));
      notifyListeners();
    } catch (_) {
      // Shortlist is a nice-to-have; never block the session on it.
    }
  }

  Future<void> toggleFavourite(String listingId) async {
    if (user == null) {
      throw ApiException(401, 'Sign in to save listings');
    }
    final wasSaved = favouriteIds.contains(listingId);
    // Optimistic: the heart responds instantly, we roll back on failure.
    if (wasSaved) {
      favouriteIds.remove(listingId);
    } else {
      favouriteIds.add(listingId);
    }
    notifyListeners();
    try {
      if (wasSaved) {
        await api.removeFavourite(listingId);
      } else {
        await api.addFavourite(listingId);
      }
    } on ApiException {
      if (wasSaved) {
        favouriteIds.add(listingId);
      } else {
        favouriteIds.remove(listingId);
      }
      notifyListeners();
      rethrow;
    }
  }

  Future<void> login(String email, String password) async {
    authError = null;
    try {
      final r = await api.login(email, password);
      setUser(r.user);
      await loadFavourites();
      await refreshUnread();
    } on ApiException catch (e) {
      authError = e.message;
      rethrow;
    }
  }

  Future<void> loginDemo(DemoAccount account) => login(account.email, account.password);

  /// Google Sign-In (native): the API verified the ID token and returned a session.
  Future<void> signInWithGoogle(String idToken, {String role = 'tenant'}) async {
    authError = null;
    try {
      final r = await api.googleSignIn(idToken, role: role);
      setUser(r.user);
      await loadFavourites();
      await refreshUnread();
    } on ApiException catch (e) {
      authError = e.message;
      rethrow;
    }
  }

  Future<void> register(Map<String, dynamic> payload) async {
    authError = null;
    try {
      final r = await api.register(payload);
      setUser(r.user);
      await refreshUnread();
    } on ApiException catch (e) {
      authError = e.message;
      rethrow;
    }
  }

  /// Restore a persisted session on launch. Returns true when signed in.
  Future<bool> init() async {
    final restored = await api.restoreSession();
    if (!restored) {
      initialized = true;
      notifyListeners();
      return false;
    }
    try {
      final u = await api.me();
      setUser(u);
      await loadFavourites();
      await refreshUnread();
      initialized = true;
      return true;
    } catch (_) {
      await api.clearSession();
      initialized = true;
      notifyListeners();
      return false;
    }
  }

  Future<void> logout() async {
    await api.logout();
    setUser(null);
    unreadNotifications = 0;
    notifyListeners();
  }

  Future<void> refreshUser() async {
    if (api.token == null) return;
    try {
      setUser(await api.me());
    } catch (_) {}
  }

  Future<void> refreshUnread() async {
    if (user == null) return;
    try {
      final r = await api.notifications();
      unreadNotifications = r.unread;
      notifyListeners();
    } catch (_) {}
  }
}
