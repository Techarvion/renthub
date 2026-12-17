# Rent Hub, Flutter app

**Rent direct. Skip the agency.**
The mobile app for Rent Hub (by Landlords & Tenants Direct), a Sydney direct-rental
marketplace. Built with Flutter 3.47, Provider, `flutter_map`, `just_audio`,
`image_picker`, `share_plus` and `url_launcher`.

Design system: [../docs/v3/DESIGN_SYSTEM_V3.md](../docs/v3/DESIGN_SYSTEM_V3.md) ,
Editorial Light: mist/paper surfaces, ink `#0B0B0C`, hot pink `#F52874`, Archivo +
Inter (bundled in `assets/fonts`).

## Screens

Splash → Welcome/role → Auth (login / register / demo shortcut) → five-tab shell
(Home · Browse · Saved · Messages · Profile) plus:
browse filters + list/map, listing detail (6-photo gallery, soundtrack, share,
sticky Message/Call), create-listing 3-step wizard (6-photo hard limit),
share sheet (Facebook feed/page, Marketplace, Instagram, WhatsApp, copy),
chat, landlord/agent dashboard, inspections, saved searches, notifications,
and the admin-only Facebook sync queue.

## Run

```bash
cd mobile
flutter pub get
flutter run --dart-define=API_BASE=http://127.0.0.1:3210
```

API base resolution (`lib/config.dart`):

| Target | Default |
|---|---|
| `--dart-define=API_BASE=…` | used verbatim (trailing slash trimmed) |
| Web | the origin serving the app (so a same-origin proxy works) |
| Android emulator | `http://10.0.2.2:3210` |
| iOS simulator / desktop | `http://127.0.0.1:3210` |

The backend in this repo listens on **:3210**. Pass `API_BASE` when yours is on
another port (the legacy dev server used :3000).

### Demo accounts (seeded by the backend)

| Role | Email | Password |
|---|---|---|
| Landlord | `peter@ltd.demo` | `Password123` |
| Tenant | `mia@ltd.demo` | `Password123` |
| Agent | `agent@ltd.demo` | `Password123` |
| Admin | `admin@ltd.demo` | `Admin@12345` |

The auth screen has tap-to-login buttons for all four, so reviewers never have
to type them.

## Build

```bash
flutter analyze          # clean
flutter test             # unit + widget tests (the live-API test is skipped by default)
flutter build web --release
flutter build apk --release
```

`flutter build apk` produces `build/app/outputs/flutter-apk/app-release.apk`.
The release build is signed with the **debug signing config** (see
`android/app/build.gradle.kts`), fine for QA/sideloading, **not** for Play Store
distribution; swap in a real keystore before shipping.

The shipped APK for this round is copied to `../dist/RentHub-1.0.0.apk`.
Application id is unchanged: `au.com.ltd.landlords_tenants_direct`.

### Web preview + screenshots (390×844)

The web build talks to the API same-origin, so serve it through the tiny proxy
that also forwards `/api`, `/photos*`, `/music` and `/uploads` to the backend:

```bash
flutter build web --release
python3 tools/qa_server.py          # http://127.0.0.1:3220
```

Every screen can be opened directly for screenshots (only active on web when the
`screen` query parameter is present, the shipped app ignores it):

```bash
node ../tools/shot.mjs "http://127.0.0.1:3220/?screen=home&as=tenant" qa/shots/mobile/home.png 390 844 full
```

Supported `screen` values: `splash`, `welcome`, `auth`, `home`, `browse`, `map`,
`filters`, `detail`, `detail_share`, `create`, `create_details`, `create_review`,
`messages`, `chat`, `dashboard`, `inspections`, `saved`, `saved_searches`, `home_synced`,
`profile`, `notifications`, `admin_sync`. Use `as=landlord|tenant|agent|admin`
to pick the demo session (it is inferred from the screen when omitted).

## Notes

- Photos are capped at **6 per listing** client-side and server-side; the server
  `PHOTO_LIMIT` error is surfaced in the wizard. No video upload in v1.
- The soundtrack never autoplays; it is muted until tapped and stops when you
  leave the listing.
- If the API is unreachable the app still renders, every feed has loading
  skeletons, empty states and a retryable error state.
