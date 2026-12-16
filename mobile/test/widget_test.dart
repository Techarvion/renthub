import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:provider/provider.dart';

import 'package:landlords_tenants_direct/api.dart';
import 'package:landlords_tenants_direct/models.dart';
import 'package:landlords_tenants_direct/screens/discover.dart';
import 'package:landlords_tenants_direct/screens/listing_wizard.dart';
import 'package:landlords_tenants_direct/state.dart';
import 'package:landlords_tenants_direct/screens/splash.dart';
import 'package:landlords_tenants_direct/screens/welcome.dart';
import 'package:landlords_tenants_direct/theme.dart';
import 'package:landlords_tenants_direct/widgets/brand.dart';
import 'package:landlords_tenants_direct/widgets/filter_sheet.dart';
import 'package:landlords_tenants_direct/widgets/listing_card.dart';

Map<String, dynamic> sampleJson() => {
      'id': 'l3',
      'title': 'City 1-Bed Apartment near Chatswood Station',
      'propertyType': 'unit',
      'beds': 1,
      'baths': 1,
      'parking': 'none',
      'petFriendly': false,
      'condition': 'new',
      'rentPerWeek': 62000,
      'bond': 248000,
      'suburb': 'Chatswood',
      'postcode': '2067',
      'lat': -33.7966,
      'lng': 151.1832,
      'address': '3/21 Anderson Street',
      'description': 'Brand-new one-bedroom apartment 400m from Chatswood station.',
      'photos': ['/photos-real/building-tower.jpg'],
      'availableDate': '2026-11-12',
      'status': 'active',
      'premium': false,
      'pinned': false,
      'views': 120,
      'createdAt': 1793400000000,
      'expiresAt': 1796000000000,
      'source': 'native',
      'photoCount': 5,
      'music': {
        'id': 'm-golden-hour',
        'title': 'Golden Hour',
        'mood': 'Warm',
        'durationSec': 28,
        'url': '/music/golden-hour.mp3',
        'credit': 'Rent Hub Studio',
      },
      'landlord': {
        'id': 'u-1',
        'firstName': 'Peter',
        'lastName': 'Sydney',
        'verified': true,
        'company': null,
        'role': 'agent',
        'isAgent': true,
        'agentBadge': true,
      },
    };

void main() {
  group('theme', () {
    test('builds the Editorial Light theme with token colours', () {
      final theme = buildTheme();
      expect(theme.scaffoldBackgroundColor, Brand.mist);
      expect(theme.colorScheme.secondary, Brand.pink);
      expect(theme.textTheme.headlineLarge?.fontFamily, 'Archivo');
      expect(theme.textTheme.bodyMedium?.fontFamily, 'Inter');
      expect(Brand.ink, const Color(0xFF0B0B0C));
      expect(Brand.pink, const Color(0xFFD6157F));
    });
  });

  group('models', () {
    test('Listing parses v3 fields (source, photoCount, music, agent)', () {
      final listing = Listing.fromJson(sampleJson());
      expect(listing.rentLabel, '\$620');
      expect(listing.photoTotal, 5);
      expect(listing.isSynced, false);
      expect(listing.music?.title, 'Golden Hour');
      expect(listing.music?.durationLabel, '0:28');
      expect(listing.landlord?.isAgent, true);
      expect(listing.landlord?.roleLabel, 'Agent');
      expect(listing.factsLine, '1 bed · 1 bath');
      expect(listing.locationLabel, 'Chatswood, NSW 2067');
    });

    test('synced Facebook listings expose the author', () {
      final json = sampleJson()
        ..['source'] = 'facebook'
        ..['sourceAuthor'] = 'Peter Sydney'
        ..['sourceUrl'] = 'https://facebook.com/groups/1/posts/2';
      final listing = Listing.fromJson(json);
      expect(listing.isSynced, true);
      expect(listing.sourceAuthor, 'Peter Sydney');
      expect(listing.sourceUrl, contains('facebook.com'));
    });

    test('formatDateLabel and timeAgo are human readable', () {
      expect(formatDateLabel('2026-11-12'), '12 Nov');
      expect(formatDateLabel(''), 'Available now');
      final justNow = DateTime.now().subtract(const Duration(minutes: 2)).millisecondsSinceEpoch;
      expect(timeAgo(justNow), '2m ago');
    });
  });

  group('filters', () {
    test('query mapping and active count', () {
      const filters = ListingFilters(propertyType: 'house', minBeds: 2, maxRent: 700, petFriendly: true, suburb: 'Newtown');
      final query = filters.toQuery(limit: 24);
      expect(query['propertyType'], 'house');
      expect(query['beds'], '2');
      expect(query['maxRent'], '700');
      expect(query['petFriendly'], '1');
      expect(query['suburb'], 'Newtown');
      expect(query['limit'], '24');
      expect(filters.activeCount, 5);
      expect(filters.isEmpty, false);
      expect(ListingFilters.empty.isEmpty, true);
    });

    test('saved-search JSON stores money in cents', () {
      const filters = ListingFilters(maxRent: 700, propertyType: 'unit');
      expect(filters.toSavedSearchJson()['maxRentPerWeek'], 70000);
      expect(filters.toSavedSearchJson()['propertyType'], 'unit');
    });
  });

  group('api', () {
    test('photo limit exceptions are identifiable', () {
      final error = ApiException(422, 'Maximum 6 photos per listing', code: 'PHOTO_LIMIT');
      expect(error.isPhotoLimit, true);
      expect(error.isNetwork, false);
      expect(ApiException(0, 'offline').isNetwork, true);
    });

    test('share payload parses channels', () {
      final payload = SharePayload.fromJson({
        'url': 'https://renthub.example/listing/l3',
        'caption': '2 bed unit in Chatswood — \$620/wk',
        'channels': [
          {'id': 'facebook_feed', 'label': 'Facebook feed', 'kind': 'link', 'url': 'https://facebook.com/sharer'},
          {'id': 'facebook_page', 'label': 'Landlords & Tenants Direct page', 'kind': 'server_or_composer', 'composerUrl': 'https://facebook.com/page', 'configured': false},
          {'id': 'copy', 'label': 'Copy link', 'kind': 'copy'},
        ],
      });
      expect(payload.channels.length, 3);
      expect(payload.channel('facebook_page')?.configured, false);
      expect(payload.channel('copy')?.copiesCaption, true);
      expect(payload.channel('nope'), isNull);
    });
  });


  group('swipe deck', () {
    Listing listing(String id, String title) => Listing.fromJson(sampleJson()
      ..['id'] = id
      ..['title'] = title);

    test('tracks progress, decisions and undo', () {
      final deck = SwipeDeck([listing('a', 'First home'), listing('b', 'Second home')]);
      expect(deck.total, 2);
      expect(deck.current?.id, 'a');
      expect(deck.next?.id, 'b');
      expect(deck.progressLabel, '1 of 2');
      expect(deck.deckLabel, '2 left');
      expect(deck.canUndo, false);

      deck.decide(saved: true, wasSaved: false);
      expect(deck.current?.id, 'b');
      expect(deck.progressLabel, '2 of 2');
      expect(deck.deckLabel, '1 left');
      expect(deck.canUndo, true);

      final restored = deck.undo();
      expect(restored?.listing.id, 'a');
      expect(restored?.saved, true);
      expect(deck.current?.id, 'a');
      expect(deck.canUndo, false);
    });

    test('empties out and reports the finished deck', () {
      final deck = SwipeDeck([listing('a', 'Only home')]);
      expect(deck.isEmpty, false);
      deck.decide(saved: false, wasSaved: false);
      expect(deck.isEmpty, true);
      expect(deck.current, isNull);
      expect(deck.progressLabel, '1 of 1');
      expect(deck.deckLabel, 'Deck finished');
    });
  });

  group('widgets', () {
    testWidgets('wordmark renders RENT HUB', (tester) async {
      await tester.pumpWidget(const MaterialApp(home: Scaffold(body: Wordmark(size: 24))));
      expect(find.text('Rent Hub'), findsOneWidget);
    });

    testWidgets('splash shows the brand promise', (tester) async {
      await tester.pumpWidget(MaterialApp(theme: buildTheme(), home: const SplashScreen(staticOnly: true)));
      expect(find.byType(BrandLockup), findsOneWidget);
      expect(find.text('Landlords list. Tenants find.'), findsOneWidget);
    });

    testWidgets('welcome offers the three roles', (tester) async {
      await tester.pumpWidget(MaterialApp(theme: buildTheme(), home: const WelcomeScreen()));
      expect(find.byWidgetPredicate((w) => w is RichText && w.text.toPlainText().contains('Landlords list')), findsOneWidget);
      expect(find.text('I’m looking for a rental'), findsOneWidget);
      expect(find.text('I’m listing a place'), findsOneWidget);
      expect(find.text('I’m an agent'), findsOneWidget);
    });

    testWidgets('listing card shows price, title and badges', (tester) async {
      await tester.binding.setSurfaceSize(const Size(390, 844));
      addTearDown(() => tester.binding.setSurfaceSize(null));
      final listing = Listing.fromJson(sampleJson());
      await tester.pumpWidget(MaterialApp(
        theme: buildTheme(),
        home: Scaffold(body: ListingCard(listing: listing)),
      ));
      expect(find.text('\$620'), findsOneWidget);
      expect(find.text('/wk'), findsOneWidget);
      expect(find.textContaining('City 1-Bed Apartment'), findsOneWidget);
      expect(find.text('Verified'), findsOneWidget);
      expect(find.text('Agent'), findsOneWidget);
    });

    testWidgets('create wizard shows the six-photo counter', (tester) async {
      await tester.pumpWidget(ChangeNotifierProvider(
        create: (_) => AppState(),
        child: MaterialApp(
          theme: buildTheme(),
          home: const CreateListingScreen(),
        ),
      ));
      expect(find.text('Step 1 of 3'), findsOneWidget);
      expect(find.text('0 of 6'), findsWidgets);
      expect(find.textContaining('Six photos max'), findsOneWidget);
    });
  });
}
