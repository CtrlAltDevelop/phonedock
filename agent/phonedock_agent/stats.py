"""System stats collection and a weather fetch, kept dependency-light.

psutil powers CPU/RAM/disk/network. Weather uses the free open-meteo API and
degrades to None when offline.
"""
from __future__ import annotations

import time
from typing import Any, Optional

try:
    import psutil
except ImportError:  # pragma: no cover
    psutil = None  # type: ignore

import platform
import socket

_last_net: Optional[tuple[float, int, int]] = None
_boot_time: Optional[float] = None


def system_stats() -> dict[str, Any]:
    if psutil is None:
        return {"available": False}
    global _last_net, _boot_time
    now = time.time()
    net = psutil.net_io_counters()
    up_rate = down_rate = 0.0
    if _last_net is not None:
        dt = max(now - _last_net[0], 1e-3)
        up_rate = (net.bytes_sent - _last_net[1]) / dt
        down_rate = (net.bytes_recv - _last_net[2]) / dt
    _last_net = (now, net.bytes_sent, net.bytes_recv)

    vm = psutil.virtual_memory()
    disk = psutil.disk_usage("/")

    # Per-core load (cheap, non-blocking).
    try:
        cores = psutil.cpu_percent(interval=None, percpu=True)
    except Exception:
        cores = []

    # Battery, when the host exposes one.
    battery = None
    try:
        b = psutil.sensors_battery()
        if b is not None:
            battery = {
                "percent": round(b.percent, 1),
                "charging": bool(b.power_plugged),
                "secsleft": b.secsleft if b.secsleft not in (None, -1, -2) else None,
            }
    except Exception:
        pass

    if _boot_time is None:
        try:
            _boot_time = psutil.boot_time()
        except Exception:
            _boot_time = now

    # Top processes by CPU.
    procs = []
    try:
        snap = []
        for p in psutil.process_iter(["name", "cpu_percent", "memory_percent"]):
            snap.append(p.info)
        snap.sort(key=lambda d: d.get("cpu_percent") or 0, reverse=True)
        for d in snap[:5]:
            procs.append({
                "name": (d.get("name") or "?")[:24],
                "cpu": round(d.get("cpu_percent") or 0, 1),
                "mem": round(d.get("memory_percent") or 0, 1),
            })
    except Exception:
        pass

    try:
        freq = psutil.cpu_freq()
        cpu_ghz = round(freq.current / 1000, 2) if freq and freq.current else None
    except Exception:
        cpu_ghz = None

    try:
        load1 = round(psutil.getloadavg()[0], 2)
    except Exception:
        load1 = None

    return {
        "available": True,
        "cpu": psutil.cpu_percent(interval=None),
        "cpu_count": psutil.cpu_count(logical=True),
        "cpu_ghz": cpu_ghz,
        "cores": [round(c, 0) for c in cores],
        "load1": load1,
        "ram": {"percent": vm.percent, "total": vm.total, "used": vm.used},
        "disk": {"percent": disk.percent, "total": disk.total, "used": disk.used},
        "net": {"up": up_rate, "down": down_rate},
        "battery": battery,
        "uptime": now - (_boot_time or now),
        "procs": procs,
        "host": {"name": socket.gethostname(), "os": platform.system(), "release": platform.release()},
        "ts": now,
    }


async def weather(lat: float, lon: float) -> Optional[dict[str, Any]]:
    try:
        import aiohttp
    except ImportError:
        return None
    url = (
        "https://api.open-meteo.com/v1/forecast"
        f"?latitude={lat}&longitude={lon}"
        "&current=temperature_2m,relative_humidity_2m,apparent_temperature,weather_code,wind_speed_10m"
        "&daily=temperature_2m_max,temperature_2m_min&timezone=auto&forecast_days=1"
    )
    try:
        async with aiohttp.ClientSession() as s:
            async with s.get(url, timeout=aiohttp.ClientTimeout(total=8)) as r:
                if r.status != 200:
                    return None
                data = await r.json()
                cur = data.get("current", {})
                daily = data.get("daily", {})
                def first(key):
                    v = daily.get(key)
                    return v[0] if isinstance(v, list) and v else None
                return {
                    "temp": cur.get("temperature_2m"),
                    "feels": cur.get("apparent_temperature"),
                    "humidity": cur.get("relative_humidity_2m"),
                    "code": cur.get("weather_code"),
                    "wind": cur.get("wind_speed_10m"),
                    "tmax": first("temperature_2m_max"),
                    "tmin": first("temperature_2m_min"),
                }
    except Exception:
        return None
