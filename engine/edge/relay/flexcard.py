"""Fixed-destination IPv4 forwarder. The Worker does TLS and holds the API key.

Requires Python 3.11+. The only credential here authenticates a dedicated
company Worker. No request URLs, headers, messages or customer data are read.
"""
import asyncio
import contextlib
import hmac
import os
import secrets
import socket
from pathlib import Path


class Forwarder:
    def __init__(self, key):
        if len(key) != 32:
            raise ValueError("Invalid relay credential")
        self.key = key
        self.clients = 0

    async def accept(self, client, downstream):
        if self.clients >= 64:
            downstream.close()
            return
        self.clients += 1
        upstream = None
        try:
            async with asyncio.timeout(4):
                nonce = secrets.token_bytes(32)
                downstream.write(nonce + hmac.digest(self.key, b"server/" + nonce, "sha256"))
                await downstream.drain()
                proof = await client.readexactly(32)
                if not hmac.compare_digest(proof, hmac.digest(self.key, b"worker/" + nonce, "sha256")):
                    return
            async with asyncio.timeout(14):
                # No client-specified host, URL, DNS override or CONNECT protocol.
                source, upstream = await asyncio.open_connection("flexcard.cards", 443, family=socket.AF_INET)
                downstream.write(b"\x01")
                await downstream.drain()
                # Only a single, small TLS session. Drop any oversized or idle connection.
                async with asyncio.TaskGroup() as group:
                    group.create_task(copy(client, upstream, 65536))
                    group.create_task(copy(source, downstream, 1400000))
        except (OSError, TimeoutError, EOFError, ExceptionGroup):
            pass
        finally:
            self.clients -= 1
            if upstream:
                upstream.close()
            downstream.close()


async def copy(source, target, remaining):
    while remaining > 0:
        data = await source.read(min(32768, remaining))
        if not data:
            if target.can_write_eof():
                with contextlib.suppress(OSError):
                    target.write_eof()
            return
        remaining -= len(data)
        target.write(data)
        await target.drain()
    raise OSError("Session limit")


async def main():
    key = bytes.fromhex((Path(os.environ["CREDENTIALS_DIRECTORY"]) / "relay").read_text().strip())
    service = Forwarder(key)
    server = await asyncio.start_server(service.accept, "0.0.0.0", 8443, limit=32768, backlog=64)
    async with server:
        await server.serve_forever()


if __name__ == "__main__":
    asyncio.run(main())
