import 'package:google_sign_in/google_sign_in.dart';

/// Thin wrapper around google_sign_in v7. Native Google Sign-In returns an ID
/// token for the web (server) OAuth client; the backend verifies it and issues
/// a normal Rent Hub session.
class GoogleAuth {
  static bool _initialized = false;

  static Future<String?> signIn({required String serverClientId}) async {
    final google = GoogleSignIn.instance;
    if (!_initialized) {
      await google.initialize(serverClientId: serverClientId);
      _initialized = true;
    }
    final account = await google.authenticate();
    return account.authentication.idToken;
  }
}
