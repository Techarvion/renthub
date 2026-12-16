// Mobile ↔ API connectivity integration test.
//
// Exercises the REAL mobile networking stack (lib/api.dart, lib/config.dart)
// against a live sandbox server — the exact code paths the Flutter app uses
// for auth, browsing, chatting (cross-party), inspections and favourites.
//
// Skipped by default (no server required). Run explicitly:
//   flutter test test/api_connectivity_test.dart \
//     --dart-define=RUN_INTEGRATION=true \
//     --dart-define=API_BASE=http://localhost:3060
import 'package:flutter_test/flutter_test.dart';
import 'package:landlords_tenants_direct/api.dart';
import 'package:landlords_tenants_direct/config.dart';

const bool runIntegration = bool.fromEnvironment('RUN_INTEGRATION');
// Demo credentials are never committed; pass DEMO_PASSWORD with --dart-define.
const String demoPassword = String.fromEnvironment('DEMO_PASSWORD');

void main() {
  test('mobile API connectivity: auth, browse, chat, inspections, favourites', () async {
    if (!runIntegration) {
      markTestSkipped('set --dart-define=RUN_INTEGRATION=true to run against a live API');
      return;
    }
    if (demoPassword.isEmpty) {
      markTestSkipped('set --dart-define=DEMO_PASSWORD=... for the seeded demo account');
      return;
    }
    final stamp = DateTime.now().millisecondsSinceEpoch;
    final base = AppConfig.apiBase;
    // ignore: avoid_print
    print('API base under test: $base');

    // ── 1. Landlord login (mobile auth path) ──
    final landlord = ApiClient();
    final lLogin = await landlord.login('peter@ltd.demo', demoPassword);
    expect(lLogin.user.role, 'landlord', reason: 'landlord login role');
    expect(lLogin.user.verified, isTrue, reason: 'peter is KYC verified');
    expect(landlord.token, isNotNull, reason: 'token persisted in-memory');

    // ── 2. Browse listings with the mobile client ──
    final listingsResult = await landlord.listings({'limit': '10'});
    final listings = listingsResult.listings;
    final total = listingsResult.total;
    expect(listings, isNotEmpty, reason: 'seed listings present');
    expect(total, greaterThan(0));
    expect(listings.first.rentPerWeek, greaterThan(10000),
        reason: 'rent stored in cents (regression guard)');
    expect(listings.first.photos, isA<List<String>>());

    // The chat cross-party test needs a listing owned by the logged-in landlord.
    final myListings = await landlord.myListings();
    expect(myListings, isNotEmpty, reason: 'landlord has listings');
    final target = myListings.first;

    // ── 3. Register a fresh tenant through the mobile client ──
    final tenant = ApiClient();
    final tReg = await tenant.register({
      'role': 'tenant',
      'firstName': 'MiaQA',
      'lastName': 'Mobile',
      'email': 'qa-mobile-$stamp@ltd.test',
      'password': 'QaTestPassw0rd!9',
      'phone': '+61400888999',
    });
    expect(tReg.user.role, 'tenant', reason: 'tenant register via mobile client');

    // ── 4. CHAT: tenant starts conversation on landlord's listing ──
    final conv = await tenant.startConversation(listingId: target.id);
    expect(conv.id, isNotNull, reason: 'conversation created');

    final sent = await tenant.sendMessage(conv.id, 'QA mobile hello — is this still available?');
    expect(sent.id, isNotNull, reason: 'message sent from mobile');

    // Cross-party: the landlord's mobile client sees and answers it.
    final landlordSees = await landlord.messages(conv.id);
    expect(
      landlordSees.map((m) => m.body).any((b) => b.contains('QA mobile hello')),
      isTrue,
      reason: 'landlord receives tenant message (mobile chat round-trip)',
    );

    final reply = await landlord.sendMessage(conv.id, 'Yes — 10:00am slots are open!');
    expect(reply.id, isNotNull);

    final tenantSees = await tenant.messages(conv.id);
    expect(
      tenantSees.map((m) => m.body).any((b) => b.contains('10:00am slots')),
      isTrue,
      reason: 'tenant receives landlord reply (mobile chat both ways)',
    );

    final convList = await tenant.conversations();
    expect(convList.map((c) => c.id).contains(conv.id), isTrue,
        reason: 'conversation appears in mobile conversation list');

    // ── 5. Inspections through the mobile client ──
    final slots = await tenant.slots(target.id);
    expect(slots, isNotEmpty, reason: 'inspection slots exist');
    final free = slots.firstWhere((s) => !s.booked, orElse: () => slots.first);
    await tenant.bookInspection(target.id, free.start);
    final mine = await tenant.myInspections();
    expect(
      mine.any((i) => i.listing?.id == target.id),
      isTrue,
      reason: 'booked inspection visible in mobile "my inspections"',
    );

    // ── 6. Favourites through the mobile client ──
    await tenant.addFavourite(target.id);
    expect(await tenant.isFavourite(target.id), isTrue,
        reason: 'favourite flag round-trips');
    final favs = await tenant.favourites();
    expect(favs.map((l) => l.id).contains(target.id), isTrue,
        reason: 'favourite visible in mobile favourites list');
    await tenant.removeFavourite(target.id);
    expect(await tenant.isFavourite(target.id), isFalse);

    // ── 7. Saved searches + discovery APIs ──
    await tenant.saveSearch({'suburb': 'Chatswood, NSW 2067', 'maxRentPerWeek': 75000});
    final searches = await tenant.savedSearches();
    expect(searches, isNotEmpty, reason: 'saved search stored');
    await tenant.deleteSavedSearch(searches.first.id);
    expect((await tenant.savedSearches()).map((s) => s.id).contains(searches.first.id), isFalse);

    final suburbs = await tenant.suburbs('chat');
    expect(suburbs, isNotEmpty, reason: 'suburb autocomplete');
    final lines = await tenant.trainLines();
    expect(lines, isNotEmpty, reason: 'train lines');

    final notifResult = await tenant.notifications();
    expect(notifResult.unread, isA<int>(), reason: 'notifications unread count');

    // ── 8. Error paths (mobile handles server errors as ApiException) ──
    await expectLater(
      ApiClient().login('peter@ltd.demo', 'totally-wrong'),
      throwsA(isA<ApiException>()),
      reason: 'bad credentials raise ApiException',
    );

    // ── 9. Logout clears the mobile session ──
    await tenant.clearSession();
    expect(tenant.token, isNull);
  }, timeout: const Timeout(Duration(minutes: 3)));
}
