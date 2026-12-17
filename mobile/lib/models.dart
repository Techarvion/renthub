import 'dart:convert';

import 'package:flutter/material.dart';

class User {
  final String id;
  final String email;
  final String role;
  final String firstName;
  final String lastName;
  final String? company;
  final String? phone;
  final bool verified;
  final String kycStatus;
  final bool agentSubscribed;

  const User({
    required this.id,
    required this.email,
    required this.role,
    required this.firstName,
    required this.lastName,
    this.company,
    this.phone,
    required this.verified,
    required this.kycStatus,
    required this.agentSubscribed,
  });

  factory User.fromJson(Map<String, dynamic> j) => User(
        id: '${j['id'] ?? ''}',
        email: '${j['email'] ?? ''}',
        role: '${j['role'] ?? 'tenant'}',
        firstName: '${j['firstName'] ?? ''}',
        lastName: '${j['lastName'] ?? ''}',
        company: j['company'] as String?,
        phone: j['phone'] as String?,
        verified: j['verified'] == true,
        kycStatus: '${j['kycStatus'] ?? 'none'}',
        agentSubscribed: j['agentSubscribed'] == true,
      );

  String get fullName => '$firstName $lastName'.trim();
  String get firstNameOnly => firstName.isEmpty ? fullName : firstName;
  String get initials {
    final a = firstName.isNotEmpty ? firstName[0] : '';
    final b = lastName.isNotEmpty ? lastName[0] : '';
    final out = '$a$b'.toUpperCase();
    return out.isEmpty ? 'R' : out;
  }

  bool get isLandlord => role == 'landlord' || role == 'agent';
  bool get isTenant => role == 'tenant';
  bool get isAgent => role == 'agent';
  bool get isAdmin => role == 'admin';
  String get roleLabel => switch (role) {
        'landlord' => 'Landlord',
        'agent' => 'Agent',
        'admin' => 'Admin',
        _ => 'Tenant',
      };
  String get kycLabel => switch (kycStatus) {
        'verified' || 'approved' => 'Verified',
        'pending' => 'In review',
        'rejected' => 'Not verified',
        _ => 'Not started',
      };
}

class Landlord {
  final String id;
  final String firstName;
  final String lastName;
  final bool verified;
  final String? company;
  final String role;
  final bool isAgent;
  final bool agentBadge;

  const Landlord({
    required this.id,
    required this.firstName,
    required this.lastName,
    required this.verified,
    this.company,
    this.role = 'landlord',
    this.isAgent = false,
    this.agentBadge = false,
  });

  factory Landlord.fromJson(Map<String, dynamic> j) => Landlord(
        id: '${j['id'] ?? ''}',
        firstName: '${j['firstName'] ?? ''}',
        lastName: '${j['lastName'] ?? ''}',
        verified: j['verified'] == true,
        company: j['company'] as String?,
        role: '${j['role'] ?? 'landlord'}',
        isAgent: j['isAgent'] == true || '${j['role']}' == 'agent',
        agentBadge: j['agentBadge'] == true,
      );

  String get fullName => '$firstName $lastName'.trim();
  String get initials {
    final a = firstName.isNotEmpty ? firstName[0] : 'R';
    final b = lastName.isNotEmpty ? lastName[0] : '';
    return '$a$b'.toUpperCase();
  }

  String get roleLabel => isAgent ? 'Agent' : 'Landlord';
}

class MusicTrack {
  final String id;
  final String title;
  final String mood;
  final int durationSec;
  final String url;
  final String credit;

  const MusicTrack({
    required this.id,
    required this.title,
    this.mood = '',
    this.durationSec = 0,
    required this.url,
    this.credit = '',
  });

  factory MusicTrack.fromJson(Map<String, dynamic> j) => MusicTrack(
        id: '${j['id'] ?? ''}',
        title: '${j['title'] ?? ''}',
        mood: '${j['mood'] ?? ''}',
        durationSec: (j['durationSec'] ?? 0) as int,
        url: '${j['url'] ?? ''}',
        credit: '${j['credit'] ?? ''}',
      );

  String get durationLabel {
    final s = durationSec;
    if (s <= 0) return '0:28';
    return '${s ~/ 60}:${(s % 60).toString().padLeft(2, '0')}';
  }
}

class Listing {
  final String id;
  final String title;
  final String propertyType;
  final int beds;
  final int baths;
  final String parking;
  final bool petFriendly;
  final String condition;
  final int rentPerWeek; // cents
  final int bond; // cents
  final String suburb;
  final String postcode;
  final double lat;
  final double lng;
  final String address;
  final String description;
  final List<String> photos;
  final String availableDate;
  final String status;
  final bool featured;
  final bool premium;
  final bool pinned;
  final int? featuredUntil;
  final int views;
  final int createdAt;
  final int expiresAt;
  final int? rentedUntil;
  final int? depositUntil;
  final int? depositTakenAt;
  final Landlord? landlord;

  // v3
  final String source; // native | facebook
  final String? sourceAuthor;
  final String? sourceUrl;
  final int photoCount;
  final MusicTrack? music;

  const Listing({
    required this.id,
    required this.title,
    required this.propertyType,
    required this.beds,
    required this.baths,
    required this.parking,
    required this.petFriendly,
    required this.condition,
    required this.rentPerWeek,
    required this.bond,
    required this.suburb,
    required this.postcode,
    required this.lat,
    required this.lng,
    required this.address,
    required this.description,
    required this.photos,
    required this.availableDate,
    required this.status,
    required this.featured,
    required this.premium,
    required this.pinned,
    this.featuredUntil,
    required this.views,
    required this.createdAt,
    required this.expiresAt,
    this.rentedUntil,
    this.depositUntil,
    this.depositTakenAt,
    this.landlord,
    this.source = 'native',
    this.sourceAuthor,
    this.sourceUrl,
    this.photoCount = 0,
    this.music,
  });

  factory Listing.fromJson(Map<String, dynamic> j) => Listing(
        id: '${j['id'] ?? ''}',
        title: '${j['title'] ?? ''}',
        propertyType: '${j['propertyType'] ?? 'unit'}',
        beds: (j['beds'] ?? 0) as int,
        baths: (j['baths'] ?? 1) as int,
        parking: '${j['parking'] ?? 'none'}',
        petFriendly: j['petFriendly'] == true,
        condition: '${j['condition'] ?? 'original'}',
        rentPerWeek: ((j['rentPerWeek'] ?? 0) as num).toInt(),
        bond: ((j['bond'] ?? 0) as num).toInt(),
        suburb: '${j['suburb'] ?? ''}',
        postcode: '${j['postcode'] ?? ''}',
        lat: ((j['lat'] ?? -33.87) as num).toDouble(),
        lng: ((j['lng'] ?? 151.21) as num).toDouble(),
        address: '${j['address'] ?? ''}',
        description: '${j['description'] ?? ''}',
        photos: (j['photos'] as List?)?.map((e) => '$e').toList() ?? const [],
        availableDate: '${j['availableDate'] ?? ''}',
        status: '${j['status'] ?? 'active'}',
        featured: j['featured'] == true,
        premium: j['premium'] == true,
        featuredUntil: j['featuredUntil'] == null ? null : (j['featuredUntil'] as num).toInt(),
        pinned: j['pinned'] == true,
        views: (j['views'] ?? 0) as int,
        createdAt: (j['createdAt'] ?? 0) as int,
        expiresAt: (j['expiresAt'] ?? 0) as int,
        rentedUntil: (j['rentedUntil'] ?? j['leasedUntil']) as int?,
        depositUntil: j['depositUntil'] as int?,
        depositTakenAt: j['depositTakenAt'] as int?,
        landlord: j['landlord'] != null ? Landlord.fromJson(j['landlord'] as Map<String, dynamic>) : null,
        source: '${j['source'] ?? 'native'}',
        sourceAuthor: j['sourceAuthor'] as String?,
        sourceUrl: j['sourceUrl'] as String?,
        photoCount: (j['photoCount'] ?? (j['photos'] as List?)?.length ?? 0) as int,
        music: j['music'] is Map<String, dynamic> ? MusicTrack.fromJson(j['music'] as Map<String, dynamic>) : null,
      );

  bool get isSynced => source == 'facebook';
  // PRD 4.3 statuses: Pending Review, Active, Deposit Taken, Rented, Expired, Rejected.
  bool get isRented => status == 'rented' || status == 'leased';
  bool get isLeased => isRented;
  bool get isDepositTaken => status == 'deposit_taken';
  bool get isExpired => status == 'expired';
  bool get isArchived => status == 'archived';
  bool get isPendingReview => status == 'pending_review' || status == 'pending';
  bool get isRejected => status == 'rejected';
  bool get isPublic => status == 'active' || isDepositTaken || isRented;
  String get statusLabel => switch (status) {
        'pending_review' || 'pending' => 'Pending Review',
        'active' => 'Active',
        'deposit_taken' => 'Deposit Taken',
        'rented' || 'leased' => 'Rented',
        'expired' => 'Expired',
        'rejected' => 'Rejected',
        'archived' => 'Archived',
        'draft' => 'Draft',
        _ => 'Active',
      };
  int get rentDollars => (rentPerWeek / 100).round();
  int get bondDollars => (bond / 100).round();
  bool get rentOnAsk => rentDollars <= 0;
  String get rentLabel => rentOnAsk ? 'Rent on ask' : '\$$rentDollars';
  String get wkSuffix => rentOnAsk ? '' : '/wk';
  String get bondLabel => '\$$bondDollars';
  String get typeLabel => switch (propertyType) {
        'studio' => 'Studio',
        'house' => 'House',
        'granny-flat' => 'Granny flat',
        'room' => 'Room',
        'sharehouse' => 'Sharehouse',
        _ => 'Unit or apartment',
      };
  String get parkingLabel => switch (parking) {
        'garage' => 'Garage',
        'carspot' => 'Carspot',
        'on-street' => 'On-street',
        _ => 'No parking',
      };
  String get conditionLabel => switch (condition) {
        'new' => 'New',
        'like-new' => 'Like new',
        'renovated' => 'Renovated',
        _ => 'Original',
      };
  String get locationLabel => postcode.isEmpty ? suburb : '$suburb, NSW $postcode';

  String get factsLine {
    final parts = <String>[
      beds == 0 ? 'Studio' : '$beds bed',
      '$baths bath',
      if (parking != 'none') '1 car',
    ];
    return parts.join(' · ');
  }

  int get photoTotal => photoCount > 0 ? photoCount.clamp(0, 6) : photos.length.clamp(0, 6);
  String? get coverPhoto => photos.isEmpty ? null : photos.first;
  String get ownerName => landlord?.fullName.isNotEmpty == true ? landlord!.fullName : (sourceAuthor ?? 'Rent Hub owner');
  String get postedLabel => timeAgo(createdAt);
}

class TenantPost {
  final String id;
  final String propertyType;
  final String beds;
  final int? baths;
  final String parking;
  final String petFriendly;
  final String suburb;
  final String postcode;
  final double lat;
  final double lng;
  final int? minRentPerWeek;
  final int maxRentPerWeek;
  final String? moveInDate;
  final int? occupants;
  final String? contactPreference;
  final String bio;
  final String status;
  final String visibility;
  final int? fulfilledAt;
  final int createdAt;
  final int? expiresAt;

  const TenantPost({
    required this.id,
    required this.propertyType,
    required this.beds,
    this.baths,
    required this.parking,
    required this.petFriendly,
    required this.suburb,
    required this.postcode,
    required this.lat,
    required this.lng,
    this.minRentPerWeek,
    required this.maxRentPerWeek,
    this.moveInDate,
    this.occupants,
    this.contactPreference,
    required this.bio,
    required this.status,
    this.visibility = 'public',
    this.fulfilledAt,
    required this.createdAt,
    this.expiresAt,
  });

  factory TenantPost.fromJson(Map<String, dynamic> j) => TenantPost(
        id: '${j['id'] ?? ''}',
        propertyType: '${j['propertyType'] ?? 'unit'}',
        beds: '${j['beds'] ?? 'B2'}',
        baths: j['baths'] == null ? null : (j['baths'] as num).toInt(),
        parking: '${j['parking'] ?? 'none'}',
        petFriendly: '${j['petFriendly'] ?? 'no'}',
        suburb: '${j['suburb'] ?? ''}',
        postcode: '${j['postcode'] ?? ''}',
        lat: ((j['lat'] ?? -33.87) as num).toDouble(),
        lng: ((j['lng'] ?? 151.21) as num).toDouble(),
        minRentPerWeek: j['minRentPerWeek'] == null ? null : (j['minRentPerWeek'] as num).toInt(),
        maxRentPerWeek: ((j['maxRentPerWeek'] ?? 0) as num).toInt(),
        moveInDate: j['moveInDate'] as String?,
        occupants: j['occupants'] == null ? null : (j['occupants'] as num).toInt(),
        contactPreference: j['contactPreference'] as String?,
        bio: '${j['bio'] ?? ''}',
        status: '${j['status'] ?? 'active'}',
        visibility: '${j['visibility'] ?? 'public'}',
        fulfilledAt: j['fulfilledAt'] == null ? null : (j['fulfilledAt'] as num).toInt(),
        createdAt: (j['createdAt'] ?? 0) as int,
        expiresAt: j['expiresAt'] == null ? null : (j['expiresAt'] as num).toInt(),
      );

  bool get isOpen => status == 'active';
  bool get isFulfilled => status == 'fulfilled';
  bool get isHidden => visibility == 'hidden';

  String get statusLabel => switch (status) {
        'fulfilled' => 'Fulfilled',
        'closed' => 'Closed',
        _ => 'Open',
      };

  String get typeLabel => switch (propertyType) {
        'house' => 'House',
        'granny-flat' => 'Granny flat',
        'studio' => 'Studio',
        'room' => 'Room',
        'sharehouse' => 'Sharehouse',
        _ => 'Unit',
      };

  String get bedLabel {
    if (propertyType == 'studio') return 'Studio';
    final raw = beds.replaceFirst('B', '');
    return raw.isEmpty ? 'Studio' : '$raw bed';
  }

  int get maxRentDollars => (maxRentPerWeek / 100).round();
  int? get minRentDollars => minRentPerWeek == null ? null : (minRentPerWeek! / 100).round();

  String get rentLabel => '\$$maxRentDollars';

  String get budgetLabel {
    final min = minRentDollars;
    if (min != null && min > 0 && min < maxRentDollars) return '\$$min–\$$maxRentDollars/wk';
    return 'up to \$$maxRentDollars/wk';
  }

  String? get bathsLabel => baths == null ? null : (baths! >= 5 ? '5+ bath' : '$baths bath');
  String? get occupantsLabel => occupants == null ? null : '$occupants ${occupants == 1 ? 'occupant' : 'occupants'}';
  String? get moveInLabel => moveInDate == null || moveInDate!.trim().isEmpty ? null : 'Move in ${formatMoveInDate(moveInDate!)}';
  String? get contactPreferenceLabel => switch (contactPreference) {
        'message' => 'Prefers messages',
        'phone' => 'Prefers a phone call',
        'email' => 'Prefers email',
        _ => null,
      };

  /// Optional PRD fields that are present on this request, ready for a card row.
  List<String> get detailLabels =>
      [bathsLabel, occupantsLabel, moveInLabel, contactPreferenceLabel].whereType<String>().toList();
}

class Conversation {
  final String id;
  final int updatedAt;
  final int unread;
  final OtherParty? otherUser;
  final ListingRef? listing;
  final PostRef? tenantPost;
  final LastMsg? lastMessage;

  const Conversation({
    required this.id,
    required this.updatedAt,
    required this.unread,
    this.otherUser,
    this.listing,
    this.tenantPost,
    this.lastMessage,
  });

  factory Conversation.fromJson(Map<String, dynamic> j) => Conversation(
        id: '${j['id'] ?? ''}',
        updatedAt: (j['updatedAt'] ?? 0) as int,
        unread: (j['unread'] ?? 0) as int,
        otherUser: j['otherUser'] is Map<String, dynamic> ? OtherParty.fromJson(j['otherUser'] as Map<String, dynamic>) : null,
        listing: j['listing'] is Map<String, dynamic> ? ListingRef.fromJson(j['listing'] as Map<String, dynamic>) : null,
        tenantPost: j['tenantPost'] is Map<String, dynamic> ? PostRef.fromJson(j['tenantPost'] as Map<String, dynamic>) : null,
        lastMessage: j['lastMessage'] is Map<String, dynamic> ? LastMsg.fromJson(j['lastMessage'] as Map<String, dynamic>) : null,
      );

  String get title => otherUser?.firstName.isNotEmpty == true ? otherUser!.firstName : 'Rent Hub';
}

class OtherParty {
  final String id;
  final String firstName;
  final bool verified;
  final String role;
  const OtherParty({required this.id, required this.firstName, required this.verified, required this.role});
  factory OtherParty.fromJson(Map<String, dynamic> j) => OtherParty(
        id: '${j['id'] ?? ''}',
        firstName: '${j['firstName'] ?? ''}',
        verified: j['verified'] == true,
        role: '${j['role'] ?? ''}',
      );
  String get initials => firstName.isEmpty ? 'R' : firstName[0].toUpperCase();
}

class ListingRef {
  final String id;
  final String title;
  final String suburb;
  final int rentPerWeek;
  final String? photo;
  const ListingRef({required this.id, required this.title, required this.suburb, required this.rentPerWeek, this.photo});
  factory ListingRef.fromJson(Map<String, dynamic> j) => ListingRef(
        id: '${j['id'] ?? ''}',
        title: '${j['title'] ?? ''}',
        suburb: '${j['suburb'] ?? ''}',
        rentPerWeek: ((j['rentPerWeek'] ?? 0) as num).toInt(),
        photo: j['photo'] as String?,
      );
  bool get rentOnAsk => rentPerWeek <= 0;
  String get rentLabel => rentOnAsk ? 'Rent on ask' : '\$${(rentPerWeek / 100).round()}';
  String get wkSuffix => rentOnAsk ? '' : '/wk';
}

class PostRef {
  final String id;
  final String suburb;
  final String beds;
  final int maxRentPerWeek;
  final String bio;
  const PostRef({required this.id, required this.suburb, required this.beds, required this.maxRentPerWeek, required this.bio});
  factory PostRef.fromJson(Map<String, dynamic> j) => PostRef(
        id: '${j['id'] ?? ''}',
        suburb: '${j['suburb'] ?? ''}',
        beds: '${j['beds'] ?? ''}',
        maxRentPerWeek: ((j['maxRentPerWeek'] ?? 0) as num).toInt(),
        bio: '${j['bio'] ?? ''}',
      );
}

class LastMsg {
  final String body;
  final int createdAt;
  final String senderId;
  const LastMsg({required this.body, required this.createdAt, required this.senderId});
  factory LastMsg.fromJson(Map<String, dynamic> j) => LastMsg(
        body: '${j['body'] ?? ''}',
        createdAt: (j['createdAt'] ?? 0) as int,
        senderId: '${j['senderId'] ?? ''}',
      );
}

class Message {
  final String id;
  final String senderId;
  final String body;
  final int createdAt;
  const Message({required this.id, required this.senderId, required this.body, required this.createdAt});
  factory Message.fromJson(Map<String, dynamic> j) => Message(
        id: '${j['id'] ?? ''}',
        senderId: '${j['senderId'] ?? ''}',
        body: '${j['body'] ?? ''}',
        createdAt: (j['createdAt'] ?? 0) as int,
      );
}

class Inspection {
  final String id;
  final String listingId;
  final int slotStart;
  final int slotEnd;
  final String status;
  final String role;
  final ListingRef? listing;
  final OtherParty? other;

  const Inspection({
    required this.id,
    required this.listingId,
    required this.slotStart,
    required this.slotEnd,
    required this.status,
    required this.role,
    this.listing,
    this.other,
  });

  factory Inspection.fromJson(Map<String, dynamic> j) => Inspection(
        id: '${j['id'] ?? ''}',
        listingId: '${j['listingId'] ?? ''}',
        slotStart: (j['slotStart'] ?? 0) as int,
        slotEnd: (j['slotEnd'] ?? 0) as int,
        status: '${j['status'] ?? 'booked'}',
        role: '${j['role'] ?? 'tenant'}',
        listing: j['listing'] is Map<String, dynamic> ? ListingRef.fromJson(j['listing'] as Map<String, dynamic>) : null,
        other: j['other'] is Map<String, dynamic> ? OtherParty.fromJson(j['other'] as Map<String, dynamic>) : null,
      );

  bool get isUpcoming => slotStart > DateTime.now().millisecondsSinceEpoch;
}

class Notif {
  final String id;
  final String type;
  final String title;
  final String body;
  final Map<String, dynamic> data;
  final bool read;
  final int createdAt;

  const Notif({
    required this.id,
    required this.type,
    required this.title,
    required this.body,
    required this.data,
    required this.read,
    required this.createdAt,
  });

  factory Notif.fromJson(Map<String, dynamic> j) => Notif(
        id: '${j['id'] ?? ''}',
        type: '${j['type'] ?? ''}',
        title: '${j['title'] ?? ''}',
        body: '${j['body'] ?? ''}',
        data: (jsonDecode(jsonEncode(j['data'] ?? {})) as Map).cast<String, dynamic>(),
        read: j['read'] == true,
        createdAt: (j['createdAt'] ?? 0) as int,
      );

  IconData get icon => switch (type) {
        'message' => Icons.chat_bubble_outline_rounded,
        'inspection' => Icons.event_available_outlined,
        'listing' => Icons.home_work_outlined,
        'kyc' => Icons.verified_outlined,
        _ => Icons.notifications_none_rounded,
      };
}

class Suburb {
  final String name;
  final String postcode;
  final double lat;
  final double lng;
  const Suburb({required this.name, required this.postcode, required this.lat, required this.lng});
  factory Suburb.fromJson(Map<String, dynamic> j) => Suburb(
        name: '${j['name'] ?? ''}',
        postcode: '${j['postcode'] ?? ''}',
        lat: ((j['lat'] ?? -33.87) as num).toDouble(),
        lng: ((j['lng'] ?? 151.21) as num).toDouble(),
      );
  String get label => '$name, NSW $postcode';
}

class SavedSearch {
  final String id;
  final Map<String, dynamic> filters;
  final int createdAt;
  const SavedSearch({required this.id, required this.filters, required this.createdAt});
  factory SavedSearch.fromJson(Map<String, dynamic> j) => SavedSearch(
        id: '${j['id'] ?? ''}',
        filters: (j['filters'] is Map) ? Map<String, dynamic>.from(j['filters'] as Map) : const {},
        createdAt: (j['createdAt'] ?? 0) as int,
      );

  String get summary {
    final parts = <String>[
      if (filters['propertyType'] != null) _type('${filters['propertyType']}'),
      if (filters['beds'] != null) '${filters['beds']}+ bed',
      if (filters['maxRentPerWeek'] != null) 'Under \$${((filters['maxRentPerWeek'] as num) / 100).round()}',
      if (filters['suburb'] != null) '${filters['suburb']}',
      if (filters['petFriendly'] == true) 'Pets ok',
    ];
    return parts.isEmpty ? 'Any Sydney rental' : parts.join(' · ');
  }

  String _type(String t) => switch (t) {
        'studio' => 'Studio',
        'house' => 'House',
        'granny-flat' => 'Granny flat',
        'room' => 'Room',
        'sharehouse' => 'Sharehouse',
        _ => 'Unit or apartment',
      };
}

class Slot {
  final int start;
  final int end;
  final bool booked;
  const Slot({required this.start, required this.end, required this.booked});
  factory Slot.fromJson(Map<String, dynamic> j) => Slot(
        start: (j['start'] ?? 0) as int,
        end: (j['end'] ?? 0) as int,
        booked: j['booked'] == true,
      );
}

// ── v3 additions ────────────────────────────────────────────────────────────

class ShareChannel {
  final String id;
  final String label;
  final String kind; // link | copy | composer | server_or_composer
  final String? url;
  final String? composerUrl;
  final bool configured;
  final String? hint;

  const ShareChannel({
    required this.id,
    required this.label,
    required this.kind,
    this.url,
    this.composerUrl,
    this.configured = true,
    this.hint,
  });

  factory ShareChannel.fromJson(Map<String, dynamic> j) => ShareChannel(
        id: '${j['id'] ?? ''}',
        label: '${j['label'] ?? ''}',
        kind: '${j['kind'] ?? 'link'}',
        url: j['url'] as String?,
        composerUrl: j['composerUrl'] as String?,
        configured: j['configured'] != false,
        hint: j['hint'] as String?,
      );

  bool get copiesCaption => kind == 'copy';
}

class SharePayload {
  final String url;
  final String caption;
  final List<ShareChannel> channels;

  const SharePayload({required this.url, required this.caption, required this.channels});

  factory SharePayload.fromJson(Map<String, dynamic> j) => SharePayload(
        url: '${j['url'] ?? ''}',
        caption: '${j['caption'] ?? ''}',
        channels: (j['channels'] as List? ?? const []).map((e) => ShareChannel.fromJson((e as Map).cast<String, dynamic>())).toList(),
      );

  ShareChannel? channel(String id) {
    for (final c in channels) {
      if (c.id == id) return c;
    }
    return null;
  }
}

class SocialPostResult {
  final bool posted;
  final bool configured;
  final String? postId;
  final String? composerUrl;
  final String? caption;
  const SocialPostResult({required this.posted, required this.configured, this.postId, this.composerUrl, this.caption});
  factory SocialPostResult.fromJson(Map<String, dynamic> j) => SocialPostResult(
        posted: j['posted'] == true,
        configured: j['configured'] == true,
        postId: j['postId'] as String?,
        composerUrl: j['composerUrl'] as String?,
        caption: j['caption'] as String?,
      );
}

class FbPost {
  final String id;
  final String fbPostId;
  final String author;
  final String text;
  final List<String> media;
  final int postedAt;
  final String? permalink;
  final String status;
  final String? listingId;
  final Map<String, dynamic> parsed;

  const FbPost({
    required this.id,
    required this.fbPostId,
    required this.author,
    required this.text,
    required this.media,
    required this.postedAt,
    this.permalink,
    required this.status,
    this.listingId,
    required this.parsed,
  });

  factory FbPost.fromJson(Map<String, dynamic> j) => FbPost(
        id: '${j['id'] ?? ''}',
        fbPostId: '${j['fbPostId'] ?? ''}',
        author: '${j['author'] ?? ''}',
        text: '${j['text'] ?? ''}',
        media: (j['media'] as List? ?? const []).map((e) => '$e').toList(),
        postedAt: (j['postedAt'] ?? 0) as int,
        permalink: j['permalink'] as String?,
        status: '${j['status'] ?? 'pending'}',
        listingId: j['listingId'] as String?,
        parsed: (j['parsed'] is Map) ? Map<String, dynamic>.from(j['parsed'] as Map) : const {},
      );

  String get parsedSummary => [
        if (parsed['title'] != null && '${parsed['title']}'.isNotEmpty) '${parsed['title']}',
        if ((parsed['rentPerWeek'] as num?) != null && (parsed['rentPerWeek'] as num) > 0)
          '\$${((parsed['rentPerWeek'] as num)).round()}/wk',
        if (parsed['suburb'] != null && '${parsed['suburb']}'.isNotEmpty) '${parsed['suburb']}',
      ].join(' · ');
}

class SyncRun {
  final String id;
  final int startedAt;
  final int? finishedAt;
  final String adapter;
  final int imported;
  final int updated;
  final int skipped;
  final String status;
  final String? error;
  const SyncRun({
    required this.id,
    required this.startedAt,
    this.finishedAt,
    required this.adapter,
    required this.imported,
    required this.updated,
    required this.skipped,
    required this.status,
    this.error,
  });
  factory SyncRun.fromJson(Map<String, dynamic> j) => SyncRun(
        id: '${j['id'] ?? ''}',
        startedAt: (j['startedAt'] ?? 0) as int,
        finishedAt: j['finishedAt'] as int?,
        adapter: '${j['adapter'] ?? ''}',
        imported: (j['imported'] ?? 0) as int,
        updated: (j['updated'] ?? 0) as int,
        skipped: (j['skipped'] ?? 0) as int,
        status: '${j['status'] ?? ''}',
        error: j['error'] as String?,
      );
}

class SyncStatus {
  final bool enabled;
  final String adapter;
  final bool connected;
  final String? groupUrl;
  final int? lastRun;
  final int total;
  final int pending;
  final int published;
  final int rejected;
  final List<SyncRun> recentRuns;

  const SyncStatus({
    required this.enabled,
    required this.adapter,
    required this.connected,
    this.groupUrl,
    this.lastRun,
    required this.total,
    required this.pending,
    required this.published,
    required this.rejected,
    required this.recentRuns,
  });

  factory SyncStatus.fromJson(Map<String, dynamic> j) {
    final stats = (j['stats'] as Map?)?.cast<String, dynamic>() ?? const {};
    final lastRunRaw = j['lastRun'];
    return SyncStatus(
      enabled: j['enabled'] == true,
      adapter: '${j['adapter'] ?? ''}',
      connected: j['connected'] == true,
      groupUrl: j['groupUrl'] as String?,
      lastRun: lastRunRaw is int
          ? lastRunRaw
          : lastRunRaw is Map
              ? (lastRunRaw['startedAt'] as num?)?.toInt()
              : null,
      total: (stats['total'] ?? 0) as int,
      pending: (stats['pending'] ?? 0) as int,
      published: (stats['published'] ?? 0) as int,
      rejected: (stats['rejected'] ?? 0) as int,
      recentRuns: (j['recentRuns'] as List? ?? const [])
          .map((e) => SyncRun.fromJson((e as Map).cast<String, dynamic>()))
          .toList(),
    );
  }
}

/// Small shared formatting helpers.
String timeAgo(int milliseconds) {
  if (milliseconds <= 0) return 'Recently';
  final diff = DateTime.now().millisecondsSinceEpoch - milliseconds;
  if (diff < 0) return 'Just now';
  final mins = diff ~/ 60000;
  if (mins < 1) return 'Just now';
  if (mins < 60) return '${mins}m ago';
  final hours = mins ~/ 60;
  if (hours < 24) return '${hours}h ago';
  final days = hours ~/ 24;
  if (days == 1) return 'Yesterday';
  if (days < 7) return '${days}d ago';
  final weeks = days ~/ 7;
  if (weeks < 5) return '${weeks}w ago';
  return '${days ~/ 30}mo ago';
}

String formatDateLabel(String value) {
  if (value.isEmpty) return 'Available now';
  final parsed = DateTime.tryParse(value);
  if (parsed == null) return value;
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return '${parsed.day} ${months[parsed.month - 1]}';
}

/// Full date for a tenant's move-in date, e.g. "1 Mar 2027".
String formatMoveInDate(String value) {
  if (value.trim().isEmpty) return '';
  final parsed = DateTime.tryParse(value);
  if (parsed == null) return value;
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return '${parsed.day} ${months[parsed.month - 1]} ${parsed.year}';
}

String formatDayTime(int ms) {
  if (ms <= 0) return 'To be confirmed';
  final d = DateTime.fromMillisecondsSinceEpoch(ms);
  const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  final hour = d.hour == 0 ? 12 : (d.hour > 12 ? d.hour - 12 : d.hour);
  final min = d.minute.toString().padLeft(2, '0');
  final ap = d.hour >= 12 ? 'pm' : 'am';
  return '${days[d.weekday - 1]} ${d.day} ${months[d.month - 1]} · $hour:$min$ap';
}

String formatTime(int ms) {
  if (ms <= 0) return '';
  final d = DateTime.fromMillisecondsSinceEpoch(ms);
  final hour = d.hour == 0 ? 12 : (d.hour > 12 ? d.hour - 12 : d.hour);
  final min = d.minute.toString().padLeft(2, '0');
  return '$hour:$min${d.hour >= 12 ? 'pm' : 'am'}';
}
