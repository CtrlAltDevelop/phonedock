import socket

from phonedock_agent import discovery
from phonedock_agent.discovery import Discovery, local_ip


class FakeSocket:
    def __init__(self, fail=False):
        self.fail, self.closed = fail, False

    def connect(self, addr):
        if self.fail:
            raise OSError("no route")

    def getsockname(self):
        return ("192.168.1.5", 1234)

    def close(self):
        self.closed = True


def test_local_ip_returns_socket_address(monkeypatch):
    monkeypatch.setattr(socket, "socket", lambda *a: FakeSocket())

    assert local_ip() == "192.168.1.5"


def test_local_ip_falls_back_to_loopback_and_closes(monkeypatch):
    sock = FakeSocket(fail=True)
    monkeypatch.setattr(socket, "socket", lambda *a: sock)

    assert local_ip() == "127.0.0.1"
    assert sock.closed


class FakeZeroconf:
    def __init__(self, fail=False):
        self.fail, self.registered, self.closed = fail, [], False

    async def async_register_service(self, info, allow_name_change=False):
        if self.fail:
            raise OSError("mdns down")
        self.registered.append(info)

    async def async_unregister_service(self, info):
        self.registered.remove(info)

    async def async_close(self):
        self.closed = True


async def test_start_registers_service_and_stop_unregisters(monkeypatch):
    zc = FakeZeroconf()
    monkeypatch.setattr(discovery, "AsyncZeroconf", lambda: zc)
    monkeypatch.setattr(discovery, "local_ip", lambda: "10.0.0.2")
    d = Discovery(8766, name="desk")

    await d.start()

    assert zc.registered[0].port == 8766
    await d.stop()
    assert zc.registered == [] and zc.closed


async def test_start_never_crashes_when_mdns_fails(monkeypatch):
    zc = FakeZeroconf(fail=True)
    monkeypatch.setattr(discovery, "AsyncZeroconf", lambda: zc)
    monkeypatch.setattr(discovery, "local_ip", lambda: "10.0.0.2")
    d = Discovery(8766, name="desk")

    await d.start()

    assert zc.closed and d._azc is None


async def test_start_is_noop_without_zeroconf(monkeypatch):
    monkeypatch.setattr(discovery, "AsyncZeroconf", None)

    await Discovery(8766).start()
