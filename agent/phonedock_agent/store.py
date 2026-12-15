"""Persistent store for devices and their per-device layouts.

State lives in a single JSON file under the user config directory so pairings
and layouts survive restarts.
"""
from __future__ import annotations

import json
import os
import sys
import threading
import time
import uuid
from pathlib import Path
from typing import Any, Optional


def _config_dir() -> Path:
    if os.name == "nt":
        base = os.environ.get("APPDATA", str(Path.home()))
        return Path(base) / "PhoneDock"
    if sys.platform == "darwin":
        return Path.home() / "Library" / "Application Support" / "PhoneDock"
    base = os.environ.get("XDG_CONFIG_HOME", str(Path.home() / ".config"))
    return Path(base) / "phonedock"


def _default_layout(cols: int = 4, rows: int = 6) -> dict[str, Any]:
    return {
        "cols": cols,
        "rows": rows,
        "pages": [
            {
                "id": str(uuid.uuid4()),
                "name": "Home",
                "widgets": [
                    {"id": str(uuid.uuid4()), "type": "clock", "x": 0, "y": 0, "w": 4, "h": 1, "config": {}},
                    {"id": str(uuid.uuid4()), "type": "system", "x": 0, "y": 1, "w": 4, "h": 2, "config": {}},
                    {"id": str(uuid.uuid4()), "type": "weather", "x": 0, "y": 3, "w": 2, "h": 1, "config": {}},
                    {"id": str(uuid.uuid4()), "type": "nowplaying", "x": 2, "y": 3, "w": 2, "h": 1, "config": {}},
                ],
            },
        ],
    }


def _normalize_layout(layout: Any) -> dict[str, Any]:
    """Coerce a layout into the current {cols, rows, pages:[{id,name,widgets}]}
    shape, migrating older single-page layouts that stored widgets at the top
    level."""
    if not isinstance(layout, dict):
        return _default_layout()
    cols = int(layout.get("cols") or 4)
    rows = int(layout.get("rows") or 6)
    pages = layout.get("pages")
    if not isinstance(pages, list) or not pages:
        # Migrate a legacy top-level `widgets` list into a single page.
        widgets = layout.get("widgets") if isinstance(layout.get("widgets"), list) else []
        pages = [{"id": str(uuid.uuid4()), "name": "Home", "widgets": widgets}]
    norm_pages = []
    for i, page in enumerate(pages):
        if not isinstance(page, dict):
            continue
        norm_pages.append({
            "id": str(page.get("id") or uuid.uuid4()),
            "name": str(page.get("name") or f"Page {i + 1}")[:40],
            "widgets": page.get("widgets") if isinstance(page.get("widgets"), list) else [],
        })
    if not norm_pages:
        norm_pages = [{"id": str(uuid.uuid4()), "name": "Home", "widgets": []}]
    return {"cols": cols, "rows": rows, "pages": norm_pages}


class Store:
    def __init__(self, path: Optional[Path] = None) -> None:
        self._lock = threading.RLock()
        self.dir = _config_dir()
        self.dir.mkdir(parents=True, exist_ok=True)
        self.path = path or (self.dir / "state.json")
        self.data: dict[str, Any] = {"devices": {}, "settings": {}}
        self._load()

    def _load(self) -> None:
        if self.path.exists():
            try:
                self.data = json.loads(self.path.read_text("utf-8"))
            except (json.JSONDecodeError, OSError):
                pass
        self.data.setdefault("devices", {})
        self.data.setdefault("settings", {})
        self.data["settings"].setdefault("weather", {"lat": 35.7, "lon": 51.4})
        for dev in self.data["devices"].values():
            if isinstance(dev, dict):
                dev["layout"] = _normalize_layout(dev.get("layout"))

    def _save(self) -> None:
        tmp = self.path.with_suffix(".tmp")
        tmp.write_text(json.dumps(self.data, indent=2), "utf-8")
        tmp.replace(self.path)

    # -- devices -----------------------------------------------------------
    def register_device(self, name: str, metrics: dict[str, Any]) -> dict[str, Any]:
        """Create or match a device by name, returning its record with a token."""
        with self._lock:
            devices = self.data["devices"]
            for dev in devices.values():
                if dev.get("name") == name:
                    dev["metrics"] = metrics
                    dev["last_seen"] = time.time()
                    self._save()
                    return dev
            dev_id = str(uuid.uuid4())
            orient = "landscape" if metrics.get("w", 0) >= metrics.get("h", 1) else "portrait"
            cols, rows = (6, 4) if orient == "landscape" else (4, 6)
            dev = {
                "id": dev_id,
                "name": name,
                "token": uuid.uuid4().hex,
                "metrics": metrics,
                "approved": False,
                "created": time.time(),
                "last_seen": time.time(),
                "layout": _default_layout(cols, rows),
            }
            devices[dev_id] = dev
            self._save()
            return dev

    def get_device(self, dev_id: str) -> Optional[dict[str, Any]]:
        with self._lock:
            return self.data["devices"].get(dev_id)

    def auth(self, dev_id: str, token: str) -> Optional[dict[str, Any]]:
        with self._lock:
            dev = self.data["devices"].get(dev_id)
            if dev and dev.get("token") == token:
                return dev
            return None

    def approve(self, dev_id: str, approved: bool = True) -> Optional[dict[str, Any]]:
        with self._lock:
            dev = self.data["devices"].get(dev_id)
            if dev:
                dev["approved"] = approved
                self._save()
            return dev

    def remove_device(self, dev_id: str) -> bool:
        with self._lock:
            if dev_id in self.data["devices"]:
                del self.data["devices"][dev_id]
                self._save()
                return True
            return False

    def set_metrics(self, dev_id: str, metrics: dict[str, Any]) -> None:
        with self._lock:
            dev = self.data["devices"].get(dev_id)
            if dev:
                dev["metrics"] = metrics
                dev["last_seen"] = time.time()
                self._save()

    def set_layout(self, dev_id: str, layout: dict[str, Any]) -> Optional[dict[str, Any]]:
        with self._lock:
            dev = self.data["devices"].get(dev_id)
            if dev:
                dev["layout"] = _normalize_layout(layout)
                self._save()
            return dev

    def list_devices(self) -> list[dict[str, Any]]:
        with self._lock:
            return list(self.data["devices"].values())

    # -- settings ----------------------------------------------------------
    def get_settings(self) -> dict[str, Any]:
        with self._lock:
            return dict(self.data["settings"])

    def update_settings(self, patch: dict[str, Any]) -> dict[str, Any]:
        with self._lock:
            self.data["settings"].update(patch)
            self._save()
            return dict(self.data["settings"])
