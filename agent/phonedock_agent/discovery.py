"""mDNS advertisement so phones can auto-discover the agent on the LAN."""
from __future__ import annotations

import socket
from typing import Optional

try:
    from zeroconf import ServiceInfo
    from zeroconf.asyncio import AsyncZeroconf
except ImportError:  # pragma: no cover
    ServiceInfo = None  # type: ignore
    AsyncZeroconf = None  # type: ignore

SERVICE_TYPE = "_phonedock._tcp.local."


def local_ip() -> str:
    s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    try:
        s.connect(("8.8.8.8", 80))
        return s.getsockname()[0]
    except Exception:
        return "127.0.0.1"
    finally:
        s.close()


class Discovery:
    def __init__(self, port: int, name: Optional[str] = None) -> None:
        self.port = port
        self.name = name or socket.gethostname().split(".")[0]
        self._azc: Optional["AsyncZeroconf"] = None
        self._info: Optional["ServiceInfo"] = None

    async def start(self) -> None:
        if AsyncZeroconf is None:
            print("zeroconf not installed; mDNS discovery disabled")
            return
        ip = local_ip()
        self._info = ServiceInfo(
            SERVICE_TYPE,
            f"{self.name}.{SERVICE_TYPE}",
            addresses=[socket.inet_aton(ip)],
            port=self.port,
            properties={"v": "1", "name": self.name},
            server=f"{self.name}-phonedock.local.",
        )
        try:
            self._azc = AsyncZeroconf()
            # allow_name_change picks a unique instance name if one is taken by a
            # stale advertisement from a previous run.
            await self._azc.async_register_service(self._info, allow_name_change=True)
            print(f"mDNS: advertising {self.name} at {ip}:{self.port}")
        except Exception as exc:  # discovery is optional; never crash the agent
            print(f"mDNS advertisement unavailable ({exc}); "
                  f"connect manually to {ip}:{self.port}")
            if self._azc is not None:
                try:
                    await self._azc.async_close()
                except Exception:
                    pass
                self._azc = None

    async def stop(self) -> None:
        if self._azc and self._info:
            await self._azc.async_unregister_service(self._info)
            await self._azc.async_close()
