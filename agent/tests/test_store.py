import json

from phonedock_agent import store as store_mod
from phonedock_agent.store import Store, _normalize_layout

PORTRAIT = {"w": 800, "h": 1280}
LANDSCAPE = {"w": 1280, "h": 800}


def test_register_creates_unapproved_device_with_token(store):
    dev = store.register_device("Pixel", PORTRAIT)

    assert dev["approved"] is False
    assert len(dev["token"]) == 32
    assert store.get_device(dev["id"]) is dev


def test_register_same_name_reuses_device_and_updates_metrics(store):
    first = store.register_device("Pixel", PORTRAIT)
    second = store.register_device("Pixel", LANDSCAPE)

    assert second["id"] == first["id"]
    assert second["token"] == first["token"]
    assert second["metrics"] == LANDSCAPE
    assert len(store.list_devices()) == 1


def test_default_grid_follows_orientation(store):
    portrait = store.register_device("a", PORTRAIT)["layout"]
    landscape = store.register_device("b", LANDSCAPE)["layout"]

    assert (portrait["cols"], portrait["rows"]) == (4, 6)
    assert (landscape["cols"], landscape["rows"]) == (6, 4)


def test_auth_requires_matching_token(store):
    dev = store.register_device("Pixel", PORTRAIT)

    assert store.auth(dev["id"], dev["token"]) is dev
    assert store.auth(dev["id"], "wrong") is None
    assert store.auth("missing", dev["token"]) is None


def test_approve_and_remove(store):
    dev = store.register_device("Pixel", PORTRAIT)

    assert store.approve(dev["id"])["approved"] is True
    assert store.approve("missing") is None
    assert store.remove_device(dev["id"]) is True
    assert store.remove_device(dev["id"]) is False


def test_state_persists_across_instances(store, tmp_path):
    dev = store.register_device("Pixel", PORTRAIT)
    store.approve(dev["id"])

    reloaded = Store()

    assert reloaded.get_device(dev["id"])["approved"] is True


def test_corrupt_state_file_falls_back_to_empty(tmp_path, monkeypatch):
    monkeypatch.setattr(store_mod, "_config_dir", lambda: tmp_path)
    (tmp_path / "state.json").write_text("{not json")

    assert Store().list_devices() == []


def test_save_is_atomic_json(store, tmp_path):
    store.register_device("Pixel", PORTRAIT)

    data = json.loads((tmp_path / "state.json").read_text())
    assert len(data["devices"]) == 1
    assert not (tmp_path / "state.tmp").exists()


def test_set_layout_normalizes_and_ignores_unknown_device(store):
    dev = store.register_device("Pixel", PORTRAIT)

    store.set_layout(dev["id"], {"cols": 2, "rows": 3, "widgets": [{"type": "clock"}]})

    layout = store.get_device(dev["id"])["layout"]
    assert layout["pages"][0]["widgets"] == [{"type": "clock"}]
    assert store.set_layout("missing", {}) is None


def test_normalize_garbage_returns_default_layout():
    layout = _normalize_layout("nonsense")

    assert layout["pages"][0]["name"] == "Home"
    assert len(layout["pages"][0]["widgets"]) == 4


def test_normalize_migrates_legacy_widgets_and_truncates_page_names():
    legacy = _normalize_layout({"widgets": [{"type": "clock"}]})
    named = _normalize_layout({"pages": [{"name": "x" * 99, "widgets": "bad"}]})

    assert legacy["pages"][0]["widgets"] == [{"type": "clock"}]
    assert len(named["pages"][0]["name"]) == 40
    assert named["pages"][0]["widgets"] == []


def test_normalize_skips_non_dict_pages_but_keeps_one_page():
    layout = _normalize_layout({"pages": ["bad", 3]})

    assert layout["pages"] == [{"id": layout["pages"][0]["id"], "name": "Home", "widgets": []}]


def test_settings_default_and_update(store):
    assert store.get_settings()["weather"] == {"lat": 35.7, "lon": 51.4}

    updated = store.update_settings({"weather": {"lat": 1, "lon": 2}})

    assert updated["weather"] == {"lat": 1, "lon": 2}
    assert store.get_settings() == updated


def test_config_dir_is_platform_specific(monkeypatch, tmp_path):
    monkeypatch.setattr(store_mod.sys, "platform", "linux")
    monkeypatch.setattr(store_mod.os, "name", "posix")
    monkeypatch.setenv("XDG_CONFIG_HOME", str(tmp_path))

    assert store_mod._config_dir() == tmp_path / "phonedock"
