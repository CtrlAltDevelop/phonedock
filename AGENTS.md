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
- Min Android API 24, min iOS 12. Do not raise these without asking.
- Panel JS must stay plain ES5-compatible (old Android WebViews); no build step.
- The phone↔agent protocol is JSON over websocket. Document new message
  `type`s in `server.py`.
- Per-device state (layout, token, metrics) lives in the `Store` JSON file.

## Commands
- Agent: `cd agent && .venv/bin/python -m phonedock_agent`
- App analyze: `cd app && flutter analyze`
- App run: `cd app && flutter run`

## Checks before PR
- `flutter analyze` clean (the `material.dart` deprecation info from Flutter
  3.50 is expected).
- Agent starts and `/panel/`, `/settings/`, `/api/*` respond.
