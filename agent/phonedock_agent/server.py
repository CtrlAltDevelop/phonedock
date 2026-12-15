"""aiohttp server: panel + settings UI + JSON API + websocket stream."""
from __future__ import annotations

import asyncio
import json
from pathlib import Path
from typing import Any

from aiohttp import WSMsgType, web

from . import control, stats
from .store import Store

WEB_DIR = Path(__file__).resolve().parent.parent / "web"


class Agent:
    def __init__(self, store: Store, host: str, port: int) -> None:
        self.store = store
        self.host = host
        self.port = port
        self.sockets: dict[str, set[web.WebSocketResponse]] = {}
        self.app = web.Application()
        self._setup_routes()

    # -- routing -----------------------------------------------------------
    def _setup_routes(self) -> None:
        a = self.app
        a.router.add_get("/", self.index)
        a.router.add_post("/api/pair", self.pair)
        a.router.add_get("/api/devices", self.devices)
        a.router.add_post("/api/devices/{id}/approve", self.approve)
        a.router.add_delete("/api/devices/{id}", self.delete_device)
        a.router.add_get("/api/devices/{id}/layout", self.get_layout)
        a.router.add_put("/api/devices/{id}/layout", self.put_layout)
        a.router.add_get("/api/settings", self.get_settings)
        a.router.add_put("/api/settings", self.put_settings)
        a.router.add_get("/api/stats", self.get_stats)
        a.router.add_get("/ws", self.websocket)
        a.router.add_get("/panel/", self.panel_index)
        a.router.add_get("/settings/", self.settings_index)
        a.router.add_static("/panel/", WEB_DIR / "panel")
        a.router.add_static("/settings/", WEB_DIR / "settings")
        a.router.add_static("/shared/", WEB_DIR / "shared")

    async def panel_index(self, request: web.Request) -> web.FileResponse:
        return web.FileResponse(WEB_DIR / "panel" / "index.html")

    async def settings_index(self, request: web.Request) -> web.FileResponse:
        return web.FileResponse(WEB_DIR / "settings" / "index.html")

    async def index(self, request: web.Request) -> web.Response:
        raise web.HTTPFound("/panel/")

    # -- pairing / device API ---------------------------------------------
    async def pair(self, request: web.Request) -> web.Response:
        body = await request.json()
        name = str(body.get("name") or "Device")[:64]
        metrics = body.get("metrics") or {}
        dev = self.store.register_device(name, metrics)
        await self._broadcast_settings()
        return web.json_response({
            "id": dev["id"],
            "token": dev["token"],
            "approved": dev["approved"],
        })

    async def devices(self, request: web.Request) -> web.Response:
        out = []
        for d in self.store.list_devices():
            out.append({k: d[k] for k in ("id", "name", "metrics", "approved", "last_seen")})
            out[-1]["online"] = bool(self.sockets.get(d["id"]))
        return web.json_response(out)

    async def approve(self, request: web.Request) -> web.Response:
        dev = self.store.approve(request.match_info["id"], True)
        if not dev:
            raise web.HTTPNotFound()
        await self._push_layout(dev["id"])
        return web.json_response({"ok": True})

    async def delete_device(self, request: web.Request) -> web.Response:
        ok = self.store.remove_device(request.match_info["id"])
        return web.json_response({"ok": ok})

    async def get_layout(self, request: web.Request) -> web.Response:
        dev = self.store.get_device(request.match_info["id"])
        if not dev:
            raise web.HTTPNotFound()
        return web.json_response({"layout": dev["layout"], "metrics": dev.get("metrics", {})})

    async def put_layout(self, request: web.Request) -> web.Response:
        body = await request.json()
        dev = self.store.set_layout(request.match_info["id"], body.get("layout", {}))
        if not dev:
            raise web.HTTPNotFound()
        await self._push_layout(dev["id"])
        return web.json_response({"ok": True})

    async def get_settings(self, request: web.Request) -> web.Response:
        return web.json_response(self.store.get_settings())

    async def put_settings(self, request: web.Request) -> web.Response:
        body = await request.json()
        return web.json_response(self.store.update_settings(body))

    async def get_stats(self, request: web.Request) -> web.Response:
        """Live data for the settings editor's preview (no device needed)."""
        sysd = stats.system_stats()
        st = self.store.get_settings().get("weather", {})
        wx = await stats.weather(st.get("lat", 35.7), st.get("lon", 51.4))
        return web.json_response({"system": sysd, "weather": wx})

    # -- websocket ---------------------------------------------------------
    async def websocket(self, request: web.Request) -> web.WebSocketResponse:
        dev_id = request.query.get("device", "")
        token = request.query.get("token", "")
        dev = self.store.auth(dev_id, token)
        ws = web.WebSocketResponse(heartbeat=30)
        await ws.prepare(request)
        if not dev:
            await ws.send_json({"type": "error", "reason": "unauthorized"})
            await ws.close()
            return ws

        self.sockets.setdefault(dev_id, set()).add(ws)
        await self._send_layout(ws, dev)
        try:
            async for msg in ws:
                if msg.type == WSMsgType.TEXT:
                    await self._on_message(dev_id, json.loads(msg.data))
                elif msg.type == WSMsgType.ERROR:
                    break
        finally:
            self.sockets.get(dev_id, set()).discard(ws)
            await self._broadcast_settings()
        return ws

    async def _on_message(self, dev_id: str, msg: dict[str, Any]) -> None:
        mtype = msg.get("type")
        if mtype == "metrics":
            self.store.set_metrics(dev_id, msg.get("metrics", {}))
            await self._broadcast_settings()
        elif mtype == "action":
            control.perform(msg.get("spec", {}))

    async def _send_layout(self, ws: web.WebSocketResponse, dev: dict[str, Any]) -> None:
        await ws.send_json({
            "type": "layout",
            "approved": dev["approved"],
            "layout": dev["layout"],
        })

    async def _push_layout(self, dev_id: str) -> None:
        dev = self.store.get_device(dev_id)
        if not dev:
            return
        for ws in list(self.sockets.get(dev_id, set())):
            await self._send_layout(ws, dev)

    async def _broadcast_settings(self) -> None:
        pass  # settings UI polls; hook kept for future SSE/ws push

    # -- stats loop --------------------------------------------------------
    async def _stats_loop(self) -> None:
        while True:
            if any(self.sockets.values()):
                sysd = stats.system_stats()
                st = self.store.get_settings().get("weather", {})
                wx = await stats.weather(st.get("lat", 35.7), st.get("lon", 51.4))
                payload = {"type": "stats", "system": sysd, "weather": wx}
                for socks in list(self.sockets.values()):
                    for ws in list(socks):
                        if not ws.closed:
                            try:
                                await ws.send_json(payload)
                            except Exception:
                                pass
            await asyncio.sleep(2)

    # -- run ---------------------------------------------------------------
    async def run(self) -> None:
        runner = web.AppRunner(self.app)
        await runner.setup()
        site = web.TCPSite(runner, self.host, self.port)
        await site.start()
        asyncio.create_task(self._stats_loop())
        print(f"PhoneDock agent listening on http://{self.host}:{self.port}")
        print(f"  Settings:  http://127.0.0.1:{self.port}/settings/")
        print(f"  Panel:     http://<this-ip>:{self.port}/panel/")
        while True:
            await asyncio.sleep(3600)
