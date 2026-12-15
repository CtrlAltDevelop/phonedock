# AGENTS.md — PhoneDock

Project-specific rules. Inherits the parent `~/GitHub/AGENTS.md` (commits split
by type, never commit on `main`/`staging`, PRs assigned to owner, no AI
attribution).

## Structure
- `agent/` — Python desktop agent (aiohttp + zeroconf + psutil). Entry point:
  `python -m phonedock_agent`.
- `app/` — Flutter client (Android + iOS). Entry point: `app/lib/main.dart`.
- `agent/web/panel/` — vanilla JS/HTML/CSS panel served to the phone WebView.
  Keep it dependency-free and ES5-friendly for old WebViews.
- `agent/web/settings/` — desktop layout editor.

## Conventions
- Min Android API 24, min iOS 15 (the project's deployment target). Do not raise these without asking.
- Panel JS must stay plain ES5-compatible (old Android WebViews); no build step.
- The phone↔agent protocol is JSON over websocket. Document new message
  `type`s in `server.py`.
- Per-device state (layout, token, metrics) lives in the `Store` JSON file.

## Commands
- Agent: `cd agent && .venv/bin/python -m phonedock_agent`
- Agent tests: `cd agent && .venv/bin/pip install -r requirements-dev.txt && .venv/bin/python -m pytest --cov=phonedock_agent` (CI requires 80%)
- App analyze: `cd app && flutter analyze`
- App tests: `cd app && flutter test`
- Landing page: static files in `site/`; preview with `python3 -m http.server --directory site`. Deployed by `.github/workflows/pages.yml` on push to `main`.
- App run: `cd app && flutter run`

## Checks before PR
- `pytest` and `flutter test` pass (CI runs both, plus `flutter analyze`).
- `flutter analyze` clean. Import `package:material_ui/material_ui.dart`, not
  `flutter/material.dart` (deprecated since Flutter 3.47).
- Agent starts and `/panel/`, `/settings/`, `/api/*` respond.

## Releases
- CI (`ci.yml`) and the APK build call the shared workflows in
  `CtrlAltDevelop/ci-workflows`; pin a tag, never a branch.
- To release: bump `version:` in `app/pubspec.yaml` and `__version__` in
  `agent/phonedock_agent/__init__.py` to the same value, and add a
  `## [X.Y.Z]` section to `CHANGELOG.md`. Merge to `main` through a PR.
- `release.yml` runs on push to `main`. If `vX.Y.Z` has no tag yet it re-runs
  CI, builds the APK, tags the merge commit and publishes the GitHub release
  with the CHANGELOG section as notes. A merge without a version bump does
  nothing. Never create tags by hand.
- Pages (`pages.yml`) publishes `site/` on push to `main`.

### Release signing
- The release APK is signed in `release.yml` through the `release` GitHub
  Environment (deployment branches: `main` only). Its secrets:
  `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`,
  `ANDROID_KEY_PASSWORD`. Never put them on the repository, and never commit a
  `.jks` or `key.properties` (both are git-ignored).
- Local keystore: `app/android/app/upload-keystore.jks` with
  `app/android/key.properties` (copy `key.properties.example`). Both are
  git-ignored; check with `git check-ignore -v` before any commit.
- `app/android/app/build.gradle.kts` signs with `android/key.properties` when
  it exists, else with the debug key, so local and PR builds need no secrets.
- To create or replace the key, run the shared script from `ci-workflows`
  (separate store and key passwords, typed silently; it writes `key.properties`
  and sets the four secrets; `--force` keeps the old `.jks`):
  `~/GitHub/ci-workflows/scripts/android-upload-key.sh --project . --android-dir app/android --force`
- Losing the upload key means future releases cannot update installed apps.
  Keep a backup of the `.jks` and its passwords outside GitHub.
