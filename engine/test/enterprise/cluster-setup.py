"""Smoke-test the local Kubernetes wizard with an isolated pseudo-terminal.

Run against a packed, signed server release. No network or kubectl required.
Never prints the terminal transcript. All credentials are generated per test.
"""
import json
import os
from pathlib import Path
import pty
import secrets
import select
import subprocess as sp
import sys
import tempfile
import time

assert len(sys.argv) == 3, "Usage: python3 cluster-setup.py UNPACKED_SERVER EXPECTED_PIN"
release = Path(sys.argv[1]).resolve()
pin = sys.argv[2]
os.umask(0o077)
with tempfile.TemporaryDirectory() as test:
    home = Path(test)
    office = home / "profile"
    private = home / "other-store"
    private.mkdir()
    office.mkdir()
    state = office / "company"
    key = private / "recovery"
    tls = home / "server.key"
    cert = home / "server.crt"
    sp.run(["openssl", "req", "-x509", "-newkey", "ec", "-pkeyopt", "ec_paramgen_curve:prime256v1",
            "-days", "5", "-subj", "/CN=office.example.test", "-addext", "subjectAltName=DNS:office.example.test",
            "-nodes", "-keyout", tls, "-out", cert], check=True, stdout=sp.DEVNULL, stderr=sp.PIPE)
    env = dict(PATH=os.environ["PATH"], HOME=str(home), TERM="xterm-256color",
               LANG="en_US.UTF-8", BOS_NAMESPACE="bos-fresh", BOS_ORIGIN="https://office.example.test",
               BOS_RELEASE_PIN=pin, BOS_IMAGE="registry.example.test/office/bos@sha256:" + secrets.token_hex(32),
               BOS_TLS_CERT_FILE=str(cert), BOS_TLS_KEY_FILE=str(tls), BOS_RECOVERY_FILE=str(key),
               BOS_CLUSTER_MODELS="openrouter")
    command = ["node", str(release / "launch.mjs"), "cluster"]
    password = secrets.token_hex(24)
    terminal, child = pty.openpty()
    process = sp.Popen([*command, "setup", state], stdin=child, stdout=child, stderr=child, cwd=test, env=env)
    os.close(child)
    transcript = bytearray()

    def until(marker):
        deadline = time.monotonic() + 16
        while marker.encode() not in transcript:
            if time.monotonic() > deadline:
                raise RuntimeError("No expected prompt or confirmation")
            if select.select([terminal], [], [], 0.25)[0]:
                data = os.read(terminal, 2048)
                if not data:
                    raise RuntimeError("Unexpected end of output")
                transcript.extend(data)

    try:
        for prompt, answer in [("Назва компанії", "SYNTHETIC North"), ("Робоча пошта", "root@example.test"),
                               ("введення приховано", password), ("Повторіть пароль", password)]:
            until(prompt)
            os.write(terminal, (answer + "\n").encode())
        until("Private installation profile ready")
        assert process.wait(timeout=5) == 0
    finally:
        if process.poll() is None:
            process.kill()
            process.wait()
        os.close(terminal)
    assert password.encode() not in transcript
    assert state.stat().st_mode & 0o077 == 0 and key.stat().st_mode & 0o077 == 0
    result = sp.run([*command, "plan", state], cwd=test, env=env, capture_output=True, check=True)
    plan = json.loads(result.stdout)
    assert plan["kind"] == "List" and plan["items"][0]["metadata"]["name"] == "bos-fresh"
    assert not any(row["kind"] == "Secret" for row in plan["items"])
    assert any(row["metadata"]["name"] == "bos-models" for row in plan["items"])
    for value in [password.encode(), b"root@example.test", b"SYNTHETIC North", tls.read_bytes(), key.read_bytes()]:
        assert value not in result.stdout and value not in state.read_bytes()
    print("Verified private setup, hidden password, encrypted profile and secret-free plan")
