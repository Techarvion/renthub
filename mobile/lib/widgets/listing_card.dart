import 'package:flutter/material.dart';

import '../models.dart';
import '../theme.dart';
import 'brand.dart';
import 'common.dart';

/// Vertical editorial listing card: 4:3 photography, price, title, suburb,
/// badges. Used across home, browse and saved.
class ListingCard extends StatelessWidget {
  const ListingCard({
    super.key,
    required this.listing,
    this.onTap,
    this.onFavourite,
    this.favourite = false,
    this.showSyncedAuthor = false,
  });

  final Listing listing;
  final VoidCallback? onTap;
  final VoidCallback? onFavourite;
  final bool favourite;
  final bool showSyncedAuthor;

  @override
  Widget build(BuildContext context) {
    return Material(
      color: Colors.transparent,
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(Brand.rCard),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            _Photo(
              listing: listing,
              favourite: favourite,
              onFavourite: onFavourite,
            ),
            const SizedBox(height: 12),
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: 2),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    crossAxisAlignment: CrossAxisAlignment.baseline,
                    textBaseline: TextBaseline.alphabetic,
                    children: [
                      Text(listing.rentLabel, style: T.price),
                      const SizedBox(width: 3),
                      Text(listing.wkSuffix, style: inter(13, weight: FontWeight.w500, color: Brand.muted)),
                      const Spacer(),
                      Text(listing.postedLabel, style: inter(12, color: Brand.muted)),
                    ],
                  ),
                  const SizedBox(height: 4),
                  Text(
                    listing.title,
                    style: T.cardTitle,
                    maxLines: 2,
                    overflow: TextOverflow.ellipsis,
                  ),
                  const SizedBox(height: 5),
                  Row(
                    children: [
                      const Icon(Icons.place_outlined, size: 13.5, color: Brand.muted),
                      const SizedBox(width: 3),
                      Expanded(
                        child: Text(
                          '${listing.locationLabel} · ${listing.factsLine}',
                          style: inter(13, color: Brand.muted),
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 9),
                  _Badges(listing: listing),
                  if (showSyncedAuthor || listing.isSynced) ...[
                    const SizedBox(height: 10),
                    Row(
                      children: [
                        const FbGlyph(size: 14),
                        const SizedBox(width: 5),
                        Flexible(
                          child: Text(
                            listing.sourceAuthor?.isNotEmpty == true
                                ? 'Shared by ${listing.sourceAuthor} in the Facebook group'
                                : 'Shared from the Facebook group',
                            style: inter(12, color: Brand.muted),
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                          ),
                        ),
                      ],
                    ),
                  ],
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _Photo extends StatelessWidget {
  const _Photo({required this.listing, required this.favourite, this.onFavourite});
  final Listing listing;
  final bool favourite;
  final VoidCallback? onFavourite;

  @override
  Widget build(BuildContext context) {
    return AspectRatio(
      aspectRatio: 4 / 3,
      child: ClipRRect(
        borderRadius: BorderRadius.circular(Brand.rCard),
        child: Stack(
          fit: StackFit.expand,
          children: [
            AppImage(url: listing.coverPhoto),
            if (listing.isRented) Container(color: Brand.ink.withValues(alpha: 0.34)),
            // Soft bottom scrim so the photo count stays legible.
            Positioned(
              left: 0,
              right: 0,
              bottom: 0,
              height: 64,
              child: DecoratedBox(
                decoration: BoxDecoration(
                  gradient: LinearGradient(
                    begin: Alignment.topCenter,
                    end: Alignment.bottomCenter,
                    colors: [Colors.transparent, Brand.ink.withValues(alpha: 0.22)],
                  ),
                ),
              ),
            ),
            if (listing.photoTotal > 0)
              Positioned(
                right: 10,
                bottom: 10,
                child: Container(
                  padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                  decoration: BoxDecoration(
                    color: Brand.ink.withValues(alpha: 0.72),
                    borderRadius: BorderRadius.circular(Brand.rPill),
                  ),
                  child: Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      const Icon(Icons.photo_library_outlined, size: 11, color: Brand.paper),
                      const SizedBox(width: 4),
                      Text('${listing.photoTotal}', style: inter(10.5, weight: FontWeight.w700, color: Brand.paper)),
                    ],
                  ),
                ),
              ),
            if (onFavourite != null)
              Positioned(
                right: 8,
                top: 8,
                child: CircleIconButton(
                  icon: favourite ? Icons.favorite_rounded : Icons.favorite_border_rounded,
                  size: 36,
                  color: favourite ? Brand.pink : Brand.ink,
                  onPressed: onFavourite,
                  tooltip: favourite ? 'Remove from saved' : 'Save listing',
                ),
              ),
            if (listing.isRented)
              const Positioned(left: 10, top: 10, child: BadgePill('Rented', tone: BadgeTone.amber))
            else if (listing.isDepositTaken)
              const Positioned(left: 10, top: 10, child: BadgePill('Deposit Taken', tone: BadgeTone.amber))
            else if (listing.premium)
              const Positioned(left: 10, top: 10, child: BadgePill('Featured', tone: BadgeTone.dark)),
          ],
        ),
      ),
    );
  }
}

class _Badges extends StatelessWidget {
  const _Badges({required this.listing});
  final Listing listing;

  @override
  Widget build(BuildContext context) {
    final badges = <Widget>[
      if (listing.landlord?.verified == true) const BadgePill('Verified', tone: BadgeTone.green, icon: Icons.verified_rounded),
      if (listing.landlord?.agentBadge == true) const BadgePill('Agent', tone: BadgeTone.neutral),
      if (listing.isSynced) const BadgePill('Synced from Facebook', tone: BadgeTone.pink, icon: Icons.facebook),
      if (listing.petFriendly) const BadgePill('Pets ok', tone: BadgeTone.neutral, icon: Icons.pets_outlined),
      if (listing.premium && listing.status == 'active') const BadgePill('Featured', tone: BadgeTone.neutral),
    ];
    if (badges.isEmpty) return const SizedBox.shrink();
    return Wrap(spacing: 6, runSpacing: 6, children: badges);
  }
}

/// Compact horizontal card used for "Similar nearby" rails.
class ListingMiniCard extends StatelessWidget {
  const ListingMiniCard({super.key, required this.listing, this.onTap, this.width = 236});
  final Listing listing;
  final VoidCallback? onTap;
  final double width;

  @override
  Widget build(BuildContext context) {
    return SizedBox(
      width: width,
      child: Material(
        color: Colors.transparent,
        child: InkWell(
          onTap: onTap,
          borderRadius: BorderRadius.circular(Brand.rCard),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              AspectRatio(
                aspectRatio: 16 / 10,
                child: AppImage(url: listing.coverPhoto, radius: BorderRadius.circular(14)),
              ),
              const SizedBox(height: 9),
              Row(
                crossAxisAlignment: CrossAxisAlignment.baseline,
                textBaseline: TextBaseline.alphabetic,
                children: [
                  Text(listing.rentLabel, style: T.priceSmall),
                  Text(listing.wkSuffix, style: inter(11.5, color: Brand.muted)),
                ],
              ),
              const SizedBox(height: 3),
              Text(listing.title, style: inter(14, weight: FontWeight.w600), maxLines: 1, overflow: TextOverflow.ellipsis),
              const SizedBox(height: 2),
              Text(listing.locationLabel, style: inter(12, color: Brand.muted), maxLines: 1, overflow: TextOverflow.ellipsis),
            ],
          ),
        ),
      ),
    );
  }
}

/// Two-column tile used on the Saved grid.
class SavedTile extends StatelessWidget {
  const SavedTile({super.key, required this.listing, this.onTap, this.onRemove});
  final Listing listing;
  final VoidCallback? onTap;
  final VoidCallback? onRemove;

  @override
  Widget build(BuildContext context) {
    return Material(
      color: Colors.transparent,
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(Brand.rCard),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            AspectRatio(
              aspectRatio: 1.15,
              child: Stack(
                fit: StackFit.expand,
                children: [
                  AppImage(url: listing.coverPhoto, radius: BorderRadius.circular(14)),
                  if (onRemove != null)
                    Positioned(
                      right: 6,
                      top: 6,
                      child: CircleIconButton(
                        icon: Icons.favorite_rounded,
                        size: 30,
                        color: Brand.pink,
                        onPressed: onRemove,
                        tooltip: 'Remove from saved',
                      ),
                    ),
                ],
              ),
            ),
            const SizedBox(height: 8),
            Text('${listing.rentLabel}${listing.wkSuffix}', style: inter(15, weight: FontWeight.w800)),
            const SizedBox(height: 2),
            Text(listing.title, style: inter(13, weight: FontWeight.w500), maxLines: 1, overflow: TextOverflow.ellipsis),
            Text(listing.suburb, style: inter(11.5, color: Brand.muted), maxLines: 1, overflow: TextOverflow.ellipsis),
          ],
        ),
      ),
    );
  }
}
