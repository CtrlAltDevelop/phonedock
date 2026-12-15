import pytest
from aiohttp.test_utils import TestClient, TestServer

from phonedock_agent import store as store_mod
from phonedock_agent.server import Agent
from phonedock_agent.store import Store


@pytest.fixture
def store(tmp_path, monkeypatch):
    monkeypatch.setattr(store_mod, "_config_dir", lambda: tmp_path)
    return Store()


@pytest.fixture
async def client(store):
    agent = Agent(store, "127.0.0.1", 0)
    async with TestClient(TestServer(agent.app)) as c:
        c.agent = agent
        yield c
