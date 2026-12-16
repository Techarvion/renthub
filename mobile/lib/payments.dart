import 'package:flutter/foundation.dart';
import 'package:flutter_stripe/flutter_stripe.dart';

import 'api.dart';

/// In-app payments (agent listing credit, featured badge, boost, agent badge)
/// settled with Stripe's native PaymentSheet. The server creates the
/// PaymentIntent and is the only place the benefit is granted; the app just
/// presents the sheet and asks the server to confirm the intent id.
class MobilePayments {
  static bool _ready = false;

  /// True when the backend reports Stripe + a publishable key for in-app use.
  static bool available(Map<String, dynamic> caps) =>
      caps['mobilePayments'] == true && '${caps['stripePublishableKey'] ?? ''}'.isNotEmpty;

  static Future<void> _init(String publishableKey) async {
    if (_ready) return;
    Stripe.publishableKey = publishableKey;
    await Stripe.instance.applySettings();
    _ready = true;
  }

  /// Runs the full purchase: create intent → PaymentSheet → server confirm.
  /// Throws an [ApiException] with a friendly message on failure/cancel.
  static Future<Map<String, dynamic>> purchase(
    ApiClient api, {
    required String kind,
    String? listingId,
  }) async {
    final intent = await api.mobilePaymentIntent(kind: kind, listingId: listingId);
    final secret = '${intent['clientSecret'] ?? ''}';
    final intentId = '${intent['paymentIntentId'] ?? ''}';
    final publishableKey = '${intent['publishableKey'] ?? ''}';
    if (secret.isEmpty || intentId.isEmpty || publishableKey.isEmpty) {
      throw ApiException(0, 'Payments are not available right now. Please try again.');
    }
    try {
      await _init(publishableKey);
      await Stripe.instance.initPaymentSheet(
        paymentSheetParameters: SetupPaymentSheetParameters(
          paymentIntentClientSecret: secret,
          merchantDisplayName: 'Rent Hub',
        ),
      );
      await Stripe.instance.presentPaymentSheet();
    } catch (e) {
      final raw = '$e';
      final msg = raw.toLowerCase();
      if (msg.contains('cancel')) throw ApiException(0, 'Payment cancelled.');
      debugPrint('[payments] $raw');
      throw ApiException(0, 'Payment was not completed. Nothing was charged.');
    }
    return api.confirmMobilePayment(intentId);
  }

  /// True when an error message just means the buyer closed the sheet.
  static bool isCancellation(ApiException e) {
    final m = e.message.toLowerCase();
    return m.contains('cancel');
  }
}
