import 'dart:convert';

import 'package:flutter/foundation.dart' show kIsWeb;
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:http/http.dart' as http;
import 'package:shared_preferences/shared_preferences.dart';

import 'config.dart';
import 'models.dart';

class ApiException implements Exception {
  final int status;
  final String message;
  final String? code;
  final List<String> errors;

  ApiException(this.status, this.message, {this.code, this.errors = const []});

  bool get isPhotoLimit => code == 'PHOTO_LIMIT';
  bool get isNetwork => status == 0;

  @override
  String toString() => message;
}

class ApiClient {
  String? token;
  static const _tokenKey = 'renthub_token';
  // Native builds keep the JWT in Keychain/Keystore-backed secure storage.
  // The web build falls back to localStorage (same as the browser console).
  static const _secure = FlutterSecureStorage();

  Future<void> _writeToken(String? t) async {
    if (kIsWeb) {
      final prefs = await SharedPreferences.getInstance();
      if (t != null) {
        await prefs.setString(_tokenKey, t);
      } else {
        await prefs.remove(_tokenKey);
      }
      return;
    }
    try {
      if (t != null) {
        await _secure.write(key: _tokenKey, value: t);
      } else {
        await _secure.delete(key: _tokenKey);
      }
    } catch (_) {
      // Some test hosts have no platform channel; use prefs as a fallback.
      final prefs = await SharedPreferences.getInstance();
      if (t != null) {
        await prefs.setString(_tokenKey, t);
      } else {
        await prefs.remove(_tokenKey);
      }
    }
  }

  Future<String?> _readToken() async {
    if (kIsWeb) {
      final prefs = await SharedPreferences.getInstance();
      return prefs.getString(_tokenKey);
    }
    try {
      final secure = await _secure.read(key: _tokenKey);
      if (secure != null && secure.isNotEmpty) return secure;
    } catch (_) {
      // fall through to prefs
    }
    try {
      final prefs = await SharedPreferences.getInstance();
      return prefs.getString(_tokenKey);
    } catch (_) {
      return null;
    }
  }

  Future<void> persistToken(String? t) async {
    token = t;
    try {
      await _writeToken(t);
    } catch (_) {
      // Persistence is best-effort; the in-memory token still works.
    }
  }

  Future<bool> restoreSession() async {
    try {
      final t = await _readToken();
      if (t != null && t.isNotEmpty) {
        token = t;
        return true;
      }
    } catch (_) {}
    return false;
  }

  Future<void> logout() async {
    try { await _request('POST', '/api/auth/logout'); } catch (_) {}
    await clearSession();
  }

  Future<void> clearSession() => persistToken(null);

  Map<String, String> _headers({bool json = false}) => {
        if (token != null) 'Authorization': 'Bearer $token',
        if (json) 'Content-Type': 'application/json',
      };

  Future<Map<String, dynamic>> _request(String method, String path, {Object? body}) async {
    final uri = Uri.parse(AppConfig.api(path));
    http.Response res;
    try {
      res = switch (method) {
        'GET' => await http.get(uri, headers: _headers()).timeout(const Duration(seconds: 20)),
        'POST' => await http
            .post(uri, headers: _headers(json: true), body: body == null ? null : jsonEncode(body))
            .timeout(const Duration(seconds: 30)),
        'PATCH' => await http
            .patch(uri, headers: _headers(json: true), body: body == null ? null : jsonEncode(body))
            .timeout(const Duration(seconds: 20)),
        'DELETE' => await http.delete(uri, headers: _headers()).timeout(const Duration(seconds: 20)),
        _ => throw ApiException(0, 'Unsupported method'),
      };
    } catch (e) {
      if (e is ApiException) rethrow;
      throw ApiException(0, 'Can’t reach Rent Hub right now. Check your connection and try again.');
    }

    Map<String, dynamic> json;
    try {
      json = jsonDecode(res.body) as Map<String, dynamic>;
    } catch (_) {
      throw ApiException(res.statusCode, 'Unexpected server response (${res.statusCode})');
    }
    if (res.statusCode >= 400 || json['ok'] == false) {
      final errs = (json['errors'] as List?)?.map((e) => '$e').toList() ?? <String>[];
      throw ApiException(
        res.statusCode,
        '${json['error'] ?? 'Request failed'}',
        code: json['code'] as String?,
        errors: errs,
      );
    }
    final data = json['data'];
    if (data is Map<String, dynamic>) return data;
    if (data is Map) return data.cast<String, dynamic>();
    return {'value': data};
  }

  // ── Auth ────────────────────────────────────────────────────────────────
  Future<({String token, User user})> login(String email, String password) async {
    final d = await _request('POST', '/api/auth/login', body: {'email': email.trim(), 'password': password});
    final u = User.fromJson((d['user'] as Map).cast<String, dynamic>());
    final t = '${d['token'] ?? ''}';
    await persistToken(t);
    return (token: t, user: u);
  }

  Future<({String token, User user})> register(Map<String, dynamic> payload) async {
    final d = await _request('POST', '/api/auth/register', body: payload);
    final u = User.fromJson((d['user'] as Map).cast<String, dynamic>());
    final t = '${d['token'] ?? ''}';
    await persistToken(t);
    return (token: t, user: u);
  }

  Future<User> me() async {
    final d = await _request('GET', '/api/auth/me');
    return User.fromJson((d['user'] as Map).cast<String, dynamic>());
  }

  // ── Listings ────────────────────────────────────────────────────────────
  Future<({List<Listing> listings, int total})> listings(Map<String, String> query) async {
    final qs = query.entries.map((e) => '${e.key}=${Uri.encodeQueryComponent(e.value)}').join('&');
    final d = await _request('GET', '/api/listings${qs.isEmpty ? '' : '?$qs'}');
    return (
      listings: (d['listings'] as List? ?? const []).map((e) => Listing.fromJson((e as Map).cast<String, dynamic>())).toList(),
      total: (d['total'] ?? 0) as int,
    );
  }

  Future<Listing> listing(String id) async {
    final d = await _request('GET', '/api/listings/$id');
    return Listing.fromJson((d['listing'] as Map).cast<String, dynamic>());
  }

  Future<Listing> createListing(Map<String, dynamic> payload) async {
    final d = await _request('POST', '/api/listings', body: payload);
    return Listing.fromJson((d['listing'] as Map).cast<String, dynamic>());
  }

  Future<Listing> updateListing(String id, Map<String, dynamic> payload) async {
    final d = await _request('PATCH', '/api/listings/$id', body: payload);
    return Listing.fromJson((d['listing'] as Map).cast<String, dynamic>());
  }

  Future<void> markLeased(String id) => _request('POST', '/api/listings/$id/lease');
  Future<void> renew(String id) => _request('POST', '/api/listings/$id/renew');
  Future<void> boost(String id) => _request('POST', '/api/listings/$id/boost');
  Future<void> featureListing(String id) => _request('POST', '/api/listings/$id/feature');
  Future<void> buyAgentBadge() => _request('POST', '/api/account/agent-badge');
  Future<Map<String, dynamic>> listingCredits() => _request('GET', '/api/listing-credits');
  /// The signed-in user's payment history and listing passes, with signed
  /// receipt URLs for every paid transaction.
  Future<Map<String, dynamic>> myPayments() => _request('GET', '/api/me/payments');
  Future<Map<String, dynamic>> paymentCapabilities() => _request('GET', '/api/payments/capabilities');
  Future<Map<String, dynamic>> authProviders() => _request('GET', '/api/auth/providers');

  /// Native Google Sign-In: exchange the Google ID token for a Rent Hub session.
  Future<({String token, User user, bool created})> googleSignIn(String idToken, {String role = 'tenant'}) async {
    final d = await _request('POST', '/api/auth/google', body: {'idToken': idToken, 'role': role});
    final u = User.fromJson((d['user'] as Map).cast<String, dynamic>());
    final t = '${d['token'] ?? ''}';
    await persistToken(t);
    return (token: t, user: u, created: d['created'] == true);
  }

  /// Start an in-app PaymentSheet purchase; returns clientSecret + intent id.
  Future<Map<String, dynamic>> mobilePaymentIntent({required String kind, String? listingId}) =>
      _request('POST', '/api/payments/mobile-intent', body: {
        'kind': kind,
        if (listingId != null && listingId.isNotEmpty) 'listingId': listingId,
      });

  /// Ask the server to settle a PaymentSheet intent after Stripe confirms it.
  Future<Map<String, dynamic>> confirmMobilePayment(String paymentIntentId) =>
      _request('POST', '/api/payments/mobile-confirm', body: {'paymentIntentId': paymentIntentId});
  Future<Map<String, dynamic>> buyAgentListing() =>
      _request('POST', '/api/listing-credits', body: {'plan': 'agent-4-week'});
  Future<void> pin(String id) => _request('POST', '/api/listings/$id/pin');
  Future<void> reportListing(String id, String reason) =>
      _request('POST', '/api/listings/$id/report', body: {'reason': reason});

  Future<List<Listing>> myListings() async {
    final d = await _request('GET', '/api/my/listings');
    return (d['listings'] as List? ?? const []).map((e) => Listing.fromJson((e as Map).cast<String, dynamic>())).toList();
  }

  // ── Music ───────────────────────────────────────────────────────────────
  Future<List<MusicTrack>> musicTracks() async {
    final d = await _request('GET', '/api/music');
    return (d['tracks'] as List? ?? const []).map((e) => MusicTrack.fromJson((e as Map).cast<String, dynamic>())).toList();
  }

  // ── Sharing ─────────────────────────────────────────────────────────────
  Future<SharePayload> sharePayload(String listingId) async {
    final d = await _request('GET', '/api/listings/$listingId/share');
    return SharePayload.fromJson(d);
  }

  Future<void> logShare(String listingId, String channel) =>
      _request('POST', '/api/listings/$listingId/share', body: {'channel': channel});

  Future<SocialPostResult> socialPost(String listingId, String channel, {String? caption}) async {
    final d = await _request('POST', '/api/listings/$listingId/social-post', body: {
      'channel': channel,
      if (caption != null && caption.isNotEmpty) 'caption': caption,
    });
    return SocialPostResult.fromJson(d);
  }

  // ── Facebook group sync (admin) ─────────────────────────────────────────
  Future<SyncStatus> syncStatus() async {
    final d = await _request('GET', '/api/sync/facebook');
    return SyncStatus.fromJson(d);
  }

  Future<SyncRun?> runSync() async {
    final d = await _request('POST', '/api/sync/facebook');
    if (d['run'] is Map) return SyncRun.fromJson((d['run'] as Map).cast<String, dynamic>());
    return null;
  }

  Future<({List<FbPost> posts, int total})> fbPosts({String status = 'pending', int limit = 50}) async {
    final d = await _request('GET', '/api/admin/fb-posts?status=$status&limit=$limit');
    return (
      posts: (d['posts'] as List? ?? const []).map((e) => FbPost.fromJson((e as Map).cast<String, dynamic>())).toList(),
      total: (d['total'] ?? 0) as int,
    );
  }

  Future<void> fbPostAction(String id, String action) => _request('POST', '/api/admin/fb-posts/$id/$action');

  // ── Tenant posts ────────────────────────────────────────────────────────
  Future<({List<TenantPost> posts, int total})> tenantPosts(Map<String, String> query) async {
    final qs = query.entries.map((e) => '${e.key}=${Uri.encodeQueryComponent(e.value)}').join('&');
    final d = await _request('GET', '/api/tenant-posts${qs.isEmpty ? '' : '?$qs'}');
    return (
      posts: (d['posts'] as List? ?? const []).map((e) => TenantPost.fromJson((e as Map).cast<String, dynamic>())).toList(),
      total: (d['total'] ?? 0) as int,
    );
  }

  Future<TenantPost> createTenantPost(Map<String, dynamic> payload) async {
    final d = await _request('POST', '/api/tenant-posts', body: payload);
    return TenantPost.fromJson((d['post'] as Map).cast<String, dynamic>());
  }

  /// All of the signed-in tenant's requests, including fulfilled and closed.
  Future<List<TenantPost>> myTenantPosts() async {
    final d = await _request('GET', '/api/my/tenant-posts');
    return (d['posts'] as List? ?? const []).map((e) => TenantPost.fromJson((e as Map).cast<String, dynamic>())).toList();
  }

  Future<TenantPost> updateTenantPost(String id, Map<String, dynamic> payload) async {
    final d = await _request('PATCH', '/api/tenant-posts/$id', body: payload);
    return TenantPost.fromJson((d['post'] as Map).cast<String, dynamic>());
  }

  Future<void> deleteTenantPost(String id) => _request('DELETE', '/api/tenant-posts/$id');

  // ── Saved searches ──────────────────────────────────────────────────────
  Future<void> saveSearch(Map<String, dynamic> filters) =>
      _request('POST', '/api/saved-searches', body: {'filters': filters});

  Future<List<SavedSearch>> savedSearches() async {
    final d = await _request('GET', '/api/saved-searches');
    return (d['searches'] as List? ?? const []).map((e) => SavedSearch.fromJson((e as Map).cast<String, dynamic>())).toList();
  }

  Future<void> deleteSavedSearch(String id) => _request('DELETE', '/api/saved-searches/$id');

  // ── Conversations ───────────────────────────────────────────────────────
  Future<List<Conversation>> conversations() async {
    final d = await _request('GET', '/api/conversations');
    return (d['conversations'] as List? ?? const [])
        .map((e) => Conversation.fromJson((e as Map).cast<String, dynamic>()))
        .toList();
  }

  Future<Conversation> startConversation({String? listingId, String? tenantPostId}) async {
    final d = await _request('POST', '/api/conversations', body: {
      if (listingId != null) 'listingId': listingId,
      if (tenantPostId != null) 'tenantPostId': tenantPostId,
    });
    return Conversation.fromJson((d['conversation'] as Map).cast<String, dynamic>());
  }

  Future<List<Message>> messages(String conversationId) async {
    final d = await _request('GET', '/api/conversations/$conversationId/messages');
    return (d['messages'] as List? ?? const []).map((e) => Message.fromJson((e as Map).cast<String, dynamic>())).toList();
  }

  Future<Message> sendMessage(String conversationId, String body) async {
    final d = await _request('POST', '/api/conversations/$conversationId/messages', body: {'body': body});
    return Message.fromJson((d['message'] as Map).cast<String, dynamic>());
  }

  // ── Inspections ─────────────────────────────────────────────────────────
  Future<List<Slot>> slots(String listingId) async {
    final d = await _request('GET', '/api/inspections/slots?listingId=$listingId');
    return (d['slots'] as List? ?? const []).map((e) => Slot.fromJson((e as Map).cast<String, dynamic>())).toList();
  }

  Future<void> bookInspection(String listingId, int slotStart) =>
      _request('POST', '/api/inspections', body: {'listingId': listingId, 'slotStart': slotStart});

  Future<List<Inspection>> myInspections() async {
    final d = await _request('GET', '/api/my/inspections');
    return (d['inspections'] as List? ?? const [])
        .map((e) => Inspection.fromJson((e as Map).cast<String, dynamic>()))
        .toList();
  }

  Future<void> updateInspection(String id, String status) =>
      _request('PATCH', '/api/inspections/$id', body: {'status': status});

  // ── Notifications ───────────────────────────────────────────────────────
  Future<({List<Notif> notifications, int unread})> notifications() async {
    final d = await _request('GET', '/api/notifications');
    return (
      notifications: (d['notifications'] as List? ?? const [])
          .map((e) => Notif.fromJson((e as Map).cast<String, dynamic>()))
          .toList(),
      unread: (d['unread'] ?? 0) as int,
    );
  }

  Future<void> readAllNotifications() => _request('POST', '/api/notifications');

  // ── KYC ─────────────────────────────────────────────────────────────────
  Future<Map<String, dynamic>> submitKyc() =>
      _request('POST', '/api/kyc', body: {'documentRef': 'kyc://doc/mobile-submission'});

  // ── Discovery ───────────────────────────────────────────────────────────
  Future<List<Suburb>> suburbs(String q) async {
    final d = await _request('GET', '/api/suburbs?q=${Uri.encodeQueryComponent(q)}');
    return (d['suburbs'] as List? ?? const []).map((e) => Suburb.fromJson((e as Map).cast<String, dynamic>())).toList();
  }

  Future<List<String>> trainLines() async {
    final d = await _request('GET', '/api/train-lines');
    return (d['lines'] as List? ?? const []).map((e) => '$e').toList();
  }

  // ── Media ───────────────────────────────────────────────────────────────
  /// Upload up to six images (data URLs). Throws a PHOTO_LIMIT ApiException
  /// locally so the UI can surface the server rule even when offline.
  Future<List<String>> uploadImages(List<String> dataUrls) async {
    if (dataUrls.length > 6) {
      throw ApiException(422, 'Maximum 6 photos per listing', code: 'PHOTO_LIMIT');
    }
    final d = await _request('POST', '/api/upload', body: {'dataUrls': dataUrls});
    return (d['urls'] as List? ?? const []).map((e) => '$e').toList();
  }

  Future<List<String>> apiUpload(List<String> dataUrls) => uploadImages(dataUrls);

  // ── Favourites ──────────────────────────────────────────────────────────
  Future<List<Listing>> favourites() async {
    final d = await _request('GET', '/api/favourites');
    return (d['listings'] as List? ?? const []).map((e) => Listing.fromJson((e as Map).cast<String, dynamic>())).toList();
  }

  Future<void> addFavourite(String listingId) => _request('POST', '/api/favourites', body: {'listingId': listingId});
  Future<void> removeFavourite(String listingId) => _request('DELETE', '/api/favourites/$listingId');

  Future<bool> isFavourite(String listingId) async {
    final d = await _request('GET', '/api/favourites/$listingId');
    return d['favourited'] == true;
  }
}
