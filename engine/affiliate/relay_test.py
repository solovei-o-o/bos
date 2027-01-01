"""Local-only forwarder tests. No DNS requests or external sockets."""
import asyncio
import hmac
import importlib.util
import secrets
import unittest
from pathlib import Path
from unittest.mock import patch, AsyncMock

spec = importlib.util.spec_from_file_location('egress', Path(__file__).parent.parent / 'edge/relay/flexcard.py')
mod = importlib.util.module_from_spec(spec)
spec.loader.exec_module(mod)
host = 'sample-clientzone.dataconect.com'


class Sink:
    def __init__(self):
        self.sent = []
        self.closed = False

    def write(self, data):
        self.sent.append(data)

    async def drain(self):
        pass

    def close(self):
        self.closed = True

    def can_write_eof(self):
        return False


class Forward(unittest.IsolatedAsyncioTestCase):
    async def run_mode(self, hostname, enabled, intent, right=True):
        secret = secrets.token_bytes(32)
        downstream = Sink()
        server = mod.Forwarder(secret, hostname, enabled)

        async def message(_):
            frame = downstream.sent[0]
            self.assertEqual(frame[32:], hmac.digest(secret, b'server/' + frame[:32], 'sha256'))
            return hmac.digest(secret if right else b'x', intent + frame[:32], 'sha256')

        client = AsyncMock()
        client.readexactly.side_effect = message
        client.read.return_value = b''
        source = AsyncMock()
        source.read.return_value = b''
        with patch.object(asyncio, 'open_connection', new_callable=AsyncMock) as connect:
            connect.return_value = (source, Sink())
            await server.accept(client, downstream)
            if right and intent == b'worker/' and enabled:
                connect.assert_awaited_once_with(hostname or 'flexcard.cards', 443, family=mod.socket.AF_INET)
                self.assertEqual(downstream.sent[-1], b'\x01')
            else:
                connect.assert_not_awaited()
                if right and intent == b'probe/' and hostname:
                    policy = (b'ready' if enabled else b'hold') + hostname.encode()
                    proof = hmac.digest(secret, b'mode/' + downstream.sent[0][:32] + policy, 'sha256')
                    self.assertTrue(hmac.compare_digest(downstream.sent[-1], proof))
                else:
                    self.assertEqual(len(downstream.sent), 1)
        self.assertTrue(downstream.closed)
        self.assertEqual(server.clients, 0)

    async def test_no_outgoing_without_permission(self):
        await self.run_mode(host, False, b'worker/')
        await self.run_mode(host, False, b'probe/')
        await self.run_mode(host, True, b'probe/')
        await self.run_mode(host, True, b'worker/', False)
        await self.run_mode(host, True, b'worker/')

    async def test_flexcard_continues_using_its_own_host(self):
        await self.run_mode(None, True, b'worker/')
        await self.run_mode(None, True, b'probe/')
        await self.run_mode(None, True, b'worker/', False)

    async def test_host_is_operator_controlled(self):
        for value in ('127.0.0.1', 'user:pass@bad.example', '*.dataconect.com', 'a.dataconect.com.example'):
            with self.assertRaises(ValueError):
                mod.Forwarder(secrets.token_bytes(32), value)


if __name__ == '__main__':
    unittest.main()
