"""Entry point: python -m phonedock_agent."""
from __future__ import annotations

import argparse
import asyncio

from .discovery import Discovery
from .server import Agent
from .store import Store


async def _main(host: str, port: int) -> None:
    store = Store()
    agent = Agent(store, host, port)
    discovery = Discovery(port)
    await discovery.start()
    try:
        await agent.run()
    finally:
        await discovery.stop()


def main() -> None:
    p = argparse.ArgumentParser(description="PhoneDock desktop agent")
    p.add_argument("--host", default="0.0.0.0", help="bind address (default 0.0.0.0)")
    p.add_argument("--port", type=int, default=8766, help="port (default 8766)")
    args = p.parse_args()
    try:
        asyncio.run(_main(args.host, args.port))
    except KeyboardInterrupt:
        print("\nPhoneDock agent stopped")


if __name__ == "__main__":
    main()
