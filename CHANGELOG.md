# Changelog

All notable changes to PhoneDock are documented here.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and the versions follow [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [0.1.2] — 2026-12-15

### Added

- Web client for iOS and any browser: open the agent's address, tap **Connect** to
  pair and go full screen. On iPhone, add it to the Home Screen for true full
  screen (web app manifest, icons and iOS web-app meta tags). Not tested on a device.
- Unsigned iOS IPA (`phonedock-X.Y.Z-unsigned.ipa`) built in CI and attached to
  each release. It must be re-signed with your own Apple ID (Sideloadly or
  AltStore) before it installs. Not tested on a device.

### Changed

- The supported iOS floor is documented as 15, matching the project's deployment target.
- Updated dependencies: `actions/setup-node` 7, `actions/download-artifact` 8,
  `actions/configure-pages` 6, `actions/upload-pages-artifact` 5,
  `actions/deploy-pages` 5, and the agent's test tools `pytest` 9.2,
  `pytest-asyncio` 1.5 and `pytest-cov` 7.1.

## [0.1.1] — 2026-12-15

### Added

- Local release signing through `android/key.properties`
  (see `key.properties.example`); builds without it use the debug key.

### Changed

- Release APKs are signed with the project's upload key instead of the debug
  key. Anyone who installed the 0.1.0 debug-signed APK must uninstall it first.

## [0.1.0] — 2026-12-15

First release.

### Added

- Python desktop agent (aiohttp, zeroconf, psutil) that serves the phone panel
  and the desktop settings editor, advertises itself over mDNS, and streams
  live system stats and weather over a websocket.
- Flutter client for Android 7.0 (API 24)+ and iOS 12+ that discovers the agent
  on the LAN, pairs with it, and shows the panel full-screen in a WebView.
- Per-device layouts: the phone reports its pixel size, pixel ratio and
  orientation, and each device keeps its own multi-page layout.
- Layout editor with drag and resize, page tabs, per-widget size limits and
  config, and a live preview of the real panel.
- Widgets: clock, system (CPU, RAM, disk, network), weather, now playing
  (placeholder) and media/volume controls.
- Touch actions that run on the computer: media keys, volume, open URL, launch
  app and webhook, best-effort per OS. The phone sends widget actions only,
  never raw commands.
- Device approval: new devices stay unapproved until approved in settings.
- Glass-style panel, settings and pairing screens with an aurora background.
- Landing page with a three.js scene, published to GitHub Pages.
- Test suites: 55 agent tests (81% coverage) and Flutter widget tests.
- CI for pull requests into `main`, and a release workflow that tags the
  version, builds the Android APK and publishes a GitHub release.

### Changed

- Require Python 3.12+ (pinned to 3.15.3), Dart 3.14.3 and Flutter 3.50.3.
- Raise the Android minimum SDK to 24.
- Move the app to `package:material_ui`, replacing the deprecated
  `material.dart` import.

### Security

- Traffic is plain HTTP and websocket on the local network. TLS with a pinned
  certificate and QR pairing are planned; use trusted networks only.

[0.1.2]: https://github.com/CtrlAltDevelop/phonedock/releases/tag/v0.1.2
[0.1.1]: https://github.com/CtrlAltDevelop/phonedock/releases/tag/v0.1.1
[0.1.0]: https://github.com/CtrlAltDevelop/phonedock/releases/tag/v0.1.0
