from types import SimpleNamespace

import pytest

from phonedock_agent import stats


def test_system_stats_reports_expected_shape():
    data = stats.system_stats()

    assert data["available"] is True
    for key in ("cpu", "ram", "disk", "net", "procs", "host", "uptime"):
        assert key in data
    assert 0 <= data["ram"]["percent"] <= 100


def test_system_stats_second_call_computes_net_rates():
    stats.system_stats()

    data = stats.system_stats()

    assert data["net"]["up"] >= 0 and data["net"]["down"] >= 0


def test_system_stats_survives_psutil_failures(monkeypatch):
    def boom(*a, **k):
        raise OSError("denied")

    for name in ("cpu_percent", "sensors_battery", "process_iter", "cpu_freq", "getloadavg"):
        monkeypatch.setattr(stats.psutil, name, boom if name != "cpu_percent" else lambda *a, **k: [] if k.get("percpu") is True else 0.0)
    monkeypatch.setattr(stats.psutil, "sensors_battery", boom)
    monkeypatch.setattr(stats, "_boot_time", None)
    monkeypatch.setattr(stats.psutil, "boot_time", boom)

    data = stats.system_stats()

    assert data["procs"] == [] and data["battery"] is None
    assert data["cpu_ghz"] is None and data["load1"] is None


def test_system_stats_battery_and_unavailable_psutil(monkeypatch):
    battery = SimpleNamespace(percent=55.5, power_plugged=True, secsleft=-2)
    monkeypatch.setattr(stats.psutil, "sensors_battery", lambda: battery)

    assert stats.system_stats()["battery"] == {"percent": 55.5, "charging": True, "secsleft": None}

    monkeypatch.setattr(stats, "psutil", None)
    assert stats.system_stats() == {"available": False}


class FakeResponse:
    def __init__(self, status, payload):
        self.status, self._payload = status, payload

    async def json(self):
        return self._payload

    async def __aenter__(self):
        return self

    async def __aexit__(self, *exc):
        return False


def patch_session(monkeypatch, response=None, error=None):
    class FakeSession:
        async def __aenter__(self):
            return self

        async def __aexit__(self, *exc):
            return False

        def get(self, url, timeout=None):
            if error:
                raise error
            return response

    monkeypatch.setattr("aiohttp.ClientSession", FakeSession)


async def test_weather_parses_open_meteo_payload(monkeypatch):
    payload = {
        "current": {"temperature_2m": 20, "apparent_temperature": 19, "relative_humidity_2m": 40,
                    "weather_code": 3, "wind_speed_10m": 5},
        "daily": {"temperature_2m_max": [25], "temperature_2m_min": [15]},
    }
    patch_session(monkeypatch, FakeResponse(200, payload))

    assert await stats.weather(1, 2) == {
        "temp": 20, "feels": 19, "humidity": 40, "code": 3, "wind": 5, "tmax": 25, "tmin": 15,
    }


@pytest.mark.parametrize("response,error", [
    (FakeResponse(500, {}), None),
    (None, TimeoutError("slow")),
])
async def test_weather_returns_none_on_failure(monkeypatch, response, error):
    patch_session(monkeypatch, response, error)

    assert await stats.weather(1, 2) is None
