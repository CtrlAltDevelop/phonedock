# PhoneDock

Turn an old Android phone/tablet or iPhone/iPad into a desk panel for your
computer. A small desktop **agent** (Python) serves an interactive web panel
and streams live data; a thin **Flutter app** (Android + iOS) discovers the
agent on Wi-Fi, pairs, and shows the panel full-screen in a WebView.

Inspired by [phonebox](https://github.com/ersinkoc/phonebox), rebuilt with a
Flutter client, iOS support, and layouts that adapt per device.

## How it works

```
┌──────────────┐   mDNS discover + pair (HTTP)   ┌─────────────────────┐
│  Flutter app │ ──────────────────────────────▶ │  Python agent       │
│ (phone/tablet)│                                 │  :8766              │
│   WebView ────┼── loads /panel/?device&token ──▶│  web/panel  (phone) │
│              │ ◀── websocket: layout + stats ──│  web/settings (PC)  │
│  reports screen size ───────────────────────── ▶│  per-device layout  │
└──────────────┘      touch actions ────────────▶ │  system stats       │
                                                   └─────────────────────┘
```

- The phone reports its **pixel size, DPR and orientation** on connect and on
  resize, so the desktop editor lays out widgets knowing the exact screen.
- Each device gets its **own stored layout**. Connect two tablets of different
  sizes and configure each independently.
- Live data (CPU/RAM/disk/network, weather, clock) streams over a websocket.
- Touch widgets send media/volume/URL actions back to the computer.

## Supported versions

- **Android 7.0 (API 24)+** and **iOS 15+** — the project's deployment target.
  Android 4 / iOS 14 and older are not supported.
- Desktop agent runs on **macOS, Windows and Linux** (Python 3.12+).

## Quick start

### 1. Run the desktop agent

```bash
cd agent
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt
.venv/bin/python -m phonedock_agent          # listens on 0.0.0.0:8766
```

Open the settings/editor at <http://127.0.0.1:8766/settings/>.

Options: `--host`, `--port` (default `0.0.0.0:8766`).

### 2. Run the phone app

```bash
cd app
flutter pub get
flutter run                                   # on a connected device/simulator
```

Or install a release build from the [Releases](../../releases) page:

- **Android:** download `phonedock-X.Y.Z.apk` on the phone and open it.
- **iOS:** `phonedock-X.Y.Z-unsigned.ipa` is not signed, so iOS will not install it
  directly. Sign and install it from a Mac or Windows PC with
  [Sideloadly](https://sideloadly.io) or [AltStore](https://altstore.io) and your own
  Apple ID. With a free account the app stops opening after 7 days; install it again.

### Or use the browser (iPhone, iPad, anything)

No install needed: with the agent running, open `http://<computer-ip>:8766/` in the
phone's browser and tap **Connect**. The device appears in settings as unapproved;
click **Approve**. The browser remembers the pairing.

- **Full screen:** iPad, Android and desktop browsers go full screen on that tap.
  iPhone Safari cannot, so tap Share, then **Add to Home Screen**, and open PhoneDock
  from the home screen: it starts full screen and connects by itself. Pair from the
  home-screen icon itself, because it keeps its own storage, separate from Safari.
- The agent speaks plain HTTP, so use it on a trusted network only.

The app scans for agents via mDNS. Tap your computer to pair (or use
**Connect by address** with `host:port`). The new device appears in the
settings page as **unapproved** — click **Approve**, then **Edit layout** to
arrange widgets. The phone renders the panel immediately.

## Layout editor

In `/settings/`, pick a device and open **Layout**. Each device has one or more
**pages**; add pages with **+ Page**, double-click a tab to rename it, and
switch the active page from the tab bar. On the **edit grid**, drag a widget to
move it and drag its bottom-right corner to resize. Add widgets (clock, system,
weather, now playing, controls), adjust the grid `cols × rows`, and **Save**.

A **live preview** beside the grid renders the real panel with live data and
reflects your unsaved edits as you make them. On the phone, swipe or tap the
page dots to move between pages. Saved layouts push to the phone live.

## Widgets (MVP)

| Widget | Shows / does |
| --- | --- |
| `clock` | Local time and date |
| `system` | CPU, RAM, disk, network throughput |
| `weather` | Temperature + wind (open-meteo, set lat/lon in settings) |
| `nowplaying` | Placeholder for media metadata |
| `controls` | Media keys and volume (play/pause, next/prev, vol, mute) |

Media/volume control is best-effort per OS: macOS via `osascript`, Linux via
`playerctl`/`pactl`, Windows via media virtual-keys.

## Project layout

```
agent/                     Python desktop agent
  phonedock_agent/         server, mDNS, stats, control, store
  web/panel/               web UI served to the phone (WebView)
  web/settings/            layout editor served to the desktop browser
app/                       Flutter client (Android + iOS)
  lib/main.dart            discovery, pairing, WebView panel
```

## Development

```bash
cd agent && .venv/bin/pip install -r requirements-dev.txt && .venv/bin/python -m pytest --cov=phonedock_agent
cd app && flutter analyze && flutter test
```

The landing page lives in `site/` (static, three.js scene) and is published to
GitHub Pages by `.github/workflows/pages.yml`. Releases are described in
[CHANGELOG.md](CHANGELOG.md); each one ships a sideloadable Android APK.

## Security notes

- The agent binds `0.0.0.0:8766` so phones on the LAN can reach it. Each device
  authenticates with a per-device token issued at pairing; devices stay
  **unapproved** until you approve them in the settings page.
- Traffic is plain HTTP/ws on the local network (MVP). TLS + pinned certs are a
  planned follow-up. Only run on trusted networks for now.
- The phone requests actions by widget config; raw shell commands never cross
  the wire.

## Roadmap

- TLS with pinned certificate and QR pairing (check code)
- USB fallback (adb reverse) like phonebox
- More widgets (GPU, processes, calendars, webhooks)
- Now Playing metadata per platform
```
