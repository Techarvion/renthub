import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import 'qa.dart';
import 'screens/splash.dart';
import 'state.dart';
import 'theme.dart';

void main() {
  WidgetsFlutterBinding.ensureInitialized();
  String? qaScreen;
  String? qaRole;
  if (kIsWeb) {
    final params = Uri.base.queryParameters;
    qaScreen = params['screen'];
    qaRole = params['as'];
  }
  runApp(RentHubApp(qaScreen: qaScreen, qaRole: qaRole));
}

class RentHubApp extends StatelessWidget {
  const RentHubApp({super.key, this.qaScreen, this.qaRole});

  final String? qaScreen;
  final String? qaRole;

  @override
  Widget build(BuildContext context) {
    return ChangeNotifierProvider(
      create: (_) => AppState(),
      child: MaterialApp(
        title: 'Rent Hub',
        debugShowCheckedModeBanner: false,
        theme: buildTheme(),
        home: qaScreen == null ? const SplashScreen() : QaHost(screen: qaScreen!, role: qaRole),
      ),
    );
  }
}
