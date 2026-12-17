import 'package:flutter/material.dart';
import 'package:google_sign_in/google_sign_in.dart';
import 'package:provider/provider.dart';
import 'package:url_launcher/url_launcher.dart';

import '../api.dart';
import '../config.dart';
import '../google_auth.dart';
import '../state.dart';
import '../theme.dart';
import '../widgets/brand.dart';
import '../widgets/common.dart';
import 'shell.dart';

enum AuthMode { login, register }

class AuthScreen extends StatefulWidget {
  const AuthScreen({super.key, this.mode = AuthMode.login, this.role, this.next});
  final AuthMode mode;
  final String? role;

  /// Where to land after a successful sign-in. Defaults to the home shell.
  /// Used by "Post what I need" and "Message this tenant" to return the member
  /// to the tenant-requests flow once they are authenticated.
  final Widget? next;

  @override
  State<AuthScreen> createState() => _AuthScreenState();
}

class _AuthScreenState extends State<AuthScreen> {
  late AuthMode _mode = widget.mode;
  late String _role = widget.role ?? 'tenant';

  final _formKey = GlobalKey<FormState>();
  final _firstName = TextEditingController();
  final _lastName = TextEditingController();
  final _email = TextEditingController();
  final _password = TextEditingController();
  final _phone = TextEditingController();
  final _company = TextEditingController();
  bool _obscure = true;
  bool _busy = false;
  bool _googleBusy = false;
  String? _error;

  @override
  void dispose() {
    _firstName.dispose();
    _lastName.dispose();
    _email.dispose();
    _password.dispose();
    _phone.dispose();
    _company.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    if (!_formKey.currentState!.validate()) return;
    setState(() {
      _busy = true;
      _error = null;
    });
    final state = context.read<AppState>();
    try {
      if (_mode == AuthMode.login) {
        await state.login(_email.text.trim(), _password.text);
      } else {
        await state.register({
          'role': _role,
          'firstName': _firstName.text.trim(),
          'lastName': _lastName.text.trim(),
          'email': _email.text.trim(),
          'password': _password.text,
          'phone': _phone.text.trim(),
          if (_role == 'agent' && _company.text.trim().isNotEmpty) 'company': _company.text.trim(),
        });
      }
      if (!mounted) return;
      Navigator.of(context).pushAndRemoveUntil(appRoute(widget.next ?? const RootShell()), (_) => false);
    } on ApiException catch (e) {
      setState(() => _error = e.message);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _continueWithGoogle() async {
    setState(() {
      _googleBusy = true;
      _error = null;
    });
    final state = context.read<AppState>();
    try {
      final providers = await state.api.authProviders();
      final clientId = '${providers['googleClientId'] ?? ''}';
      if (providers['google'] != true || clientId.isEmpty) {
        if (mounted) setState(() => _error = 'Google sign-in isn’t available right now. Use email and password.');
        return;
      }
      final idToken = await GoogleAuth.signIn(serverClientId: clientId);
      if (idToken == null || idToken.isEmpty) {
        if (mounted) setState(() => _error = 'Google did not return a sign-in token. Please try again.');
        return;
      }
      await state.signInWithGoogle(idToken, role: _mode == AuthMode.login ? 'tenant' : _role);
      if (!mounted) return;
      Navigator.of(context).pushAndRemoveUntil(appRoute(widget.next ?? const RootShell()), (_) => false);
    } on GoogleSignInException catch (e) {
      if (!mounted) return;
      if (e.code != GoogleSignInExceptionCode.canceled) {
        setState(() => _error = 'Google sign-in could not be completed. Please try again.');
      }
    } on ApiException catch (e) {
      if (mounted) setState(() => _error = e.message);
    } catch (_) {
      if (mounted) setState(() => _error = 'Google sign-in could not be completed. Please try again.');
    } finally {
      if (mounted) setState(() => _googleBusy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final isLogin = _mode == AuthMode.login;
    return Scaffold(
      backgroundColor: Brand.mist,
      body: SafeArea(
        child: Form(
          key: _formKey,
          child: ListView(
            padding: EdgeInsets.fromLTRB(20, 8, 20, 32 + MediaQuery.viewInsetsOf(context).bottom),
            children: [
              Row(
                children: [
                  IconButton(
                    onPressed: () => Navigator.of(context).maybePop(),
                    icon: const Icon(Icons.arrow_back_rounded),
                    padding: EdgeInsets.zero,
                    constraints: const BoxConstraints(minWidth: 40, minHeight: 40),
                    alignment: Alignment.centerLeft,
                  ),
                  const Spacer(),
                  const Padding(padding: EdgeInsets.only(right: 4), child: BrandLockup(height: 30, alignment: Alignment.centerRight)),
                ],
              ),
              const SizedBox(height: 26),
              Text(isLogin ? 'Welcome back.' : 'Create your account.', style: T.h1),
              const SizedBox(height: 8),
              Text(
                isLogin
                    ? 'Pick up where you left off. Your saved homes and messages are waiting.'
                    : 'One account for browsing, messaging owners and listing a place.',
                style: inter(14.5, color: Brand.muted, height: 1.5),
              ),
              const SizedBox(height: 24),
              _ModeToggle(
                mode: _mode,
                onChanged: (m) => setState(() {
                  _mode = m;
                  _error = null;
                }),
              ),
              const SizedBox(height: 20),
              if (!isLogin) ...[
                const _FieldLabel('I am a'),
                Wrap(
                  spacing: 8,
                  runSpacing: 8,
                  children: [
                    for (final r in const [('tenant', 'Tenant'), ('landlord', 'Landlord'), ('agent', 'Agent')])
                      AppChip(label: r.$2, selected: _role == r.$1, onTap: () => setState(() => _role = r.$1)),
                  ],
                ),
                const SizedBox(height: 16),
                Row(
                  children: [
                    Expanded(child: _field(_firstName, 'First name', autofill: AutofillHints.givenName)),
                    const SizedBox(width: 10),
                    Expanded(child: _field(_lastName, 'Last name', autofill: AutofillHints.familyName)),
                  ],
                ),
                const SizedBox(height: 12),
              ],
              _field(
                _email,
                'Email address',
                keyboard: TextInputType.emailAddress,
                autofill: AutofillHints.email,
                validator: (v) {
                  final value = v?.trim() ?? '';
                  if (value.isEmpty) return 'Enter your email';
                  if (!RegExp(r'^[^\s@]+@[^\s@]+\.[^\s@]+$').hasMatch(value)) return 'That email doesn’t look right';
                  return null;
                },
              ),
              const SizedBox(height: 12),
              _field(
                _password,
                'Password',
                obscure: _obscure,
                autofill: isLogin ? AutofillHints.password : AutofillHints.newPassword,
                suffix: IconButton(
                  onPressed: () => setState(() => _obscure = !_obscure),
                  icon: Icon(_obscure ? Icons.visibility_outlined : Icons.visibility_off_outlined, size: 19),
                  tooltip: _obscure ? 'Show password' : 'Hide password',
                ),
                validator: (v) {
                  final value = v ?? '';
                  if (value.isEmpty) return 'Enter your password';
                  if (!isLogin && value.length < 8) return 'Use at least 8 characters';
                  return null;
                },
              ),
              if (!isLogin) ...[
                const SizedBox(height: 12),
                _field(_phone, 'Mobile (optional)', keyboard: TextInputType.phone, required: false),
                if (_role == 'agent') ...[
                  const SizedBox(height: 12),
                  _field(_company, 'Agency name (optional)', required: false),
                ],
              ],
              if (_error != null) ...[
                const SizedBox(height: 14),
                Container(
                  padding: const EdgeInsets.all(12),
                  decoration: BoxDecoration(color: Brand.redSoft, borderRadius: BorderRadius.circular(10)),
                  child: Row(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      const Icon(Icons.error_outline_rounded, size: 17, color: Brand.red),
                      const SizedBox(width: 8),
                      Expanded(child: Text(_error!, style: inter(13, color: Brand.red, height: 1.4))),
                    ],
                  ),
                ),
              ],
              const SizedBox(height: 20),
              AppButton(
                label: isLogin ? 'Log in' : 'Create account',
                variant: AppButtonVariant.accent,
                loading: _busy,
                onPressed: _busy ? null : _submit,
              ),
              const SizedBox(height: 12),
              Row(
                children: [
                  const Expanded(child: Divider(color: Brand.line)),
                  Padding(
                    padding: const EdgeInsets.symmetric(horizontal: 10),
                    child: Text('or', style: inter(11.5, color: Brand.muted)),
                  ),
                  const Expanded(child: Divider(color: Brand.line)),
                ],
              ),
              const SizedBox(height: 12),
              AppButton(
                label: 'Continue with Google',
                variant: AppButtonVariant.secondary,
                loading: _googleBusy,
                onPressed: (_busy || _googleBusy) ? null : _continueWithGoogle,
              ),
              if (isLogin) ...[
                const SizedBox(height: 4),
                Center(
                  child: TextButton(
                    onPressed: _busy
                        ? null
                        : () => launchUrl(
                              Uri.parse('${AppConfig.apiBase}/forgot-password'),
                              mode: LaunchMode.externalApplication,
                            ),
                    child: Text('Forgot password?', style: inter(12.5, weight: FontWeight.w600, color: Brand.inkSoft)),
                  ),
                ),
              ],
              const SizedBox(height: 12),
              Center(
                child: isLogin
                    ? Text('No account yet? Tap Create account above.', textAlign: TextAlign.center, style: inter(11.5, color: Brand.muted, height: 1.5))
                    : GestureDetector(
                        onTap: () => launchUrl(
                          Uri.parse('https://renthub.arviontech.org/terms'),
                          mode: LaunchMode.externalApplication,
                        ),
                        child: Text.rich(
                          TextSpan(children: [
                            const TextSpan(text: 'By continuing you agree to Rent Hub’s '),
                            TextSpan(
                              text: 'fair-use and privacy terms',
                              style: TextStyle(fontSize: 11.5, fontWeight: FontWeight.w700, color: Brand.ink, decoration: TextDecoration.underline),
                            ),
                            const TextSpan(text: '.'),
                          ]),
                          textAlign: TextAlign.center,
                          style: inter(11.5, color: Brand.muted, height: 1.5),
                        ),
                      ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _field(
    TextEditingController controller,
    String label, {
    TextInputType? keyboard,
    bool obscure = false,
    bool required = true,
    String? Function(String?)? validator,
    String? autofill,
    Widget? suffix,
  }) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        _FieldLabel(label),
        const SizedBox(height: 6),
        TextFormField(
          controller: controller,
          keyboardType: keyboard,
          obscureText: obscure,
          autofillHints: autofill == null ? null : [autofill],
          textInputAction: TextInputAction.next,
          style: inter(15),
          decoration: InputDecoration(hintText: label, suffixIcon: suffix),
          validator: validator ??
              (required
                  ? (v) => (v == null || v.trim().isEmpty) ? 'This field is required' : null
                  : null),
        ),
      ],
    );
  }
}

class _FieldLabel extends StatelessWidget {
  const _FieldLabel(this.text);
  final String text;

  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.only(bottom: 6),
        child: Text(text, style: inter(12.5, weight: FontWeight.w600, color: Brand.inkSoft)),
      );
}

class _ModeToggle extends StatelessWidget {
  const _ModeToggle({required this.mode, required this.onChanged});
  final AuthMode mode;
  final ValueChanged<AuthMode> onChanged;

  @override
  Widget build(BuildContext context) {
    return Container(
      height: 46,
      padding: const EdgeInsets.all(4),
      decoration: BoxDecoration(
        color: Brand.mist2,
        borderRadius: BorderRadius.circular(Brand.rPill),
      ),
      child: Row(
        children: [
          _tab('Log in', mode == AuthMode.login, () => onChanged(AuthMode.login)),
          _tab('Create account', mode == AuthMode.register, () => onChanged(AuthMode.register)),
        ],
      ),
    );
  }

  Widget _tab(String label, bool selected, VoidCallback onTap) {
    return Expanded(
      child: GestureDetector(
        onTap: onTap,
        behavior: HitTestBehavior.opaque,
        child: AnimatedContainer(
          duration: const Duration(milliseconds: 200),
          alignment: Alignment.center,
          decoration: BoxDecoration(
            color: selected ? Brand.paper : Colors.transparent,
            borderRadius: BorderRadius.circular(Brand.rPill),
            boxShadow: selected ? Brand.shadowSm : null,
          ),
          child: Text(
            label,
            style: inter(13.5, weight: selected ? FontWeight.w700 : FontWeight.w500, color: selected ? Brand.ink : Brand.muted),
          ),
        ),
      ),
    );
  }
}
