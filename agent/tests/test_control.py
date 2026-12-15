import pytest

from phonedock_agent import control


@pytest.fixture
def calls(monkeypatch):
    recorded = []
    monkeypatch.setattr(control, "_run", lambda cmd: recorded.append(cmd) or True)
    return recorded


@pytest.mark.parametrize("url", ["file:///etc/passwd", "javascript:alert(1)", "ftp://x", ""])
def test_open_url_rejects_non_http_schemes(url, monkeypatch):
    opened = []
    monkeypatch.setattr(control.webbrowser, "open", opened.append)

    assert control.open_url(url) is False
    assert opened == []


def test_open_url_accepts_https(monkeypatch):
    opened = []
    monkeypatch.setattr(control.webbrowser, "open", opened.append)

    assert control.open_url("https://example.com") is True
    assert opened == ["https://example.com"]


@pytest.mark.parametrize("url", ["file:///x", "gopher://x", ""])
def test_webhook_rejects_non_http_schemes(url):
    assert control.webhook(url) is False


def test_launch_app_rejects_empty_name():
    assert control.launch_app("") is False


def test_perform_unknown_kind_is_rejected():
    assert control.perform({"kind": "shell", "cmd": "rm -rf /"}) is False
    assert control.perform({}) is False


def test_perform_routes_url_and_webhook(monkeypatch):
    monkeypatch.setattr(control, "open_url", lambda u: u == "https://a.b")
    monkeypatch.setattr(control, "webhook", lambda u, m, b: (u, m, b) == ("https://h", "POST", {"x": 1}))

    assert control.perform({"kind": "url", "url": "https://a.b"}) is True
    assert control.perform({"kind": "webhook", "url": "https://h", "method": "POST", "body": {"x": 1}})


def test_media_on_linux_uses_playerctl(monkeypatch, calls):
    monkeypatch.setattr(control.sys, "platform", "linux")
    monkeypatch.setattr(control.shutil, "which", lambda name: f"/usr/bin/{name}")

    assert control.media("playpause") is True
    assert control.media("volup") is True
    assert calls[0] == ["playerctl", "play-pause"]
    assert calls[1][:2] == ["pactl", "set-sink-volume"]


def test_media_on_linux_without_tools_fails(monkeypatch, calls):
    monkeypatch.setattr(control.sys, "platform", "linux")
    monkeypatch.setattr(control.shutil, "which", lambda name: None)

    assert control.media("mute") is False
    assert calls == []


def test_media_on_macos_maps_keys_and_rejects_unknown(monkeypatch, calls):
    monkeypatch.setattr(control.sys, "platform", "darwin")

    assert control.media("next") is True
    assert "key code 17" in calls[0][-1]
    assert control.media("bogus") is False


def test_media_on_windows_rejects_unknown_action(monkeypatch, calls):
    monkeypatch.setattr(control.sys, "platform", "win32")

    assert control.media("bogus") is False
    assert control.media("mute") is True
    assert calls[0][0] == "powershell"
