import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:image_picker/image_picker.dart';
import 'package:provider/provider.dart';
import 'package:url_launcher/url_launcher.dart';

import '../api.dart';
import '../models.dart';
import '../payments.dart';
import '../state.dart';
import '../theme.dart';
import '../widgets/brand.dart';
import '../widgets/common.dart';
import 'listing_detail.dart';

/// Create listing wizard: Photos → Details → Review & publish.
/// Six-photo hard limit, optional soundtrack, Facebook / Instagram switches.
class CreateListingScreen extends StatefulWidget {
  const CreateListingScreen({super.key, this.initialStep = 0, this.demoPhotos = const []});

  /// 0 = Photos, 1 = Details, 2 = Review (used by the QA screenshot harness).
  final int initialStep;
  final List<String> demoPhotos;

  @override
  State<CreateListingScreen> createState() => _CreateListingState();
}

class _CreateListingState extends State<CreateListingScreen> {
  static const maxPhotos = 6;

  late int _step = widget.initialStep.clamp(0, 2);
  final _form = GlobalKey<FormState>();
  final _title = TextEditingController();
  final _rent = TextEditingController();
  final _bond = TextEditingController();
  final _address = TextEditingController();
  final _description = TextEditingController();
  final _suburb = TextEditingController();

  String _propertyType = 'unit';
  int _beds = 2;
  int _baths = 1;
  String _parking = 'carspot';
  String _condition = 'like-new';
  bool _petFriendly = false;
  DateTime? _availableDate;

  List<String> _photos = [];
  bool _uploading = false;
  String? _photoError;

  List<Suburb> _suburbResults = [];
  bool _searchingSuburb = false;

  List<MusicTrack> _tracks = const [];
  String? _musicTrackId;
  bool _loadingMusic = false;
  bool _postToFacebook = true;
  bool _postToInstagram = true;

  bool _publishing = false;
  String? _publishError;

  // Production listing plan. Landlords list free; agent accounts must have a
  // paid $8 / 4-week credit before the review step can publish.
  String _listerType = 'landlord';
  int _agentCredits = 0;
  bool _creditBusy = false;
  String? _creditError;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      final role = context.read<AppState>().user?.role;
      if (mounted) setState(() => _listerType = role == 'agent' ? 'agent' : 'landlord');
      _loadCredits();
    });
    if (widget.demoPhotos.isNotEmpty) _photos = widget.demoPhotos.take(maxPhotos).toList();
    if (widget.initialStep > 0) {
      _title.text = 'Light-filled two-bedroom in Chatswood';
      _rent.text = '780';
      _bond.text = '3120';
      _address.text = '3/21 Anderson Street';
      _suburb.text = 'Chatswood';
      _description.text =
          'A quiet, light-filled two-bedroom with a north-facing balcony, stone kitchen and a parking spot. Five minutes’ walk to Chatswood station and the shops. Available for a 12-month lease.';
      _availableDate = DateTime.now().add(const Duration(days: 14));
    }
    if (_step >= 2) _loadMusic();
  }

  @override
  void dispose() {
    _title.dispose();
    _rent.dispose();
    _bond.dispose();
    _address.dispose();
    _description.dispose();
    _suburb.dispose();
    super.dispose();
  }

  Future<void> _loadCredits() async {
    try {
      final data = await context.read<AppState>().api.listingCredits();
      if (mounted) setState(() => _agentCredits = (data['available'] as num?)?.toInt() ?? 0);
    } catch (_) {
      // Credits are only needed for agent listings; do not block a landlord.
    }
  }

  Future<void> _buyAgentListing() async {
    if (_creditBusy) return;
    setState(() { _creditBusy = true; _creditError = null; });
    final api = context.read<AppState>().api;
    try {
      final caps = await api.paymentCapabilities().catchError((_) => <String, dynamic>{});
      // Prefer the native Stripe PaymentSheet when the server supports it.
      if (MobilePayments.available(caps)) {
        await MobilePayments.purchase(api, kind: 'agent_listing');
        await _loadCredits();
        if (mounted) showToast(context, 'Agent listing credit added — you can publish now.');
        return;
      }
      // Fallback: hosted Stripe Checkout in the browser.
      final data = await api.buyAgentListing();
      final checkoutUrl = '${data['checkoutUrl'] ?? ''}';
      if (checkoutUrl.isNotEmpty) {
        await launchUrl(Uri.parse(checkoutUrl), mode: LaunchMode.externalApplication);
        await _loadCredits();
        if (mounted) {
          showToast(context, 'Complete checkout in your browser, then tap Refresh credit.');
        }
        return;
      }
      if (data['paid'] == true) {
        await _loadCredits();
        if (mounted) showToast(context, 'Agent listing credit added — you can publish now.');
      }
    } on ApiException catch (e) {
      if (mounted && !MobilePayments.isCancellation(e)) setState(() => _creditError = e.message);
    } catch (_) {
      if (mounted) setState(() => _creditError = 'Could not start checkout. Try again.');
    } finally {
      if (mounted) setState(() => _creditBusy = false);
    }
  }

  Future<void> _loadMusic() async {
    if (_tracks.isNotEmpty || _loadingMusic) return;
    setState(() => _loadingMusic = true);
    try {
      final tracks = await context.read<AppState>().api.musicTracks();
      if (mounted) setState(() => _tracks = tracks);
    } catch (_) {
      // Optional feature — publishing never depends on it.
    } finally {
      if (mounted) setState(() => _loadingMusic = false);
    }
  }

  Future<void> _pickPhotos() async {
    final remaining = maxPhotos - _photos.length;
    if (remaining <= 0) {
      setState(() => _photoError = 'Maximum 6 photos per listing. Remove one to add another.');
      return;
    }
    setState(() {
      _uploading = true;
      _photoError = null;
    });
    final api = context.read<AppState>().api;
    try {
      final files = await ImagePicker().pickMultiImage(imageQuality: 82, maxWidth: 1600);
      if (files.isEmpty) return;
      if (files.length > remaining) {
        setState(() => _photoError = 'Maximum 6 photos per listing. We added the first $remaining.');
      }
      final dataUrls = <String>[];
      for (final file in files.take(remaining)) {
        final bytes = await file.readAsBytes();
        final mime = file.path.toLowerCase().endsWith('.png') ? 'image/png' : 'image/jpeg';
        dataUrls.add('data:$mime;base64,${base64Encode(bytes)}');
      }
      final urls = await api.uploadImages(dataUrls);
      if (!mounted) return;
      setState(() => _photos = [..._photos, ...urls].take(maxPhotos).toList());
    } on ApiException catch (e) {
      if (mounted) setState(() => _photoError = e.message);
    } finally {
      if (mounted) setState(() => _uploading = false);
    }
  }

  void _photoMenu(int index) {
    void move(int to) => setState(() {
          final photo = _photos.removeAt(index);
          _photos.insert(to, photo);
        });
    showModalBottomSheet<void>(
      context: context,
      backgroundColor: Brand.paper,
      shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(Brand.rSheet))),
      builder: (context) => SafeArea(
        top: false,
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            const SheetHandle(),
            if (index > 0)
              ListTile(
                leading: const Icon(Icons.star_outline_rounded, size: 20),
                title: const Text('Set as cover photo'),
                onTap: () {
                  move(0);
                  Navigator.pop(context);
                },
              ),
            if (index > 0)
              ListTile(
                leading: const Icon(Icons.arrow_back_rounded, size: 20),
                title: const Text('Move left'),
                onTap: () {
                  move(index - 1);
                  Navigator.pop(context);
                },
              ),
            if (index < _photos.length - 1)
              ListTile(
                leading: const Icon(Icons.arrow_forward_rounded, size: 20),
                title: const Text('Move right'),
                onTap: () {
                  move(index + 1);
                  Navigator.pop(context);
                },
              ),
            ListTile(
              leading: const Icon(Icons.delete_outline_rounded, size: 20, color: Brand.red),
              title: const Text('Remove photo', style: TextStyle(color: Brand.red)),
              onTap: () {
                setState(() => _photos.removeAt(index));
                Navigator.pop(context);
              },
            ),
            const SizedBox(height: 8),
          ],
        ),
      ),
    );
  }

  Future<void> _searchSuburbs(String value) async {
    if (value.trim().length < 2) {
      setState(() => _suburbResults = []);
      return;
    }
    setState(() => _searchingSuburb = true);
    try {
      final results = await context.read<AppState>().api.suburbs(value.trim());
      if (mounted) setState(() => _suburbResults = results);
    } catch (_) {
      if (mounted) setState(() => _suburbResults = []);
    } finally {
      if (mounted) setState(() => _searchingSuburb = false);
    }
  }

  Future<void> _pickDate() async {
    final now = DateTime.now();
    final picked = await showDatePicker(
      context: context,
      initialDate: _availableDate ?? now.add(const Duration(days: 14)),
      firstDate: now,
      lastDate: now.add(const Duration(days: 365)),
      helpText: 'Available from',
    );
    if (picked != null) setState(() => _availableDate = picked);
  }

  bool _validateDetails() {
    if (_photos.isEmpty) {
      setState(() {
        _step = 0;
        _photoError = 'Add at least one photo before continuing.';
      });
      return false;
    }
    if (!_form.currentState!.validate()) return false;
    if (_availableDate == null) {
      setState(() => _publishError = 'Choose an available date.');
      return false;
    }
    return true;
  }

  void _next() {
    if (_step == 0) {
      if (_photos.isEmpty) {
        setState(() => _photoError = 'Add at least one photo before continuing.');
        return;
      }
      setState(() {
        _step = 1;
        _photoError = null;
      });
      return;
    }
    if (_step == 1) {
      if (_validateDetails()) {
        setState(() {
          _step = 2;
          _publishError = null;
        });
        _loadMusic();
      }
      return;
    }
    _publish();
  }

  Future<void> _publish() async {
    if (_photos.length > maxPhotos) {
      setState(() => _publishError = 'Maximum 6 photos per listing.');
      return;
    }
    if (!_validateDetails()) {
      if (_step == 0) return;
      setState(() => _step = 1);
      return;
    }
    if (_listerType == 'agent' && _agentCredits < 1) {
      setState(() {
        _step = 2;
        _publishError = 'Agent listings are \$8 for four weeks. Buy an agent listing credit before publishing.';
      });
      return;
    }
    setState(() {
      _publishing = true;
      _publishError = null;
    });
    final api = context.read<AppState>().api;
    try {
      final listing = await api.createListing({
        'title': _title.text.trim(),
        'propertyType': _propertyType,
        'beds': _beds,
        'baths': _baths,
        'parking': _parking,
        'petFriendly': _petFriendly,
        'condition': _condition,
        'rentPerWeek': int.tryParse(_rent.text.trim()) ?? 0,
        'bond': int.tryParse(_bond.text.trim()) ?? 0,
        'suburb': _suburb.text.trim(),
        'address': _address.text.trim(),
        'availableDate': _availableDate!.toIso8601String().substring(0, 10),
        'description': _description.text.trim(),
        'photos': _photos.take(maxPhotos).toList(),
        'musicTrackId': _musicTrackId,
        'postToFacebook': _postToFacebook,
        'postToInstagram': _postToInstagram,
        'listerType': _listerType,
      });
      var selectedChannels = 0;
      var postedChannels = 0;
      final postedNames = <String>[];
      if (_postToFacebook) {
        selectedChannels++;
        try {
          final social = await api.socialPost(listing.id, 'facebook_page');
          if (social.posted) {
            postedChannels++;
            postedNames.add('Facebook');
          }
        } catch (_) {
          // Listing is live; social fallback is handled by the share sheet.
        }
      }
      if (_postToInstagram) {
        selectedChannels++;
        try {
          final social = await api.socialPost(listing.id, 'instagram');
          if (social.posted) {
            postedChannels++;
            postedNames.add('Instagram');
          }
        } catch (_) {
          // Fall through to the share sheet.
        }
      }
      if (!mounted) return;
      if (postedNames.isNotEmpty) {
        showToast(context, 'Published and posted to ${postedNames.join(" and ")}.');
      }
      Navigator.of(context).pushReplacement(
        appRoute(ListingDetailScreen(
          listingId: listing.id,
          preview: listing,
          autoShare: selectedChannels > 0 && postedChannels < selectedChannels,
        )),
      );
    } on ApiException catch (e) {
      setState(() {
        _publishError = e.isPhotoLimit
            ? 'Maximum 6 photos per listing. Remove one before publishing.'
            : e.errors.isNotEmpty
                ? e.errors.first
                : e.message;
      });
    } finally {
      if (mounted) setState(() => _publishing = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: Brand.mist,
      body: SafeArea(
        bottom: false,
        child: Column(
          children: [
            _Header(step: _step, onClose: () => Navigator.of(context).maybePop()),
            _ListerTypeBar(
              listerType: _listerType,
              userRole: context.watch<AppState>().user?.role ?? 'landlord',
              agentCredits: _agentCredits,
              busy: _creditBusy,
              error: _creditError,
              onType: (v) => setState(() => _listerType = v),
              onBuy: _buyAgentListing,
              onRefresh: _loadCredits,
            ),
            Expanded(
              child: switch (_step) {
                1 => _DetailsStep(
                    formKey: _form,
                    title: _title,
                    rent: _rent,
                    bond: _bond,
                    address: _address,
                    description: _description,
                    suburb: _suburb,
                    propertyType: _propertyType,
                    beds: _beds,
                    baths: _baths,
                    parking: _parking,
                    condition: _condition,
                    petFriendly: _petFriendly,
                    availableDate: _availableDate,
                    suburbResults: _suburbResults,
                    searchingSuburb: _searchingSuburb,
                    onSuburbChanged: _searchSuburbs,
                    onSuburbPicked: (s) => setState(() {
                      _suburb.text = s.name;
                      _suburbResults = [];
                    }),
                    onType: (v) => setState(() => _propertyType = v),
                    onBeds: (v) => setState(() => _beds = v),
                    onBaths: (v) => setState(() => _baths = v),
                    onParking: (v) => setState(() => _parking = v),
                    onCondition: (v) => setState(() => _condition = v),
                    onPetFriendly: (v) => setState(() => _petFriendly = v),
                    onDate: _pickDate,
                  ),
                2 => _ReviewStep(
                    photos: _photos,
                    title: _title.text,
                    rent: _rent.text,
                    bond: _bond.text,
                    propertyType: _propertyType,
                    beds: _beds,
                    baths: _baths,
                    parking: _parking,
                    suburb: _suburb.text,
                    address: _address.text,
                    availableDate: _availableDate,
                    petFriendly: _petFriendly,
                    tracks: _tracks,
                    loadingMusic: _loadingMusic,
                    musicTrackId: _musicTrackId,
                    onMusic: (id) => setState(() => _musicTrackId = id),
                    postToFacebook: _postToFacebook,
                    postToInstagram: _postToInstagram,
                    onPostToFacebook: (v) => setState(() => _postToFacebook = v),
                    onPostToInstagram: (v) => setState(() => _postToInstagram = v),
                    error: _publishError,
                  ),
                _ => _PhotosStep(
                    photos: _photos,
                    uploading: _uploading,
                    error: _photoError,
                    onAdd: _pickPhotos,
                    onRemove: (i) => setState(() => _photos.removeAt(i)),
                    onMenu: _photoMenu,
                  ),
              },
            ),
          ],
        ),
      ),
      bottomNavigationBar: _BottomBar(
        step: _step,
        publishing: _publishing,
        onBack: () {
          if (_step == 0) {
            Navigator.of(context).maybePop();
          } else {
            setState(() => _step -= 1);
          }
        },
        onNext: _publishing ? null : _next,
      ),
    );
  }
}

class _ListerTypeBar extends StatelessWidget {
  const _ListerTypeBar({
    required this.listerType,
    required this.userRole,
    required this.agentCredits,
    required this.busy,
    required this.error,
    required this.onType,
    required this.onBuy,
    required this.onRefresh,
  });

  final String listerType;
  final String userRole;
  final int agentCredits;
  final bool busy;
  final String? error;
  final ValueChanged<String> onType;
  final VoidCallback onBuy;
  final VoidCallback onRefresh;

  @override
  Widget build(BuildContext context) {
    final isAgent = listerType == 'agent';
    return Container(
      padding: const EdgeInsets.fromLTRB(20, 10, 20, 10),
      decoration: const BoxDecoration(
        color: Brand.paper,
        border: Border(bottom: BorderSide(color: Brand.line)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Text('Listing as', style: inter(11, weight: FontWeight.w800, color: Brand.muted).copyWith(letterSpacing: .8)),
              const Spacer(),
              Text(
                isAgent ? 'Agent · \$8 / 4 weeks' : 'Landlord · free · 7 days',
                style: inter(11, weight: FontWeight.w700, color: isAgent ? Brand.pinkDeep : Brand.inkSoft),
              ),
            ],
          ),
          const SizedBox(height: 7),
          Row(
            children: [
              Expanded(
                child: _PlanChoice(
                  label: "I'm the landlord",
                  selected: !isAgent,
                  enabled: userRole != 'agent',
                  onTap: () => onType('landlord'),
                ),
              ),
              const SizedBox(width: 8),
              Expanded(
                child: _PlanChoice(
                  label: "I'm an agent",
                  selected: isAgent,
                  selectedPink: true,
                  onTap: () => onType('agent'),
                ),
              ),
            ],
          ),
          if (isAgent) ...[
            const SizedBox(height: 8),
            Row(
              children: [
                Expanded(
                  child: Text(
                    agentCredits > 0
                        ? '$agentCredits paid 4-week listing ready'
                        : 'Agent listings are paid. Buy one credit, then publish.',
                    style: inter(11.5, color: Brand.inkSoft, height: 1.35),
                  ),
                ),
                const SizedBox(width: 8),
                if (agentCredits > 0)
                  TextButton(
                    onPressed: onRefresh,
                    child: Text('Refresh', style: inter(11.5, weight: FontWeight.w700, color: Brand.ink)),
                  )
                else ...[
                  TextButton(
                    onPressed: onRefresh,
                    child: Text('Refresh', style: inter(11, weight: FontWeight.w700, color: Brand.muted)),
                  ),
                  AppButton(
                    label: 'Buy \$8',
                    variant: AppButtonVariant.accent,
                    height: 34,
                    expand: false,
                    loading: busy,
                    onPressed: busy ? null : onBuy,
                  ),
                ],
              ],
            ),
            if (error != null)
              Padding(
                padding: const EdgeInsets.only(top: 6),
                child: Text(error!, style: inter(11, color: Brand.red, height: 1.35)),
              ),
          ],
        ],
      ),
    );
  }
}

class _PlanChoice extends StatelessWidget {
  const _PlanChoice({required this.label, required this.selected, required this.onTap, this.enabled = true, this.selectedPink = false});
  final String label;
  final bool selected;
  final bool enabled;
  final bool selectedPink;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return GestureDetector(
      onTap: enabled ? onTap : null,
      child: AnimatedContainer(
        duration: const Duration(milliseconds: 160),
        height: 36,
        alignment: Alignment.center,
        decoration: BoxDecoration(
          color: selected ? (selectedPink ? Brand.pink : Brand.ink) : Brand.mist,
          borderRadius: BorderRadius.circular(999),
          border: Border.all(color: selected ? Colors.transparent : Brand.line),
        ),
        child: Text(
          label,
          style: inter(11.5, weight: FontWeight.w700, color: selected ? Brand.paper : (enabled ? Brand.inkSoft : Brand.muted)),
        ),
      ),
    );
  }
}

class _Header extends StatelessWidget {
  const _Header({required this.step, required this.onClose});
  final int step;
  final VoidCallback onClose;

  @override
  Widget build(BuildContext context) {
    const labels = ['Photos', 'Details', 'Review & publish'];
    return Container(
      color: Brand.paper,
      padding: const EdgeInsets.fromLTRB(8, 4, 16, 12),
      child: Column(
        children: [
          Row(
            children: [
              IconButton(onPressed: onClose, icon: const Icon(Icons.close_rounded), tooltip: 'Close'),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    const Eyebrow('New listing'),
                    const SizedBox(height: 2),
                    Text(labels[step], style: T.h3.copyWith(fontSize: 19)),
                  ],
                ),
              ),
              Text('Step ${step + 1} of 3', style: inter(11.5, color: Brand.muted)),
            ],
          ),
          const SizedBox(height: 10),
          Padding(
            padding: const EdgeInsets.only(left: 12),
            child: Row(
              children: [
                for (var i = 0; i < 3; i++) ...[
                  Expanded(
                    child: AnimatedContainer(
                      duration: const Duration(milliseconds: 200),
                      height: 4,
                      decoration: BoxDecoration(
                        color: i <= step ? Brand.pink : Brand.mist2,
                        borderRadius: BorderRadius.circular(999),
                      ),
                    ),
                  ),
                  if (i < 2) const SizedBox(width: 6),
                ],
              ],
            ),
          ),
        ],
      ),
    );
  }
}

class _PhotosStep extends StatelessWidget {
  const _PhotosStep({
    required this.photos,
    required this.uploading,
    required this.error,
    required this.onAdd,
    required this.onRemove,
    required this.onMenu,
  });

  final List<String> photos;
  final bool uploading;
  final String? error;
  final VoidCallback onAdd;
  final ValueChanged<int> onRemove;
  final ValueChanged<int> onMenu;

  @override
  Widget build(BuildContext context) {
    return ListView(
      padding: const EdgeInsets.fromLTRB(20, 18, 20, 24),
      children: [
        Text('Show it at its best', style: T.h2),
        const SizedBox(height: 6),
        Text(
          'Six photos max. Natural light, a tidy kitchen and one shot of the street beat any filter.',
          style: inter(13.5, color: Brand.muted, height: 1.5),
        ),
        const SizedBox(height: 18),
        Row(
          children: [
            Text('${photos.length} of 6', style: inter(12.5, weight: FontWeight.w700)),
            const SizedBox(width: 6),
            Text('photos', style: inter(12.5, color: Brand.muted)),
            const Spacer(),
            if (photos.length == 6) const BadgePill('Limit reached', tone: BadgeTone.amber),
          ],
        ),
        const SizedBox(height: 10),
        GridView.builder(
          shrinkWrap: true,
          physics: const NeverScrollableScrollPhysics(),
          gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(crossAxisCount: 3, crossAxisSpacing: 8, mainAxisSpacing: 8),
          itemCount: photos.length + (photos.length < 6 ? 1 : 0),
          itemBuilder: (context, i) {
            if (i == photos.length) {
              return InkWell(
                onTap: uploading ? null : onAdd,
                borderRadius: BorderRadius.circular(12),
                child: Container(
                  decoration: BoxDecoration(color: Brand.paper, borderRadius: BorderRadius.circular(12), border: Border.all(color: Brand.line)),
                  child: Column(
                    mainAxisAlignment: MainAxisAlignment.center,
                    children: [
                      if (uploading)
                        const SizedBox(width: 20, height: 20, child: CircularProgressIndicator(strokeWidth: 2))
                      else ...[
                        const Icon(Icons.add_photo_alternate_outlined, size: 24, color: Brand.inkSoft),
                        const SizedBox(height: 5),
                        Text('${photos.length} of 6', style: inter(10.5, weight: FontWeight.w600, color: Brand.muted)),
                      ],
                    ],
                  ),
                ),
              );
            }
            return GestureDetector(
              onLongPress: () => onMenu(i),
              child: Stack(
                fit: StackFit.expand,
                children: [
                  AppImage(url: photos[i], radius: BorderRadius.circular(12)),
                  if (i == 0)
                    Positioned(
                      left: 5,
                      bottom: 5,
                      child: Container(
                        padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 3),
                        decoration: BoxDecoration(color: Brand.ink.withValues(alpha: 0.78), borderRadius: BorderRadius.circular(5)),
                        child: Text('Cover', style: inter(8.5, weight: FontWeight.w700, color: Brand.paper)),
                      ),
                    ),
                  Positioned(
                    right: 3,
                    top: 3,
                    child: GestureDetector(
                      onTap: () => onRemove(i),
                      child: Container(
                        width: 22,
                        height: 22,
                        decoration: BoxDecoration(color: Brand.ink.withValues(alpha: 0.8), shape: BoxShape.circle),
                        child: const Icon(Icons.close_rounded, size: 14, color: Brand.paper),
                      ),
                    ),
                  ),
                ],
              ),
            );
          },
        ),
        if (error != null) ...[
          const SizedBox(height: 12),
          Container(
            padding: const EdgeInsets.all(12),
            decoration: BoxDecoration(color: Brand.redSoft, borderRadius: BorderRadius.circular(10)),
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const Icon(Icons.error_outline_rounded, size: 16, color: Brand.red),
                const SizedBox(width: 8),
                Expanded(child: Text(error!, style: inter(12, color: Brand.red, height: 1.4))),
              ],
            ),
          ),
        ],
        const SizedBox(height: 18),
        Container(
          padding: const EdgeInsets.all(14),
          decoration: BoxDecoration(color: Brand.paper, borderRadius: BorderRadius.circular(14), border: Border.all(color: Brand.line)),
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const Icon(Icons.lightbulb_outline_rounded, size: 18, color: Brand.inkSoft),
              const SizedBox(width: 10),
              Expanded(
                child: Text(
                  'Long-press a photo to make it the cover or reorder. Video isn’t supported in v1. Stills only.',
                  style: inter(12, color: Brand.inkSoft, height: 1.5),
                ),
              ),
            ],
          ),
        ),
      ],
    );
  }
}

class _DetailsStep extends StatelessWidget {
  const _DetailsStep({
    required this.formKey,
    required this.title,
    required this.rent,
    required this.bond,
    required this.address,
    required this.description,
    required this.suburb,
    required this.propertyType,
    required this.beds,
    required this.baths,
    required this.parking,
    required this.condition,
    required this.petFriendly,
    required this.availableDate,
    required this.suburbResults,
    required this.searchingSuburb,
    required this.onSuburbChanged,
    required this.onSuburbPicked,
    required this.onType,
    required this.onBeds,
    required this.onBaths,
    required this.onParking,
    required this.onCondition,
    required this.onPetFriendly,
    required this.onDate,
  });

  final GlobalKey<FormState> formKey;
  final TextEditingController title;
  final TextEditingController rent;
  final TextEditingController bond;
  final TextEditingController address;
  final TextEditingController description;
  final TextEditingController suburb;
  final String propertyType;
  final int beds;
  final int baths;
  final String parking;
  final String condition;
  final bool petFriendly;
  final DateTime? availableDate;
  final List<Suburb> suburbResults;
  final bool searchingSuburb;
  final ValueChanged<String> onSuburbChanged;
  final ValueChanged<Suburb> onSuburbPicked;
  final ValueChanged<String> onType;
  final ValueChanged<int> onBeds;
  final ValueChanged<int> onBaths;
  final ValueChanged<String> onParking;
  final ValueChanged<String> onCondition;
  final ValueChanged<bool> onPetFriendly;
  final VoidCallback onDate;

  @override
  Widget build(BuildContext context) {
    return Form(
      key: formKey,
      child: ListView(
        padding: EdgeInsets.fromLTRB(20, 18, 20, 24 + MediaQuery.viewInsetsOf(context).bottom),
        children: [
          Text('The details', style: T.h2),
          const SizedBox(height: 6),
          Text('Renters read the price and the title first. Keep both honest and simple.', style: inter(13.5, color: Brand.muted, height: 1.5)),
          const SizedBox(height: 20),
          const _FieldLabel('Listing title'),
          TextFormField(
            controller: title,
            textCapitalization: TextCapitalization.sentences,
            maxLength: 120,
            decoration: const InputDecoration(hintText: 'Light-filled two-bedroom near the station', counterText: ''),
            validator: (v) => (v == null || v.trim().isEmpty) ? 'A title is required' : null,
          ),
          const SizedBox(height: 16),
          const _FieldLabel('Property type'),
          Wrap(
            spacing: 8,
            children: [
              for (final t in const [('unit', 'Unit'), ('house', 'House'), ('granny-flat', 'Granny flat'), ('studio', 'Studio'), ('room', 'Room'), ('sharehouse', 'Sharehouse')])
                AppChip(label: t.$2, selected: propertyType == t.$1, onTap: () => onType(t.$1)),
            ],
          ),
          const SizedBox(height: 16),
          Row(
            children: [
              Expanded(
                child: _NumberField(
                  label: 'Rent per week',
                  prefix: '\$',
                  controller: rent,
                  validator: (v) {
                    final n = int.tryParse(v?.trim() ?? '');
                    if (n == null) return 'Enter rent';
                    if (n < 50 || n > 20000) return '\$50–\$20,000';
                    return null;
                  },
                ),
              ),
              const SizedBox(width: 10),
              Expanded(
                child: _NumberField(
                  label: 'Bond',
                  prefix: '\$',
                  controller: bond,
                  validator: (v) => int.tryParse(v?.trim() ?? '') == null ? 'Enter bond' : null,
                ),
              ),
            ],
          ),
          const SizedBox(height: 16),
          Row(
            children: [
              Expanded(child: _Stepper(label: 'Bedrooms', value: beds, min: 0, max: 6, onChange: onBeds)),
              const SizedBox(width: 10),
              Expanded(child: _Stepper(label: 'Bathrooms', value: baths, min: 1, max: 5, onChange: onBaths)),
            ],
          ),
          const SizedBox(height: 16),
          const _FieldLabel('Parking'),
          Wrap(
            spacing: 8,
            runSpacing: 8,
            children: [
              for (final p in const [('garage', 'Garage'), ('carspot', 'Carspot'), ('on-street', 'On-street'), ('none', 'None')])
                AppChip(label: p.$2, selected: parking == p.$1, onTap: () => onParking(p.$1)),
            ],
          ),
          const SizedBox(height: 16),
          const _FieldLabel('Condition'),
          Wrap(
            spacing: 8,
            runSpacing: 8,
            children: [
              for (final c in const [('new', 'New'), ('like-new', 'Like new'), ('renovated', 'Renovated'), ('original', 'Original')])
                AppChip(label: c.$2, selected: condition == c.$1, onTap: () => onCondition(c.$1)),
            ],
          ),
          const SizedBox(height: 16),
          const _FieldLabel('Suburb'),
          TextFormField(
            controller: suburb,
            onChanged: onSuburbChanged,
            decoration: InputDecoration(
              hintText: 'Start typing a Sydney suburb',
              prefixIcon: const Icon(Icons.place_outlined, size: 19),
              suffixIcon: searchingSuburb
                  ? const Padding(padding: EdgeInsets.all(14), child: SizedBox(width: 16, height: 16, child: CircularProgressIndicator(strokeWidth: 2)))
                  : null,
            ),
            validator: (v) => (v == null || v.trim().isEmpty) ? 'Choose a suburb' : null,
          ),
          if (suburbResults.isNotEmpty)
            Container(
              margin: const EdgeInsets.only(top: 6),
              decoration: BoxDecoration(color: Brand.paper, borderRadius: BorderRadius.circular(Brand.rInput), border: Border.all(color: Brand.line)),
              child: Column(
                children: [
                  for (final s in suburbResults.take(4))
                    InkWell(
                      onTap: () => onSuburbPicked(s),
                      child: Padding(
                        padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 11),
                        child: Row(
                          children: [
                            const Icon(Icons.place_outlined, size: 15, color: Brand.muted),
                            const SizedBox(width: 8),
                            Text(s.label, style: inter(13.5)),
                          ],
                        ),
                      ),
                    ),
                ],
              ),
            ),
          const SizedBox(height: 16),
          const _FieldLabel('Street address'),
          TextFormField(
            controller: address,
            textCapitalization: TextCapitalization.words,
            decoration: const InputDecoration(hintText: '3/21 Anderson Street'),
            validator: (v) => (v == null || v.trim().isEmpty) ? 'An address is required' : null,
          ),
          const SizedBox(height: 16),
          const _FieldLabel('Available from'),
          InkWell(
            onTap: onDate,
            borderRadius: BorderRadius.circular(Brand.rInput),
            child: Container(
              height: 54,
              padding: const EdgeInsets.symmetric(horizontal: 16),
              decoration: BoxDecoration(color: Brand.paper, borderRadius: BorderRadius.circular(Brand.rInput), border: Border.all(color: Brand.line)),
              child: Row(
                children: [
                  const Icon(Icons.event_outlined, size: 19, color: Brand.muted),
                  const SizedBox(width: 10),
                  Text(availableDate == null ? 'Choose a date' : formatDateLabel(availableDate!.toIso8601String().substring(0, 10)), style: inter(14.5)),
                  const Spacer(),
                  const Icon(Icons.keyboard_arrow_down_rounded, size: 18, color: Brand.muted),
                ],
              ),
            ),
          ),
          const SizedBox(height: 16),
          const _FieldLabel('Description'),
          TextFormField(
            controller: description,
            maxLines: 5,
            textCapitalization: TextCapitalization.sentences,
            decoration: const InputDecoration(
              hintText: 'What makes this place good to live in? Transport, light, storage, the neighbours…',
              alignLabelWithHint: true,
            ),
            validator: (v) {
              final value = v?.trim() ?? '';
              if (value.length < 10) return 'At least 10 characters, please';
              if (value.length > 5000) return '5000 characters max';
              return null;
            },
          ),
          const SizedBox(height: 10),
          SwitchListTile(
            contentPadding: EdgeInsets.zero,
            title: Text('Pet friendly', style: inter(14.5, weight: FontWeight.w600)),
            subtitle: Text('Show the pets-ok badge', style: inter(11.5, color: Brand.muted)),
            value: petFriendly,
            onChanged: onPetFriendly,
          ),
        ],
      ),
    );
  }
}

class _ReviewStep extends StatelessWidget {
  const _ReviewStep({
    required this.photos,
    required this.title,
    required this.rent,
    required this.bond,
    required this.propertyType,
    required this.beds,
    required this.baths,
    required this.parking,
    required this.suburb,
    required this.address,
    required this.availableDate,
    required this.petFriendly,
    required this.tracks,
    required this.loadingMusic,
    required this.musicTrackId,
    required this.onMusic,
    required this.postToFacebook,
    required this.postToInstagram,
    required this.onPostToFacebook,
    required this.onPostToInstagram,
    required this.error,
  });

  final List<String> photos;
  final String title;
  final String rent;
  final String bond;
  final String propertyType;
  final int beds;
  final int baths;
  final String parking;
  final String suburb;
  final String address;
  final DateTime? availableDate;
  final bool petFriendly;
  final List<MusicTrack> tracks;
  final bool loadingMusic;
  final String? musicTrackId;
  final ValueChanged<String?> onMusic;
  final bool postToFacebook;
  final bool postToInstagram;
  final ValueChanged<bool> onPostToFacebook;
  final ValueChanged<bool> onPostToInstagram;
  final String? error;

  @override
  Widget build(BuildContext context) {
    final rentValue = int.tryParse(rent.trim()) ?? 0;
    return ListView(
      padding: const EdgeInsets.fromLTRB(20, 18, 20, 26),
      children: [
        Text('Review & publish', style: T.h2),
        const SizedBox(height: 6),
        Text('This is what renters will see. You can edit it any time after publishing.', style: inter(13.5, color: Brand.muted, height: 1.5)),
        const SizedBox(height: 18),
        Container(
          padding: const EdgeInsets.all(12),
          decoration: BoxDecoration(color: Brand.paper, borderRadius: BorderRadius.circular(Brand.rCard), border: Border.all(color: Brand.line)),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              AspectRatio(aspectRatio: 4 / 3, child: AppImage(url: photos.isEmpty ? null : photos.first, radius: BorderRadius.circular(12))),
              const SizedBox(height: 12),
              Text('\$$rentValue/wk', style: T.price),
              const SizedBox(height: 3),
              Text(title.isEmpty ? 'Your listing title' : title, style: T.cardTitle, maxLines: 2, overflow: TextOverflow.ellipsis),
              const SizedBox(height: 4),
              Text('${suburb.isEmpty ? 'Suburb' : suburb} · ${beds == 0 ? 'Studio' : '$beds bed'} · $baths bath', style: inter(12.5, color: Brand.muted)),
            ],
          ),
        ),
        const SizedBox(height: 18),
        _SummaryRow(label: 'Type', value: switch (propertyType) { 'house' => 'House', 'granny-flat' => 'Granny flat', 'studio' => 'Studio', 'room' => 'Room', 'sharehouse' => 'Sharehouse', _ => 'Unit or apartment' }),
        _SummaryRow(label: 'Address', value: address),
        _SummaryRow(label: 'Bond', value: '\$${bond.trim()}/wk'),
        _SummaryRow(label: 'Parking', value: parking == 'none' ? 'None' : parking == 'garage' ? 'Garage' : 'Carspot'),
        _SummaryRow(
          label: 'Available',
          value: availableDate == null ? 'Choose a date' : formatDateLabel(availableDate!.toIso8601String().substring(0, 10)),
        ),
        _SummaryRow(label: 'Pets', value: petFriendly ? 'Welcome' : 'Not specified'),
        const SizedBox(height: 20),
        Text('Soundtrack', style: T.h3),
        const SizedBox(height: 4),
        Text('Optional. Muted by default. Renters tap play.', style: inter(12, color: Brand.muted)),
        const SizedBox(height: 10),
        if (loadingMusic)
          const SkeletonBox(height: 52, radius: 12)
        else if (tracks.isEmpty)
          Container(
            padding: const EdgeInsets.all(12),
            decoration: BoxDecoration(color: Brand.paper, borderRadius: BorderRadius.circular(12), border: Border.all(color: Brand.line)),
            child: Text('No soundtracks available right now.', style: inter(12.5, color: Brand.muted)),
          )
        else
          Container(
            decoration: BoxDecoration(color: Brand.paper, borderRadius: BorderRadius.circular(Brand.rCard), border: Border.all(color: Brand.line)),
            child: Column(
              children: [
                _MusicRow(title: 'No soundtrack', subtitle: 'Just the photos', selected: musicTrackId == null, onTap: () => onMusic(null)),
                for (final track in tracks) ...[
                  const Hairline(indent: 14, endIndent: 14),
                  _MusicRow(
                    title: track.title,
                    subtitle: '${track.mood.isEmpty ? 'Original' : track.mood} · ${track.durationLabel} · ${track.credit}',
                    selected: musicTrackId == track.id,
                    onTap: () => onMusic(track.id),
                  ),
                ],
              ],
            ),
          ),
        const SizedBox(height: 22),
        Text('Also post to', style: T.h3),
        const SizedBox(height: 8),
        Container(
          decoration: BoxDecoration(color: Brand.paper, borderRadius: BorderRadius.circular(Brand.rCard), border: Border.all(color: Brand.line)),
          child: Column(
            children: [
              SwitchListTile(
                secondary: const FbGlyph(size: 22),
                title: Text('Facebook group', style: inter(14, weight: FontWeight.w600)),
                subtitle: Text('Share the caption to the group feed', style: inter(11.5, color: Brand.muted)),
                value: postToFacebook,
                onChanged: onPostToFacebook,
              ),
              const Hairline(indent: 16, endIndent: 16),
              SwitchListTile(
                secondary: const Icon(Icons.camera_alt_outlined, size: 22, color: Brand.ink),
                title: Text('Instagram', style: inter(14, weight: FontWeight.w600)),
                subtitle: Text('Copy the caption for a post or story', style: inter(11.5, color: Brand.muted)),
                value: postToInstagram,
                onChanged: onPostToInstagram,
              ),
            ],
          ),
        ),
        const SizedBox(height: 14),
        Container(
          padding: const EdgeInsets.all(12),
          decoration: BoxDecoration(color: Brand.mist2, borderRadius: BorderRadius.circular(10)),
          child: Text(
            'By publishing you confirm the photos are yours, the rent is accurate, and the home is available. Fair Trading rules apply.',
            style: inter(11, color: Brand.inkSoft, height: 1.5),
          ),
        ),
        if (error != null) ...[
          const SizedBox(height: 14),
          Container(
            padding: const EdgeInsets.all(12),
            decoration: BoxDecoration(color: Brand.redSoft, borderRadius: BorderRadius.circular(10)),
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const Icon(Icons.error_outline_rounded, size: 16, color: Brand.red),
                const SizedBox(width: 8),
                Expanded(child: Text(error!, style: inter(12, color: Brand.red, height: 1.4))),
              ],
            ),
          ),
        ],
      ],
    );
  }
}

class _BottomBar extends StatelessWidget {
  const _BottomBar({required this.step, required this.publishing, required this.onBack, required this.onNext});
  final int step;
  final bool publishing;
  final VoidCallback onBack;
  final VoidCallback? onNext;

  @override
  Widget build(BuildContext context) {
    return Container(
      decoration: const BoxDecoration(color: Brand.paper, border: Border(top: BorderSide(color: Brand.line))),
      padding: const EdgeInsets.fromLTRB(16, 10, 16, 10),
      child: SafeArea(
        top: false,
        child: Row(
          children: [
            AppButton(label: step == 0 ? 'Cancel' : 'Back', variant: AppButtonVariant.secondary, expand: false, height: 50, onPressed: onBack),
            const SizedBox(width: 10),
            Expanded(
              child: AppButton(
                label: step == 2 ? 'Publish listing' : 'Continue',
                icon: step == 2 ? Icons.check_rounded : Icons.arrow_forward_rounded,
                variant: AppButtonVariant.accent,
                height: 50,
                loading: publishing,
                onPressed: onNext,
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _NumberField extends StatelessWidget {
  const _NumberField({required this.label, required this.controller, this.prefix, this.validator});
  final String label;
  final TextEditingController controller;
  final String? prefix;
  final String? Function(String?)? validator;

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        _FieldLabel(label),
        TextFormField(
          controller: controller,
          keyboardType: TextInputType.number,
          decoration: InputDecoration(hintText: label, prefixText: prefix),
          validator: validator,
        ),
      ],
    );
  }
}

class _Stepper extends StatelessWidget {
  const _Stepper({required this.label, required this.value, required this.min, required this.max, required this.onChange});
  final String label;
  final int value;
  final int min;
  final int max;
  final ValueChanged<int> onChange;

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        _FieldLabel(label),
        Container(
          height: 54,
          padding: const EdgeInsets.symmetric(horizontal: 6),
          decoration: BoxDecoration(color: Brand.paper, borderRadius: BorderRadius.circular(Brand.rInput), border: Border.all(color: Brand.line)),
          child: Row(
            children: [
              IconButton(
                onPressed: value > min ? () => onChange(value - 1) : null,
                icon: const Icon(Icons.remove_rounded, size: 18),
                tooltip: 'Decrease $label',
              ),
              Expanded(child: Center(child: Text('$value', style: inter(15, weight: FontWeight.w700)))),
              IconButton(
                onPressed: value < max ? () => onChange(value + 1) : null,
                icon: const Icon(Icons.add_rounded, size: 18),
                tooltip: 'Increase $label',
              ),
            ],
          ),
        ),
      ],
    );
  }
}

class _MusicRow extends StatelessWidget {
  const _MusicRow({required this.title, required this.subtitle, required this.selected, required this.onTap});
  final String title;
  final String subtitle;
  final bool selected;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return InkWell(
      onTap: onTap,
      child: Padding(
        padding: const EdgeInsets.fromLTRB(14, 10, 14, 10),
        child: Row(
          children: [
            Icon(selected ? Icons.radio_button_checked_rounded : Icons.radio_button_off_rounded, size: 18, color: selected ? Brand.pink : Brand.muted),
            const SizedBox(width: 10),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(title, style: inter(13.5, weight: FontWeight.w600)),
                  Text(subtitle, style: inter(10.5, color: Brand.muted), maxLines: 1, overflow: TextOverflow.ellipsis),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _SummaryRow extends StatelessWidget {
  const _SummaryRow({required this.label, required this.value});
  final String label;
  final String value;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 6),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          SizedBox(width: 88, child: Text(label, style: inter(12.5, color: Brand.muted))),
          Expanded(child: Text(value, style: inter(12.5, weight: FontWeight.w500))),
        ],
      ),
    );
  }
}

class _FieldLabel extends StatelessWidget {
  const _FieldLabel(this.text);
  final String text;

  @override
  Widget build(BuildContext context) =>
      Padding(padding: const EdgeInsets.only(bottom: 6), child: Text(text, style: inter(12.5, weight: FontWeight.w600, color: Brand.inkSoft)));
}
