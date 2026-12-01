"""Best-effort cross-platform control actions triggered from the phone.

Media keys, volume and app/URL shortcuts. Each action is addressed by id from
the layout config; raw commands never come from the phone.
"""
from __future__ import annotations

import shutil
import subprocess
import sys
import webbrowser
from typing import Any


def _run(cmd: list[str]) -> bool:
    try:
        subprocess.run(cmd, check=False, timeout=5)
        return True
    except Exception:
        return False


def media(action: str) -> bool:
    """action in: playpause, next, prev, volup, voldown, mute."""
    if sys.platform == "darwin":
        key = {
            "playpause": "100",  # handled via osascript below instead
        }
        scripts = {
            "playpause": 'tell application "System Events" to key code 16 using {}',
        }
        osa = {
            "playpause": 'tell application "System Events" to key code 49',  # fallback space
            "volup": "set volume output volume (output volume of (get volume settings) + 10)",
            "voldown": "set volume output volume (output volume of (get volume settings) - 10)",
            "mute": "set volume with output muted",
        }
        media_keys = {"playpause": 16, "next": 17, "prev": 18}
        if action in media_keys:
            return _run(["osascript", "-e",
                         f'tell application "System Events" to key code {media_keys[action]}'])
        if action in osa:
            return _run(["osascript", "-e", osa[action]])
        return False

    if sys.platform.startswith("linux"):
        if shutil.which("playerctl") and action in ("playpause", "next", "prev"):
            m = {"playpause": "play-pause", "next": "next", "prev": "previous"}
            return _run(["playerctl", m[action]])
        if shutil.which("pactl"):
            if action == "volup":
                return _run(["pactl", "set-sink-volume", "@DEFAULT_SINK@", "+10%"])
            if action == "voldown":
                return _run(["pactl", "set-sink-volume", "@DEFAULT_SINK@", "-10%"])
            if action == "mute":
                return _run(["pactl", "set-sink-mute", "@DEFAULT_SINK@", "toggle"])
        return False

    if sys.platform.startswith("win"):
        # Use PowerShell SendKeys for media keys.
        keys = {
            "playpause": "[char]179", "next": "[char]176", "prev": "[char]177",
            "volup": "[char]175", "voldown": "[char]174", "mute": "[char]173",
        }
        if action in keys:
            ps = (
                "$w = New-Object -ComObject WScript.Shell; "
                f"$w.SendKeys([System.Char]{keys[action].strip('[char]')})"
            )
            # SendKeys does not emit media keys; use a VK via keybd_event instead.
            vk = {"playpause": 0xB3, "next": 0xB0, "prev": 0xB1,
                  "volup": 0xAF, "voldown": 0xAE, "mute": 0xAD}[action]
            ps = (
                "$sig = '[DllImport(\"user32.dll\")]public static extern void keybd_event("
                "byte bVk, byte bScan, uint dwFlags, int dwExtraInfo);'; "
                "$t = Add-Type -MemberDefinition $sig -Name K -Namespace W -PassThru; "
                f"$t::keybd_event({vk},0,0,0); $t::keybd_event({vk},0,2,0)"
            )
            return _run(["powershell", "-NoProfile", "-Command", ps])
        return False
    return False


def open_url(url: str) -> bool:
    if not (url.startswith("http://") or url.startswith("https://")):
        return False
    try:
        webbrowser.open(url)
        return True
    except Exception:
        return False


def launch_app(name: str) -> bool:
    """Open an application by name/path, best-effort per OS."""
    if not name:
        return False
    if sys.platform == "darwin":
        return _run(["open", "-a", name])
    if sys.platform.startswith("win"):
        return _run(["cmd", "/c", "start", "", name])
    # Linux: try the binary directly if present.
    exe = shutil.which(name)
    if exe:
        try:
            subprocess.Popen([exe])
            return True
        except Exception:
            return False
    return _run(["xdg-open", name])


def webhook(url: str, method: str = "GET", body: Any = None) -> bool:
    """Fire a local/remote webhook (e.g. Home Assistant) from a touch widget."""
    if not (url.startswith("http://") or url.startswith("https://")):
        return False
    try:
        import json as _json
        import urllib.request
        data = _json.dumps(body).encode() if body is not None else None
        req = urllib.request.Request(
            url, data=data, method=method.upper() or "GET",
            headers={"Content-Type": "application/json"} if data else {},
        )
        urllib.request.urlopen(req, timeout=5)
        return True
    except Exception:
        return False


def perform(spec: dict[str, Any]) -> bool:
    kind = spec.get("kind")
    if kind == "media":
        return media(str(spec.get("action", "")))
    if kind == "url":
        return open_url(str(spec.get("url", "")))
    if kind == "app":
        return launch_app(str(spec.get("app", "")))
    if kind == "webhook":
        return webhook(str(spec.get("url", "")), str(spec.get("method", "GET")), spec.get("body"))
    return False
