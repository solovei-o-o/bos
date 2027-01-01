# Testing the portable distribution

All fixtures are synthetic. Keep builds and disposable test secrets below the ignored dependency directory. The release archive is independent of the original office, CRM and local review profiles.

Run from `engine` on a private build machine with Node 24.24.0, npm and OpenSSL. Install the locked dependencies of `../app` first. The packer rebuilds the SQL schema, two entry points, compressed assets and license inventory. It compares the native SQLite binaries with a clean, script-free installation before creating an ephemeral signing key. A new build needs a new trusted fingerprint and checksum.

```sh
npm ci --ignore-scripts --no-audit --no-fund
node pack.mjs
node --test --test-concurrency=1 test/*.test.mjs test/cli.e2e.mjs test/desktop-service.e2e.mjs
BOS_TEST_DISTRIBUTION="$PWD/node_modules/release/Workspace-bOS-10.4.0" node --test test/cli.e2e.mjs
node --test --test-concurrency=1 test/passkey.e2e.mjs test/voice.e2e.mjs
for BOS_BROWSER in webkit chromium; do
  BOS_BROWSER="$BOS_BROWSER" node --test --test-concurrency=1 test/{lab,tour,agenda,desktop,desktop-flows,access,atoms,connections,dispatch,service,suite,terminal,viewport,team-conversation,booking,spatial,templates,studio,composer,together,style,waiting,browse,care,contact,scenes,showcase,playback,locker}.e2e.mjs test/live.e2e.mjs
done
```

Use Bash or zsh for brace expansion. The spatial test uses a real WebGL 2 context, two roles and both scene graphs. It checks mesh selection, camera controls, an advisory route, keyboard and touch input, assistant chat, paused frames, lost context and the list fallback. The booking test covers private suggestions, collision checks, confirmation in another time zone, an ICS file and cancellation. The agenda test covers a device in Los Angeles, the Kyiv clock change, the calendar view, and navigation back into the same conversation from a phone-sized viewport. The tour test uses two isolated participant sessions. The team conversation test sends real messages between two synthetic accounts over loopback HTTPS. It checks incoming updates, message counts, privacy and unsent text. Set `BOS_TEST_PAIRS=9` for a longer sample.

To exercise hybrid-only office transport on a recent Mac, use this additional check. Each fixture first rejects an X25519-only probe on the disposable loopback server. The macOS test verifies the WKWebView and URLSession paths under the same policy on macOS 26 and later.

```sh
for engine in webkit chromium; do
  BOS_BROWSER="$engine" BOS_TEST_HYBRID=1 node --test --test-concurrency=1 test/{team-conversation,service}.e2e.mjs
done
```

The test desktop service uses 18868 and 18869 for two synthetic logins on the same Mac. Its legacy fixture uses 18866. The Mac test build reserves 18865 and 18867. The standalone showcase uses a fresh HTTPS loopback port and three isolated sessions. Leave 8864 to the installed workspace. Run `bash build-showcase.sh test` for the native three-session rehearsal. The browser tests need the Playwright engines used by the hosted workspace. On Apple Silicon with Command Line Tools, the Mac build verifies the pinned Trust Wallet Core distribution and signs its output locally.

```sh
mkdir -p node_modules/ui-test
BOS_SHOTS="$PWD/node_modules/ui-test" bash build-mac.sh test
bash build-mac.sh release
```

The native test uses an isolated temporary key, the real embedded WebKit client and a disposable encrypted server. It renders 16 setup states without selecting the user's company. The optional manual check `node test/adviser.manual.mjs 'node_modules/mac-release/Workspace bOS.app'` uses a real paired account for one synthetic reply. Run it only with explicit authorization.

## Local timing and stability

Use the same Mac, Node patch and fixture size when comparing revisions. Build first.
The harness starts a fresh encrypted tenant on loopback. It never connects to an
existing company. Test records are discarded in the cleanup handler.

```sh
node test/measure.mjs 10000 45
node --expose-gc test/endurance.mjs 1800 4200 2000
```

The first command reports median, p95, CPU time and bytes over HTTPS. The
badges sample uses an idle dataset after warmup. The following sample includes
a database change before every read. The link picker includes unattached leads.
Each timed request still checks the user's session and scope. The second command
takes seconds, poll interval in milliseconds and room count. It sends synthetic
messages, changes assignees, checks that the previous employee loses access
and verifies the database at the end. Keep the process running until finish.

Run `BOS_TEST_HYBRID=1 BOS_BROWSER=webkit node test/spatial-power.mjs`
and repeat with `BOS_BROWSER=chromium`. Allow about 150 seconds per engine.
The check counts active and idle draws in both scenes, wakes the camera,
then resizes during a burst of switches. It expects one GPU surface,
one lazy scene download and no lost contexts. The shorter spatial e2e
also waits for disposal after leaving 3D.

To measure the first visible form, the workspace after login, inbox entry,
warm reload and guest page, run `node test/browser-timing.mjs 10 55` with
Chrome installed. The headless test uses fresh 390×825 mobile contexts with
55 ms of simulated latency, 2 MiB/s down and 1 MiB/s up. Both timing tests
accept `BOS_TIMING_SAMPLES=1` for individual durations. Use the same scripts
and alternate the builds. Report medians and p95 separately from transfer size.

For a longer interactive check, run
`BOS_BROWSER=webkit node test/session-endurance.mjs 300 15`. The two parameters
give the duration and message interval in seconds. A signed-in desktop and a
customer on a phone-sized screen exchange real test messages, switch languages
and verify delivery, draft handling, storage, duplicate prevention and access
revocation. The expected 401 responses at the end confirm the old session has
lost access. Use `BOS_BROWSER=chromium` to check the same path in Chrome.

For a compatibility rehearsal set `BOS_PREVIOUS_DIST` to a private directory
with the extracted signed 6.4.0 server. Run `node --test test/upgrade.e2e.mjs`.
To check an upgrade from 6.4.1, use its server directory instead and set
`BOS_PREVIOUS_RELEASE=6.4.1`. This also exercises an authorized BOS2 request
after the upgrade. Each test checks the corresponding pinned signature first.
It creates a fresh company, changes versions, reassigns a customer and
restores the original backup under a different test key. Never choose
a folder that contains an existing installation or customer data.

## Linux arm64

The offline smoke tester in `linux` builds a fresh initramfs on macOS. It needs an independently verified Debian arm64 kernel as `linux.bin`, the Debian static BusyBox as `bb-linux` and the pinned official Node OCI index, arm64 manifest and layer blobs as `<sha256>.json` or `<sha256>.tar.gz` under `node_modules/vzqa`. The digests are checked against the exact root index from the Dockerfile. The test never extracts a third-party archive to the host. It starts an Apple Virtualization guest with loopback only, no shared folders, no durable disk, a one-day test certificate and disposable keys.

```sh
cd node_modules/vzqa
umask 077
ulimit -c 0
swiftc ../../test/linux/Run.swift -o runVM
codesign --force --sign - --entitlements ../../test/linux/Virtualization.plist runVM
python3 ../../test/linux/image.py
trap 'unlink release.initrd' EXIT
./runVM linux.bin release.initrd > run.log
grep 'BOS LINUX PASS' run.log
```

The guest exercises the exact distributor tarball under UID 1000 with the Compose environment, Docker entry point and health probe. The image layer checks do not exercise the Docker daemon. On the target host also run the Compose validation, build, startup and recovery checks in [the deployment runbook](../DEPLOY-WITH-AGENT.md).

## Office packages and external connectors

`node --test test/market-{install,services}.test.mjs test/market-cli.e2e.mjs ../site/cloud/collection.test.mjs ../site/install/test/links.test.mjs` checks the catalog and server with synthetic fixtures. For browser tests use the documented Chromium and WebKit setup with `test/market.e2e.mjs`, `test/market-isolated.e2e.mjs` and `../site/install/test/packages.e2e.mjs`.

To rehearse a real provider on the build Mac, verify an official [Gitea binary](https://docs.gitea.com/installation/install-from-binary/) against its upstream release digest and set `BOS_TEST_GITEA` to its absolute path and `BOS_TEST_GITEA_SHA256` to that expected digest. Run `node --test test/market-gitea.mjs`. Version 29.0.0 was used for this release. The rehearsal uses a temporary empty home, synthetic private repository, two differently scoped tokens and a local HTTPS listener. The test transport maps only that service to loopback with an ephemeral certificate. Production transport settings are unchanged. No installed account, real provider credentials or external repository are used.

## Compose and Kubernetes image check

On a disposable Linux Docker host with the pinned Node base image available, set `BOS_LAB_DISPOSABLE=yes`, `BOS_RELEASE_PIN` and `BOS_ARCHIVE_SHA256` from the reviewed build. Export all three. From the repository root run `bash engine/test/enterprise/compose-lab.sh /absolute/path/to/the-server.tar.gz`. The test extracts the signed payload with a private umask and runs its real entrypoint under two unprivileged user IDs without mounting any secrets or publishing ports. A mismatched fingerprint must be refused. The untagged image stays in the test daemon cache. Test the Compose health check, TLS, a test company and recovery separately as described in the deployment guide.
