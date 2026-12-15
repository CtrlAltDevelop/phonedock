from phonedock_agent import control


async def pair(client, name="Pixel", metrics=None):
    resp = await client.post("/api/pair", json={"name": name, "metrics": metrics or {"w": 800, "h": 1280}})
    assert resp.status == 200
    return await resp.json()


async def test_root_redirects_to_panel(client):
    resp = await client.get("/", allow_redirects=False)

    assert resp.status == 302
    assert resp.headers["Location"] == "/panel/"


async def test_panel_settings_and_shared_assets_are_served(client):
    assert (await client.get("/panel/")).status == 200
    assert (await client.get("/settings/")).status == 200
    assert (await client.get("/shared/catalog.js")).status == 200
    assert (await client.get("/panel/app.js")).status == 200


async def test_panel_is_installable_as_a_fullscreen_web_app(client):
    html = await (await client.get("/panel/")).text()
    assert 'rel="manifest"' in html
    assert 'name="apple-mobile-web-app-capable"' in html
    assert 'rel="apple-touch-icon"' in html

    manifest = await (await client.get("/panel/manifest.json")).json()
    assert manifest["display"] == "fullscreen"
    assert manifest["start_url"] == "/panel/"
    for icon in manifest["icons"]:
        assert (await client.get("/panel/" + icon["src"])).status == 200
    assert (await client.get("/panel/icon-180.png")).status == 200


async def test_pair_returns_credentials_and_lists_device_unapproved(client):
    paired = await pair(client)

    assert paired["approved"] is False
    devices = await (await client.get("/api/devices")).json()
    assert [d["id"] for d in devices] == [paired["id"]]
    assert devices[0]["online"] is False
    assert "token" not in devices[0]


async def test_pair_truncates_long_names(client):
    paired = await pair(client, name="n" * 200)

    devices = await (await client.get("/api/devices")).json()
    assert len(devices[0]["name"]) == 64
    assert devices[0]["id"] == paired["id"]


async def test_approve_unknown_device_is_404(client):
    assert (await client.post("/api/devices/nope/approve")).status == 404


async def test_layout_roundtrip(client):
    paired = await pair(client)
    layout = {"cols": 3, "rows": 3, "pages": [{"name": "A", "widgets": []}]}

    put = await client.put(f"/api/devices/{paired['id']}/layout", json={"layout": layout})
    got = await (await client.get(f"/api/devices/{paired['id']}/layout")).json()

    assert put.status == 200
    assert got["layout"]["cols"] == 3
    assert got["layout"]["pages"][0]["name"] == "A"


async def test_layout_for_unknown_device_is_404(client):
    assert (await client.get("/api/devices/nope/layout")).status == 404
    assert (await client.put("/api/devices/nope/layout", json={"layout": {}})).status == 404


async def test_delete_device(client):
    paired = await pair(client)

    resp = await client.delete(f"/api/devices/{paired['id']}")

    assert (await resp.json()) == {"ok": True}
    assert await (await client.get("/api/devices")).json() == []


async def test_settings_roundtrip(client):
    resp = await client.put("/api/settings", json={"weather": {"lat": 1, "lon": 2}})

    assert (await resp.json())["weather"] == {"lat": 1, "lon": 2}
    assert (await (await client.get("/api/settings")).json())["weather"]["lat"] == 1


async def test_stats_endpoint_returns_system_and_weather(client, monkeypatch):
    async def fake_weather(lat, lon):
        return {"temp": 1}

    monkeypatch.setattr("phonedock_agent.server.stats.weather", fake_weather)

    body = await (await client.get("/api/stats")).json()

    assert body["weather"] == {"temp": 1}
    assert "system" in body


async def test_websocket_rejects_bad_token(client):
    paired = await pair(client)

    ws = await client.ws_connect(f"/ws?device={paired['id']}&token=wrong")

    assert (await ws.receive_json()) == {"type": "error", "reason": "unauthorized"}
    await ws.close()


async def test_websocket_sends_layout_and_marks_device_online(client):
    paired = await pair(client)

    ws = await client.ws_connect(f"/ws?device={paired['id']}&token={paired['token']}")
    msg = await ws.receive_json()

    assert msg["type"] == "layout"
    assert msg["approved"] is False
    online = (await (await client.get("/api/devices")).json())[0]["online"]
    assert online is True
    await ws.close()


async def test_approve_pushes_layout_to_connected_phone(client):
    paired = await pair(client)
    ws = await client.ws_connect(f"/ws?device={paired['id']}&token={paired['token']}")
    await ws.receive_json()

    await client.post(f"/api/devices/{paired['id']}/approve")
    pushed = await ws.receive_json()

    assert pushed["type"] == "layout" and pushed["approved"] is True
    await ws.close()


async def test_websocket_metrics_and_action_messages(client, monkeypatch):
    performed = []
    monkeypatch.setattr(control, "perform", lambda spec: performed.append(spec) or True)
    paired = await pair(client)
    ws = await client.ws_connect(f"/ws?device={paired['id']}&token={paired['token']}")
    await ws.receive_json()

    await ws.send_json({"type": "metrics", "metrics": {"w": 1, "h": 2}})
    await ws.send_json({"type": "action", "spec": {"kind": "media", "action": "mute"}})
    await ws.close()
    await client.close()

    assert client.agent.store.get_device(paired["id"])["metrics"] == {"w": 1, "h": 2}
    assert performed == [{"kind": "media", "action": "mute"}]
